import type { Player } from './types';

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'dj', е: 'e', ж: 'z', з: 'z', и: 'i', ј: 'j', к: 'k',
  л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u',
  ф: 'f', х: 'h', ц: 'c', ч: 'c', џ: 'dz', ш: 's',
};

export const MAX_NAME = 60;

export const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

/**
 * Ključ za poređenje imena: ne razlikuje velika i mala slova, kvačice,
 * ćirilicu i latinicu, ni redosled imena i prezimena.
 */
export function nameKey(name: string): string {
  const plain = Array.from(name.toLowerCase(), (c) => CYRILLIC[c] ?? c)
    .join('')
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return plain.split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
}

/** Pretraga po delu imena, bez obzira na kvačice i pismo. */
export const searchKey = (text: string) =>
  Array.from(text.toLowerCase(), (c) => CYRILLIC[c] ?? c)
    .join('')
    .replace(/đ/g, 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const label = (p: Pick<Player, 'name' | 'tag'>) => (p.tag ? `${p.name} (${p.tag})` : p.name);

/** Izdvaja imena iz nalepljenog teksta: numerisane liste, crtice, Excel kolone, nabrajanje. */
export function parseNames(text: string): string[] {
  const lines = /[\r\n]/.test(text.trim()) ? text.split(/\r\n|\r|\n/) : text.split(/[;,]/);
  return lines
    .map((line) =>
      line
        .split('\t')
        .filter((cell) => /\p{L}/u.test(cell))
        .join(' ')
        .replace(/^\s*(?:\(?\d+\s*[.)\-:]+|\d+\s+(?=\p{L})|[-–—•*·>]+)\s*/u, '')
        .replace(/[,;]+\s*$/, ''),
    )
    .map(cleanName)
    .filter((name) => /\p{L}/u.test(name));
}

/** Najmanja slobodna brojčana oznaka za imenjaka. */
export function nextTag(name: string, players: readonly Pick<Player, 'name' | 'tag'>[]): string {
  const key = nameKey(name);
  const taken = new Set(players.filter((p) => nameKey(p.name) === key).map((p) => p.tag));
  let i = 2;
  while (taken.has(String(i))) i++;
  return String(i);
}
