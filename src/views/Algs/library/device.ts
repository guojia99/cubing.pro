import type { Entry } from "@/services/cubing-pro/algs/library";
import { fingerprint, legacy } from "./entries";

// Entries and import receipts commit together. Never delete or overwrite the
// old localStorage arrays: the catalog's custom-solution picker still uses them.
async function transaction<T>(
  apply: (entries: IDBObjectStore, receipts: IDBObjectStore, done: (value: T) => void) => void,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("cubing-personal-formulas", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("entries", { keyPath: "id" });
      request.result.createObjectStore("imports");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(["entries", "imports"], "readwrite");
      let result: T;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? Error("device conflict"));
      apply(tx.objectStore("entries"), tx.objectStore("imports"), (v) => {
        result = v;
      });
    });
  } finally {
    db.close();
  }
}

export async function deviceEntries() {
  const old: [string, string][] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("algs_custom_")) old.push([k, localStorage.getItem(k) ?? ""]);
    }
  } catch {
    /* IndexedDB may still be available. */
  }
  if (old.length)
    await transaction<void>((store, receipts) => {
      for (const [key, raw] of old) {
        const check = receipts.get(key);
        check.onsuccess = () => {
          if (check.result === raw) return;
          const entry = legacy(key, raw);
          if (entry) {
            store.add(entry);
            receipts.put(raw, key);
          }
        };
      }
    });
  return transaction<Entry[]>((store, _, done) => {
    const all = store.getAll();
    all.onsuccess = () => done(all.result);
  });
}

// Compare with the last preview so another tab's changes cannot be lost.
export function changeDevice(next?: Entry, previous?: Entry) {
  if (!previous && !next) throw Error("entry");
  return transaction<void>((store) => {
    if (!previous) {
      store.add(next);
      return;
    }
    const check = store.get(previous.id);
    check.onsuccess = () => {
      if (!check.result || fingerprint(check.result.data) !== fingerprint(previous.data)) {
        store.transaction.abort();
        return;
      }
      if (next) store.put(next);
      else store.delete(previous.id);
    };
  });
}
export function importDevice(items: Entry[]) {
  return transaction<void>((store) => {
    const rows = store.getAll();
    rows.onsuccess = () => {
      const seen = new Set(rows.result.map((e: Entry) => fingerprint(e.data)));
      const ids = new Set(rows.result.map((e: Entry) => e.id));
      for (const entry of items) {
        const fp = fingerprint(entry.data);
        if (seen.has(fp)) continue;
        const id = ids.has(entry.id) ? crypto.randomUUID() : entry.id;
        store.add({ id, data: entry.data });
        ids.add(id);
        seen.add(fp);
      }
    };
  });
}
