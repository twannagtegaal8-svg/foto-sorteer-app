/** "1 bestand", "3 bestanden". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
