/** Sharing a file with another app, through the browser's share sheet (phones mostly). */
export type Shared = 'shared' | 'cancelled' | 'failed' | 'unsupported';

export function canShareFile(file: File): boolean {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  try { return !!nav?.share && !!nav.canShare?.({ files: [file] }); } catch { return false; }
}

/** Never throws: closing the share sheet is not an error, anything else is told apart from it. */
export async function shareFile(file: File, title: string): Promise<Shared> {
  if (!canShareFile(file)) return 'unsupported';
  try { await navigator.share({ files: [file], title }); return 'shared'; }
  catch (e) { return (e as Error).name === 'AbortError' ? 'cancelled' : 'failed'; }
}

/** Putting the picture on the clipboard, to paste into a chat or mail: the way out where sharing files is not possible. */
export const canCopyImage = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined';

/** `png` may still be being made: handing over the promise keeps the click's permission to write (Safari asks for that). */
export async function copyImage(png: Promise<Blob>): Promise<'copied' | 'failed' | 'unsupported'> {
  if (!canCopyImage()) return 'unsupported';
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); return 'copied'; }
  catch { return 'failed'; }
}
