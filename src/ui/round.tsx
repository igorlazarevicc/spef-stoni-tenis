import { useMemo, useState } from 'preact/hooks';
import { byeCount } from '../core/draw';
import { remainingMinutes } from '../core/estimate';
import { searchKey } from '../core/names';
import { roundName, standings } from '../core/standings';
import * as T from '../core/tournament';
import { durationText, plural } from '../core/text';
import type { Id, Match, Tournament } from '../core/types';
import { placeText, scoreText } from '../export/csv';
import { change, drawFx, notify, playDraw } from '../state';
import { closeDialog, confirmAction, DialogHead, Icon, Menu, openDialog } from './common';
import { useDrawReveal, useFlip } from './effects';
import { printJob } from './print';
import { go } from './router';

/** Kako će se zvati sledeća runda, za natpis na dugmetu. */
function nextRoundLabel(t: Tournament): string {
  const number = `${t.rounds.length + 1}. rundu`;
  if (t.settings.format === 'open') return `Izvuci ${number}`;
  const n = T.qualified(t).length;
  const byes = byeCount(n, t.settings.byeRule);
  const slots = (n - byes) / 2 + byes;
  return `Izvuci ${slots === 1 ? 'finale' : slots === 2 ? 'polufinale' : slots === 4 ? 'četvrtfinale' : number}`;
}

export function drawNext(t: Tournament) {
  if (!change((x) => T.drawNextRound(x))) return;
  playDraw();
  go(`/t/${t.id}/runda`);
  scrollTo({ top: 0 });
}

