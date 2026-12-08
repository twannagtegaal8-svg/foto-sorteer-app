export const TIMED_OUT = Symbol('timed-out');
/** Resolves with the promise's value, or TIMED_OUT after `ms`. Never rejects because of the timer. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(TIMED_OUT), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** How many analyses in a row may time out before a model is given up on for the rest of the batch. */
export const MAX_TIMEOUTS_IN_A_ROW = 3;

/** Counts time-outs: a slow moment is forgiven, a model that keeps hanging is given up on. `total` only ever grows. */
export function createStrikes(limit = MAX_TIMEOUTS_IN_A_ROW) {
  let row = 0, total = 0;
  return {
    /** A time-out happened; true when that was one too many in a row. */
    hit: () => { total++; return ++row >= limit; },
    ok: () => { row = 0; },
    reset: () => { row = 0; },
    total: () => total,
  };
}
