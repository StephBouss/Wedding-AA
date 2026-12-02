/**
 * Libellé d'une table : « 12 » → « Table 12 », « Honneur » → « Table Honneur »,
 * « Table 3 » reste « Table 3 ». Rien si aucune table n'est attribuée.
 */
export function tableLabel(t: string | null | undefined): string | null {
  const v = t?.trim();
  if (!v) return null;
  return /^table\b/i.test(v) ? v : `Table ${v}`;
}

/** Tri naturel des tables : 2 avant 10, les tables nommées après les numéros */
export function compareTables(a: string | null | undefined, b: string | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}
