import { ref } from "vue";
import OBR from "@owlbear-rodeo/sdk";
import { toPlain } from "./plain.js";
import { buildMessage, buildSheetMessage, buildFeatureMessage, chatKey, chatFromMetadata, chatKeysToPrune } from "./chat.js";
import { JOURNAL_KEY, sheetKey, removeItem } from "./journal.js";
import { t } from "./i18n.js";
import { createSheetsDb } from "./sheetsDb.js";
import { createSheetsService } from "./sheetsService.js";
import { revKey } from "./sheetRevs.js";
import { VISION_KEY, withVision } from "./vision.js";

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

const sheetsService = createSheetsService({
  getRoomId: () => OBR.room.id,
  setRoomMetadata: (patch) => OBR.room.setMetadata(patch),
  createDb: createSheetsDb,
  getUser: () => user.value,
  getSheets: () => sheets.value,
  setSheets: (next) => (sheets.value = next),
  setDbState: (state) => (dbState.value = state),
  notify: (code) => OBR.notification.show(`${t("db.failed")}: ${t(`db.${code}`)}`, "ERROR"),
});

// ponytail: last-write-wins on the whole list; per-item keys if concurrent edits collide
export async function saveItems(next) {
  const plain = toPlain(next);
  items.value = plain;
  if (connected.value) await OBR.room.setMetadata({ [JOURNAL_KEY]: { items: plain } });
}

export async function saveSheet(id, sheet) {
  const plain = toPlain(sheet);
  sheets.value = { ...sheets.value, [id]: plain };
  if (!connected.value) return;
  await sheetsService.save(id, plain);
  await syncVision(id, plain);
}

// The background page of each player reads sight from here, not from the sheets (which may sit in the database).
async function syncVision(id, sheet) {
  if (sheet.npc) return;
  const next = withVision((await OBR.room.getMetadata())[VISION_KEY], id, sheet);
  if (next) await OBR.room.setMetadata({ [VISION_KEY]: next });
}

export const retryDb = sheetsService.retry;

// The sheet row goes first: if the database refuses, the journal entry stays and no orphan sheet is left behind.
export async function deleteItem(id) {
  const next = toPlain(removeItem(items.value, id));
  if (connected.value) await sheetsService.remove(id);
  const { [id]: _removed, ...remainingSheets } = sheets.value;
  items.value = next;
  sheets.value = remainingSheets;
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
  sheetsService.onMetadata(metadata);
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
