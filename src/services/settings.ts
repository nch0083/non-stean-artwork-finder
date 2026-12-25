export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = window.localStorage.getItem(`nsaf:${key}`);
    return raw == null ? fallback : JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  window.localStorage.setItem(`nsaf:${key}`, JSON.stringify(value));
}

const LARGE_DB_NAME = "nonsteam-artwork-finder";
const LARGE_DB_VERSION = 1;
const LARGE_STORE = "large-settings";

function openLargeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const request = window.indexedDB.open(LARGE_DB_NAME, LARGE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LARGE_STORE)) db.createObjectStore(LARGE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open IndexedDB"));
  });
}

export async function getLargeSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await openLargeDb();
    const value = await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(LARGE_STORE, "readonly");
      const request = tx.objectStore(LARGE_STORE).get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB read failed"));
    });
    db.close();
    if (value !== undefined) return value;
  } catch {
    // Fall back to the old localStorage value below.
  }

  return getSetting<T>(key, fallback);
}

export async function setLargeSetting<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openLargeDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LARGE_STORE, "readwrite");
      tx.objectStore(LARGE_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB write aborted"));
    });
    db.close();
    return;
  } catch {
    // Fallback keeps compatibility on environments where IndexedDB is unavailable.
  }

  await setSetting(key, value);
}
