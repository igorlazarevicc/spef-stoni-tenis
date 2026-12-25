import { useEffect } from 'preact/hooks';
import * as T from '../core/tournament';
import { cleanName } from '../core/names';
import type { Tournament } from '../core/types';
import { canUndo, change, current, dismissNotice, notice, openTournament, ready, refresh, saveFailed, temporary, undo } from '../state';
import { DialogHost, Icon } from './common';
import { FlowScreen } from './flow';
import { HallScreen } from './hall';
import { BackLink, Home, Logo } from './home';
import { PlayersScreen } from './players';
import { PrintSheet } from './print';
import { RoundScreen, SetChips } from './round';
import { go, route } from './router';

const TABS = [
  ['igraci', 'Igrači'],
  ['runda', 'Runda'],
  ['tok', 'Tok turnira'],
] as const;

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input, textarea, dialog');
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing && current.value) {
        e.preventDefault();
        undo();
      }
    };
    const onFocus = () => current.value && refresh(current.value.id);
    addEventListener('keydown', onKey);
    addEventListener('focus', onFocus);
    return () => { removeEventListener('keydown', onKey); removeEventListener('focus', onFocus); };
  }, []);

  if (!ready.value) return null;
  const [, kind, id, tab] = route.value.split('/');
  let screen;
  if (kind === 't' && openTournament(id)) screen = <TournamentShell t={current.value!} tab={tab} />;
  else {
    screen = <Home />;
    if (kind) queueMicrotask(() => go('/'));
  }
  return (
    <>
      <div class="screen">
        {saveFailed.value && <p class="banner" role="alert">Čuvanje nije uspelo. Ne zatvaraj prozor: u kartici „Tok turnira“ izaberi „Prenesi na drugi uređaj“ da sačuvaš kopiju, pa proveri slobodan prostor na disku.</p>}
        {temporary.value && <p class="banner info">Ovo je samo pregled i turniri se ovde ne čuvaju. Za pravi turnir preuzmi Zreb.html na računar i otvori ga duplim klikom.</p>}
        {screen}
      </div>
      {current.value && <PrintSheet t={current.value} />}
      {tab !== 'sala' && <NoticeBar />}
      <DialogHost />
    </>
  );
}

function TournamentShell({ t, tab }: { t: Tournament; tab: string }) {
  useEffect(() => { document.title = `${t.name} | Žreb`; return () => { document.title = 'Žreb'; }; }, [t.name]);
  if (tab === 'sala') return <HallScreen t={t} />;
  return (
    <>
      <header class="bar">
        <BackLink />
        <a class="bar-logo" href="#/" tabIndex={-1} aria-hidden="true"><Logo /></a>
        <input class="title" aria-label="Naziv turnira" defaultValue={t.name} key={t.name} maxLength={60}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={(e) => {
            const name = cleanName(e.currentTarget.value);
            if (!name) e.currentTarget.value = t.name;
            else if (name !== t.name) change((x) => ({ ...x, name }));
          }} />
        <nav aria-label="Delovi turnira">
          {TABS.map(([key, text]) => <a key={key} href={`#/t/${t.id}/${key}`} aria-current={tab === key ? 'page' : undefined}>{text}</a>)}
        </nav>
        <div class="bar-end">
          {canUndo() && <button class="icon-btn" aria-label="Poništi poslednju radnju" title="Poništi (Ctrl+Z)" onClick={undo}><Icon name="undo" /></button>}
          <a class="btn" href={`#/t/${t.id}/sala`} aria-label="Prikaz za salu"><Icon name="screen" /> <span class="wide">Prikaz za salu</span></a>
        </div>
      </header>
      {tab === 'runda' ? <RoundScreen key={t.id} t={t} /> : tab === 'tok' ? <FlowScreen t={t} /> : <PlayersScreen key={t.id} t={t} />}
    </>
  );
}

function NoticeBar() {
  const at = route.value;
  // Prelazak na drugi ekran sklanja staro obaveštenje, ali ne i ono koje je taj prelazak najavilo.
  useEffect(() => () => {
    if (notice.value && Date.now() - notice.value.key > 400) dismissNotice();
  }, [at]);
  const n = notice.value;
  const t = current.value;
  const target = n?.setsFor && t ? t.rounds[n.setsFor.round]?.matches.find((m) => m.id === n.setsFor!.matchId) : undefined;
  return (
    <div class="notice-wrap" aria-live="polite">
      {n && (
        <div class={`notice ${n.error ? 'error' : ''}`} key={n.key}>
          <span>{n.text}</span>
          {target?.result && t && (
            <SetChips t={t} m={target} onPick={(loserSets) => {
              change((x) => T.setResult(x, n.setsFor!.round, target.id, { winner: target.result!.winner, how: 'played', ...(loserSets === undefined ? {} : { loserSets }) }), { silent: true, keepNotice: true });
            }} />
          )}
          {n.undo && <button class="notice-btn" onClick={undo}>Poništi</button>}
          <button class="icon-btn" aria-label="Zatvori obaveštenje" onClick={dismissNotice}><Icon name="close" size={16} /></button>
        </div>
      )}
    </div>
  );
}
