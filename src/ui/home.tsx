import { useRef } from 'preact/hooks';
import { champion, currentRound, isFinished, nameOf } from '../core/tournament';
import { roundName } from '../core/standings';
import { dateText, playersText, plural } from '../core/text';
import type { Tournament } from '../core/types';
import { importBackup, makeBackup } from '../data/backup';
import { download } from '../export/csv';
import { lists, load, newTournament, notify, removeTournament, setTheme, theme, tournaments, type Theme } from '../state';
import { go } from './router';
import logo from './spef-logo.png';
import { Choice, confirmAction, Icon, Menu } from './common';

const status = (t: Tournament) => {
  const winner = champion(t);
  if (winner) return `Pobednik: ${nameOf(t, winner)}`;
  if (isFinished(t)) return 'Završen';
  return currentRound(t) ? roundName(t, t.rounds.length - 1) : 'Unos igrača';
};

export function Home() {
  const file = useRef<HTMLInputElement>(null);
  const start = (from?: Tournament) => {
    const t = newTournament(from);
    go(`/t/${t.id}/igraci`);
  };
  const running = tournaments.value.filter((t) => !isFinished(t));
  const done = tournaments.value.filter(isFinished);

  const row = (t: Tournament) => (
    <li key={t.id} class="t-row">
      <a href={`#/t/${t.id}/${t.rounds.length ? (isFinished(t) ? 'tok' : 'runda') : 'igraci'}`}>
        <strong>{t.name}</strong>
        <span>{status(t)}</span>
        <span class="soft">{playersText(t.players.length)}</span>
        <time class="soft">{dateText(t.createdAt)}</time>
      </a>
      <Menu label={`Radnje za ${t.name}`}>
        <button onClick={() => start(t)}>Nov turnir sa istim igračima</button>
        <button class="danger" onClick={() => confirmAction({
          title: 'Obriši turnir?', text: `„${t.name}“ i svi njegovi rezultati biće trajno obrisani.`,
          action: 'Obriši turnir', onConfirm: () => removeTournament(t.id),
        })}>Obriši turnir</button>
      </Menu>
    </li>
  );

  const onFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const r = await importBackup(await f.text());
      await load();
      const parts = [
        r.added && `dodato: ${r.added}`, r.copies && `dodato kao kopija: ${r.copies}`,
        r.skipped && `već postoji: ${r.skipped}`, r.lists && plural(r.lists, 'lista', 'liste', 'lista'),
      ].filter(Boolean);
      notify({ text: `Uvoz je završen (${parts.join(', ') || 'fajl je prazan'}).` });
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    }
  };

  return (
    <>
    <header class="site-head"><Logo /></header>
    <main class="home">
      <section class="hero">
        <div class="hero-text">
          <span class="eyebrow">Žreb za stoni tenis</span>
          <h1>Turnir spreman za <span>par sekundi</span></h1>
          <p class="lead">Unesi igrače, izvuci parove i vodi turnir do finala. Radi i bez interneta.</p>
          <button class="btn primary big" onClick={() => start()}>Novi turnir</button>
        </div>
        <div class="hero-table" aria-hidden="true"><i class="ball" /></div>
      </section>

      {running.length > 0 && <section><h2>U toku</h2><ul class="t-list">{running.map(row)}</ul></section>}
      {done.length > 0 && <section><h2>Završeni</h2><ul class="t-list">{done.map(row)}</ul></section>}

      <section class="home-foot">
        <div>
          <p class="soft">Turniri se čuvaju samo u ovom browseru, na ovom uređaju. Pre brisanja podataka browsera ili prelaska na drugi računar sačuvaj rezervnu kopiju.</p>
          <div class="row">
            {tournaments.value.length + lists.value.length > 0 && (
              <button class="btn" onClick={() => download('Zreb rezervna kopija.json', makeBackup(tournaments.value, lists.value), 'application/json')}>
                Sačuvaj rezervnu kopiju
              </button>
            )}
            <button class="btn" onClick={() => file.current!.click()}>Uvezi rezervnu kopiju</button>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.currentTarget)} />
          </div>
        </div>
        <Choice<Theme> label="Izgled" value={theme.value} onChange={setTheme}
          options={[{ value: 'auto', label: 'Kao sistem' }, { value: 'light', label: 'Svetao' }, { value: 'dark', label: 'Taman' }]} />
      </section>
    </main>
    <footer class="site-foot">
      <div>
        <Logo />
        <p>Studentski parlament Elektronskog fakulteta u Nišu</p>
        <a href="https://spef.elfak.ni.ac.rs" target="_blank" rel="noopener">spef.elfak.ni.ac.rs</a>
      </div>
    </footer>
    </>
  );
}

export const Logo = () => <img class="logo" src={logo} alt="SPEF" width="450" height="189" />;

export const BackLink = () => (
  <a class="icon-btn" href="#/" aria-label="Svi turniri"><Icon name="back" /></a>
);
