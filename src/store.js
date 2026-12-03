import { ref } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { toPlain } from "./plain.js";
import { buildMessage, buildSheetMessage, buildFeatureMessage, chatKey, chatFromMetadata, chatKeysToPrune } from "./chat.js";
import { JOURNAL_KEY, sheetKey, readSheets, removeItem } from "./journal.js";
import { t } from "./i18n.js";
import { createSheetsDb } from "./sheetsDb.js";
import { readDbConfig, describeDbError } from "./dbConfig.js";
import { revKey, readRevs, staleSheetIds, sheetsToMigrate, legacySheetKeys } from "./sheetRevs.js";

// The chat used to be kept here, in the browser; it now lives in the scene metadata and this old copy is thrown away.
const OLD_CHAT_STORAGE_KEY = "owldnd.chat";

export const items = ref([]);
export const messages = ref([]);
export const sceneReady = ref(false);
let sceneMetadata = {};

const applySceneMetadata = (metadata) => {
  sceneMetadata = metadata;
  messages.value = chatFromMetadata(metadata);
};
export const sheets = ref({});
export const user = ref({ id: "", role: "PLAYER", name: "" });
export const players = ref([]);
export const connected = ref(false);

const readItems = (metadata) => metadata?.[JOURNAL_KEY]?.items ?? [];

// Where the sheets live: "database" once the GM saved the Supabase config in the room, otherwise the room metadata (16 kB limit).
export const dbState = ref({ mode: "metadata", error: null });
let db = null;
let dbSignature = null;
let roomMetadata = {};
let seenRevs = {};
const pending = new Map(); // sheets whose save failed: kept on screen and saved again on retry
let queue = Promise.resolve();

const setDbError = (error) => (dbState.value = { ...dbState.value, error });
const reportDbError = (error) => setDbError(describeDbError(error));
// Metadata events arrive faster than the database answers: handle them one at a time, in order.
const enqueue = (task) => (queue = queue.then(task).catch(reportDbError));

function notifyDbError(error) {
  reportDbError(error);
  OBR.notification.show(`${t("db.failed")}: ${t(`db.${describeDbError(error)}`)}`, "ERROR");
}

// The first GM client to see sheets still in the room metadata copies them to the database and only then removes them.
async function migrateLegacy(legacy, stored) {
  const ids = Object.keys(legacy);
  if (user.value.role !== "GM" || !ids.length) return;
  const missing = sheetsToMigrate(legacy, stored);
  await Promise.all(Object.entries(missing).map(([id, sheet]) => db.save(id, sheet)));
  const stamp = Date.now();
  await OBR.room.setMetadata({ ...legacySheetKeys(ids), ...Object.fromEntries(Object.keys(missing).map((id) => [revKey(id), stamp])) });
}

// ponytail: loads every sheet of the room on each page load; fetch per id if rooms get big
async function reloadSheets() {
  const legacy = readSheets(roomMetadata);
  dbState.value = { mode: db ? "database" : "metadata", error: null };
  if (!db) {
    sheets.value = legacy;
    return;
  }
  try {
    const stored = await db.load();
    seenRevs = readRevs(roomMetadata);
    sheets.value = { ...legacy, ...stored };
    await migrateLegacy(legacy, stored);
  } catch (error) {
    sheets.value = { ...legacy, ...sheets.value };
    throw error;
  }
}

async function refreshStaleSheets() {
  const revs = readRevs(roomMetadata);
  const ids = staleSheetIds(revs, seenRevs);
  const fetched = await Promise.all(ids.map(async (id) => [id, await db.get(id)]));
  fetched.forEach(([id, sheet]) => {
    seenRevs[id] = revs[id];
    if (sheet) sheets.value = { ...sheets.value, [id]: sheet };
  });
}

async function applyMetadata(metadata) {
  roomMetadata = metadata;
  const config = readDbConfig(metadata);
  const signature = JSON.stringify(config);
  if (signature !== dbSignature) {
    dbSignature = signature;
    db = config && createSheetsDb({ ...config, roomId: OBR.room.id });
    seenRevs = {};
    return reloadSheets();
  }
  if (!db) sheets.value = readSheets(metadata);
  else await refreshStaleSheets();
}

// ponytail: last-write-wins on the whole list; per-item keys if concurrent edits collide
export async function saveItems(next) {
  const plain = toPlain(next);
  items.value = plain;
  if (connected.value) await OBR.room.setMetadata({ [JOURNAL_KEY]: { items: plain } });
}

