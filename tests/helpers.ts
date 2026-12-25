import { expect } from 'vitest';
import * as T from '../src/core/tournament';
import type { Tournament } from '../src/core/types';

export const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
export const once = (pairs: [string, string | null][], all: string[]) =>
  expect(pairs.flat().filter(Boolean).sort()).toEqual(all.slice().sort());

export function start(n: number, patch: Partial<Tournament['settings']> = {}): Tournament {
  const t = T.createTournament('T', { ...T.DEFAULT_SETTINGS, ...patch });
  return { ...t, players: ids(n).map((name) => T.newPlayer(name)) };
}
export function playRound(t: Tournament): Tournament {
  for (;;) {
    const m = T.currentRound(t)!.matches.find((x) => !T.isDone(x) && x.table !== null);
    if (!m) return t;
    t = T.setResult(t, t.rounds.length - 1, m.id, { winner: Math.random() < 0.5 ? m.a : m.b!, how: 'played' });
  }
}

