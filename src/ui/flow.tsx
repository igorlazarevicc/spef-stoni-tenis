import { useState } from 'preact/hooks';
import { roundName, standings } from '../core/standings';
import * as T from '../core/tournament';
import { timeText, dateText } from '../core/text';
import type { DrawKind, Tournament } from '../core/types';
import { makeBackup } from '../data/backup';
import { download, fileName, matchesCsv, placeText, scoreText, standingsCsv } from '../export/csv';
import { change, notify } from '../state';
import { confirmAction, Icon, openDialog } from './common';
import { printJob } from './print';
import { Champion, MatchDialog } from './round';

const KIND: Record<DrawKind, string> = {
  draw: 'Izvlačenje', redraw: 'Ponovljeno izvlačenje', swap: 'Ručna zamena igrača', late: 'Ušao zakasneli igrač',
  correction: 'Ispravljen prolaz u rundu', undo: 'Vraćeni prethodni parovi', removed: 'Runda poništena', reset: 'Turnir vraćen na početak',
};

export function FlowScreen({ t }: { t: Tournament }) {
  const open = t.settings.format === 'open';
  return (
    <main class="flow">
      {T.champion(t) && <Champion t={t} />}
      <div class="flow-cols">
        <section>
          <h1>{open || T.isFinished(t) ? 'Plasman' : 'Igrači u turniru'}</h1>
          {t.rounds.length ? <StandingsTable t={t} /> : <p class="soft">Plasman se pojavljuje posle prvog žreba.</p>}
        </section>
        <section>
          <h1>Runde</h1>
          {t.rounds.length === 0 && <p class="soft">Još nema izvučenih rundi.</p>}
          {t.rounds.map((r, i) => (
            <section key={r.number} class="flow-round">
              <h2>{roundName(t, i)}</h2>
              <ul>
                {r.matches.map((m) => {
                  const w = T.winnerOf(m);
                  if (!m.b) return <li key={m.id} class="line bye-line"><b>{T.nameOf(t, m.a)}</b><span class="soft">slobodan prolaz</span></li>;
                  const score = scoreText(t, m);
                  const inner = (
                    <>
                      <span class={m.result ? (w === m.a ? 'won' : 'lost') : ''}>{w === m.a && <Icon name="check" size={15} />}{T.nameOf(t, m.a)}</span>
                      <span class="score">{score || (m.result ? '' : 'vs')}</span>
                      <span class={m.result ? (w === m.b ? 'won' : 'lost') : ''}>{w === m.b && <Icon name="check" size={15} />}{T.nameOf(t, m.b)}</span>
                    </>
                  );
                  return m.result
                    ? <li key={m.id}><button class="line" onClick={() => openDialog(<MatchDialog t={t} index={i} m={m} />)}>{inner}</button></li>
                    : <li key={m.id} class="line">{inner}</li>;
                })}
              </ul>
            </section>
          )).reverse()}
        </section>
      </div>

      <section class="tools">
        <h2>Izvoz i štampa</h2>
        <div class="row">
          <button class="btn" onClick={() => (printJob.value = 'results')}>Štampaj ili sačuvaj PDF</button>
          <button class="btn" onClick={() => download(fileName(t.name, 'mečevi.csv'), matchesCsv(t), 'text/csv;charset=utf-8')}>Mečevi (CSV)</button>
          <button class="btn" onClick={() => download(fileName(t.name, 'plasman.csv'), standingsCsv(t), 'text/csv;charset=utf-8')}>Plasman (CSV)</button>
          <button class="btn" onClick={() => download(fileName(t.name, 'kopija.json'), makeBackup([t], []), 'application/json')}>Prenesi na drugi uređaj</button>
        </div>
        <DrawHistory t={t} />
        {t.rounds.length > 0 && (
          <button class="btn danger" onClick={() => confirmAction({
            title: 'Vrati turnir na početak?', text: 'Brišu se sve runde i rezultati. Igrači i podešavanja ostaju.', action: 'Obriši sve runde',
            onConfirm: () => { if (change(T.resetTournament)) notify({ text: 'Turnir je vraćen na početak.', undo: true }); },
          })}>Vrati turnir na početak</button>
        )}
      </section>
    </main>
  );
}

export function StandingsTable({ t }: { t: Tournament }) {
  const { rows, usesSets } = standings(t);
  const open = t.settings.format === 'open';
  return (
    <table class="standings">
      <thead><tr>
        <th scope="col">Mesto</th><th scope="col" class="grow">Igrač</th><th scope="col">Pobede</th><th scope="col">Porazi</th>
        {open && <><th scope="col">Slob.</th><th scope="col">Bodovi</th></>}
        {usesSets && <th scope="col">Setovi</th>}
      </tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} class={!open && !r.alive && !T.isFinished(t) ? 'out' : ''}>
            <td>{r.alive ? 'u igri' : placeText(r.from, r.to)}</td>
            <th scope="row" class="grow">{T.nameOf(t, r.id)}{T.player(t, r.id).withdrawn && <span class="soft"> (predaja)</span>}</th>
            <td>{r.wins}</td><td>{r.losses}</td>
            {open && <><td>{r.byes}</td><td><b>{r.points}</b></td></>}
            {usesSets && <td>{r.setDiff > 0 ? `+${r.setDiff}` : r.setDiff}</td>}
          </tr>
        ))}
      </tbody>
      {open && <tfoot><tr><td colSpan={7} class="soft">Pobeda i slobodna runda nose po 1 bod.{usesSets ? ' Kod istih bodova odlučuje set-razlika.' : ' Set-razlika se računa kada su setovi uneti za sve mečeve.'}</td></tr></tfoot>}
    </table>
  );
}

function DrawHistory({ t }: { t: Tournament }) {
  const [open, setOpen] = useState(false);
  if (!t.log.length) return null;
  return (
    <details class="history" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Istorija žreba ({t.log.length})</summary>
      {open && (
        <ol>
          {t.log.map((e, i) => (
            <li key={i}>
              <strong>{e.round ? `${e.round}. runda: ` : ''}{KIND[e.kind]}</strong> <time class="soft">{dateText(e.at)} {timeText(e.at)}</time>
              {e.pairs.length > 0 && <p class="soft">{e.pairs.map(([a, b]) => (b ? `${a} – ${b}` : `${a} (slobodan prolaz)`)).join(', ')}</p>}
            </li>
          )).reverse()}
        </ol>
      )}
    </details>
  );
}
