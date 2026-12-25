import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { roundName } from '../core/standings';
import * as T from '../core/tournament';
import { dateText, playersText } from '../core/text';
import type { Match, Tournament } from '../core/types';
import { scoreText } from '../export/csv';
import { StandingsTable } from './flow';

/** round: raspored sa mestom za upis rezultata. results: sve runde i plasman. */
export const printJob = signal<'round' | 'results' | null>(null);

export function PrintSheet({ t }: { t: Tournament }) {
  const job = printJob.value;
  useEffect(() => {
    if (!job) return;
    const title = document.title;
    document.title = `${t.name} ${job === 'round' ? 'raspored' : 'rezultati'}`;
    const end = () => { document.title = title; printJob.value = null; };
    addEventListener('afterprint', end, { once: true });
    const timer = setTimeout(() => window.print(), 50);
    return () => { clearTimeout(timer); removeEventListener('afterprint', end); };
  }, [job]);
  if (!job) return null;

  const table = (ms: Match[]) => (
    <table class="print-table">
      <thead><tr><th>Sto</th><th>Igrač 1</th><th>Igrač 2</th><th>Rezultat</th><th>Pobednik</th></tr></thead>
      <tbody>
        {ms.map((m) => {
          const w = m.result?.winner;
          return (
            <tr key={m.id}>
              <td>{T.isBye(m) ? '' : m.table ?? 'čeka'}</td>
              <td class={w === m.a ? 'w' : ''}>{T.nameOf(t, m.a)}</td>
              <td class={w && w === m.b ? 'w' : ''}>{m.b ? T.nameOf(t, m.b) : 'slobodan prolaz'}</td>
              <td>{T.isBye(m) ? '' : scoreText(t, m)}</td>
              <td>{w ? T.nameOf(t, w) : ''}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  const last = t.rounds.length - 1;
  const byTable = (ms: Match[]) => ms.slice().sort((x, y) => Number(T.isBye(x)) - Number(T.isBye(y)) || x.order - y.order);
  return (
    <div class="print">
      <h1>{t.name}</h1>
      <p>{dateText(t.createdAt)} {playersText(t.players.length)}</p>
      {job === 'round' ? <><h2>{roundName(t, last)}</h2>{table(byTable(t.rounds[last].matches))}</> : (
        <>
          {t.rounds.length > 0 && <><h2>Plasman</h2><StandingsTable t={t} /></>}
          {t.rounds.map((r, i) => <section key={i}><h2>{roundName(t, i)}</h2>{table(r.matches)}</section>)}
        </>
      )}
    </div>
  );
}
