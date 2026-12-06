import type { MediaItem } from '../src/types';
test('bouwt een MediaItem', () => {
  const item: MediaItem = { id: '1', kind: 'video', name: 'a.mp4', file: new File([], 'a.mp4'), takenAt: null, gps: null };
  expect(item.kind).toBe('video');
});
