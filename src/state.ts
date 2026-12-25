/** Stanje aplikacije: otvoren turnir, čuvanje, poništavanje i obaveštenja. */
import { signal } from '@preact/signals';
import { createTournament, DEFAULT_SETTINGS, restore, RuleError } from './core/tournament';
import { dateText } from './core/text';
import type { PlayerList, Settings, Tournament } from './core/types';
import * as db from './data/db';

export const ready = signal(false);
export const tournaments = signal<Tournament[]>([]);
export const lists = signal<PlayerList[]>([]);
export const current = signal<Tournament | null>(null);
export const saveFailed = signal(false);
/** Aplikacija je otvorena u pregledu koji ne čuva podatke. */
export const temporary = signal(false);

export interface Notice {
  key: number;
  text: string;
  error?: boolean;
  undo?: boolean;
  /** Meč kome iz obaveštenja mogu odmah da se dodaju setovi. */
  setsFor?: { round: number; matchId: string };
}
export const notice = signal<Notice | null>(null);
/** Vreme poslednjeg žreba u ovom prozoru; pokreće animaciju. */
export const drawFx = signal(-Infinity);
export const playDraw = () => (drawFx.value = performance.now());

let noticeTimer: ReturnType<typeof setTimeout> | undefined;
export function notify(n: Omit<Notice, 'key'>) {
  clearTimeout(noticeTimer);
  notice.value = { ...n, key: Date.now() + Math.random() };
  noticeTimer = setTimeout(() => (notice.value = null), n.setsFor ? 12_000 : 7_000);
}
export const dismissNotice = () => (notice.value = null);

/* ---------- Čuvanje ---------- */

let queue: Promise<void> = Promise.resolve();

function save(t: Tournament) {
  queue = queue.then(async () => {
    try {
      await db.saveTournament(t);
      saveFailed.value = false;
    } catch (e) {
      if (!(e instanceof db.ConflictError)) {
        saveFailed.value = true;
        return;
      }
      if (await refresh(t.id, true))
        notify({ text: 'Turnir je izmenjen u drugom prozoru. Prikazano je novije stanje, pa proveri poslednju izmenu.', error: true });
    }
  });
}

/** Učitava novije stanje ako ga je sačuvao drugi prozor. */
export async function refresh(id: string, force = false): Promise<boolean> {
  const stored = await db.getTournament(id);
  if (!stored || current.value?.id !== id) return false;
  if (!force && stored.rev <= current.value.rev) return false;
  history = [];
  commit(stored);
  return true;
}

function commit(t: Tournament) {
  current.value = t;
  tournaments.value = [t, ...tournaments.value.filter((x) => x.id !== t.id)].sort((a, b) => b.updatedAt - a.updatedAt);
}

/* ---------- Izmene i poništavanje ---------- */

let history: Tournament[] = [];

/** Primeni pravilo na otvoreni turnir. Vraća false i prikazuje razlog ako radnja nije dozvoljena. */
export function change(
  fn: (t: Tournament) => Tournament,
  /** silent: ne pamti se kao posebna radnja. keepNotice: obaveštenje ostaje na ekranu. */
  options: { silent?: boolean; keepNotice?: boolean } = {},
): boolean {
  const before = current.value;
  if (!before) return false;
  try {
    const next = fn(before);
    if (next === before) return true;
    if (!options.silent) history = [...history.slice(-49), before];
    const saved = { ...next, rev: before.rev + 1, updatedAt: Date.now() };
    commit(saved);
    save(saved);
    // Staro obaveštenje bi nudilo poništavanje pogrešne radnje.
    if (!options.keepNotice) dismissNotice();
    return true;
  } catch (e) {
    if (!(e instanceof RuleError)) throw e;
    notify({ text: e.message, error: true });
    return false;
  }
}

export const canUndo = () => history.length > 0;

export function undo() {
  const earlier = history[history.length - 1];
  if (!earlier) return notify({ text: 'Nema radnje koja može da se poništi.' });
  history = history.slice(0, -1);
  change((now) => restore(now, earlier), { silent: true });
  notify({ text: 'Poslednja radnja je poništena.' });
}

/* ---------- Turniri i liste ---------- */

export async function load() {
  temporary.value = !(await db.isPersistent());
  await db.recover();
  const [ts, ls] = await Promise.all([db.allTournaments(), db.allLists()]);
  tournaments.value = ts.sort((a, b) => b.updatedAt - a.updatedAt);
  lists.value = ls.sort((a, b) => b.updatedAt - a.updatedAt);
  ready.value = true;
}

export function openTournament(id: string): boolean {
  if (current.value?.id === id) return true;
  const found = tournaments.value.find((t) => t.id === id);
  if (!found) return false;
  history = [];
  dismissNotice();
  current.value = found;
  return true;
}

/** Nov turnir se upisuje tek kada dobije prvu izmenu, da ne ostaju prazni. */
export function newTournament(from?: Tournament): Tournament {
  const settings = from?.settings ?? { ...DEFAULT_SETTINGS, ...db.pref<Partial<Settings>>('podesavanja', {}) };
  const t = createTournament(`Turnir ${dateText(Date.now())}`, settings);
  history = [];
  dismissNotice();
  current.value = t;
  if (from) {
    change((x) => ({ ...x, players: from.players.map(({ withdrawn: _, ...p }) => p) }), { silent: true });
  }
  return t;
}

export async function removeTournament(id: string) {
  await queue;
  await db.deleteTournament(id);
  tournaments.value = tournaments.value.filter((t) => t.id !== id);
  if (current.value?.id === id) current.value = null;
}

export async function storeList(list: PlayerList) {
  lists.value = [list, ...lists.value.filter((l) => l.id !== list.id)];
  await db.saveList(list);
}

export async function dropList(id: string) {
  lists.value = lists.value.filter((l) => l.id !== id);
  await db.deleteList(id);
}

/* ---------- Tema ---------- */

export type Theme = 'auto' | 'light' | 'dark';
export const theme = signal<Theme>(db.pref<Theme>('tema', 'auto'));
export function setTheme(t: Theme) {
  theme.value = t;
  db.setPref('tema', t);
  applyTheme();
}
export function applyTheme() {
  if (theme.value === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme.value;
}