export function RoundScreen({ t }: { t: Tournament }) {
  const index = t.rounds.length - 1;
  const round = t.rounds[index];
  const [swapMode, setSwapping] = useState(false);
  const [picked, setPicked] = useState<Id | null>(null);
  const [query, setQuery] = useState('');
  const names = useMemo(() => t.players.map((p) => T.nameOf(t, p.id)), [t.players]);
  const fx = useDrawReveal(drawFx.value, names, (round?.matches.length ?? 0) * 2, performance.now() - drawFx.value < 800);
  const flip = useFlip([round?.matches, query]);

  if (!round)
    return (
      <main class="round"><div class="empty">
        <p>Parovi još nisu izvučeni.</p>
        <a class="btn primary" href={`#/t/${t.id}/igraci`}>Unesi igrače</a>
      </div></main>
    );

  const hasResults = T.roundHasResults(round);
  const total = round.matches.filter((m) => m.b).length;
  const finished = round.matches.filter((m) => m.result).length;
  const done = T.roundDone(round);
  const winner = T.champion(t);
  const over = T.isFinished(t);
  const editable = !hasResults && !round.locked;
  const swapping = swapMode && editable;
  const met = T.meetings(t.rounds.slice(0, -1));
  const q = searchKey(query);
  const found = (m: Match) => !q || [m.a, m.b].some((id) => id && searchKey(T.nameOf(t, id)).includes(q));

  const pick = (id: Id) => {
    if (!picked) return setPicked(id);
    if (picked === id) return setPicked(null);
    if (change((x) => T.swapPlayers(x, picked, id))) {
      notify({ text: `Zamenjena mesta: ${T.nameOf(t, picked)} i ${T.nameOf(t, id)}.`, undo: true });
    }
    setPicked(null);
  };
  const stopSwap = () => { setSwapping(false); setPicked(null); };

  const win = (m: Match, id: Id) => {
    if (m.table === null) return notify({ text: 'Ovaj meč još čeka slobodan sto.', error: true });
    const next = round.matches.filter((x) => !T.isDone(x) && x.table === null).sort((x, y) => x.order - y.order)[0];
    if (!change((x) => T.setResult(x, index, m.id, { winner: id, how: 'played' }))) return;
    notify({
      text: `Pobeda: ${T.nameOf(t, id)}.` + (next ? ` Na sto ${m.table} izlaze ${T.nameOf(t, next.a)} i ${T.nameOf(t, next.b)}.` : ''),
      undo: true, setsFor: { round: index, matchId: m.id },
    });
  };

  const visible = round.matches.filter(found);
  const open = visible.filter((m) => m.b && !m.result);
  const live = open.filter((m) => m.table !== null).sort((x, y) => x.table! - y.table!);
  const waiting = open.filter((m) => m.table === null).sort((x, y) => x.order - y.order);
  const played = visible.filter((m) => m.result);
  const free = visible.filter(T.isBye);

  const slot = new Map(round.matches.map((m, i) => [m.id, i * 2]));
  const card = (m: Match) => (
    <MatchCard
      key={m.id} t={t} m={m} again={!!m.b && met(m.a, m.b) > 0}
      show={(id, side) => fx.show(T.nameOf(t, id), slot.get(m.id)! + side)} settled={fx.settled(slot.get(m.id)!)} place={waiting.indexOf(m) + 1}
      swapping={swapping} picked={picked}
      onPlayer={(id) => (swapping ? pick(id) : m.result ? openDialog(<MatchDialog t={t} index={index} m={m} />) : win(m, id))}
      onMore={() => openDialog(<MatchDialog t={t} index={index} m={m} />)}
    />
  );
  const group = (title: string, items: Match[], cls = '') => items.length > 0 && (
    <section class={`group ${cls}`}><h2>{title}</h2><div class="cards">{items.map(card)}</div></section>
  );

  return (
    <main class={`round ${round.matches.length > 24 ? 'dense' : ''}`}>
      <header class="round-head">
        <div>
          <h1>{roundName(t, index)}</h1>
          <p class="soft">
            {over ? `Turnir je završen posle ${plural(t.rounds.length, 'runde', 'runde', 'rundi')}.`
              : done ? 'Svi mečevi ove runde su završeni.'
              : `Odigrano ${finished} od ${total}. ${t.settings.format === 'open' ? 'Do kraja runde' : 'Do kraja turnira'} oko ${durationText(remainingMinutes(t))}.`}
          </p>
        </div>
        <div class="round-actions">
          {!over && editable && !swapping && <button class="btn" onClick={() => { if (change((x) => T.redraw(x))) playDraw(); }}>Izvuci ponovo</button>}
          {!over && editable && (
            <button class={`btn ${swapping ? 'on' : ''}`} aria-pressed={swapping} onClick={() => (swapping ? stopSwap() : setSwapping(true))}>{swapping ? 'Završi zamenu' : 'Zameni igrače'}</button>
          )}
          {!over && editable && !swapping && <button class="btn" onClick={() => change((x) => T.setLocked(x, true))}><Icon name="lock" size={16} /> Zaključaj parove</button>}
          {!over && !hasResults && round.locked && <button class="btn" onClick={() => change((x) => T.setLocked(x, false))}>Otključaj parove</button>}
          {!over && done && <button class="btn primary big" onClick={() => drawNext(t)}>{nextRoundLabel(t)}</button>}
          {!over && done && t.settings.format === 'open' && <button class="btn" onClick={() => change((x) => T.closeTournament(x, true)) && go(`/t/${t.id}/tok`)}>Završi turnir</button>}
          <Menu label="Radnje za rundu">
            <button onClick={() => (printJob.value = 'round')}>Štampaj raspored</button>
            {over && t.settings.format === 'open' && <button onClick={() => change((x) => T.closeTournament(x, false))}>Nastavi turnir</button>}
            <button class="danger" onClick={() => confirmAction({
              title: `Poništi: ${roundName(t, index)}?`,
              text: hasResults ? `Briše se izvlačenje i ${plural(finished, 'rezultat', 'rezultata', 'rezultata')} ove runde.` : 'Briše se izvlačenje ove runde. Još nema unetih rezultata.',
              action: 'Poništi rundu',
              onConfirm: () => { if (change(T.removeLastRound)) notify({ text: 'Runda je poništena.', undo: true }); },
            })}>Poništi rundu</button>
          </Menu>
        </div>
      </header>

      {winner && <Champion t={t} />}

      {!over && (
        <p class={`hint ${swapping ? 'strong' : ''}`} aria-live="polite">
          {swapping ? (picked ? `${T.nameOf(t, picked)} menja mesto. Izaberi drugog igrača.` : 'Izaberi dva igrača koji menjaju mesta. Može i igrač koji je slobodan.')
            : hasResults ? (done ? '' : <><Icon name="lock" size={15} /> Parovi su zaključani jer runda ima rezultate.</>)
            : round.locked ? <><Icon name="lock" size={15} /> Parovi su zaključani.</>
            : 'Kada se meč završi, izaberi ime pobednika.'}
        </p>
      )}
      {round.matches.length > 12 && (
        <input class="search" type="search" placeholder="Pronađi igrača" aria-label="Pronađi igrača" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      )}
      {q && !visible.length && <p class="soft">Nijedan igrač u ovoj rundi ne odgovara pretrazi „{query}“.</p>}

      <div ref={flip}>
        {group(editable ? 'Prvi na stolovima' : 'Sada igraju', live)}
        {group('Čekaju sto', waiting)}
        {free.length > 0 && (
          <section class="group">
            <h2>{t.settings.format === 'open' ? 'Slobodan u ovoj rundi' : 'Slobodni, prolaze dalje'}</h2>
            <div class="byes">
              {free.map((m) => swapping ? (
                <button key={m.id} data-flip={m.id} class={`bye ${picked === m.a ? 'picked' : ''}`} onClick={() => pick(m.a)}>{fx.show(T.nameOf(t, m.a), slot.get(m.id)!)}</button>
              ) : <span key={m.id} data-flip={m.id} class="bye">{fx.show(T.nameOf(t, m.a), slot.get(m.id)!)}</span>)}
            </div>
          </section>
        )}
        {group('Završeni', played)}
      </div>
    </main>
  );
}

