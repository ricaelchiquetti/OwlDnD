import { toPlain } from "./plain.js";

// One list kept in IndexedDB (the imported catalogs are too big for localStorage's ~5 MB).
// Vue reactive proxies cannot be structured-cloned, hence toPlain on save.
export function createIdbList(dbName, storeName, key) {
  const asPromise = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  function open() {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    return asPromise(request);
  }

  async function inStore(mode, action) {
    const db = await open();
    try {
      return await asPromise(action(db.transaction(storeName, mode).objectStore(storeName)));
    } finally {
      db.close();
    }
  }

  return {
    async load() {
      const list = await inStore("readonly", (store) => store.get(key));
      return Array.isArray(list) ? list : [];
    },
    save: (list) => inStore("readwrite", (store) => store.put(toPlain(list), key)),
  };
}
