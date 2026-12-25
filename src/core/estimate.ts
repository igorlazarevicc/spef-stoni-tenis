import { byeCount } from './draw';
import { currentRound, isBye, isDone } from './tournament';
import type { Settings, Tournament } from './types';

/** Koliko mečeva ima svaka runda eliminacije za n igrača. */
export function eliminationPlan(n: number, byeRule: Settings['byeRule']) {
  const rounds: { matches: number; byes: number }[] = [];
  while (n > 1) {
    const byes = byeCount(n, byeRule);
    const matches = (n - byes) / 2;
    rounds.push({ matches, byes });
    n = matches + byes;
  }
  return rounds;
}

const slot = (matches: number, tables: number) => Math.ceil(matches / tables);

/** Trajanje u minutima: ceo turnir u eliminaciji, jedna runda u formatu "svi igraju". */
export function estimateMinutes(n: number, s: Settings): number {
  if (n < 2) return 0;
  const plan = s.format === 'open' ? [{ matches: Math.floor(n / 2) }] : eliminationPlan(n, s.byeRule);
  return plan.reduce((sum, r) => sum + slot(r.matches, s.tables), 0) * s.minutes;
}

/** Koliko je ostalo od trenutne runde do kraja. */
export function remainingMinutes(t: Tournament): number {
  const r = currentRound(t);
  if (!r) return estimateMinutes(t.players.length, t.settings);
  const open = r.matches.filter((m) => !isDone(m)).length;
  const now = slot(open, t.settings.tables) * t.settings.minutes;
  if (t.settings.format === 'open') return now;
  return now + estimateMinutes(r.matches.length, t.settings);
}

export const byesInRound = (t: Tournament) => currentRound(t)?.matches.filter(isBye).length ?? 0;
