import { signal } from '@preact/signals';

const read = () => location.hash.replace(/^#/, '') || '/';
export const route = signal(read());
addEventListener('hashchange', () => {
  route.value = read();
  scrollTo(0, 0);
});
export const go = (path: string) => (location.hash = path);
