/** The folder name Mapjesmaker uses for screenshots (also what the vision model calls them). */
export const SCREENSHOT_LABEL = 'Schermafbeeldingen';

const NAME = /screen[ _-]?shot|schermafbeelding|schermopname|screen[ _-]?record|screen[ _-]?capture|scherm[ _-]?foto/i;

/**
 * Is this file a screenshot (or screen recording)? A file name that says so is enough. Otherwise the vision model has to
 * see a screen AND the file must not come from a camera, so a photo of a monitor stays a photo.
 */
export function isScreenshot(f: { name: string; label: string | null; camera?: boolean }): boolean {
  if (NAME.test(f.name)) return true;
  return f.label === SCREENSHOT_LABEL && !f.camera;
}
