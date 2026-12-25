/**
 * Pravila turnira. Sve funkcije su čiste: primaju turnir i vraćaju nov,
 * a kada radnja nije dozvoljena bacaju RuleError sa porukom za korisnika.
 */
import { drawElimination, drawOpen, type Pair } from './draw';
import { cleanName, label } from './names';
import { newId, secureRng, type Rng } from './random';
import type { DrawKind, Id, Match, Player, Result, Round, Settings, Tournament } from './types';

export class RuleError extends Error {}

export const DEFAULT_SETTINGS: Settings = {
  format: 'elimination',
  byeRule: 'first',
  tables: 4,
  setsToWin: 3,
  minutes: 20,
};

export function createTournament(name: string, settings: Settings = DEFAULT_SETTINGS): Tournament {
  const now = Date.now();
  return {
    schema: 1, id: newId(), name, createdAt: now, updatedAt: now, rev: 0,
    settings: { ...settings }, players: [], rounds: [], log: [],
  };
}

/* ---------- Čitanje stanja ---------- */

export const currentRound = (t: Tournament): Round | undefined => t.rounds[t.rounds.length - 1];
export const isBye = (m: Match) => m.b === null;
export const isDone = (m: Match) => isBye(m) || !!m.result;
export const roundDone = (r: Round) => r.matches.every(isDone);
export const roundHasResults = (r: Round) => r.matches.some((m) => m.result);
export const player = (t: Tournament, id: Id): Player => t.players.find((p) => p.id === id)!;
export const nameOf = (t: Tournament, id: Id | null) => (id ? label(player(t, id)) : '');
export const winnerOf = (m: Match): Id | null => (isBye(m) ? m.a : m.result?.winner ?? null);
export const loserOf = (m: Match): Id | null =>
  m.result && m.b ? (m.result.winner === m.a ? m.b : m.a) : null;

/** Igrači koji ulaze u sledeću rundu. */
export function qualified(t: Tournament): Id[] {
  const active = t.players.filter((p) => !p.withdrawn).map((p) => p.id);
  const last = currentRound(t);
  if (!last || t.settings.format === 'open') return active;
  const winners = new Set(last.matches.map(winnerOf));
  return active.filter((id) => winners.has(id));
}

export function champion(t: Tournament): Id | null {
  const last = currentRound(t);
  if (t.settings.format !== 'elimination' || !last || !roundDone(last)) return null;
  const left = qualified(t);
  return left.length === 1 ? left[0] : null;
}

export const isFinished = (t: Tournament) => !!t.closed || champion(t) !== null;

export function byesSoFar(rounds: readonly Round[]): Map<Id, number> {
  const count = new Map<Id, number>();
  for (const r of rounds) for (const m of r.matches) if (isBye(m)) count.set(m.a, (count.get(m.a) ?? 0) + 1);
  return count;
}

export function meetings(rounds: readonly Round[]): (a: Id, b: Id) => number {
  const count = new Map<string, number>();
  const key = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const r of rounds)
    for (const m of r.matches) if (m.b) count.set(key(m.a, m.b), (count.get(key(m.a, m.b)) ?? 0) + 1);
  return (a, b) => count.get(key(a, b)) ?? 0;
}

/* ---------- Stolovi ---------- */

/** Slobodnim stolovima dodeljuje mečeve po redu čekanja. Mečevi u toku ostaju gde su. */
export function assignTables(matches: readonly Match[], tables: number): Match[] {
  const live = matches.filter((m) => !isDone(m));
  const busy = new Set<number>();
  const keep = new Set<Id>();
  for (const m of live) {
    if (m.table !== null && m.table <= tables && !busy.has(m.table)) {
      busy.add(m.table);
      keep.add(m.id);
    }
  }
  const free: number[] = [];
  for (let i = 1; i <= tables; i++) if (!busy.has(i)) free.push(i);
  const assigned = new Map<Id, number | null>();
  live
    .filter((m) => !keep.has(m.id))
    .sort((x, y) => x.order - y.order)
    .forEach((m) => assigned.set(m.id, free.shift() ?? null));
  return matches.map((m) => (assigned.has(m.id) ? { ...m, table: assigned.get(m.id)! } : m));
}

/* ---------- Pomoćne izmene ---------- */

function withRound(t: Tournament, index: number, matches: Match[], patch: Partial<Round> = {}): Tournament {
  const isLast = index === t.rounds.length - 1;
  const seated = isLast ? assignTables(matches, t.settings.tables) : matches;
  return {
    ...t,
    rounds: t.rounds.map((r, i) => (i === index ? { ...r, ...patch, matches: seated } : r)),
  };
}

