/**
 * The photos "then and now" can compare, oldest first: only photos whose date really is when they were taken (a date that
 * only comes from the file may be the day it was copied), and only when at least a month lies between first and last.
 */
export function thenNowPics<T extends { id: string; kind: string; takenAt: Date | null }>(items: readonly T[], guessed: ReadonlySet<string> = new Set()): T[] | null {
  const pics = items.filter((i) => i.kind === 'photo' && i.takenAt && !guessed.has(i.id));
  return pics.length >= 2 && pics.at(-1)!.takenAt!.getTime() - pics[0].takenAt!.getTime() >= 30 * 86_400_000 ? pics : null;
}

/** "3 dagen later", "8 maanden later", "1 jaar en 4 maanden later": how far apart two photos were taken. */
export function laterLabel(from: Date, to: Date): string {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) - (to.getDate() < from.getDate() ? 1 : 0);
  if (months >= 2) {
    const years = Math.floor(months / 12), rest = months % 12;
    const y = years ? `${years} jaar` : '';
    const m = rest ? `${rest} ${rest === 1 ? 'maand' : 'maanden'}` : '';
    return `${[y, m].filter(Boolean).join(' en ')} later`;
  }
  const days = Math.floor((to.getTime() - from.getTime()) / 86_400_000);
  if (days <= 0) return 'Dezelfde dag';
  if (days < 14) return `${days} ${days === 1 ? 'dag' : 'dagen'} later`;
  const weeks = Math.floor(days / 7);
  return `${weeks} weken later`;
}

/** Where to cut a portrait frame (width / height = `aspect`) out of a photo, with the face (box: x, y, width, height) up in it. */
export function faceFrame(box: number[] | null, [width, height]: [number, number], aspect: number): { sx: number; sy: number; sw: number; sh: number } {
  let sw = box ? box[2] * 2.6 : Infinity;
  let sh = sw / aspect;
  if (sh > height) { sh = height; sw = sh * aspect; }
  if (sw > width) { sw = width; sh = sw / aspect; }
  const cx = box ? box[0] + box[2] / 2 : width / 2;
  const sx = Math.min(Math.max(0, cx - sw / 2), width - sw);
  const sy = box ? Math.min(Math.max(0, box[1] + box[3] / 2 - 0.4 * sh), height - sh) : (height - sh) / 2;
  return { sx, sy, sw, sh };
}
