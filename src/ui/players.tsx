import { useMemo, useRef, useState } from 'preact/hooks';
import { eliminationPlan, estimateMinutes } from '../core/estimate';
import { label, nameKey, nextTag, parseNames, searchKey, cleanName, MAX_NAME } from '../core/names';
import { newId } from '../core/random';
import * as T from '../core/tournament';
import { durationText, freeText, matchesText, playersText, roundsText } from '../core/text';
import type { Player, Settings, Tournament } from '../core/types';
import { setPref } from '../data/db';
import { change, dropList, lists, notify, playDraw, storeList } from '../state';
import { Choice, closeDialog, confirmAction, DialogHead, Fields, Icon, Menu, openDialog, Stepper } from './common';
import { go } from './router';

export function PlayersScreen({ t }: { t: Tournament }) {
  const [query, setQuery] = useState('');
  const started = t.rounds.length > 0;
  const losers = useMemo(() => {
    const out = new Set<string>();
    if (t.settings.format === 'elimination') for (const r of t.rounds) for (const m of r.matches) { const l = T.loserOf(m); if (l) out.add(l); }
    return out;
  }, [t]);
  const shown = query ? t.players.filter((p) => searchKey(label(p)).includes(searchKey(query))) : t.players;
  const state = (p: Player) => (p.withdrawn ? 'predaja' : losers.has(p.id) ? 'van turnira' : '');

  return (
    <main class="players">
      <section>
        <div class="players-head">
          <h1>{playersText(t.players.length)}</h1>
          <Menu label="Liste igrača">
            {t.players.length > 0 && <button onClick={() => openDialog(<SaveList t={t} />)}>Sačuvaj kao listu</button>}
            <button onClick={() => openDialog(<Lists t={t} />)}>Sačuvane liste</button>
            {!started && t.players.length > 0 && (
              <button class="danger" onClick={() => confirmAction({
                title: 'Ukloni sve igrače?', text: `Sa spiska se uklanja ${playersText(t.players.length)}. Radnja može da se poništi.`,
                action: 'Ukloni sve', onConfirm: () => change((x) => ({ ...x, players: [] })) && notify({ text: 'Svi igrači su uklonjeni.', undo: true }),
              })}>Ukloni sve igrače</button>
            )}
          </Menu>
        </div>
        <AddPlayer t={t} />
        {t.players.length > 12 && (
          <input class="search" type="search" placeholder="Pronađi igrača" aria-label="Pronađi igrača" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
        )}
        {t.players.length > 0 ? (
          <ol class="p-list">
            {shown.map((p) => (
              <li key={p.id}>
                <button class={`p-item ${state(p) ? 'out' : ''}`} onClick={() => openDialog(<EditPlayer t={t} p={p} />)}>
                  <span class="p-num">{t.players.indexOf(p) + 1}</span>
                  <span class="p-name">{label(p)}</span>
                  {state(p) && <span class="p-state">{state(p)}</span>}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <div class="empty">
            <p>Upiši prvo ime i pritisni Enter, ili nalepi ceo spisak iz poruke, Worda ili Excela.</p>
            {lists.value.length > 0 && <button class="btn" onClick={() => openDialog(<Lists t={t} />)}>Učitaj sačuvanu listu</button>}
          </div>
        )}
        {query && !shown.length && <p class="soft">Nijedan igrač ne odgovara pretrazi „{query}“.</p>}
      </section>
      <SettingsPanel t={t} />
    </main>
  );
}

/* ---------- Dodavanje ---------- */

function add(t: Tournament, players: Player[]) {
  if (t.rounds.length) return openDialog(<LateEntry t={t} players={players} />);
  if (change((x) => ({ ...x, players: [...x.players, ...players] })) && players.length > 1)
    notify({ text: `Dodato: ${playersText(players.length)}.`, undo: true });
}

function AddPlayer({ t }: { t: Tournament }) {
  const [name, setName] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const clean = cleanName(name);
  const twin = clean ? t.players.find((p) => nameKey(p.name) === nameKey(clean)) : undefined;
  const closed = t.rounds.length > 0 && !Object.values(T.lateOptions(t)).some(Boolean);

  const save = () => {
    if (!clean) return input.current!.focus();
    add(t, [T.newPlayer(clean, twin ? nextTag(clean, t.players) : undefined)]);
    setName('');
    input.current!.focus();
  };
  if (closed)
    return <p class="note">{T.isFinished(t) ? 'Turnir je završen.' : 'Novi igrači više ne mogu da uđu, jer je eliminacija odmakla.'}</p>;

  return (
    <Fields class="add" onSubmit={save}>
      <div class="add-row">
        <input
          ref={input} autofocus={!t.players.length} value={name} maxLength={MAX_NAME} placeholder="Ime i prezime" aria-label="Ime i prezime"
          autocomplete="off" enterkeyhint="done" onInput={(e) => setName(e.currentTarget.value)}
          onPaste={(e) => {
            const text = e.clipboardData?.getData('text') ?? '';
            if (parseNames(text).length < 2) return;
            e.preventDefault();
            openDialog(<PasteList t={t} initial={text} />);
          }}
        />
        <button class="btn" data-submit>{twin ? 'Dodaj ipak' : 'Dodaj'}</button>
        <button class="btn" type="button" onClick={() => openDialog(<PasteList t={t} />)}>Nalepi spisak</button>
      </div>
      <p class="warn" aria-live="polite">
        {twin && `„${label(twin)}“ je već na spisku. Ako je to druga osoba, dodaće se sa oznakom (${nextTag(clean, t.players)}).`}
      </p>
    </Fields>
  );
}

function PasteList({ t, initial = '' }: { t: Tournament; initial?: string }) {
  const [text, setText] = useState(initial);
  const [keepTwins, setKeepTwins] = useState(false);
  const { fresh, twins } = useMemo(() => {
    const seen = new Set(t.players.map((p) => nameKey(p.name)));
    const fresh: string[] = [];
    const twins: string[] = [];
    for (const n of parseNames(text)) {
      const k = nameKey(n);
      (seen.has(k) ? twins : fresh).push(n);
      seen.add(k);
    }
    return { fresh, twins };
  }, [text, t]);
  const total = fresh.length + (keepTwins ? twins.length : 0);
  const save = () => {
    const out: Player[] = fresh.map((n) => T.newPlayer(n));
    if (keepTwins) for (const n of twins) out.push(T.newPlayer(n, nextTag(n, [...t.players, ...out])));
    closeDialog();
    if (out.length) add(t, out);
  };
  return (
    <>
      <DialogHead>Nalepi spisak igrača</DialogHead>
      <label class="stack">
        <span class="soft">Jedno ime po redu. Redni brojevi i crtice se uklanjaju sami.</span>
        <textarea rows={9} autofocus value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={'1. Marko Petrović\n2. Jelena Stojanović'} />
      </label>
      {twins.length > 0 && (
        <div class="note">
          <p>Već na spisku ili se ponavlja: {twins.join(', ')}.</p>
          <label class="check"><input type="checkbox" checked={keepTwins} onChange={(e) => setKeepTwins(e.currentTarget.checked)} /> To su druge osobe, dodaj ih sa oznakom</label>
        </div>
      )}
      <div class="dialog-actions">
        <button class="btn" onClick={closeDialog}>Odustani</button>
        <button class="btn primary" onClick={save}>{total ? `Dodaj ${playersText(total)}` : 'Zatvori'}</button>
      </div>
    </>
  );
}

function LateEntry({ t, players }: { t: Tournament; players: Player[] }) {
  const o = T.lateOptions(t);
  const free = T.currentRound(t)!.matches.filter(T.isBye).length;
  const enter = (how: keyof T.LateOptions) => {
    closeDialog();
    // Nov žreb se radi jednom, tek kada su svi zakasneli upisani.
    const ok = change((x) =>
      how === 'redraw'
        ? T.addLatePlayer({ ...x, players: [...x.players, ...players.slice(1)] }, players[0], 'redraw')
        : players.reduce((acc, p) => T.addLatePlayer(acc, p, how), x),
    );
    if (!ok) return;
    if (how === 'redraw') playDraw();
    notify({ text: how === 'nextRound' ? 'Ulazak od sledeće runde je upisan.' : how === 'redraw' ? 'Parovi su ponovo izvučeni.' : 'Upareno sa slobodnim igračem.', undo: true });
    if (how !== 'nextRound') go(`/t/${t.id}/runda`);
  };
  return (
    <>
      <DialogHead>{players.length === 1 ? `${players[0].name} kasni` : `Kasni ${playersText(players.length)}`}</DialogHead>
      <p>Runda je već izvučena. Kako da uđe u turnir?</p>
      <div class="options">
        {o.joinFree && free >= players.length && <button onClick={() => enter('joinFree')}><strong>Upari sa slobodnim igračem</strong><span>Ostali parovi se ne menjaju.</span></button>}
        {o.redraw && <button onClick={() => enter('redraw')}><strong>Izvuci rundu ponovo</strong><span>Svi parovi se menjaju. Još nema unetih rezultata.</span></button>}
        {o.nextRound && <button onClick={() => enter('nextRound')}><strong>Uključi od sledeće runde</strong><span>Trenutna runda ostaje ista.</span></button>}
      </div>
      {o.joinFree && free < players.length && !o.redraw && !o.nextRound && <p class="note">Slobodnih igrača ima samo {free}. Dodaj najviše toliko igrača.</p>}
    </>
  );
}

/* ---------- Izmena ---------- */

function EditPlayer({ t, p }: { t: Tournament; p: Player }) {
  const started = t.rounds.length > 0;
  const round = T.currentRound(t);
  const canRedraw = started && !T.isFinished(t) && !T.roundHasResults(round!);
  const canLeave = started && !p.withdrawn && !T.isFinished(t) && T.qualified({ ...t, rounds: t.settings.format === 'open' ? t.rounds : t.rounds.slice(0, -1) }).includes(p.id)
    && !round!.matches.some((m) => T.loserOf(m) === p.id && t.settings.format === 'elimination');
  const run = (fn: (x: Tournament) => Tournament, text: string) => {
    closeDialog();
    if (change(fn)) notify({ text, undo: true });
  };
  return (
    <>
      <DialogHead>Izmeni igrača</DialogHead>
      <Fields onSubmit={(value) => { if (change((x) => T.editPlayer(x, p.id, value('name'), value('tag')))) closeDialog(); }}>
        <label class="stack"><span>Ime i prezime</span><input name="name" defaultValue={p.name} maxLength={MAX_NAME} required /></label>
        <label class="stack"><span>Oznaka <span class="soft">(za imenjake, npr. smer ili klub)</span></span><input name="tag" defaultValue={p.tag ?? ''} maxLength={20} /></label>
        <div class="dialog-actions">
          {!started && <button type="button" class="btn danger left" onClick={() => run((x) => T.removePlayer(x, p.id), `Uklonjeno sa spiska: ${label(p)}.`)}>Ukloni</button>}
          <button class="btn primary" data-submit>Sačuvaj</button>
        </div>
      </Fields>
      {canLeave && (
        <div class="options">
          <button onClick={() => run((x) => T.withdraw(x, p.id), `${label(p)} odustaje od turnira.`)}>
            <strong>Igrač odustaje</strong><span>Protivnik prolazi bez igre, ako meč nije završen.</span>
          </button>
          {canRedraw && (
            <button onClick={() => run((x) => T.withdrawAndRedraw(x, p.id), `${label(p)} odustaje. Parovi su ponovo izvučeni.`)}>
              <strong>Odustaje, izvuci rundu ponovo</strong><span>Moguće dok nema unetih rezultata.</span>
            </button>
          )}
        </div>
      )}
      {p.withdrawn && t.settings.format === 'open' && !T.isFinished(t) && (
        <div class="options"><button onClick={() => run((x) => T.rejoin(x, p.id), `${label(p)} igra od sledeće runde.`)}><strong>Vrati u turnir</strong><span>Igra od sledeće runde.</span></button></div>
      )}
    </>
  );
}

/* ---------- Sačuvane liste ---------- */

function SaveList({ t }: { t: Tournament }) {
  return (
    <Fields onSubmit={async (value) => {
      const name = cleanName(value('name'));
      if (!name) return notify({ text: 'Upiši naziv liste.', error: true });
      const same = lists.value.find((l) => l.name.toLowerCase() === name.toLowerCase());
      await storeList({ id: same?.id ?? newId(), name, updatedAt: Date.now(), players: t.players.map(({ name, tag }) => ({ name, ...(tag ? { tag } : {}) })) });
      closeDialog();
      notify({ text: same ? `Lista „${name}“ je zamenjena novim spiskom.` : `Lista „${name}“ je sačuvana.` });
    }}>
      <DialogHead>Sačuvaj kao listu</DialogHead>
      <label class="stack"><span>Naziv liste</span><input name="name" required maxLength={MAX_NAME} autofocus placeholder="Studentska ekipa" /></label>
      <p class="soft">Ako lista sa tim nazivom postoji, zamenjuje je ovaj spisak ({playersText(t.players.length)}).</p>
      <div class="dialog-actions"><button class="btn" type="button" onClick={closeDialog}>Odustani</button><button class="btn primary" data-submit>Sačuvaj listu</button></div>
    </Fields>
  );
}

function Lists({ t }: { t: Tournament }) {
  const load = (id: string) => {
    const list = lists.value.find((l) => l.id === id)!;
    const known = new Set(t.players.map((p) => `${nameKey(p.name)}|${p.tag ?? ''}`));
    const fresh = list.players.filter((p) => !known.has(`${nameKey(p.name)}|${p.tag ?? ''}`));
    closeDialog();
    if (!fresh.length) return notify({ text: 'Svi igrači sa te liste su već na spisku.' });
    add(t, fresh.map((p) => T.newPlayer(p.name, p.tag)));
  };
  return (
    <>
      <DialogHead>Sačuvane liste</DialogHead>
      {lists.value.length ? (
        <ul class="saved">
          {lists.value.map((l) => (
            <li key={l.id}>
              <button class="saved-main" onClick={() => load(l.id)}><strong>{l.name}</strong><span class="soft">{playersText(l.players.length)}</span></button>
              <button class="icon-btn" aria-label={`Obriši listu ${l.name}`} onClick={() => confirmAction({
                title: 'Obriši listu?', text: `Lista „${l.name}“ biće trajno obrisana. Turniri ostaju netaknuti.`, action: 'Obriši listu', onConfirm: () => dropList(l.id),
              })}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
      ) : <p>Još nema sačuvanih lista. Unesi igrače, pa u istom meniju izaberi „Sačuvaj kao listu“.</p>}
    </>
  );
}

/* ---------- Podešavanja ---------- */

function SettingsPanel({ t }: { t: Tournament }) {
  const s = t.settings;
  const n = t.players.length;
  const started = t.rounds.length > 0;
  const set = (patch: Partial<Settings>) => {
    if (change((x) => T.changeSettings(x, patch))) setPref('podesavanja', { ...s, ...patch });
  };
  const draw = () => {
    if (!change((x) => T.drawNextRound(x))) return;
    playDraw();
    go(`/t/${t.id}/runda`);
  };
  return (
    <aside class="settings">
      <Choice stacked label="Format" value={s.format} disabled={started} onChange={(format) => set({ format })} options={[
        { value: 'elimination', label: 'Eliminacija', hint: 'Poraženi ispada, pobednici se ponovo izvlače.' },
        { value: 'open', label: 'Svi igraju', hint: 'Niko ne ispada, vodi se tabela. Igraš koliko rundi želiš.' },
      ]} />
      {s.format === 'elimination' && (
        <Choice stacked label="Slobodan prolaz (BYE)" value={s.byeRule} disabled={started} onChange={(byeRule) => set({ byeRule })} options={[
          { value: 'first', label: 'Samo u prvoj rundi', hint: 'Niko ne stiže do finala bez polufinala.' },
          { value: 'spread', label: 'Najviše jedan po rundi', hint: 'Manje čekanja na početku.' },
        ]} />
      )}
      <Stepper label="Broj stolova" value={s.tables} min={1} max={50} onChange={(tables) => set({ tables })} />
      <Stepper label="Dobijenih setova" value={s.setsToWin} min={2} max={4} onChange={(v) => set({ setsToWin: v as 2 | 3 | 4 })} />
      <Stepper label="Trajanje meča" value={s.minutes} min={5} max={90} step={5} unit="min" onChange={(minutes) => set({ minutes })} />
      {started ? (
        <a class="btn big" href={`#/t/${t.id}/runda`}>Nazad na rundu</a>
      ) : (
        <>
          <p class="plan" aria-live="polite">{n < 2 ? 'Za žreb su potrebna najmanje dva igrača.' : plan(n, s)}</p>
          <button class="btn primary big" onClick={draw}>Izvuci parove</button>
        </>
      )}
    </aside>
  );
}

/** Rečenica koja pre žreba kaže tačno šta će se desiti. */
function plan(n: number, s: Settings): string {
  const time = durationText(estimateMinutes(n, s));
  if (s.format === 'open')
    return `Prva runda: ${matchesText(Math.floor(n / 2))}${n % 2 ? ' i 1 slobodan igrač' : ''}, oko ${time}.`;
  const rounds = eliminationPlan(n, s.byeRule);
  const late = rounds.findIndex((r, i) => i > 0 && r.byes > 0 && r.matches === 1);
  return (
    `Prva runda: ${matchesText(rounds[0].matches)}${rounds[0].byes ? ` i ${freeText(rounds[0].byes)}` : ''}. ` +
    `Ukupno ${roundsText(rounds.length)} i ${matchesText(n - 1)}, oko ${time}.` +
    (late > 0 ? ' Pažnja: sa ovim brojem igrača neko ulazi u finale bez polufinala.' : '')
  );
}