function MatchCard(p: {
  t: Tournament; m: Match; again: boolean; place: number; swapping: boolean; picked: Id | null; settled: boolean;
  show: (id: Id, side: 0 | 1) => string; onPlayer: (id: Id) => void; onMore: () => void;
}) {
  const { t, m } = p;
  const state = m.result ? 'done' : m.table === null ? 'wait' : 'live';
  const won = m.result?.winner;
  const sets = m.result?.loserSets;
  const side = (id: Id, i: 0 | 1) => {
    const name = T.nameOf(t, id);
    const isWinner = won === id;
    const action = p.swapping ? 'izaberi za zamenu' : won ? 'otvori rezultat' : 'upiši pobedu';
    return (
      <button class={`side ${won ? (isWinner ? 'won' : 'lost') : ''} ${p.picked === id ? 'picked' : ''} ${p.settled ? '' : 'spin'}`}
        aria-label={`${name}${isWinner ? ', pobednik' : ''}: ${action}`} aria-pressed={p.swapping ? p.picked === id : undefined} onClick={() => p.onPlayer(id)}>
        <span class="who">{isWinner && <Icon name="check" size={20} />}{p.show(id, i)}</span>
        {sets !== undefined && <span class="sets">{isWinner ? t.settings.setsToWin : sets}</span>}
      </button>
    );
  };
  return (
    <article class={`match ${state}`} data-flip={m.id}>
      <div class="cap">
        <span class="cap-table">{state === 'live' ? `Sto ${m.table}` : state === 'done' ? (m.result!.how === 'walkover' ? 'Predaja' : m.table ? `Sto ${m.table}` : '') : `${p.place}. na redu`}</span>
        {p.again && <span>već su igrali</span>}
        {!p.swapping && <button class="cap-more" aria-label={`Radnje za meč ${T.nameOf(t, m.a)} – ${T.nameOf(t, m.b)}`} onClick={p.onMore}><Icon name="more" /></button>}
      </div>
      <div class="table">{side(m.a, 0)}<i class="net" aria-hidden="true" />{side(m.b!, 1)}</div>
    </article>
  );
}

