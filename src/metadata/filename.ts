/**
 * Many files carry their date in the name: IMG_20240615_123456.jpg, PXL_20240615_..., IMG-20240615-WA0001.jpg,
 * Screenshot_2024-06-15-12-30-00.png, 2024-06-15 12.30.00.jpg. Used when a file has no date inside it, because the
 * "last modified" date of a copied or downloaded file is often the day of the copy.
 */
const DATE = /(?<!\d)((?:19|20)\d\d)([-_.]?)(0[1-9]|1[0-2])\2(0[1-9]|[12]\d|3[01])(?!\d)(?:[T _.-]?([01]\d|2[0-3])[-.:]?([0-5]\d)[-.:]?([0-5]\d))?/;

export function dateFromName(name: string, now = new Date()): Date | null {
  const m = DATE.exec(name);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[3]), Number(m[4])];
  const [hh, mm, ss] = m[5] ? [Number(m[5]), Number(m[6]), Number(m[7])] : [12, 0, 0]; // no time: midday, so no timezone can shift the day
  const date = new Date(y, mo - 1, d, hh, mm, ss);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null; // 31 February and the like
  if (y < 1990 || date.getTime() > now.getTime() + 86_400_000) return null;
  return date;
}
