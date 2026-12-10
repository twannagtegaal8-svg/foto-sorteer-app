import { createPool, lanes } from '../../src/ai/pool';

const tick = () => new Promise((r) => setTimeout(r, 0));
/** Copies of a fake model; each job stays busy until the test lets it go. */
function copies(fail: { make?: number; run?: number } = {}) {
  const made: { id: number; stopped: boolean }[] = [];
  const open: { copy: number; done: () => void }[] = [];
  const make = async () => {
    const id = made.length;
    if (fail.make === id) throw new Error('no memory');
    const c = { id, stopped: false };
    made.push(c);
    return {
      run: (n: number) => new Promise<number>((res, rej) => {
        if (fail.run === id) return rej(new Error('crashed'));
        open.push({ copy: id, done: () => res(n * 10) });
      }),
      stop: () => { c.stopped = true; },
    };
  };
  const letAllGo = async () => { while (open.length) { open.shift()!.done(); await tick(); } };
  return { made, open, make, letAllGo };
}

test('begint met een exemplaar en maakt de rest pas als er werk is', async () => {
  const c = copies();
  const pool = await createPool(c.make, 3);
  expect(c.made).toHaveLength(1);
  const jobs = [1, 2, 3, 4].map((n) => pool.run(n));
  await tick(); await tick();
  expect(c.made).toHaveLength(3);
  expect(c.open.map((o) => o.copy).sort()).toEqual([0, 1, 2]); // three at once, the fourth waits
  await c.letAllGo();
  expect(await Promise.all(jobs)).toEqual([10, 20, 30, 40]);
});

test('lukt een extra exemplaar niet, dan gaat het werk door met wat er is', async () => {
  const c = copies({ make: 1 });
  const pool = await createPool(c.make, 3);
  const jobs = [1, 2].map((n) => pool.run(n));
  await tick();
  await c.letAllGo();
  expect(await Promise.all(jobs)).toEqual([10, 20]);
  expect(c.made).toHaveLength(1);
});

test('crasht een extra exemplaar, dan doet een ander die klus over', async () => {
  const c = copies({ run: 1 });
  const pool = await createPool(c.make, 2);
  const jobs = [1, 2, 3].map((n) => pool.run(n));
  await tick(); await tick();
  await c.letAllGo();
  expect(await Promise.all(jobs)).toEqual([10, 20, 30]);
  expect(c.made[1].stopped).toBe(true);
});

test('faalt het eerste exemplaar, dan hoort de aanroeper dat', async () => {
  const c = copies({ run: 0 });
  const pool = await createPool(c.make, 1);
  await expect(pool.run(1)).rejects.toThrow('crashed');
});

test('rust ruimt de extra exemplaren op, bezige pas als ze klaar zijn; daarna groeit hij weer', async () => {
  const c = copies();
  const pool = await createPool(c.make, 3);
  const jobs = [1, 2].map((n) => pool.run(n));
  await tick(); await tick();
  pool.rest();
  expect(c.made[2].stopped).toBe(true); // idle extra
  expect(c.made[1].stopped).toBe(false); // still busy
  await c.letAllGo();
  await Promise.all(jobs);
  expect(c.made[1].stopped).toBe(true);
  expect(c.made[0].stopped).toBe(false);
  const again = pool.run(5);
  await tick(); await tick();
  expect(c.made).toHaveLength(5);
  await c.letAllGo();
  expect(await again).toBe(50);
  pool.close();
  expect(c.made.every((m) => m.stopped)).toBe(true);
});

test('aantallen: telefoon en zwakke computer rustig aan, sterke computer drie tegelijk', () => {
  expect(lanes({ cores: 8, phone: true })).toEqual({ models: 1, files: 2 });
  expect(lanes({ cores: 4, phone: false })).toEqual({ models: 1, files: 3 });
  expect(lanes({ cores: 16, memory: 2, phone: false })).toEqual({ models: 1, files: 3 });
  expect(lanes({ cores: 8, phone: false })).toEqual({ models: 2, files: 5 });
  expect(lanes({ cores: 12, memory: 4, phone: false })).toEqual({ models: 2, files: 5 });
  expect(lanes({ cores: 12, memory: 8, phone: false })).toEqual({ models: 3, files: 7 });
});

test('sluiten laat wachtende klussen niet hangen, en daarna ook geen nieuwe', async () => {
  const c = copies();
  const pool = await createPool(c.make, 1);
  pool.run(1).catch(() => {}); // busy
  const waiting = pool.run(2);
  await tick();
  pool.close();
  await expect(waiting).rejects.toThrow();
  await expect(pool.run(3)).rejects.toThrow();
});
