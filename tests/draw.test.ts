import { describe, expect, it } from 'vitest';
import { byeCount, drawElimination, drawOpen } from '../src/core/draw';
import { eliminationPlan, estimateMinutes } from '../src/core/estimate';
import { maxMatching } from '../src/core/matching';
import { shuffle } from '../src/core/random';
import * as T from '../src/core/tournament';
import { ids, once, playRound, start } from './helpers';

describe('raspodela u eliminaciji', () => {
  it('od 2 do 130 igrača: svako tačno jednom, slobodni samo u prvoj rundi, n-1 mečeva', () => {
    for (let n = 2; n <= 130; n++) {
      let t = start(n);
      let matches = 0;
      while (!T.champion(t)) {
        const expected = T.qualified(t);
        t = T.drawNextRound(t);
        const r = T.currentRound(t)!;
        once(r.matches.map((m) => [m.a, m.b]), expected);
        if (r.number > 1) expect(r.matches.some(T.isBye)).toBe(false);
        matches += r.matches.filter((m) => m.b).length;
        t = playRound(t);
        expect(T.roundDone(T.currentRound(t)!)).toBe(true);
      }
      expect(matches).toBe(n - 1);
      expect(t.rounds.length).toBe(Math.ceil(Math.log2(n)));
    }
  });

  it('pravilo "najviše jedan": isti broj rundi, niko dvaput slobodan dok ima drugih', () => {
    for (let n = 2; n <= 100; n++) {
      let t = start(n, { byeRule: 'spread' });
      while (!T.champion(t)) {
        const before = T.byesSoFar(t.rounds);
        const pool = T.qualified(t);
        t = T.drawNextRound(t);
        const free = T.currentRound(t)!.matches.filter(T.isBye);
        expect(free.length).toBe(pool.length % 2);
        if (free.length) {
          const min = Math.min(...pool.map((id) => before.get(id) ?? 0));
          expect(before.get(free[0].a) ?? 0).toBe(min);
        }
        t = playRound(t);
      }
      expect(t.rounds.length).toBe(Math.ceil(Math.log2(n)));
    }
  });

  it('broj slobodnih', () => {
    expect([2, 3, 4, 5, 12, 13, 16, 17].map((n) => byeCount(n, 'first'))).toEqual([0, 1, 0, 3, 4, 3, 0, 15]);
    expect(eliminationPlan(12, 'spread').map((r) => r.byes)).toEqual([0, 0, 1, 0]);
  });

  it('procena: 16 igrača, 4 stola, 20 min = 100 min', () => {
    expect(estimateMinutes(16, { ...T.DEFAULT_SETTINGS, tables: 4, minutes: 20 })).toBe(100);
  });
});

describe('nasumičnost', () => {
  const N = 60000;
  it('svaki par je jednako verovatan (6 igrača, 15 parova)', () => {
    const count = new Map<string, number>();
    for (let i = 0; i < N; i++)
      for (const p of drawElimination(ids(6).slice(0, 6), 'spread', new Map())) {
        const k = [...p].sort().join();
        count.set(k, (count.get(k) ?? 0) + 1);
      }
    expect(count.size).toBe(15);
    const e = N / 5;
    for (const c of count.values()) expect(Math.abs(c - e) / e).toBeLessThan(0.05);
  });
  it('slobodan prolaz je jednako verovatan za sve (13 igrača, 3 slobodna)', () => {
    const count = new Map<string, number>();
    for (let i = 0; i < N; i++)
      for (const [a, b] of drawElimination(ids(13), 'first', new Map())) if (!b) count.set(a, (count.get(a) ?? 0) + 1);
    const e = (N * 3) / 13;
    expect(count.size).toBe(13);
    for (const c of count.values()) expect(Math.abs(c - e) / e).toBeLessThan(0.05);
  });
  it('svih 24 redosleda od 4 elementa su jednako verovatna', () => {
    const count = new Map<string, number>();
    for (let i = 0; i < N; i++) { const k = shuffle([1, 2, 3, 4]).join(''); count.set(k, (count.get(k) ?? 0) + 1); }
    expect(count.size).toBe(24);
    for (const c of count.values()) expect(Math.abs(c - N / 24) / (N / 24)).toBeLessThan(0.1);
  });
});

/** Gruba provera: najveći broj parova pretragom svih mogućnosti. */
function brute(n: number, edge: boolean[][], used = 0): number {
  let i = 0;
  while (i < n && used & (1 << i)) i++;
  if (i >= n) return 0;
  let best = brute(n, edge, used | (1 << i));
  for (let j = i + 1; j < n; j++) if (!(used & (1 << j)) && edge[i][j]) best = Math.max(best, 1 + brute(n, edge, used | (1 << i) | (1 << j)));
  return best;
}

describe('svi igraju', () => {
  it('najveće uparivanje se poklapa sa pretragom svih mogućnosti', () => {
    for (let k = 0; k < 1500; k++) {
      const n = 2 + Math.floor(Math.random() * 8);
      const p = Math.random();
      const e = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) e[i][j] = e[j][i] = Math.random() < p;
      const m = maxMatching(n, e.map((row) => row.flatMap((x, j) => (x ? [j] : []))));
      m.forEach((j, i) => { if (j !== -1) { expect(m[j]).toBe(i); expect(e[i][j]).toBe(true); } });
      expect(m.filter((j) => j !== -1).length / 2).toBe(brute(n, e));
    }
  });

  it('bez ponavljanja u prvoj polovini kola, BYE se deli ravnomerno', () => {
    for (let n = 2; n <= 41; n++) {
      let t = start(n, { format: 'open' });
      for (let r = 0; r < Math.max(1, Math.floor(n / 2)); r++) {
        const met = T.meetings(t.rounds);
        t = playRound(T.drawNextRound(t));
        const ms = T.currentRound(t)!.matches;
        once(ms.map((m) => [m.a, m.b]), t.players.map((p) => p.id));
        for (const m of ms) if (m.b) expect(met(m.a, m.b)).toBe(0);
        if (n % 2) {
          const b = t.players.map((p) => T.byesSoFar(t.rounds).get(p.id) ?? 0);
          expect(Math.max(...b) - Math.min(...b)).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('kada se svi sretnu, ponavljanje je dozvoljeno i raspodela i dalje važi', () => {
    let t = start(4, { format: 'open' });
    for (let i = 0; i < 12; i++) {
      t = playRound(T.drawNextRound(t));
      if (i === 2) {
        const met = T.meetings(t.rounds);
        const p = t.players.map((x) => x.id);
        for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) expect(met(p[a], p[b])).toBe(1);
      }
    }
    expect(t.rounds.length).toBe(12);
  });

  it('200 igrača se izvlači brzo i kada je teško izbeći ponavljanje', () => {
    const all = ids(200);
    const half = new Set(all.slice(0, 100));
    const began = performance.now();
    const pairs = drawOpen(all, (a, b) => (half.has(a) === half.has(b) ? 1 : 0), new Map());
    expect(performance.now() - began).toBeLessThan(1500);
    for (const [a, b] of pairs) expect(half.has(a)).not.toBe(half.has(b!));
  });
});
