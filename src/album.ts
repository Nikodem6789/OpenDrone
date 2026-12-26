// Photos and videos, kept in this browser. Falls back to memory when storage is blocked.
export interface Shot { id: number; kind: 'photo' | 'video'; blob: Blob; at: number }

let memory: Shot[] = [];
let dbp: Promise<IDBDatabase | null> | null = null;
function open() {
  return (dbp ??= new Promise((ok) => {
    try {
      const q = indexedDB.open('opendrone', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('shots', { keyPath: 'id' });
      q.onsuccess = () => ok(q.result); q.onerror = () => ok(null);
    } catch { ok(null); }
  }));
}
const wait = <T>(q: IDBRequest<T>) => new Promise<T>((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
let last = 0;

export const album = {
  count: 0,
  async add(kind: Shot['kind'], blob: Blob) {
    last = Math.max(Date.now(), last + 1);
    const s: Shot = { id: last, kind, blob, at: Date.now() };
    this.count++;
    const db = await open();
    try { if (!db) throw 0; await wait(db.transaction('shots', 'readwrite').objectStore('shots').put(s)); } catch { memory.push(s); }
  },
  async list(): Promise<Shot[]> {
    const db = await open();
    let out: Shot[] = [];
    try { if (db) out = await wait(db.transaction('shots').objectStore('shots').getAll()); } catch { /* use memory only */ }
    out = [...out, ...memory].sort((a, b) => b.id - a.id);
    this.count = out.length;
    return out;
  },
  async remove(id: number) {
    memory = memory.filter((s) => s.id !== id);
    const db = await open();
    try { if (db) await wait(db.transaction('shots', 'readwrite').objectStore('shots').delete(id)); } catch { /* nothing stored */ }
    this.count = Math.max(0, this.count - 1);
  },
};
