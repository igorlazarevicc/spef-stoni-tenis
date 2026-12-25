import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { importBackup, makeBackup } from '../src/data/backup';
import * as db from '../src/data/db';
import { matchesCsv, standingsCsv } from '../src/export/csv';
import * as T from '../src/core/tournament';
import { playRound, start } from './helpers';

// Mora pre uvoza modula, jer db.ts proverava localStorage pri učitavanju.
vi.hoisted(() => {
  const m = new Map<string, string>();
  (globalThis as any).localStorage = new Proxy({}, {
    get: (_, k) => k === 'getItem' ? (x: string) => m.get(x) ?? null : k === 'setItem' ? (x: string, v: string) => void m.set(x, v) : k === 'removeItem' ? (x: string) => void m.delete(x) : undefined,
    ownKeys: () => [...m.keys()],
    getOwnPropertyDescriptor: (_, k) => ({ enumerable: true, configurable: true, value: m.get(k as string) }),
  });
});

describe('čuvanje', () => {
  it('čuva i odbija zastarelu izmenu iz drugog prozora', async () => {
    const t = { ...start(4), rev: 1 };
    await db.saveTournament(t);
    await db.saveTournament({ ...t, rev: 2, name: 'novo' });
    await expect(db.saveTournament({ ...t, rev: 2, name: 'staro' })).rejects.toBeInstanceOf(db.ConflictError);
    expect((await db.getTournament(t.id))!.name).toBe('novo');
  });
  it('vraća izmenu prekinutu zatvaranjem prozora', async () => {
    const t = { ...start(4), rev: 1 };
    await db.saveTournament(t);
    localStorage.setItem('zreb:dnevnik:' + t.id, JSON.stringify({ ...t, rev: 2, name: 'iz dnevnika' }));
    await db.recover();
    expect((await db.getTournament(t.id))!.name).toBe('iz dnevnika');
    expect(localStorage.getItem('zreb:dnevnik:' + t.id)).toBe(null);
  });
  it('rezervna kopija: preskače isto, kopira izmenjeno, odbija oštećeno', async () => {
    const t = { ...playRound(T.drawNextRound(start(5))), rev: 3 };
    const list = { id: 'l1', name: 'Klub', updatedAt: 1, players: [{ name: 'Ana' }] };
    const file = makeBackup([t], [list]);
    expect(await importBackup(file)).toEqual({ added: 1, copies: 0, skipped: 0, lists: 1 });
    expect(await importBackup(file)).toEqual({ added: 0, copies: 0, skipped: 1, lists: 0 });
    await db.saveTournament({ ...t, rev: 4 });
    expect((await importBackup(file)).copies).toBe(1);
    await expect(importBackup('{}')).rejects.toThrow();
    const broken = JSON.parse(file); broken.tournaments[0].rounds[0].matches[0].a = 'nema';
    await expect(importBackup(JSON.stringify(broken))).rejects.toThrow(/oštećen/);
  });
});

it('CSV: naša slova, razdvajanje i zaštita od formula', () => {
  let t = start(3);
  t = { ...t, players: [T.newPlayer('Šarić; Đorđe'), T.newPlayer('=1+1'), T.newPlayer('Čeda "Ž"')] };
  t = playRound(T.drawNextRound(t));
  const csv = matchesCsv(t);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain('"Šarić; Đorđe"');
  expect(csv).toContain("'=1+1");
  expect(csv).toContain('"Čeda ""Ž"""');
  expect(standingsCsv(t).trim().split('\r\n').length).toBe(4);
});
