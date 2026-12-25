/** Model podataka. Turnir se čuva kao jedan dokument; plasman se uvek računa iz mečeva. */
export type Id = string;

export interface Player {
  id: Id;
  name: string;
  /** Oznaka koja razlikuje imenjake, npr. "2" ili "ETF". */
  tag?: string;
  withdrawn?: boolean;
}

/** elimination: poraženi ispada. open: svi igraju svaku rundu i vodi se tabela. */
export type Format = 'elimination' | 'open';

/** first: slobodni samo u prvoj rundi. spread: najviše jedan slobodan po rundi. */
export type ByeRule = 'first' | 'spread';

export interface Settings {
  format: Format;
  byeRule: ByeRule;
  tables: number;
  /** Na koliko dobijenih setova se igra (2 = "bolji od 3"). */
  setsToWin: 2 | 3 | 4;
  /** Prosečno trajanje meča, samo za procenu. */
  minutes: number;
}

export interface Result {
  winner: Id;
  how: 'played' | 'walkover';
  /** Setovi koje je osvojio poraženi; izostavljeno ako setovi nisu uneti. */
  loserSets?: number;
}

export interface Match {
  id: Id;
  a: Id;
  /** null znači da je igrač `a` slobodan (BYE). */
  b: Id | null;
  /** Redni broj u redu za sto. */
  order: number;
  table: number | null;
  result?: Result;
}

export interface Round {
  number: number;
  locked: boolean;
  matches: Match[];
}

export type DrawKind = 'draw' | 'redraw' | 'swap' | 'late' | 'correction' | 'undo' | 'removed' | 'reset';

/** Zapis u istoriji žreba. Samo se dodaje, nikad se ne briše. */
export interface DrawEntry {
  round: number;
  at: number;
  kind: DrawKind;
  pairs: [string, string | null][];
}

export interface Tournament {
  schema: 1;
  id: Id;
  name: string;
  createdAt: number;
  updatedAt: number;
  /** Raste sa svakim čuvanjem; štiti od izmena iz dva prozora. */
  rev: number;
  settings: Settings;
  players: Player[];
  rounds: Round[];
  log: DrawEntry[];
  /** Ručno završen turnir (format "svi igraju"). */
  closed?: boolean;
}

export interface PlayerList {
  id: Id;
  name: string;
  updatedAt: number;
  players: { name: string; tag?: string }[];
}
