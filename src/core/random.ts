/** Vraća ceo broj od 0 do n-1. Zamenljiv u testovima. */
export type Rng = (n: number) => number;

const buf = new Uint32Array(1);

/** Kriptografski generator; odbacuje ostatak opsega da svi brojevi budu jednako verovatni. */
export const secureRng: Rng = (n) => {
  const limit = Math.floor(2 ** 32 / n) * n;
  do crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
};

/** Fisher–Yates: svaki redosled ima istu verovatnoću. */
export function shuffle<T>(items: readonly T[], rng: Rng = secureRng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** crypto.randomUUID ne postoji na svim file:// i http:// stranicama, pa ID pravimo sami. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}
