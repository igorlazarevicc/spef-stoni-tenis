import { describe, expect, it } from 'vitest';
import { nameKey, nextTag, parseNames } from '../src/core/names';
import { standings, roundName } from '../src/core/standings';
import * as T from '../src/core/tournament';
import { matchesText } from '../src/core/text';
import { playRound, start } from './helpers';

const live = (t: ReturnType<typeof start>) => T.currentRound(t)!.matches.filter((m) => !T.isDone(m) && m.table !== null);

describe('stolovi', () => {
  it('jedan meč po stolu, a sledeći odmah zauzima oslobođeni sto', () => {
    let t = T.drawNextRound(start(16, { tables: 3 }));
    while (!T.roundDone(T.currentRound(t)!)) {
      const l = live(t);
      const open = T.currentRound(t)!.matches.filter((m) => !T.isDone(m)).length;
      expect(new Set(l.map((m) => m.table)).size).toBe(l.length);
      expect(l.length).toBe(Math.min(3, open));
      t = T.setResult(t, 0, l[0].id, { winner: l[0].a, how: 'played' });
      for (const m of l.slice(1)) expect(live(t).find((x) => x.id === m.id)?.table).toBe(m.table);
    }
  });
  it('manje stolova vraća mečeve u red; odlaganje pušta sledeći par', () => {
    let t = T.drawNextRound(start(16, { tables: 4 }));
    t = T.changeSettings(t, { tables: 2 });
    expect(live(t).length).toBe(2);
    const first = live(t)[0];
    t = T.postpone(t, first.id);
    expect(live(t).some((m) => m.id === first.id)).toBe(false);
    expect(live(t).length).toBe(2);
  });
  it('meč koji čeka sto ne može da dobije rezultat', () => {
    const t = T.drawNextRound(start(8, { tables: 1 }));
    const w = T.currentRound(t)!.matches.find((m) => m.table === null)!;
    expect(() => T.setResult(t, 0, w.id, { winner: w.a, how: 'played' })).toThrow(T.RuleError);
  });
});

describe('ispravke', () => {
  it('zamena čuva da je svako u tačno jednom paru, i sa slobodnim igračem', () => {
    let t = T.drawNextRound(start(5));
    for (let i = 0; i < 200; i++) {
      const [x, y] = [0, 0].map(() => t.players[Math.floor(Math.random() * 5)].id);
      try { t = T.swapPlayers(t, x, y); } catch (e) { expect(e).toBeInstanceOf(T.RuleError); }
      const seen = T.currentRound(t)!.matches.flatMap((m) => [m.a, m.b]).filter(Boolean);
      expect(new Set(seen).size).toBe(5);
      expect(seen.length).toBe(5);
    }
  });
  it('prvi rezultat zaključava parove', () => {
    let t = T.drawNextRound(start(8));
    t = T.setResult(t, 0, live(t)[0].id, { winner: live(t)[0].a, how: 'played' });
    expect(T.currentRound(t)!.locked).toBe(true);
    expect(() => T.redraw(t)).toThrow(T.RuleError);
    expect(() => T.setLocked(t, false)).toThrow(T.RuleError);
  });
  it('ispravka pobednika menja igrača u narednoj rundi, a blokira se ako je taj meč odigran', () => {
    let t = T.drawNextRound(playRound(T.drawNextRound(start(8))));
    const m = t.rounds[0].matches[0];
    const wrong = m.result!.winner;
    const right = T.loserOf(m)!;
    const fixed = T.setResult(t, 0, m.id, { winner: right, how: 'played' });
    const in2 = fixed.rounds[1].matches.flatMap((x) => [x.a, x.b]);
    expect(in2).toContain(right);
    expect(in2).not.toContain(wrong);
    t = playRound(t);
    expect(() => T.setResult(t, 0, m.id, { winner: right, how: 'played' })).toThrow(/Prvo poništi rezultat/);
    expect(() => T.setResult(t, 0, m.id, { winner: wrong, how: 'played', loserSets: 1 })).not.toThrow();
    t = T.drawNextRound(t);
    expect(() => T.setResult(t, 0, m.id, { winner: right, how: 'played' })).toThrow(/3\. rundu/);
  });
  it('poništavanje vraća parove, a istorija žreba ostaje', () => {
    const a = T.drawNextRound(start(8));
    const b = T.redraw(a);
    const c = T.restore(b, a);
    expect(c.rounds).toEqual(a.rounds);
    expect(c.log.map((l) => l.kind)).toEqual(['draw', 'redraw', 'undo']);
  });
});