function logged(t: Tournament, kind: DrawKind, round = currentRound(t)): Tournament {
  return {
    ...t,
    log: [
      ...t.log,
      {
        round: round?.number ?? 0,
        at: Date.now(),
        kind,
        pairs: (round?.matches ?? []).map((m) => [nameOf(t, m.a), m.b ? nameOf(t, m.b) : null]),
      },
    ],
  };
}

function requireOpen(t: Tournament) {
  if (isFinished(t)) throw new RuleError('Turnir je završen.');
}

function requireEditable(t: Tournament): Round {
  const r = currentRound(t);
  if (!r) throw new RuleError('Parovi još nisu izvučeni.');
  if (roundHasResults(r)) throw new RuleError('Runda već ima rezultate, pa parovi ne mogu da se menjaju.');
  if (r.locked) throw new RuleError('Parovi su zaključani. Prvo ih otključaj.');
  return r;
}

/* ---------- Žreb ---------- */

function makeRound(t: Tournament, ids: Id[], number: number, before: Round[], rng: Rng): Round {
  if (ids.length < 2) throw new RuleError('Za žreb su potrebna najmanje dva igrača.');
  const byes = byesSoFar(before);
  const pairs: Pair[] =
    t.settings.format === 'open'
      ? drawOpen(ids, meetings(before), byes, rng)
      : drawElimination(ids, t.settings.byeRule, byes, rng);
  const matches = pairs.map(([a, b], order): Match => ({ id: newId(), a, b, order, table: null }));
  return { number, locked: false, matches: assignTables(matches, t.settings.tables) };
}

export function drawNextRound(t: Tournament, rng: Rng = secureRng): Tournament {
  requireOpen(t);
  const last = currentRound(t);
  if (last && !roundDone(last)) throw new RuleError('Prvo unesi sve rezultate ove runde.');
  const round = makeRound(t, qualified(t), t.rounds.length + 1, t.rounds, rng);
  return logged({ ...t, rounds: [...t.rounds, round] }, 'draw');
}

export function redraw(t: Tournament, rng: Rng = secureRng): Tournament {
  requireEditable(t);
  const before = t.rounds.slice(0, -1);
  const round = makeRound(t, qualified({ ...t, rounds: before }), t.rounds.length, before, rng);
  return logged({ ...t, rounds: [...before, round] }, 'redraw');
}

export function setLocked(t: Tournament, locked: boolean): Tournament {
  const r = currentRound(t);
  if (!r) return t;
  if (!locked && roundHasResults(r)) throw new RuleError('Runda ima rezultate, pa ostaje zaključana.');
  return withRound(t, t.rounds.length - 1, r.matches, { locked });
}

/** Dva igrača menjaju mesta; svako i dalje ostaje u tačno jednom paru. */
export function swapPlayers(t: Tournament, x: Id, y: Id): Tournament {
  const r = requireEditable(t);
  const sameMatch = r.matches.some((m) => (m.a === x && m.b === y) || (m.a === y && m.b === x));
  const bothFree = r.matches.filter((m) => isBye(m) && (m.a === x || m.a === y)).length === 2;
  if (x === y || sameMatch) throw new RuleError('Ti igrači su već u istom meču. Izaberi igrača iz drugog meča.');
  if (bothFree) throw new RuleError('Oba igrača su već slobodna.');
  const flip = (id: Id | null) => (id === x ? y : id === y ? x : id);
  const matches = r.matches.map((m) => ({ ...m, a: flip(m.a)!, b: flip(m.b) }));
  return logged(withRound(t, t.rounds.length - 1, matches), 'swap');
}

/** Briše poslednju rundu, zajedno sa njenim rezultatima. */
export function removeLastRound(t: Tournament): Tournament {
  const r = currentRound(t);
  if (!r) return t;
  const marked = logged(t, 'removed', r);
  return { ...marked, closed: false, rounds: t.rounds.slice(0, -1) };
}

/** Briše sve runde, a igrače i podešavanja zadržava. */
export function resetTournament(t: Tournament): Tournament {
  const clean = {
    ...t, closed: false, rounds: [],
    players: t.players.map(({ withdrawn: _, ...p }) => p),
  };
  return logged(clean, 'reset', undefined);
}

/* ---------- Rezultati ---------- */

