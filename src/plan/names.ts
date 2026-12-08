const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f]/g;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function sanitizeName(name: string): string {
  let s = name.replace(FORBIDDEN, '').trim().slice(0, 80).replace(/[. ]+$/, '');
  if (!s) return 'Naamloos';
  if (RESERVED.test(s)) s += '_';
  return s;
}

/** Returns a name not yet in `taken` (case-insensitive) and records it. Appends " (2)", " (3)"… before the extension. */
export function uniqueName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  let candidate = name, i = 1;
  while (taken.has(candidate.toLowerCase())) candidate = `${base} (${++i})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}
