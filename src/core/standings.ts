import { byesSoFar, champion, currentRound, isBye, isFinished, loserOf, roundDone } from './tournament';
import type { Id, Tournament } from './types';

export interface Row {
  id: Id;
  /** Mesto; `to` je veće od `from` kada više igrača deli plasman. */
  from: number;
  to: number;
  wins: number;
  losses: number;
  byes: number;
  points: number;
  setDiff: number;
  /** Igrač je još u konkurenciji (samo eliminacija). */
  alive: boolean;
}

export function standings(t: Tournament): { rows: Row[]; usesSets: boolean } {
  const byes = byesSoFar(t.rounds);
  const rows = new Map<Id, Row>(
    t.players.map((p) => [
      p.id,
      { id: p.id, from: 0, to: 0, wins: 0, losses: 0, byes: byes.get(p.id) ?? 0, points: 0, setDiff: 0, alive: false },
    ]),
  );
  let played = 0;
  let withSets = 0;
  const lastSeen = new Map<Id, number>();
  t.rounds.forEach((r, i) => {
    for (const m of r.matches) {
      lastSeen.set(m.a, i);
      if (m.b) lastSeen.set(m.b, i);
      if (!m.result) continue;
      const winner = rows.get(m.result.winner)!;
      const loser = rows.get(loserOf(m)!)!;
      winner.wins++;
      loser.losses++;
      if (m.result.how !== 'played') continue;
      played++;
      if (m.result.loserSets === undefined) continue;
      withSets++;
      const diff = t.settings.setsToWin - m.result.loserSets;
      winner.setDiff += diff;
      loser.setDiff -= diff;
    }
  });
  for (const row of rows.values()) row.points = row.wins + row.byes;
  // Set-razlika odlučuje samo ako su setovi uneti za sve mečeve; inače ne bi bila poštena.
  const usesSets = played > 0 && played === withSets;

  const rank =
    t.settings.format === 'open' ? openRank(t, usesSets) : eliminationRank(t, rows, lastSeen);
  const sorted = [...rows.values()].sort((x, y) => compare(rank(x), rank(y)));
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && compare(rank(sorted[i]), rank(sorted[j + 1])) === 0) j++;
    for (let k = i; k <= j; k++) Object.assign(sorted[k], { from: i + 1, to: j + 1 });
    i = j + 1;
  }
  return { rows: sorted, usesSets };
}

const compare = (x: number[], y: number[]) => {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
  return 0;
};

const openRank = (_t: Tournament, usesSets: boolean) => (r: Row) => [r.points, usesSets ? r.setDiff : 0];

/** Što je kasnije ispao, to je bolji plasman; ispali u istoj rundi dele mesto. */
function eliminationRank(t: Tournament, rows: Map<Id, Row>, lastSeen: Map<Id, number>) {
  const last = currentRound(t);
  const winner = champion(t);
  const gone = new Set(t.players.filter((p) => p.withdrawn).map((p) => p.id));
  for (const row of rows.values()) row.alive = !isFinished(t) && row.losses === 0 && !gone.has(row.id) && (!last || lastSeen.has(row.id));
  return (r: Row) => {
    if (r.id === winner) return [Infinity];
    if (r.alive) return [t.rounds.length + 1];
    return [lastSeen.get(r.id) ?? -1];
  };
}

/** Naziv runde eliminacije prema broju mečeva i slobodnih. */
export function roundName(t: Tournament, index: number): string {
  const r = t.rounds[index];
  if (t.settings.format === 'elimination') {
    const slots = r.matches.length;
    const free = r.matches.filter(isBye).length;
    if (slots === 1 && !free) return 'Finale';
    if (slots === 2 && t.players.length > 2) return 'Polufinale';
    if (slots === 4 && t.players.length > 4 && (index > 0 || !free)) return 'Četvrtfinale';
  }
  return `${r.number}. runda`;
}

export const allRoundsDone = (t: Tournament) => t.rounds.every(roundDone);
