/** Where the player's own "Khyber sta shwal" recording is kept on this device. */
export interface StoredVoice { name: string; data: ArrayBuffer }
export interface VoiceStore {
  get(): Promise<StoredVoice | null>;
  /** resolves true when the recording was kept permanently, false when only for this visit */
  put(v: StoredVoice): Promise<boolean>;
  remove(): Promise<void>;
}

const DB = 'takht-e-khyber-audio';
const STORE = 'assets';
const KEY = 'victory-voice';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const tx = db.transaction(STORE, mode);
    const r = f(tx.objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}

/** Keeps the recording in IndexedDB (survives reloads). Falls back to this session only when unavailable. */
export function browserVoiceStore(): VoiceStore {
  let mem: StoredVoice | null = null;
  const usable = typeof indexedDB !== 'undefined';
  return {
    async get() {
      if (!usable) return mem;
      try { return ((await run('readonly', (s) => s.get(KEY))) as StoredVoice | undefined) ?? null; } catch { return mem; }
    },
    async put(v) {
      mem = v;
      if (!usable) return false;
      try { await run('readwrite', (s) => s.put(v, KEY)); return true; } catch { return false; } // false: kept for this visit only
    },
    async remove() {
      mem = null;
      if (usable) { try { await run('readwrite', (s) => s.delete(KEY)); } catch { /* ignore */ } }
    },
  };
}

export function memoryVoiceStore(): VoiceStore {
  let v: StoredVoice | null = null;
  return { get: async () => v, put: async (x) => { v = x; return true; }, remove: async () => { v = null; } };
}
