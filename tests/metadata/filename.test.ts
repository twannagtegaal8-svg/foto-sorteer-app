import { dateFromName } from '../../src/metadata/filename';

const ymd = (d: Date | null) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-');
const hm = (d: Date | null) => d && `${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`;

test.each([
  ['IMG_20240615_123456.jpg', '2024-6-15', '12:34:56'],
  ['PXL_20240615_123456789.jpg', '2024-6-15', '12:34:56'],
  ['VID_20240615_081500.mp4', '2024-6-15', '8:15:0'],
  ['IMG-20240615-WA0001.jpg', '2024-6-15', '12:0:0'],
  ['Screenshot_2024-06-15-12-30-00.png', '2024-6-15', '12:30:0'],
  ['2024-06-15 09.05.07.jpg', '2024-6-15', '9:5:7'],
  ['Foto 2019_12_31.jpg', '2019-12-31', '12:0:0'],
])('%s geeft de datum uit de naam', (name, day, time) => {
  const d = dateFromName(name, new Date(2026, 11, 7));
  expect(ymd(d)).toBe(day);
  expect(hm(d)).toBe(time);
});

test.each(['IMG_0001.jpg', 'DSC12345678.jpg', '20241315_x.jpg', '20240231.jpg', 'foto 1234567890123.jpg', '19800101.jpg', 'a2024061b.jpg'])('%s heeft geen bruikbare datum', (name) => {
  expect(dateFromName(name, new Date(2026, 11, 7))).toBeNull();
});

test('een datum in de verre toekomst wordt niet geloofd', () => {
  expect(dateFromName('IMG_20990101_000000.jpg', new Date(2026, 11, 7))).toBeNull();
});