export function SetChips({ t, m, onPick }: { t: Tournament; m: Match; onPick: (loserSets: number | undefined) => void }) {
  const now = m.result?.loserSets;
  return (
    <div class="chips" role="group" aria-label="Rezultat u setovima">
      {Array.from({ length: t.settings.setsToWin }, (_, i) => (
        <button key={i} class={now === i ? 'on' : ''} aria-pressed={now === i} onClick={() => onPick(now === i ? undefined : i)}>{t.settings.setsToWin}:{i}</button>
      ))}
    </div>
  );
}

/** Unos i ispravka rezultata, predaja i odlaganje meča. */
export function MatchDialog({ t, index, m }: { t: Tournament; index: number; m: Match }) {
  const [winner, setWinner] = useState<Id | null>(m.result?.winner ?? null);
  const [walkover, setWalkover] = useState(m.result?.how === 'walkover');
  const [sets, setSets] = useState<number | undefined>(m.result?.loserSets);
  const last = index === t.rounds.length - 1;
  const run = (fn: (x: Tournament) => Tournament, text: string) => { if (change(fn)) { closeDialog(); notify({ text, undo: true }); } else closeDialog(); };
  const save = () => {
    if (!winner) return;
    run((x) => T.setResult(x, index, m.id, { winner, how: walkover ? 'walkover' : 'played', ...(walkover || sets === undefined ? {} : { loserSets: sets }) }), `Rezultat je sačuvan. Pobeda: ${T.nameOf(t, winner)}.`);
  };
  return (
    <>
      <DialogHead>{m.result ? 'Rezultat meča' : 'Meč'}</DialogHead>
      <div class="pick-winner" role="radiogroup" aria-label="Pobednik">
        {[m.a, m.b!].map((id) => (
          <button key={id} role="radio" aria-checked={winner === id} class={winner === id ? 'on' : ''} onClick={() => setWinner(id)}>
            {winner === id && <Icon name="check" />}{T.nameOf(t, id)}
          </button>
        ))}
      </div>
      {winner ? (
        <>
          {!walkover && <SetChips t={t} m={{ ...m, result: { winner, how: 'played', loserSets: sets } }} onPick={setSets} />}
          <label class="check"><input type="checkbox" checked={walkover} onChange={(e) => setWalkover(e.currentTarget.checked)} /> Protivnik je predao ili nije došao</label>
        </>
      ) : <p class="soft">Izaberi pobednika, pa po želji setove ili predaju.</p>}
      <div class="dialog-actions">
        {m.result && last && <button class="btn danger left" onClick={() => run((x) => T.clearResult(x, index, m.id), 'Rezultat je obrisan.')}>Obriši rezultat</button>}
        {!m.result && m.table !== null && <button class="btn left" onClick={() => run((x) => T.postpone(x, m.id), 'Meč je na kraju reda.')}>Pomeri na kraj reda</button>}
        <button class="btn primary" onClick={winner ? save : closeDialog}>{winner ? 'Sačuvaj rezultat' : 'Zatvori'}</button>
      </div>
    </>
  );
}

export function Champion({ t }: { t: Tournament }) {
  const { rows } = standings(t);
  const final = T.currentRound(t)!.matches[0];
  const score = final.b ? scoreText(t, { ...final, a: final.result!.winner, b: T.loserOf(final) }) : '';
  return (
    <section class="champion">
      <div class="champion-half">
        <p>Pobednik turnira</p>
        <h2>{T.nameOf(t, rows[0].id)}</h2>
        {score && <p>{score === 'predaja' ? 'Finale dobijeno predajom' : `Finale ${score}`}</p>}
      </div>
      <ol class="champion-half podium">
        {rows.slice(1, 4).map((r) => <li key={r.id}><span>{placeText(r.from, r.to)}</span>{T.nameOf(t, r.id)}</li>)}
      </ol>
      <i class="ball" aria-hidden="true" />
    </section>
  );
}

