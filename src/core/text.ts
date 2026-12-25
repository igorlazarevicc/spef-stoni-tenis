/** Oblik imenice uz broj: 1 meč, 2 meča, 5 mečeva. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  const form = d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
  return `${n} ${form}`;
}

export const matchesText = (n: number) => plural(n, 'meč', 'meča', 'mečeva');
export const playersText = (n: number) => plural(n, 'igrač', 'igrača', 'igrača');
export const roundsText = (n: number) => plural(n, 'runda', 'runde', 'rundi');
export const tablesText = (n: number) => plural(n, 'sto', 'stola', 'stolova');
export const freeText = (n: number) => plural(n, 'slobodan igrač', 'slobodna igrača', 'slobodnih igrača');

export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ');
}

const two = (n: number) => String(n).padStart(2, '0');
export const dateText = (ms: number) => {
  const d = new Date(ms);
  return `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()}.`;
};
export const timeText = (ms: number) => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};
