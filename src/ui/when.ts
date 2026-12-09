/** "6 december 2026" for a moment in time. */
export const when = (ms: number) => new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

/** "vandaag om 21:32", "gisteren om 21:32" or "6 december 2026" for a moment in time. */
export function whenShort(ms: number, now = Date.now()): string {
  const d = new Date(ms), t = d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date(now)) - day(d)) / 86_400_000);
  return diff === 0 ? `vandaag om ${t}` : diff === 1 ? `gisteren om ${t}` : `${when(ms)} om ${t}`;
}
