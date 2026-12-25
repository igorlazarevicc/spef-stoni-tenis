/**
 * Lokalno čuvanje. Glavno skladište je IndexedDB; ako nije dostupan, koristi se localStorage.
 * Pre svakog upisa snimak ide i u localStorage ("dnevnik"), jer je taj upis trenutan:
 * ako se prozor zatvori usred čuvanja, izmena se vraća pri sledećem pokretanju.
 */
import type { PlayerList, Tournament } from '../core/types';

type StoreName = 'tournaments' | 'lists';
const JOURNAL = 'zreb:dnevnik:';
const FALLBACK = 'zreb:rezerva:';

/** localStorage, ili memorija ako ga browser blokira (npr. pregled fajla unutar druge aplikacije). */
const memory = new Map<string, string>();
const local: Storage | null = (() => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
})();
const ls = {
  get: (k: string) => (local ? local.getItem(k) : memory.get(k) ?? null),
  set: (k: string, v: string) => void (local ? local.setItem(k, v) : memory.set(k, v)),
  remove: (k: string) => void (local ? local.removeItem(k) : memory.delete(k)),
  keys: () => (local ? Object.keys(local) : [...memory.keys()]),
};

/** Da li će turniri sigurno ostati sačuvani posle zatvaranja. */
/** Okvir na istom sajtu (npr. strana u Joomli) čuva podatke; okvir tuđeg sajta ne mora. */
function sameSiteFrame(): boolean {
  try {
    return !!window.top!.location.href;
  } catch {
    return false;
  }
}
export const isPersistent = async () => sameSiteFrame() && ((await open()) !== null || local !== null);

export class ConflictError extends Error {}

let opening: Promise<IDBDatabase | null> | undefined;

function open(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open('zreb', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('tournaments', { keyPath: 'id' });
        req.result.createObjectStore('lists', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

const asPromise = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

const readFallback = <T>(store: StoreName): T[] =>
  ls.keys()
    .filter((k) => k.startsWith(FALLBACK + store))
    .map((k) => JSON.parse(ls.get(k)!) as T);

async function all<T>(store: StoreName): Promise<T[]> {
  const db = await open();
  return db ? asPromise(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>) : readFallback<T>(store);
}

async function put(store: StoreName, value: { id: string }): Promise<void> {
  const db = await open();
  if (!db) return ls.set(`${FALLBACK}${store}:${value.id}`, JSON.stringify(value));
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return finished(tx);
}

async function remove(store: StoreName, id: string): Promise<void> {
  const db = await open();
  if (!db) return ls.remove(`${FALLBACK}${store}:${id}`);
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  return finished(tx);
}

export async function getTournament(id: string): Promise<Tournament | undefined> {
  const db = await open();
  if (!db) return readFallback<Tournament>('tournaments').find((t) => t.id === id);
  return asPromise(db.transaction('tournaments').objectStore('tournaments').get(id));
}

/** Čuva turnir samo ako ga u međuvremenu nije izmenio drugi prozor. */
export async function saveTournament(t: Tournament): Promise<void> {
  writeJournal(t);
  const db = await open();
  if (!db) {
    await put('tournaments', t);
  } else {
    const tx = db.transaction('tournaments', 'readwrite');
    const store = tx.objectStore('tournaments');
    const stored: Tournament | undefined = await asPromise(store.get(t.id));
    if (stored && stored.rev >= t.rev) {
      clearJournal(t);
      throw new ConflictError();
    }
    store.put(t);
    await finished(tx);
  }
  clearJournal(t);
}

function writeJournal(t: Tournament) {
  try {
    ls.set(JOURNAL + t.id, JSON.stringify(t));
  } catch {
    // Pun ili nedostupan localStorage ne sme da spreči glavno čuvanje.
  }
}

function clearJournal(t: Tournament) {
  try {
    const raw = ls.get(JOURNAL + t.id);
    if (raw && (JSON.parse(raw) as Tournament).rev <= t.rev) ls.remove(JOURNAL + t.id);
  } catch {
    /* nema dnevnika */
  }
}

/** Dovršava čuvanja koja su prekinuta zatvaranjem prozora. */
export async function recover(): Promise<void> {
  let keys: string[] = [];
  try {
    keys = ls.keys().filter((k) => k.startsWith(JOURNAL));
  } catch {
    return;
  }
  for (const key of keys) {
    try {
      await saveTournament(JSON.parse(ls.get(key)!) as Tournament);
    } catch {
      /* sačuvano stanje je novije */
    }
    ls.remove(key);
  }
}

export const allTournaments = () => all<Tournament>('tournaments');
export const deleteTournament = (id: string) => remove('tournaments', id);
export const allLists = () => all<PlayerList>('lists');
export const saveList = (list: PlayerList) => put('lists', list);
export const deleteList = (id: string) => remove('lists', id);

/** Mala podešavanja (tema, poslednji izbor). */
export function pref<T>(key: string, fallback: T): T {
  try {
    const raw = ls.get(`zreb:${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function setPref(key: string, value: unknown) {
  try {
    ls.set(`zreb:${key}`, JSON.stringify(value));
  } catch {
    /* podešavanje se samo ne pamti */
  }
}
