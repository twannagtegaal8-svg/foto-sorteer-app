import 'fake-indexeddb/auto';
import { clearCache, idbCache, type Seen } from '../../src/pipeline/cache';

test('clearCache wist alles wat per foto is bewaard, ook voor een cache die al open is', async () => {
  const db = `t-${Math.random()}`;
  const cache = idbCache(db);
  const seen: Seen = { label: 'Strand', embedding: [1], undecodable: false, faces: [{ embedding: [0.5], box: null, rel: 0.2, width: 100 }] };
  cache.set('a', seen);
  await cache.flush();
  expect(await cache.get('a')).toEqual(seen);
  await clearCache(db);
  expect(await cache.get('a')).toBeUndefined();
});
