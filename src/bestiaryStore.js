import { toPlain } from "./plain.js";

// The imported bestiary is big (thousands of monsters), so it lives in IndexedDB instead of localStorage's ~5 MB.
const DB_NAME = "owldnd.codex";
const STORE = "bestiary";
const KEY = "monsters";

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

export async function loadMonsters() {
  const list = await inStore("readonly", (store) => store.get(KEY));
  return Array.isArray(list) ? list : [];
}

// Vue reactive proxies cannot be structured-cloned by IndexedDB.
export const saveMonsters = (list) => inStore("readwrite", (store) => store.put(toPlain(list), KEY));
