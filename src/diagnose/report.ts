import type { Warnings } from '../pipeline/analyze';

export interface ReportInput {
  userAgent: string; phone: boolean; folderWrite: boolean;
  step: string; files: number; warnings: Warnings | null;
  error: { name: string; message: string } | null;
}

const FILE = /(?:[A-Za-z]:\\|\/)?(?:[^\s\\/:*?"<>|]+[\\/])*[^\s\\/:*?"<>|]+\.(?:jpe?g|png|heic|heif|webp|gif|bmp|tiff?|mp4|mov|m4v|avi|mkv|webm|3gp)\b/gi;

/** Error texts can mention a file or folder. The report is for sharing, so those are removed. */
export function redact(text: string): string {
  return text.replace(FILE, '[bestand]').replace(/[A-Za-z]:\\[^\s]*/g, '[pad]').slice(0, 300);
}

/** A plain-text summary for support: device and settings, never file names, photos or faces. */
export function buildReport(i: ReportInput): string {
  const w = i.warnings;
  const lines = [
    'Mapjesmaker diagnose',
    `Browser: ${i.userAgent}`,
    `Apparaat: ${i.phone ? 'telefoon of tablet' : 'computer'}`,
    `Bewaren: ${i.folderWrite && !i.phone ? 'rechtstreeks naar een map' : 'zipbestanden'}`,
    `Stap: ${i.step}`,
    `Aantal bestanden: ${i.files}`,
  ];
  if (w) {
    lines.push(
      `Herkenning onderwerpen: ${w.contentOff ? 'uit (haperde)' : 'aan'}`,
      `Herkenning gezichten: ${w.facesOff ? 'uit (haperde)' : 'aan'}`,
      `Niet te bekijken bestanden: ${w.undecodable}`,
      `Bestanden met geen opnamedatum: ${w.dateFromFile}`,
    );
  }
  if (i.error) lines.push(`Laatste fout: ${i.error.name}: ${redact(i.error.message)}`);
  return lines.join('\n');
}
