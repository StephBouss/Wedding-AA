/**
 * Normalisation des numéros de téléphone — même logique que la fonction
 * SQL private.normalize_phone (c'est le serveur qui fait foi).
 * Gabon : +241 suivi de 8 chiffres. Ex. « 077 12 34 56 » → « +24177123456 ».
 * Les numéros étrangers au format international (+33…, 0033…) sont acceptés.
 */
export function normalizePhone(input: string): string | null {
  let s = input.replace(/[\s.\-()/]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);

  if (s.startsWith('+')) {
    let d = s.slice(1);
    if (!/^\d+$/.test(d)) return null;
    if (d.startsWith('241')) {
      d = d.slice(3);
      if (d.length === 9 && d.startsWith('0')) d = d.slice(1);
      return d.length === 8 ? '+241' + d : null;
    }
    return d.length >= 8 && d.length <= 15 ? '+' + d : null;
  }

  if (!/^\d+$/.test(s)) return null;
  if (s.length === 11 && s.startsWith('241')) return '+' + s;
  if (s.length === 9 && s.startsWith('0')) return '+241' + s.slice(1);
  if (s.length === 8 && !s.startsWith('0')) return '+241' + s;
  return null;
}

/** Affichage lisible : +241 77 12 34 56 */
export function formatPhone(e164: string): string {
  if (e164.startsWith('+241') && e164.length === 12) {
    const d = e164.slice(4);
    return `+241 ${d.slice(0, 2)} ${d.slice(2, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)}`;
  }
  return e164;
}