// The edit stays on screen even when the database fails; it is kept in `pending` and saved again by retryDb.
async function saveToDatabase(id, sheet) {
  try {
    await db.save(id, sheet);
    pending.delete(id);
    const stamp = Date.now();
    seenRevs[id] = stamp;
    await OBR.room.setMetadata({ [revKey(id)]: stamp });
    if (!pending.size) setDbError(null);
  } catch (error) {
    pending.set(id, sheet);
    notifyDbError(error);
    throw error;
  }
}

export async function saveSheet(id, sheet) {
  const plain = toPlain(sheet);
  sheets.value = { ...sheets.value, [id]: plain };
  if (!connected.value) return;
  if (db) await saveToDatabase(id, plain);
  else await OBR.room.setMetadata({ [sheetKey(id)]: plain });
}

export const retryDb = () => enqueue(async () => {
  for (const [id, sheet] of [...pending]) await saveToDatabase(id, sheet);
  await reloadSheets();
});

// The sheet row goes first: if the database refuses, the journal entry stays and no orphan sheet is left behind.
export async function deleteItem(id) {
  const next = toPlain(removeItem(items.value, id));
  if (db && connected.value) {
    try {
      await db.remove(id);
    } catch (error) {
      notifyDbError(error);
      throw error;
    }
  }
  const { [id]: _removed, ...remainingSheets } = sheets.value;
  items.value = next;
  sheets.value = remainingSheets;
  pending.delete(id);
  if (connected.value) await OBR.room.setMetadata({ [JOURNAL_KEY]: { items: next }, [sheetKey(id)]: undefined, [revKey(id)]: undefined });
}

const newMessageMeta = () => ({ id: crypto.randomUUID().slice(0, 8), time: Date.now(), author: user.value.name || "?", authorId: user.value.id, role: user.value.role });

// One key per message, so two people writing at once never overwrite each other. Going past the limit deletes the oldest.
async function publish(message) {
  const next = { ...sceneMetadata, [chatKey(message.id)]: message };
  const pruned = Object.fromEntries(chatKeysToPrune(next).map((key) => [key, undefined]));
  applySceneMetadata({ ...next, ...pruned });
  await OBR.scene.setMetadata({ [chatKey(message.id)]: message, ...pruned });
}

// The chat belongs to the open scene: without one there is nowhere to write.
async function deliver(message) {
  if (message.error) return message;
  if (!sceneReady.value) return { error: "noScene" };
  await publish(message);
  return { ok: true, message };
}

// Plain text goes to the log as is; "/r 2d6+3" rolls and logs the result.
export const sendChat = (text) => deliver(buildMessage(text, newMessageMeta(), Math.random));

// A roll that comes from the sheet (ability, save, skill, attack, damage, initiative): one card in the chat.
export const sendSheetRoll = (spec) => deliver(buildSheetMessage(spec, newMessageMeta(), Math.random));

// A feature printed from the sheet (name, origin and description) as a card in the chat.
export const sendFeature = (spec) => deliver(buildFeatureMessage(spec, newMessageMeta()));

async function syncScene(ready) {
  sceneReady.value = ready;
  applySceneMetadata(ready ? await OBR.scene.getMetadata() : {});
}

// The journal list shows at once; only the sheets wait for the database, one metadata change at a time.
function onRoomMetadata(metadata) {
  items.value = readItems(metadata);
  enqueue(() => applyMetadata(metadata));
}

export function init() {
  if (!OBR.isAvailable) return;
  OBR.onReady(async () => {
    connected.value = true;
    const [id, role, name, metadata] = await Promise.all([OBR.player.getId(), OBR.player.getRole(), OBR.player.getName(), OBR.room.getMetadata()]);
    items.value = readItems(metadata);
    user.value = { id, role, name };
    onRoomMetadata(metadata);
    players.value = await OBR.party.getPlayers();
    OBR.room.onMetadataChange(onRoomMetadata);
    globalThis.localStorage?.removeItem(OLD_CHAT_STORAGE_KEY);
    await syncScene(await OBR.scene.isReady());
    OBR.scene.onReadyChange(syncScene);
    OBR.scene.onMetadataChange(applySceneMetadata);
    OBR.party.onChange((p) => (players.value = p));
  });
}
