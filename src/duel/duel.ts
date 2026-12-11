const START = 1000;
const K = 32;

export interface Duel {
  /** The next two photos to choose between, or null when every pair has been shown. */
  next(): [string, string] | null;
  pick(winner: string, loser: string): void;
  /** "Both equally nice": nothing changes, but the pair does not come back. */
  skip(a: string, b: string): void;
  /** These photos no longer take part (removed from the sorting, or they cannot be shown). The others keep their standing. */
  drop(ids: readonly string[]): void;
  /** Best first. */
  ranking(): string[];
  /** How many duels were decided so far. */
  readonly rounds: number;
}

/** How many duels are worth playing for a pool: enough to see a top, never endless. */
export const duelsFor = (pool: number) => Math.min(40, Math.max(6, Math.round(pool * 1.3)));

/** At most `cap` items spread evenly over the list (first and last included), so a big folder is covered from start to end. */
export function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  return Array.from({ length: cap }, (_, i) => list[Math.round((i * (list.length - 1)) / (cap - 1))]);
}

/**
 * Chooses the best photos by letting two of them compete again and again (Elo, like chess ratings).
 * The photo that has been compared least goes next, against one of about the same rating it has not met yet.
 */
export function createDuel(ids: readonly string[], rand: () => number = Math.random): Duel {
  const rating = new Map(ids.map((id) => [id, START]));
  const played = new Map(ids.map((id) => [id, 0]));
  const wins = new Map(ids.map((id) => [id, 0]));
  const met = new Set<string>();
  const key = (a: string, b: string) => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
  let rounds = 0;
  const gone = new Set<string>();
  const taking = () => ids.filter((id) => !gone.has(id));
  const pickRandom = <T>(list: T[]) => list[Math.floor(rand() * list.length)];

  return {
    get rounds() { return rounds; },
    next() {
      const order = taking().sort((a, b) => played.get(a)! - played.get(b)!);
      for (let from = 0; from < order.length; from++) {
        const fewest = played.get(order[from])!;
        const tied = order.filter((id, i) => i >= from && played.get(id) === fewest);
        for (const a of [...tied].sort(() => rand() - 0.5).concat(order.slice(from + tied.length))) {
          const rivals = taking().filter((b) => b !== a && !met.has(key(a, b)));
          if (!rivals.length) continue;
          const gap = (b: string) => Math.abs(rating.get(a)! - rating.get(b)!);
          const best = Math.min(...rivals.map(gap));
          const close = rivals.filter((b) => gap(b) === best);
          const fewestAmong = Math.min(...close.map((b) => played.get(b)!));
          const b = pickRandom(close.filter((x) => played.get(x) === fewestAmong));
          return rand() < 0.5 ? [a, b] : [b, a];
        }
      }
      return null;
    },
    pick(winner, loser) {
      met.add(key(winner, loser));
      const expected = 1 / (1 + 10 ** ((rating.get(loser)! - rating.get(winner)!) / 400));
      rating.set(winner, rating.get(winner)! + K * (1 - expected));
      rating.set(loser, rating.get(loser)! - K * (1 - expected));
      for (const id of [winner, loser]) played.set(id, played.get(id)! + 1);
      wins.set(winner, wins.get(winner)! + 1);
      rounds++;
    },
    skip(a, b) { met.add(key(a, b)); },
    drop(list) { list.forEach((id) => gone.add(id)); },
    ranking() {
      return taking().sort((a, b) => rating.get(b)! - rating.get(a)! || wins.get(b)! - wins.get(a)! || ids.indexOf(a) - ids.indexOf(b));
    },
  };
}
