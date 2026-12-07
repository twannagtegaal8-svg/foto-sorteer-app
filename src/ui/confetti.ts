const COLORS = ['#ffc233', '#eba90e', '#2b5cff', '#0f1e3a']; // the site's own colours

/** A short burst of paper from the given element. Does nothing when the person prefers less motion. */
export function confetti(from: Element) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const r = from.getBoundingClientRect();
  const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
  for (let i = 0; i < 28; i++) {
    const p = document.createElement('i');
    p.setAttribute('aria-hidden', 'true');
    const w = 6 + Math.random() * 7;
    Object.assign(p.style, { position: 'fixed', left: `${x0}px`, top: `${y0}px`, width: `${w}px`, height: `${w * (Math.random() < 0.5 ? 1 : 0.45)}px`, background: COLORS[i % COLORS.length], borderRadius: Math.random() < 0.3 ? '50%' : '2px', zIndex: '70', pointerEvents: 'none' });
    document.body.append(p);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, speed = 160 + Math.random() * 260;
    const dx = Math.cos(angle) * speed, up = Math.sin(angle) * speed;
    const spin = (Math.random() - 0.5) * 900;
    p.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.6}px, ${up}px) rotate(${spin * 0.5}deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${up + 380}px) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: 1300 + Math.random() * 700, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' }).finished.then(() => p.remove(), () => p.remove());
  }
}
