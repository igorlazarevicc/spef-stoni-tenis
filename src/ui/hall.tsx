import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { roundName } from '../core/standings';
import * as T from '../core/tournament';
import type { Match, Tournament } from '../core/types';
import { refresh } from '../state';
import { Icon } from './common';
import { useDrawReveal } from './effects';
import { Logo } from './home';
import { Champion } from './round';

const PAGE_SECONDS = 8;

/**
 * Prikaz za salu, za projektor ili drugi ekran. Ništa ne menja; svake dve sekunde
 * učitava stanje, pa može da stoji otvoren u posebnom prozoru.
 */
export function HallScreen({ t }: { t: Tournament }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ cols: 2, rows: 3 });
  const [page, setPage] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => refresh(t.id), 2000);
    return () => clearInterval(timer);
  }, [t.id]);

  const round = T.currentRound(t);
  const open = (round?.matches ?? []).filter((m) => !T.isDone(m));
  const live = open.filter((m) => m.table !== null).sort((x, y) => x.table! - y.table!);
  const waiting = open.filter((m) => m.table === null).sort((x, y) => x.order - y.order);
  const byes = (round?.matches ?? []).filter(T.isBye);
  const list = [...live, ...waiting];

  useEffect(() => {
    const measure = () => {
      if (!box.current) return;
      const { width, height } = box.current.getBoundingClientRect();
      const cols = width < 700 || list.length <= 3 ? 1 : list.length > 8 && width > 1500 ? 3 : 2;
      setSize({ cols, rows: Math.max(1, Math.floor((height + 20) / (cols === 3 ? 165 : width < 700 ? 130 : 185))) });
    };
    measure();
    addEventListener('resize', measure);
    return () => removeEventListener('resize', measure);
  }, [list.length]);

  const perPage = size.cols * size.rows;
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  useEffect(() => {
    setPage(0);
    if (pages < 2) return;
    const timer = setInterval(() => setPage((p) => (p + 1) % pages), PAGE_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [pages]);

  const names = useMemo(() => t.players.map((p) => T.nameOf(t, p.id)), [t.players]);
  const draws = t.log.filter((e) => e.kind === 'draw' || e.kind === 'redraw').length;
  const shown = list.slice(page * perPage, (page + 1) * perPage);
  const fx = useDrawReveal(draws, names, shown.length * 2);

  const cell = (m: Match, i: number) => (
    <article key={m.id} class={`hall-match ${m.table === null ? 'wait' : ''}`}>
      <p>{m.table === null ? 'Sledeći' : `Sto ${m.table}`}</p>
      <div><b>{fx.show(T.nameOf(t, m.a), i * 2)}</b><i aria-hidden="true" /><b>{fx.show(T.nameOf(t, m.b), i * 2 + 1)}</b></div>
    </article>
  );

  return (
    <main class="hall">
      <header>
        <Logo />
        <h1>{round ? roundName(t, t.rounds.length - 1) : t.name}</h1>
        <span>{t.name}{pages > 1 && `, strana ${page + 1} od ${pages}`}</span>
        <div class="hall-tools">
          <a class="btn" href={`#/t/${t.id}/runda`}><Icon name="back" size={16} /> Nazad</a>
          <button class="btn" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>Ceo ekran</button>
          <button class="btn" onClick={() => window.open(location.href, '_blank', 'popup,width=1280,height=720')}>Nov prozor</button>
        </div>
      </header>
      <div class={`hall-grid ${['', 'wide-rows', '', 'tight-rows'][size.cols]}`} ref={box} style={{ gridTemplateColumns: `repeat(${size.cols}, minmax(0, 1fr))` }}>
        {T.champion(t) ? <Champion t={t} />
          : list.length ? shown.map(cell)
          : <p class="hall-empty">{!round ? 'Uskoro izvlačenje parova.' : T.isFinished(t) ? 'Turnir je završen.' : 'Runda je završena. Uskoro novo izvlačenje.'}</p>}
      </div>
      {byes.length > 0 && !T.isFinished(t) && <footer>Slobodni: {byes.map((m) => T.nameOf(t, m.a)).join(', ')}</footer>}
    </main>
  );
}

