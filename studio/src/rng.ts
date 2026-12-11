/** Small seeded random generator, so a production is reproducible and a revision (new seed) really differs. */
export function rng(seed: number): { next(): number; pick<T>(a: readonly T[]): T; shuffle<T>(a: readonly T[]): T[]; int(min: number, max: number): number } {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    pick: a => a[Math.floor(next() * a.length)],
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    shuffle: a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; },
  };
}