export function setResult(t: Tournament, roundIndex: number, matchId: Id, result: Result): Tournament {
  const round = t.rounds[roundIndex];
  const match = round.matches.find((m) => m.id === matchId)!;
  if (isBye(match)) throw new RuleError('Slobodan igrač nema meč u ovoj rundi.');
  if (match.table === null && !match.result && result.how === 'played')
    throw new RuleError('Ovaj meč još čeka slobodan sto.');

  let next = t;
  const previous = match.result?.winner;
  const changesWinner = previous !== undefined && previous !== result.winner;
  if (changesWinner && player(t, result.winner).withdrawn)
    throw new RuleError(`${nameOf(t, result.winner)} je van turnira zbog odustajanja, pa pobeda ne može da se upiše.`);
  if (changesWinner && t.settings.format === 'elimination' && roundIndex < t.rounds.length - 1)
    next = replaceAdvanced(t, roundIndex, previous, result.winner);

  const matches = next.rounds[roundIndex].matches.map((m) => (m.id === matchId ? { ...m, result } : m));
  return withRound(next, roundIndex, matches, { locked: true });
}

/** Ispravka pobednika kada je naredna runda već izvučena: pravi pobednik preuzima mesto. */
function replaceAdvanced(t: Tournament, roundIndex: number, wrong: Id, right: Id): Tournament {
  const last = t.rounds.length - 1;
  if (roundIndex !== last - 1)
    throw new RuleError(`Prvo poništi ${last + 1}. rundu, jer se zasniva na ovom rezultatu.`);
  const target = t.rounds[last].matches.find((m) => m.a === wrong || m.b === wrong);
  if (!target) return t;
  if (target.result)
    throw new RuleError(
      `Prvo poništi rezultat meča ${nameOf(t, target.a)} – ${nameOf(t, target.b)} u ${last + 1}. rundi.`,
    );
  const matches = t.rounds[last].matches.map((m) =>
    m.id === target.id ? { ...m, a: m.a === wrong ? right : m.a, b: m.b === wrong ? right : m.b } : m,
  );
  return logged(withRound(t, last, matches), 'correction');
}

export function clearResult(t: Tournament, roundIndex: number, matchId: Id): Tournament {
  if (roundIndex !== t.rounds.length - 1)
    throw new RuleError('Rezultat iz ranije runde može da se ispravi, ali ne i da se obriše.');
  const matches = t.rounds[roundIndex].matches;
  const match = matches.find((m) => m.id === matchId)!;
  if (match.b && (player(t, match.a).withdrawn || player(t, match.b).withdrawn))
    throw new RuleError('Jedan od igrača je odustao, pa rezultat ostaje.');
  const taken = matches.some((m) => !isDone(m) && m.table === match.table);
  const first = Math.min(...matches.map((m) => m.order)) - 1;
  return withRound(
    { ...t, closed: false },
    roundIndex,
    matches.map((m) => {
      if (m.id !== matchId) return m;
      const { result: _, ...rest } = m;
      return taken ? { ...rest, table: null, order: first } : rest;
    }),
  );
}

/** Igrač nije stigao na meč: meč ide na kraj reda, a sto dobija sledeći par. */
export function postpone(t: Tournament, matchId: Id): Tournament {
  const r = currentRound(t)!;
  const match = r.matches.find((m) => m.id === matchId)!;
  const waiting = r.matches.filter((m) => !isDone(m) && m.table === null).sort((x, y) => x.order - y.order);
  if (match.table === null) return t;
  if (!waiting.length) throw new RuleError('Nijedan drugi meč ne čeka sto.');
  const end = Math.max(...r.matches.map((m) => m.order)) + 1;
  return withRound(
    t,
    t.rounds.length - 1,
    r.matches.map((m) =>
      m.id === matchId ? { ...m, table: null, order: end } : m.id === waiting[0].id ? { ...m, table: match.table } : m,
    ),
  );
}

export function closeTournament(t: Tournament, closed: boolean): Tournament {
  const r = currentRound(t);
  if (closed && (!r || !roundDone(r))) throw new RuleError('Prvo unesi sve rezultate ove runde.');
  return { ...t, closed };
}

/* ---------- Igrači ---------- */

export const newPlayer = (name: string, tag?: string): Player => ({
  id: newId(), name: cleanName(name), ...(tag ? { tag } : {}),
});

export function editPlayer(t: Tournament, id: Id, name: string, tag?: string): Tournament {
  const clean = cleanName(name);
  if (!clean) throw new RuleError('Ime ne može da bude prazno.');
  return {
    ...t,
    players: t.players.map((p) =>
      p.id === id ? { id, name: clean, ...(tag?.trim() ? { tag: tag.trim() } : {}), ...(p.withdrawn ? { withdrawn: true } : {}) } : p,
    ),
  };
}

export function removePlayer(t: Tournament, id: Id): Tournament {
  if (t.rounds.length) throw new RuleError('Žreb je već obavljen. Umesto brisanja označi da je igrač odustao.');
  return { ...t, players: t.players.filter((p) => p.id !== id) };
}

