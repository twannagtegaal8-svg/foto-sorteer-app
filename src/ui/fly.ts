const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Fly copies of the given tiles into the target element (a folder in the list), then resolve. */
export function flyTo(tiles: Element[], target: Element): Promise<void> {
  if (reduced() || !tiles.length) return Promise.resolve();
  const to = target.getBoundingClientRect();
  const runs = tiles.slice(0, 8).map((tile, i) => {
    const from = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true) as HTMLElement;
    ghost.classList.add('ghost');
    Object.assign(ghost.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: '0', zIndex: '60', pointerEvents: 'none' });
    document.body.append(ghost);
    (tile as HTMLElement).style.opacity = '0.25';
    const dx = to.left + 24 - (from.left + from.width / 2), dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const a = ghost.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 40}px) scale(.8) rotate(${i % 2 ? 6 : -6}deg)`, opacity: 1, offset: 0.4 },
      { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(0deg)`, opacity: 0.5 },
    ], { duration: 560, delay: i * 45, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' });
    return a.finished.then(() => ghost.remove(), () => ghost.remove());
  });
  return Promise.all(runs).then(() => undefined);
}
