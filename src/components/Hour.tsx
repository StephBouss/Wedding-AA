/**
 * Heure « 15 h » : chiffres gravés (Cinzel) et « h » en italique fin.
 * (En Cinzel, le « h » minuscule s'afficherait comme un « H » capital.)
 */
export function Hour({ date, className = '' }: { date: Date; className?: string }) {
  const [h, m] = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Libreville' })
    .format(date)
    .split(':');
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <span className="font-engraved">{h}</span>
      <span className="font-serif italic"> h</span>
      {m !== '00' && <span className="font-engraved"> {m}</span>}
    </span>
  );
}