export interface LateOptions {
  /** Nov žreb trenutne runde, sa novim igračem. */
  redraw: boolean;
  /** Meč sa nekim ko je trenutno slobodan. */
  joinFree: boolean;
  /** Ulazak tek od sledeće runde. */
  nextRound: boolean;
}

/** Kako igrač koji kasni može da uđe u turnir koji je počeo. */
export function lateOptions(t: Tournament): LateOptions {
  const r = currentRound(t);
  if (!r || isFinished(t)) return { redraw: false, joinFree: false, nextRound: false };
  const open = t.settings.format === 'open';
  const canEnter = open || t.rounds.length === 1;
  return {
    redraw: canEnter && !roundHasResults(r),
    joinFree: canEnter && r.matches.some((m) => isBye(m) && !player(t, m.a).withdrawn),
    nextRound: open,
  };
}

export function addLatePlayer(
  t: Tournament, p: Player, how: keyof LateOptions, rng: Rng = secureRng,
): Tournament {
  if (!lateOptions(t)[how]) throw new RuleError('Igrač više ne može da uđe u ovaj turnir.');
  const joined = { ...t, players: [...t.players, p] };
  if (how === 'nextRound') return joined;
  const last = t.rounds.length - 1;
  if (how === 'redraw') return redraw(withRound(joined, last, t.rounds[last].matches, { locked: false }), rng);
  const matches = t.rounds[last].matches;
  const free = matches.filter((m) => isBye(m) && !player(t, m.a).withdrawn);
  const chosen = free[rng(free.length)].id;
  return logged(
    withRound(joined, last, matches.map((m) => (m.id === chosen ? { ...m, b: p.id } : m))),
    'late',
  );
}

/** Igrač odustaje: nezavršen meč dobija protivnik, a u naredne runde više ne ulazi. */
export function withdraw(t: Tournament, id: Id): Tournament {
  requireOpen(t);
  const marked = { ...t, players: t.players.map((p) => (p.id === id ? { ...p, withdrawn: true } : p)) };
  const last = t.rounds.length - 1;
  const match = currentRound(t)?.matches.find((m) => m.a === id || m.b === id);
  if (!match || isDone(match)) return marked;
  return setResult(marked, last, match.id, { winner: match.a === id ? match.b! : match.a, how: 'walkover' });
}

/** Igrač odustaje pre prvog rezultata, a runda se ponovo izvlači bez njega. */
export function withdrawAndRedraw(t: Tournament, id: Id, rng: Rng = secureRng): Tournament {
  requireOpen(t);
  const r = currentRound(t);
  if (!r || roundHasResults(r)) throw new RuleError('Runda već ima rezultate.');
  const marked = { ...t, players: t.players.map((p) => (p.id === id ? { ...p, withdrawn: true } : p)) };
  return redraw(withRound(marked, t.rounds.length - 1, r.matches, { locked: false }), rng);
}

/** U formatu "svi igraju" igrač može da se vrati od sledeće runde. */
export function rejoin(t: Tournament, id: Id): Tournament {
  if (t.settings.format !== 'open') throw new RuleError('U eliminaciji igrač ne može da se vrati.');
  return { ...t, players: t.players.map((p) => (p.id === id ? { ...p, withdrawn: undefined } : p)) };
}

/* ---------- Podešavanja i vraćanje unazad ---------- */

export function changeSettings(t: Tournament, patch: Partial<Settings>): Tournament {
  if (t.rounds.length && ((patch.format && patch.format !== t.settings.format) || (patch.byeRule && patch.byeRule !== t.settings.byeRule)))
    throw new RuleError('Format ne može da se menja kada je turnir počeo.');
  const hasSets = t.rounds.some((r) => r.matches.some((m) => m.result?.loserSets !== undefined));
  if (hasSets && patch.setsToWin && patch.setsToWin !== t.settings.setsToWin)
    throw new RuleError('Setovi su već uneti, pa broj setova ne može da se menja.');
  const next = { ...t, settings: { ...t.settings, ...patch } };
  const r = currentRound(next);
  return r ? withRound(next, next.rounds.length - 1, r.matches) : next;
}

/** Vraća raniji snimak, ali istorija žreba ostaje potpuna. */
export function restore(now: Tournament, earlier: Tournament): Tournament {
  const shape = (t: Tournament) => JSON.stringify(t.rounds.map((r) => r.matches.map((m) => [m.a, m.b])));
  const back = { ...earlier, rev: now.rev, log: now.log };
  return shape(now) === shape(earlier) ? back : logged(back, 'undo');
}
