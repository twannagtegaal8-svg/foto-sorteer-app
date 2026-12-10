/** One copy of a model, doing one job at a time. */
export interface Hand<I, O> { run(input: I): Promise<O>; stop?(): void }
export interface Pool<I, O> {
  run(input: I): Promise<O>;
  /** Give the memory of the extra copies back; they return with the next job. */
  rest(): void;
  /** Stop every copy, the first one too. */
  close(): void;
}

/**
 * Shares jobs over several copies of a model, so a computer with many cores looks at several photos at once.
 * The first copy is made right away (and downloads the model); the others follow once there is work and join as they
 * are ready. A device that cannot hold an extra copy simply carries on with fewer.
 */
export async function createPool<I, O>(make: () => Promise<Hand<I, O>>, size: number): Promise<Pool<I, O>> {
  const first = await make();
  let extras: Hand<I, O>[] = [];
  let idle: Hand<I, O>[] = [first];
  const waiting: { res: (h: Hand<I, O>) => void; rej: (e: Error) => void }[] = [];
  let growing = false, full = false, round = 0, closed = false;

  const free = (h: Hand<I, O>) => { const next = waiting.shift(); if (next) next.res(h); else idle.push(h); };
  /** A copy that was sent away while it was busy is stopped as soon as it is done. */
  const done = (h: Hand<I, O>) => { if (!closed && (h === first || extras.includes(h))) free(h); else h.stop?.(); };

  async function grow() {
    if (growing || full || closed) return;
    growing = true;
    const mine = round;
    while (mine === round && extras.length < size - 1) {
      try {
        const h = await make();
        if (mine !== round) { h.stop?.(); break; }
        extras.push(h);
        free(h);
      } catch { full = true; break; }
    }
    growing = false;
  }

  const sendAway = () => {
    round++;
    extras = [];
    idle = idle.filter((h) => { if (h === first) return true; h.stop?.(); return false; });
  };

  const run = async (input: I): Promise<O> => {
    if (closed) throw new Error('closed');
    void grow();
    const h = idle.pop() ?? await new Promise<Hand<I, O>>((res, rej) => waiting.push({ res, rej }));
    try {
      const out = await h.run(input);
      done(h);
      return out;
    } catch (e) {
      if (h === first) { done(h); throw e; }
      // An extra copy gave up (out of memory, say): leave it out and let another do this job.
      extras = extras.filter((x) => x !== h);
      full = true;
      h.stop?.();
      return run(input);
    }
  };

  return {
    run,
    rest: sendAway,
    close() {
      closed = true; sendAway(); idle.forEach((h) => h.stop?.()); idle = [];
      waiting.splice(0).forEach((w) => w.rej(new Error('closed'))); // nobody may be left waiting for a copy that never comes
    },
  };
}

export interface Device { cores: number; /** In GB; only some browsers tell. */ memory?: number; phone: boolean }

/** How many copies of each model, and how many files in flight, this device can take. Phones are short on memory. */
export function lanes({ cores, memory = 8, phone }: Device): { models: number; files: number } {
  if (phone) return { models: 1, files: 2 };
  const models = cores < 6 || memory < 4 ? 1 : cores >= 12 && memory >= 8 ? 3 : 2;
  return { models, files: models * 2 + 1 };
}

/** Whether this page runs on a phone or tablet. An iPad says it is a Mac, so touch gives it away. */
export function isPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** `lanes` for the device this page runs on. */
export function deviceLanes() {
  if (typeof navigator === 'undefined') return lanes({ cores: 1, phone: false });
  const n = navigator as Navigator & { deviceMemory?: number };
  return lanes({ cores: n.hardwareConcurrency || 4, memory: n.deviceMemory, phone: isPhone() });
}

/**
 * A copy of a model living in its own worker. `init` is sent first; `ready` is what the worker answers to it.
 * Every question is answered by number.
 */
export async function workerHand<I, O>(worker: Worker, init: object): Promise<Hand<I, O> & { ready: unknown }> {
  type Reply = { id: number; ok: boolean; out?: unknown; error?: string };
  const pending = new Map<number, { res: (v: unknown) => void; rej: (e: Error) => void }>();
  let n = 0;
  let dead: Error | null = null;
  const end = (e: Error) => { dead = e; for (const p of pending.values()) p.rej(e); pending.clear(); worker.terminate(); };
  worker.onmessage = (e: MessageEvent<Reply>) => {
    const p = pending.get(e.data.id); pending.delete(e.data.id);
    if (e.data.ok) p?.res(e.data.out); else p?.rej(new Error(e.data.error));
  };
  worker.onerror = (e) => end(new Error(e.message || 'worker'));
  const call = (msg: object) => new Promise<unknown>((res, rej) => {
    if (dead) return rej(dead);
    pending.set(++n, { res, rej });
    worker.postMessage({ ...msg, id: n });
  });
  const stop = () => end(new Error('stopped'));
  try {
    const ready = await call({ ...init, type: 'init' });
    return { ready, stop, run: async (image) => (await call({ type: 'run', image })) as O };
  } catch (e) {
    stop();
    throw e;
  }
}
