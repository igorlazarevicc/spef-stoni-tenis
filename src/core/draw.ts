import { maxMatching } from './matching';
import { secureRng, shuffle, type Rng } from './random';
import type { ByeRule, Id } from './types';

export type Pair = [Id, Id | null];

/**
 * Koliko igrača je slobodno u rundi eliminacije.
 * "first" dopunjava do stepena dvojke, pa u kasnijim rundama nema slobodnih.
 */
export function byeCount(n: number, rule: ByeRule): number {
  if (n < 2) return 0;
  if (rule === 'spread') return n % 2;
  let size = 1;
  while (size < n) size *= 2;
  return size - n;
}

/** Žreb za eliminaciju. Slobodni su oni koji su do sada najmanje puta bili slobodni. */
export function drawElimination(
  ids: readonly Id[],
  rule: ByeRule,
  byesSoFar: ReadonlyMap<Id, number>,
  rng: Rng = secureRng,
): Pair[] {
  const order = shuffle(ids, rng);
  const byes = order
    .slice()
    .sort((x, y) => (byesSoFar.get(x) ?? 0) - (byesSoFar.get(y) ?? 0))
    .slice(0, byeCount(ids.length, rule));
  const free = new Set(byes);
  return [...inPairs(order.filter((id) => !free.has(id))), ...byes.map((id): Pair => [id, null])];
}

/**
 * Žreb za format "svi igraju": parovi se ponavljaju samo ako drugačije nije moguće,
 * a kod neparnog broja slobodan je neko ko je do sada najmanje puta bio slobodan.
 */
export function drawOpen(
  ids: readonly Id[],
  timesPlayed: (a: Id, b: Id) => number,
  byesSoFar: ReadonlyMap<Id, number>,
  rng: Rng = secureRng,
): Pair[] {
  if (ids.length % 2 === 0) return pairAvoidingRepeats(ids, timesPlayed, rng).pairs;

  const fewest = Math.min(...ids.map((id) => byesSoFar.get(id) ?? 0));
  const candidates = shuffle(ids.filter((id) => (byesSoFar.get(id) ?? 0) === fewest), rng);
  let best: { pairs: Pair[]; repeats: number } | undefined;
  for (const free of candidates) {
    const attempt = pairAvoidingRepeats(ids.filter((id) => id !== free), timesPlayed, rng);
    if (!best || attempt.repeats < best.repeats) {
      best = { pairs: [...attempt.pairs, [free, null]], repeats: attempt.repeats };
    }
    if (best.repeats === 0) break;
  }
  return best!.pairs;
}

function pairAvoidingRepeats(ids: readonly Id[], timesPlayed: (a: Id, b: Id) => number, rng: Rng) {
  const repeatsIn = (pairs: Pair[]) => pairs.filter(([a, b]) => timesPlayed(a, b!) > 0).length;

  // Potpuno nasumični pokušaji: svaki ispravan raspored ostaje jednako verovatan.
  for (let i = 0; i < 300; i++) {
    const pairs = inPairs(shuffle(ids, rng));
    if (repeatsIn(pairs) === 0) return { pairs, repeats: 0 };
  }

  // Tačan postupak: najviše mogućih parova koji se još nisu sreli, ostatak se ponavlja.
  const order = shuffle(ids, rng);
  const adj = order.map((a, i) =>
    shuffle(order.map((_, j) => j).filter((j) => j !== i && timesPlayed(a, order[j]) === 0), rng),
  );
  const partner = maxMatching(order.length, adj);
  const pairs: Pair[] = [];
  const left: Id[] = [];
  partner.forEach((j, i) => {
    if (j === -1) left.push(order[i]);
    else if (i < j) pairs.push([order[i], order[j]]);
  });
  // Među preostalima biramo raspored sa najmanje ponovljenih susreta.
  let bestRest = inPairs(left);
  const cost = (ps: Pair[]) => ps.reduce((sum, [a, b]) => sum + timesPlayed(a, b!) ** 2, 0);
  for (let i = 0; i < 100 && left.length > 2; i++) {
    const rest = inPairs(shuffle(left, rng));
    if (cost(rest) < cost(bestRest)) bestRest = rest;
  }
  return { pairs: shuffle([...pairs, ...bestRest], rng), repeats: bestRest.length };
}

function inPairs(order: readonly Id[]): Pair[] {
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  return pairs;
}