describe('kašnjenje i odustajanje', () => {
  it('zakasneli igrač ulazi kod slobodnog, a kasnije runde ostaju parne', () => {
    let t = T.drawNextRound(start(13));
    t = T.setResult(t, 0, live(t)[0].id, { winner: live(t)[0].a, how: 'played' });
    expect(T.lateOptions(t)).toEqual({ redraw: false, joinFree: true, nextRound: false });
    t = T.addLatePlayer(t, T.newPlayer('kasni'), 'joinFree');
    expect(T.currentRound(t)!.matches.length).toBe(8);
    t = playRound(t);
    while (!T.champion(t)) {
      t = T.drawNextRound(t);
      expect(T.currentRound(t)!.matches.some(T.isBye)).toBe(false);
      t = playRound(t);
    }
  });
  it('odustajanje daje meč predajom, a turnir uvek stiže do pobednika', () => {
    for (let k = 0; k < 400; k++) {
      let t = start(3 + (k % 20), { byeRule: k % 2 ? 'first' : 'spread', tables: 1 + (k % 5) });
      let guard = 0;
      while (!T.isFinished(t) && guard++ < 50) {
        const r = T.currentRound(t);
        if (!r || T.roundDone(r)) t = T.drawNextRound(t);
        const act = T.currentRound(t)!.matches.flatMap((m) => (T.loserOf(m) ? [T.winnerOf(m)!] : [m.a, m.b])).filter((x) => x && !T.player(t, x).withdrawn) as string[];
        if (Math.random() < 0.5) t = T.withdraw(t, act[Math.floor(Math.random() * act.length)]);
        t = playRound(t);
      }
      expect(T.isFinished(t)).toBe(true);
    }
  });
});

describe('plasman', () => {
  it('eliminacija: 1, 2, 3–4, 5–8', () => {
    let t = start(8);
    while (!T.champion(t)) t = playRound(T.drawNextRound(t));
    expect(standings(t).rows.map((r) => `${r.from}-${r.to}`)).toEqual(['1-1', '2-2', '3-4', '3-4', '5-8', '5-8', '5-8', '5-8']);
    expect(t.rounds.map((_, i) => roundName(t, i))).toEqual(['Četvrtfinale', 'Polufinale', 'Finale']);
  });
  it('svi igraju: set-razlika važi samo kada su svi setovi uneti', () => {
    let t = T.drawNextRound(start(4, { format: 'open' }));
    const [x, y] = live(t);
    t = T.setResult(t, 0, x.id, { winner: x.a, how: 'played', loserSets: 0 });
    t = T.setResult(t, 0, y.id, { winner: y.a, how: 'played' });
    expect(standings(t).usesSets).toBe(false);
    expect(standings(t).rows.map((r) => r.from)).toEqual([1, 1, 3, 3]);
    t = T.setResult(t, 0, y.id, { winner: y.a, how: 'played', loserSets: 2 });
    expect(standings(t).rows.map((r) => r.id)).toEqual([x.a, y.a, y.b, x.b]);
  });
});

describe('imena', () => {
  it('isti ključ za kvačice, pismo i redosled', () => {
    const k = nameKey('Đorđe Šarić');
    for (const v of ['djordje saric', 'Ђорђе Шарић', 'ŠARIĆ  Đorđe', 'Šarić, Đorđe']) expect(nameKey(v)).toBe(k);
    expect(nameKey('Ana Ilić')).not.toBe(nameKey('Ana Lilić'));
  });
  it('čisti nalepljene liste', () => {
    expect(parseNames('1. Marko Petrović\n2) Ana  Ilić\n\n- Luka\n• Vuk,\n12 Sara Nešić\n---\n')).toEqual(['Marko Petrović', 'Ana Ilić', 'Luka', 'Vuk', 'Sara Nešić']);
    expect(parseNames('1\tMarko\tPetrović\r\n2\tAna\tIlić')).toEqual(['Marko Petrović', 'Ana Ilić']);
    expect(parseNames('Marko, Ana; Luka')).toEqual(['Marko', 'Ana', 'Luka']);
    expect(parseNames('  ')).toEqual([]);
  });
  it('oznaka za imenjaka i padeži', () => {
    expect(nextTag('Marko', [{ name: 'Marko' }, { name: 'marko', tag: '2' }])).toBe('3');
    expect([1, 2, 5, 11, 12, 21, 22].map(matchesText)).toEqual(['1 meč', '2 meča', '5 mečeva', '11 mečeva', '12 mečeva', '21 meč', '22 meča']);
  });
});
