import { useMemo } from 'react';
import type { Guest } from '@/lib/api';
import { FillBar } from '@/components/FillBar';
import { isPlanTable, tableKey, tableLabel, tablePlan } from '@/lib/table';
import { wedding } from '@/config/wedding';

/**
 * Plan de salle : remplissage de chaque table (places attribuées sur la
 * capacité de la table) et invités assis à chacune.
 */
export function TablesPanel({
  guests,
  seats,
  onOpenTable,
}: {
  guests: Guest[];
  /** places par table (réglage du serveur) */
  seats: number;
  onOpenTable: (table: string) => void;
}) {
  const count = wedding.rsvp.tables;

  const { plan, byTable, placed, full, unplaced } = useMemo(() => {
    const plan = tablePlan(guests, { count, seats });
    const byTable = new Map<string, Guest[]>();
    for (const g of guests) {
      const k = tableKey(g.table_number);
      if (k) byTable.set(k, [...(byTable.get(k) ?? []), g]);
    }
    return {
      plan,
      byTable,
      // le total ne compte que le plan de salle (tables numérotées 1 à N)
      placed: plan.filter((t) => isPlanTable(t.key, count)).reduce((s, t) => s + t.seats, 0),
      full: plan.filter((t) => t.seats >= t.capacity).length,
      unplaced: guests.filter((g) => !g.table_number).reduce((s, g) => s + g.party_size, 0),
    };
  }, [guests, count, seats]);

  const total = count * seats;

  return (
    <section className="flex flex-col gap-4">
      <div className="card flex flex-col gap-3">
        <FillBar size="lg" label="Places attribuées" value={placed} max={total} />
        <p className="text-sm text-ink/70">
          {count} tables de {seats} places · <strong>{Math.max(total - placed, 0)}</strong> places libres
          {full > 0 && (
            <>
              {' '}
              · {full} table{full > 1 ? 's' : ''} complète{full > 1 ? 's' : ''}
            </>
          )}
          {unplaced > 0 && (
            <>
              {' '}
              · <span className="font-semibold text-amber-800">{unplaced} place{unplaced > 1 ? 's' : ''} réservée{unplaced > 1 ? 's' : ''} sans table</span>
            </>
          )}
        </p>
      </div>

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {plan.map((t) => {
          const left = t.capacity - t.seats;
          const people = (byTable.get(t.key) ?? []).sort((a, b) => a.full_name.localeCompare(b.full_name, 'fr'));
          return (
            <li key={t.key}>
              <button
                type="button"
                onClick={() => onOpenTable(t.value)}
                disabled={!people.length}
                className={`flex h-full w-full flex-col gap-2 rounded-2xl border bg-white px-3 py-2.5 text-left shadow-sm transition enabled:hover:border-primary/40 ${
                  left < 0 ? 'border-red-300' : left === 0 ? 'border-accent' : 'border-ink/10'
                }`}
                aria-label={`${tableLabel(t.value)} : ${t.seats} places sur ${t.capacity}${people.length ? ', voir les invités' : ''}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-engraved text-[17px] font-bold text-primary">{tableLabel(t.value)}</span>
                  <span className={`text-sm tabular-nums ${left < 0 ? 'font-bold text-red-700' : 'text-ink/70'}`}>
                    <strong className="text-ink">{t.seats}</strong>/{t.capacity}
                  </span>
                </span>
                <FillBar size="sm" value={t.seats} max={t.capacity} decorative />
                <span className={`text-[13px] font-semibold ${left < 0 ? 'text-red-700' : left === 0 ? 'text-ink/70' : left < 3 ? 'text-amber-800' : 'text-emerald-800'}`}>
                  {left > 0 ? `${left} place${left > 1 ? 's' : ''} libre${left > 1 ? 's' : ''}` : left === 0 ? 'Complète' : `${-left} place${-left > 1 ? 's' : ''} de trop`}
                </span>
                {people.length > 0 && (
                  <span className="text-[13px] leading-snug text-ink/65">
                    {people.map((g) => (g.party_size > 1 ? `${g.full_name} (${g.party_size})` : g.full_name)).join(', ')}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
