import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

const PATHS: Record<string, string> = {
  check: 'M4 12.5l5.2 5.2L20 7',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6',
  screen: 'M3 5h18v11H3zM9 20h6M12 16v4',
  back: 'M15 5l-7 7 7 7',
};

export const Icon = ({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) => (
  <svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

/* ---------- Dijalozi ---------- */

const dialog = signal<ComponentChildren>(null);
export const openDialog = (content: ComponentChildren) => (dialog.value = content);
export const closeDialog = () => (dialog.value = null);

export function DialogHost() {
  const ref = useRef<HTMLDialogElement>(null);
  const content = dialog.value;
  useEffect(() => {
    if (content && !ref.current!.open) ref.current!.showModal();
    if (!content && ref.current!.open) ref.current!.close();
  }, [content]);
  return (
    <dialog
      ref={ref}
      onClose={closeDialog}
      onMouseDown={(e) => e.target === ref.current && closeDialog()}
    >
      {content && <div class="dialog-body">{content}</div>}
    </dialog>
  );
}

export function DialogHead({ children }: { children: ComponentChildren }) {
  return (
    <header class="dialog-head">
      <h2>{children}</h2>
      <button type="button" class="icon-btn" aria-label="Zatvori" onClick={closeDialog}><Icon name="close" /></button>
    </header>
  );
}

/** Potvrda pre radnje koja briše podatke. */
export function confirmAction(o: { title: string; text: string; action: string; onConfirm: () => void }) {
  openDialog(
    <>
      <DialogHead>{o.title}</DialogHead>
      <p>{o.text}</p>
      <div class="dialog-actions">
        <button class="btn" onClick={closeDialog} autofocus>Odustani</button>
        <button class="btn danger" onClick={() => { closeDialog(); o.onConfirm(); }}>{o.action}</button>
      </div>
    </>,
  );
}

/* ---------- Kontrole ---------- */

export function Stepper(p: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (n: number) => void }) {
  const step = p.step ?? 1;
  const set = (n: number) => p.onChange(Math.min(p.max, Math.max(p.min, n)));
  return (
    <div class="field-row">
      <span id={`l-${p.label}`}>{p.label}</span>
      <div class="stepper" role="group" aria-labelledby={`l-${p.label}`}>
        <button aria-label="Manje" onClick={() => set(p.value - step)}><Icon name="minus" /></button>
        <output>{p.value}{p.unit && ` ${p.unit}`}</output>
        <button aria-label="Više" onClick={() => set(p.value + step)}><Icon name="plus" /></button>
      </div>
    </div>
  );
}

export function Choice<T extends string | number>(p: {
  label: string; value: T; disabled?: boolean; stacked?: boolean;
  options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset class={`choice ${p.stacked ? 'stacked' : ''}`} disabled={p.disabled}>
      <legend>{p.label}</legend>
      <div class="choice-options">
        {p.options.map((o) => (
          <label key={o.value} class={o.value === p.value ? 'on' : ''}>
            <input type="radio" name={p.label} checked={o.value === p.value} onChange={() => p.onChange(o.value)} />
            <span>{o.label}</span>
            {o.hint && <small>{o.hint}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Menu({ label, children }: { label: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !d.contains(e.target as Node)) d.open = false;
    };
    addEventListener('pointerdown', close);
    addEventListener('keydown', close);
    return () => { removeEventListener('pointerdown', close); removeEventListener('keydown', close); };
  }, []);
  return (
    <details class="menu" ref={ref}>
      <summary class="icon-btn" aria-label={label}><Icon name="more" /></summary>
      <div class="menu-list" onClick={() => (ref.current!.open = false)}>{children}</div>
    </details>
  );
}

/**
 * Grupa polja koja se potvrđuje tasterom Enter ili dugmetom sa data-submit.
 * Namerno nije <form>: ugrađeni pregledi HTML fajlova blokiraju slanje formi, pa unos ne bi radio.
 */
export function Fields(p: { class?: string; onSubmit: (value: (name: string) => string) => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const run = () => p.onSubmit((name) => ref.current!.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? '');
  return (
    <div
      ref={ref} class={`fields ${p.class ?? ''}`}
      onClick={(e) => (e.target as HTMLElement).closest('[data-submit]') && run()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.isComposing || !(e.target as HTMLElement).matches('input')) return;
        e.preventDefault();
        run();
      }}
    >
      {p.children}
    </div>
  );
}
