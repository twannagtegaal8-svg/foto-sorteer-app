import { app, beginRun, resetAll } from '../../src/ui/store';

afterEach(() => { app.ctrl = null; });

test('een reset breekt een lopende analyse af', () => {
  const run = beginRun();
  resetAll();
  expect(run.ctrl.signal.aborted).toBe(true);
  expect(run.current()).toBe(false);
  expect(app.ctrl).toBeNull();
});
test('een analyse die door een reset is vervangen, wist de nieuwe analyse niet als hij afrondt', () => {
  const oud = beginRun();
  const nieuw = beginRun(); // started while the old one was still running
  expect(oud.ctrl.signal.aborted).toBe(true);
  oud.finish();
  expect(app.ctrl).toBe(nieuw.ctrl); // Stoppen keeps working for the new run
  expect(nieuw.current()).toBe(true);
  nieuw.finish();
  expect(app.ctrl).toBeNull();
});
