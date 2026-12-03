import { toPlain } from "./plain.js";

// Only map metadata is kept (no images), but it still shares the IndexedDB approach of the bestiary.
const DB_NAME = "owldnd.codex.maps";
const STORE = "maps";
const KEY = "maps";

const asPromise = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function open() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  return asPromise(request);
}

async function inStore(mode, action) {
  const db = await open();
  try {
    return await asPromise(action(db.transaction(STORE, mode).objectStore(STORE)));
  } finally {
    db.close();
  }
}

export async function loadMaps() {
  const list = await inStore("readonly", (store) => store.get(KEY));
  return Array.isArray(list) ? list : [];
}

export const saveMaps = (list) => inStore("readwrite", (store) => store.put(toPlain(list), KEY));
