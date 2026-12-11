import 'fake-indexeddb/auto';
import { cacheKey, clearCache, idbCache, type Seen } from '../../src/pipeline/cache';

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

test('uitkomsten die met de eerste versie van de gezichtsherkenning zijn bewaard worden niet hergebruikt', async () => {
  const cache = idbCache(`t-${Math.random()}`);
  const old: Seen = { label: 'Strand', embedding: [1], undecodable: false, faces: [] };
  const f = new File(['x'], 'a.jpg', { lastModified: 1_700_000_000_000 });
  cache.set(`v1|${f.name}|${f.size}|${f.lastModified}`, old);
  await cache.flush();
  expect(await cache.get(cacheKey(f))).toBeUndefined();
});

test('mag de browser niets bewaren, dan is het fotogeheugen gewoon leeg en gaat het sorteren door', async () => {
  const open = indexedDB.open;
  indexedDB.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  try {
    const cache = idbCache(`t-${Math.random()}`);
    await expect(cache.get('x')).resolves.toBeUndefined();
    cache.set('x', { label: null, embedding: null, undecodable: false, faces: [] });
    await expect(cache.flush()).resolves.toBeUndefined();
  } finally { indexedDB.open = open; }
});
