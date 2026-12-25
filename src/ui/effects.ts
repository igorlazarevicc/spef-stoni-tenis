import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { secureRng } from '../core/random';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const SPIN = 350;
const SETTLE = 850;

/**
 * Animacija žreba: imena se mešaju, pa jedno po jedno sleću na svoje mesto.
 * Pravi parovi su već određeni; animacija ih samo otkriva. Klik ili taster je preskače.
 */
export function useDrawReveal(trigger: number, pool: string[], slots: number, freshOnMount = false) {
  const seen = useRef(freshOnMount ? NaN : trigger);
  const [elapsed, setElapsed] = useState(Infinity);

  useLayoutEffect(() => {
    if (trigger === seen.current) return;
    seen.current = trigger;
    if (calm()) return;
    const began = performance.now();
    let timer = 0;
    const stop = () => {
      clearInterval(timer);
      removeEventListener('pointerdown', skip, true);
      removeEventListener('keydown', skip, true);
      setElapsed(Infinity);
    };
    const skip = (e: Event) => { e.preventDefault(); e.stopPropagation(); stop(); swallowClick(e); };
    const tick = () => {
      const t = performance.now() - began;
      if (t > SPIN + SETTLE) stop();
      else setElapsed(t);
    };
    tick();
    timer = window.setInterval(tick, 55);
    addEventListener('pointerdown', skip, true);
    addEventListener('keydown', skip, true);
    return stop;
  }, [trigger]);

  const running = elapsed !== Infinity;
  const settled = (slot: number) => !running || elapsed > SPIN + (slot / Math.max(1, slots)) * SETTLE;
  return { running, settled, show: (name: string, slot: number) => (settled(slot) ? name : pool[secureRng(pool.length)]) };
}

/** Dodir koji preskače animaciju ne sme istovremeno da upiše pobednika. */
function swallowClick(e: Event) {
  if (e.type !== 'pointerdown') return;
  const stop = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, true), 500);
}

/** Kartice sa data-flip klize na novo mesto umesto da preskoče. */
export function useFlip(deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  const rects = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    const items = ref.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [];
    const base = ref.current?.getBoundingClientRect();
    if (!base) return;
    const animate = !calm() && items.length < 80;
    items.forEach((el) => {
      const r = el.getBoundingClientRect();
      // Pozicije su relativne u odnosu na kontejner, da skrolovanje ne bi pokrenulo pomeranje.
      const now = new DOMRect(r.x - base.x, r.y - base.y, r.width, r.height);
      const id = el.dataset.flip!;
      next.set(id, now);
      const old = rects.current.get(id);
      if (!animate || !old) return;
      const dx = old.x - now.x;
      const dy = old.y - now.y;
      if (Math.abs(dx) + Math.abs(dy) < 2) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)',
      });
    });
    rects.current = next;
  }, deps);
  return ref;
}
