import { newId } from '../core/random';
import type { PlayerList, Tournament } from '../core/types';
import * as db from './db';

interface Backup {
  app: 'zreb';
  version: 1;
  savedAt: string;
  tournaments: Tournament[];
  lists: PlayerList[];
}

export const makeBackup = (tournaments: Tournament[], lists: PlayerList[]): string =>
  JSON.stringify({ app: 'zreb', version: 1, savedAt: new Date().toISOString(), tournaments, lists } satisfies Backup, null, 1);

/** Proverava da su sve veze u turniru ispravne, da oštećen fajl ne bi pokvario prikaz. */
export function isTournament(x: unknown): x is Tournament {
  const t = x as Tournament;
  if (!t || t.schema !== 1 || typeof t.id !== 'string' || typeof t.name !== 'string') return false;
  if (!Array.isArray(t.players) || !Array.isArray(t.rounds) || !Array.isArray(t.log) || !t.settings) return false;
  const s = t.settings;
  if (!['elimination', 'open'].includes(s.format) || !['first', 'spread'].includes(s.byeRule)) return false;
  if (!(s.tables >= 1) || !(s.minutes >= 1) || ![2, 3, 4].includes(s.setsToWin)) return false;
  if (!t.players.every((p) => p && typeof p.id === 'string' && typeof p.name === 'string')) return false;
  const ids = new Set(t.players.map((p) => p.id));
  return t.rounds.every(
    (r) =>
      Array.isArray(r.matches) &&
      r.matches.every(
        (m) => ids.has(m.a) && (m.b === null || ids.has(m.b)) && (!m.result || [m.a, m.b].includes(m.result.winner)),
      ),
  );
}

const isList = (x: unknown): x is PlayerList => {
  const l = x as PlayerList;
  return !!l && typeof l.id === 'string' && typeof l.name === 'string' && Array.isArray(l.players) && l.players.every((p) => typeof p?.name === 'string');
};

export interface ImportResult {
  added: number;
  copies: number;
  skipped: number;
  lists: number;
}

/** Uvoz nikad ne briše postojeće: isti turnir se preskače, a drugačija verzija dodaje kao kopija. */
export async function importBackup(text: string): Promise<ImportResult> {
  let data: Backup;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Fajl nije rezervna kopija aplikacije Žreb.');
  }
  if (data?.app !== 'zreb' || !Array.isArray(data.tournaments)) throw new Error('Fajl nije rezervna kopija aplikacije Žreb.');
  if (data.version !== 1) throw new Error('Fajl je napravljen u novijoj verziji aplikacije.');
  if (!data.tournaments.every(isTournament)) throw new Error('Fajl je oštećen, pa ništa nije uvezeno.');

  const result: ImportResult = { added: 0, copies: 0, skipped: 0, lists: 0 };
  for (const t of data.tournaments) {
    const existing = await db.getTournament(t.id);
    if (!existing) {
      await db.saveTournament({ ...t, rev: Math.max(1, t.rev) });
      result.added++;
    } else if (existing.rev === t.rev && existing.updatedAt === t.updatedAt) {
      result.skipped++;
    } else {
      await db.saveTournament({ ...t, id: newId(), name: `${t.name} (uvezeno)`, rev: 1 });
      result.copies++;
    }
  }
  const known = new Set((await db.allLists()).map((l) => l.id));
  for (const l of (data.lists ?? []).filter(isList)) {
    if (known.has(l.id)) continue;
    await db.saveList(l);
    result.lists++;
  }
  return result;
}
