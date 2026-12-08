/** One line for the start page: what saving will look like on this device, so it holds no surprise at the very end. */
export function saveHint({ folder, phone }: { folder: boolean; phone: boolean }): string {
  if (phone) return 'Op een telefoon bewaar je de mappen als zipbestanden.';
  if (folder) return 'Op deze computer bewaar je de mappen rechtstreeks in een map naar keuze.';
  return 'In deze browser bewaar je de mappen als zipbestanden. Met Chrome of Edge op een computer kan het ook rechtstreeks in een map.';
}
