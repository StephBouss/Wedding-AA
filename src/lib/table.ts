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

/** Clé de comparaison : « Table 05 », « table 5 » et « 5 » désignent la même table */
export function tableKey(t: string | null | undefined): string | null {
  const v = t?.trim().replace(/^table\s*/i, '').trim();
  if (!v) return null;
  return /^\d+$/.test(v) ? String(Number(v)) : v.toLowerCase();
}

export type TableFill = {
  /** clé (« 5 », « honneur ») */
  key: string;
  /** valeur à enregistrer / afficher (« 5 », « Honneur ») */
  value: string;
  /** places attribuées (somme des billets) */
  seats: number;
  /** capacité de la table */
  capacity: number;
  /** nombre d'invités (billets) à cette table */
  guests: number;
};

/**
 * Remplissage de chaque table : les tables numérotées 1 à `count` (même
 * vides), puis les tables nommées ou hors plan qui ont des invités.
 * `excludeId` retire un invité du calcul (celui qu'on est en train de placer).
 */
export function tablePlan(
  guests: { id: string; table_number?: string | null; party_size: number }[],
  { count, seats }: { count: number; seats: number },
  excludeId?: string,
): TableFill[] {
  const map = new Map<string, TableFill>();
  for (let n = 1; n <= count; n++) map.set(String(n), { key: String(n), value: String(n), seats: 0, capacity: seats, guests: 0 });
  for (const g of guests) {
    if (g.id === excludeId) continue;
    const key = tableKey(g.table_number);
    if (!key) continue;
    let t = map.get(key);
    if (!t) map.set(key, (t = { key, value: g.table_number!.trim().replace(/^table\s*/i, ''), seats: 0, capacity: seats, guests: 0 }));
    t.seats += g.party_size;
    t.guests += 1;
  }
  return [...map.values()].sort((a, b) => compareTables(a.value, b.value));
}

/** Table du plan de salle (numérotée de 1 à count) */
export const isPlanTable = (key: string, count: number) => /^\d+$/.test(key) && Number(key) >= 1 && Number(key) <= count;
