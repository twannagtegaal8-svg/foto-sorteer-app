const S = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
const P: Record<string, string> = {
  folder: `<path ${S} d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
  folderFill: '<path fill="currentColor" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  check: `<path ${S} d="M5 12.5l4.2 4.2L19 7"/>`,
  user: `<circle ${S} cx="12" cy="8" r="4"/><path ${S} d="M4 20c1-4 4-6 8-6s7 2 8 6"/>`,
  video: `<rect ${S} x="3" y="6" width="13" height="12" rx="2"/><path fill="currentColor" d="M16 10l5-3v10l-5-3z"/>`,
  image: `<rect ${S} x="3" y="4" width="18" height="16" rx="2"/><circle fill="currentColor" cx="9" cy="10" r="1.5"/><path ${S} d="M4 18l5-5 4 4 3-3 4 4"/>`,
  info: `<circle ${S} cx="12" cy="12" r="9"/><path ${S} d="M12 11v6M12 7.5v.01"/>`,
  warn: `<path ${S} d="M12 3l10 18H2z"/><path ${S} d="M12 10v5M12 17.5v.01"/>`,
  close: `<path ${S} d="M6 6l12 12M18 6L6 18"/>`,
  prev: `<path ${S} d="M15 5l-7 7 7 7"/>`,
  next: `<path ${S} d="M9 5l7 7-7 7"/>`,
  pencil: `<path ${S} d="M4 20l4-1 11-11-3-3L5 16z"/>`,
  layers: `<path ${S} d="M12 3l9 5-9 5-9-5z"/><path ${S} d="M3 13l9 5 9-5"/>`,
  history: `<path ${S} d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path ${S} d="M3.5 4v4.5H8"/><path ${S} d="M12 8v4.5l3 1.8"/>`,
  users: `<circle ${S} cx="9" cy="8.5" r="3.5"/><path ${S} d="M2.5 20c.8-3.4 3.3-5 6.5-5s5.7 1.6 6.5 5"/><path ${S} d="M15.5 5.3a3.5 3.5 0 0 1 0 6.4M17.5 15.4c2 .6 3.4 2.1 4 4.6"/>`,
  help: `<circle ${S} cx="12" cy="12" r="9"/><path ${S} d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17v.01"/>`,
  zoom: `<circle ${S} cx="11" cy="11" r="6.5"/><path ${S} d="M16 16l4 4M11 8.5v5M8.5 11h5"/>`,
  upload: `<path ${S} d="M12 16V5M7 9l5-5 5 5M5 19h14"/>`,
};

/** Static trusted SVG markup only. */
export function icon(name: keyof typeof P | string, cls = 'i', size?: number): SVGElement {
  const wrap = document.createElement('span');
  wrap.innerHTML = `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"${size ? ` width="${size}" height="${size}"` : ''}>${P[name] ?? ''}</svg>`;
  return wrap.firstElementChild as SVGElement;
}
