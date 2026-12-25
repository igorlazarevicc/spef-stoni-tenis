import { roundName, standings } from '../core/standings';
import { isBye, nameOf, winnerOf } from '../core/tournament';
import type { Match, Tournament } from '../core/types';

/** Tačka-zarez i BOM: Excel sa našim podešavanjima tako ispravno deli kolone i čita č, ć, š, ž, đ. */
const toCsv = (rows: (string | number)[][]) =>
  '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';

function cell(value: string | number): string {
  let text = String(value);
  // Tekst koji liči na formulu Excel bi izvršio, pa ga označavamo kao običan tekst.
  if (typeof value === 'string' && /^[=+\-@\t]/.test(text)) text = `'${text}`;
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function scoreText(t: Tournament, m: Match): string {
  if (isBye(m)) return 'slobodan prolaz';
  if (!m.result) return '';
  if (m.result.how === 'walkover') return 'predaja';
  if (m.result.loserSets === undefined) return '';
  const win = t.settings.setsToWin;
  return m.result.winner === m.a ? `${win}:${m.result.loserSets}` : `${m.result.loserSets}:${win}`;
}

export const matchesCsv = (t: Tournament) =>
  toCsv([
    ['Runda', 'Sto', 'Igrač 1', 'Igrač 2', 'Pobednik', 'Rezultat'],
    ...t.rounds.flatMap((r, i) =>
      r.matches.map((m) => {
        const score = scoreText(t, m);
        return [
          roundName(t, i), m.table ?? '', nameOf(t, m.a), nameOf(t, m.b), nameOf(t, winnerOf(m)),
          // "3:1" bi Excel pretvorio u vreme, zato "3 : 1".
          score.replace(':', ' : '),
        ];
      }),
    ),
  ]);

export function standingsCsv(t: Tournament): string {
  const { rows, usesSets } = standings(t);
  return toCsv([
    ['Mesto', 'Igrač', 'Pobede', 'Porazi', 'Slobodan', ...(t.settings.format === 'open' ? ['Bodovi'] : []), ...(usesSets ? ['Set-razlika'] : [])],
    ...rows.map((r) => [
      placeText(r.from, r.to), nameOf(t, r.id), r.wins, r.losses, r.byes,
      ...(t.settings.format === 'open' ? [r.points] : []), ...(usesSets ? [r.setDiff] : []),
    ]),
  ]);
}

export const placeText = (from: number, to: number) => (from === to ? `${from}.` : `${from}–${to}.`);

export function download(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileName = (title: string, suffix: string) =>
  `${title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || 'Turnir'} ${suffix}`;
