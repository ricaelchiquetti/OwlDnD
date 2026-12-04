import { sheetKey, readSheets } from "./journal.js";
import { readDbConfig, describeDbError } from "./dbConfig.js";
import { revKey, readRevs, staleSheetIds, sheetsToMigrate, legacySheetKeys } from "./sheetRevs.js";

// Where the sheets live and how they are kept in sync: the Supabase database once the GM saved its config in the room,
// otherwise the room metadata (16 kB limit). All state is per instance; the Owlbear SDK and the Vue refs are injected.
export function createSheetsService({ getRoomId, setRoomMetadata, createDb, getUser, getSheets, setSheets, setDbState, notify }) {
  let db = null;
  let dbSignature = null;
  let roomMetadata = {};
  let seenRevs = {};
  let dbState = { mode: "metadata", error: null };
  const pending = new Map(); // sheets whose save failed: kept on screen and saved again on retry
  let queue = Promise.resolve();

  const publishState = (next) => setDbState((dbState = next));
  const reportError = (error) => publishState({ ...dbState, error: describeDbError(error) });
  // Metadata events arrive faster than the database answers: handle them one at a time, in order.
  const enqueue = (task) => (queue = queue.then(task).catch(reportError));

  function notifyError(error) {
    reportError(error);
    notify(describeDbError(error));
  }

  // The first GM client to see sheets still in the room metadata copies them to the database and only then removes them.
  async function migrateLegacy(legacy, stored) {
    const ids = Object.keys(legacy);
    if (getUser().role !== "GM" || !ids.length) return;
    const missing = sheetsToMigrate(legacy, stored);
    await Promise.all(Object.entries(missing).map(([id, sheet]) => db.save(id, sheet)));
    const stamp = Date.now();
    await setRoomMetadata({ ...legacySheetKeys(ids), ...Object.fromEntries(Object.keys(missing).map((id) => [revKey(id), stamp])) });
  }

  // ponytail: loads every sheet of the room on each page load; fetch per id if rooms get big
  async function reload() {
    const legacy = readSheets(roomMetadata);
    publishState({ mode: db ? "database" : "metadata", error: null });
    if (!db) return setSheets(legacy);
    try {
      const stored = await db.load();
      seenRevs = readRevs(roomMetadata);
      setSheets({ ...legacy, ...stored });
      await migrateLegacy(legacy, stored);
    } catch (error) {
      setSheets({ ...legacy, ...getSheets() });
      throw error;
    }
  }

  async function refreshStale() {
    const revs = readRevs(roomMetadata);
    const fetched = await Promise.all(staleSheetIds(revs, seenRevs).map(async (id) => [id, await db.get(id)]));
    fetched.forEach(([id, sheet]) => {
      seenRevs[id] = revs[id];
      if (sheet) setSheets({ ...getSheets(), [id]: sheet });
    });
  }

  async function apply(metadata) {
    roomMetadata = metadata;
    const config = readDbConfig(metadata);
    const signature = JSON.stringify(config);
    if (signature !== dbSignature) {
      dbSignature = signature;
      db = config && createDb({ ...config, roomId: getRoomId() });
      seenRevs = {};
      return reload();
    }
    if (!db) setSheets(readSheets(metadata));
    else await refreshStale();
  }

  // The edit stays on screen even when the database fails; it is kept in `pending` and saved again by retry.
  async function saveToDatabase(id, sheet) {
    try {
      await db.save(id, sheet);
      pending.delete(id);
      const stamp = Date.now();
      seenRevs[id] = stamp;
      await setRoomMetadata({ [revKey(id)]: stamp });
      if (!pending.size) publishState({ ...dbState, error: null });
    } catch (error) {
      pending.set(id, sheet);
      notifyError(error);
      throw error;
    }
  }

  return {
    onMetadata: (metadata) => enqueue(() => apply(metadata)),

    save: (id, sheet) => (db ? saveToDatabase(id, sheet) : setRoomMetadata({ [sheetKey(id)]: sheet })),

    // The sheet row goes first: if the database refuses, nothing else is touched and no orphan sheet is left behind.
    async remove(id) {
      if (db) {
        try {
          await db.remove(id);
        } catch (error) {
          notifyError(error);
          throw error;
        }
      }
      pending.delete(id);
    },

    retry: () => enqueue(async () => {
      for (const [id, sheet] of [...pending]) await saveToDatabase(id, sheet);
      await reload();
    }),
  };
}
