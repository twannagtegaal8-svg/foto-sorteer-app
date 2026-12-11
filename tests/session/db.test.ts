import 'fake-indexeddb/auto';
import { SessionStore, SessionConflict } from '../../src/session/db';
import { SESSION_VERSION, type SessionBase, type SessionState } from '../../src/session/types';

const base = (id = 'b1', n = 3): SessionBase => ({
  v: SESSION_VERSION, id, createdAt: 1,
  items: Array.from({ length: n }, (_, i) => ({ id: `m${i}`, kind: 'photo' as const, name: `f${i}.jpg`, size: 10 + i, modified: 1000 + i, taken: null, gps: null })),
  labels: [], embeddings: [], groups: [], screenshots: [],
});
const state = (over: Partial<SessionState> = {}): SessionState => ({
  v: SESSION_VERSION, baseId: 'b1', seq: 1, savedAt: Date.now(), writer: 'A', step: 'controleren', moves: [], removed: [], skipped: [], screenshotChoice: null,
  continueFromId: null, home: null, homeKnown: false, trips: [], warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, guessedDates: null, nulled: [], ...over,
});
const fresh = () => new SessionStore(`s-${Math.random()}`);

test('niets bewaard: read geeft none en peek null', async () => {
  const s = fresh();
  expect(await s.read()).toEqual({ kind: 'none' });
  expect(await s.peek('A')).toBeNull();
});

test('schrijven en teruglezen, ook als de basis alleen de eerste keer meegaat', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await s.write({ state: state({ seq: 2, moves: [['m0', 'Eigen']] }), tab: 'A', expectBase: 'b1' });
  const r = await s.read();
  expect(r.kind).toBe('ok');
  if (r.kind === 'ok') { expect(r.state.seq).toBe(2); expect(r.state.moves).toEqual([['m0', 'Eigen']]); expect(r.base.items).toHaveLength(3); }
});

test('de vorige toestand blijft als terugval staan: een kapotte laatste versie valt terug op de vorige', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1, removed: ['m1'] }), tab: 'A', expectBase: null });
  await s.write({ state: state({ seq: 2, removed: ['m1', 'm2'] }), tab: 'A', expectBase: 'b1' });
  await s.corruptForTest(`state:0`); // seq 2 is stored in slot 0
  const r = await s.read();
  expect(r.kind).toBe('ok');
  if (r.kind === 'ok') expect(r.state.seq).toBe(1);
});

test('alles kapot: corrupt met reden, niets wordt stilletjes weggegooid', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await s.corruptForTest('state:1');
  const r = await s.read();
  expect(r.kind).toBe('corrupt');
  expect((await s.peek('A'))).toBeNull();
});

test('een basis die niet bij de toestand hoort wordt niet gebruikt', async () => {
  const s = fresh();
  await s.write({ base: base('b1'), state: state({ seq: 1, skipped: [5] }), tab: 'A', expectBase: null }); // group 5 does not exist
  expect((await s.read()).kind).toBe('corrupt');
});

test('een nieuwe basis ruimt de oude op en laat precies één sortering over', async () => {
  const s = fresh();
  await s.write({ base: base('b1'), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await s.write({ base: base('b2', 5), state: state({ baseId: 'b2', seq: 1 }), tab: 'A', expectBase: 'b1' });
  expect(await s.keysForTest()).toEqual(['base:b2', 'owner', 'state:1']);
  const r = await s.read();
  expect(r.kind === 'ok' && r.base.items.length).toBe(5);
});

test('een tweede tabblad schrijft niet over een levende sortering heen', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await expect(s.write({ base: base('b9'), state: state({ baseId: 'b9', seq: 1, writer: 'B' }), tab: 'B', expectBase: null })).rejects.toBeInstanceOf(SessionConflict);
  await expect(s.write({ state: state({ seq: 2 }), tab: 'B', expectBase: 'b1' })).rejects.toBeInstanceOf(SessionConflict);
  expect((await s.peek('B'))!.live).toBe(true);
  // the first tab is not bothered
  await s.write({ state: state({ seq: 2 }), tab: 'A', expectBase: 'b1' });
});

test('overnemen mag wel, en dan merkt het eerste tabblad dat bij zijn volgende schrijfbeurt', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await s.write({ state: state({ seq: 2, writer: 'B' }), tab: 'B', expectBase: 'b1', takeover: true });
  await expect(s.write({ state: state({ seq: 3 }), tab: 'A', expectBase: 'b1' })).rejects.toBeInstanceOf(SessionConflict);
  expect(await s.beat('A')).toBe('lost');
  expect(await s.beat('B')).toBe('ok');
});

test('een tabblad dat niet meer reageert (geen hartslag) blokkeert niet', async () => {
  const s = fresh();
  const old = Date.now() - 10 * 60_000;
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null, now: old });
  expect((await s.peek('B'))!.live).toBe(false);
  await s.write({ state: state({ seq: 2, writer: 'B' }), tab: 'B', expectBase: 'b1' });
});

test('wissen haalt alles weg', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1 }), tab: 'A', expectBase: null });
  await s.clear();
  expect(await s.read()).toEqual({ kind: 'none' });
  expect(await s.keysForTest()).toEqual([]);
});

test('een schrijffout (opslag vol) gooit door en laat de vorige toestand ongemoeid', async () => {
  const s = fresh();
  await s.write({ base: base(), state: state({ seq: 1, removed: ['m1'] }), tab: 'A', expectBase: null });
  s.failNextWriteForTest(new DOMException('vol', 'QuotaExceededError'));
  await expect(s.write({ state: state({ seq: 2, removed: ['m1', 'm2'] }), tab: 'A', expectBase: 'b1' })).rejects.toThrow('vol');
  const r = await s.read();
  expect(r.kind === 'ok' && r.state.removed).toEqual(['m1']);
});
