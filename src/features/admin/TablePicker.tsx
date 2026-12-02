import { FillBar } from '@/components/FillBar';
import { isPlanTable, tableKey, tableLabel, type TableFill } from '@/lib/table';
import { wedding } from '@/config/wedding';

/**
 * Choix de la table avec les places restantes de chacune. Le plan reçu
 * exclut l'invité en cours : une table est proposée si elle a assez de
 * places libres pour son billet (1 ou 2 personnes).
 */
export function TablePicker({
  plan,
  value,
  onChange,
  partySize,
  describedBy,
}: {
  plan: TableFill[];
  value: string;
  onChange: (v: string) => void;
  partySize: number;
  describedBy?: string;
}) {
  const key = tableKey(value);
  const numbered = plan.filter((t) => isPlanTable(t.key, wedding.rsvp.tables));
  const named = plan.filter((t) => !isPlanTable(t.key, wedding.rsvp.tables));
  const selected = plan.find((t) => t.key === key) ?? null;
  const free = numbered.reduce((s, t) => s + Math.max(t.capacity - t.seats, 0), 0);
  const isCustom = !!key && !numbered.some((t) => t.key === key);

  return (
    <fieldset aria-describedby={describedBy}>
      <legend className="label flex w-full items-baseline justify-between gap-2">
        <span>N° de table</span>
        <span className="text-sm font-normal text-ink/60">{free} places libres en tout</span>
      </legend>

      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6">
        {numbered.map((t) => (
          <TableButton key={t.key} t={t} partySize={partySize} selected={t.key === key} onPick={() => onChange(t.key === key ? '' : t.value)} />
        ))}
      </div>

      {named.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {named.map((t) => (
            <TableButton key={t.key} t={t} partySize={partySize} selected={t.key === key} onPick={() => onChange(t.key === key ? '' : t.value)} wide />
          ))}
        </div>
      )}

      <input
        className={`input mt-2 min-h-[44px] py-2 text-[15px] ${isCustom ? 'border-primary' : ''}`}
        value={isCustom ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        maxLength={30}
        placeholder="Autre table (ex. Honneur)"
        aria-label="Autre table, par son nom"
      />

      {/* Table choisie : remplissage avec ce billet */}
      {selected && (
        <div className="mt-3 rounded-2xl bg-cream px-3 py-2.5">
          <FillBar
            value={selected.seats + partySize}
            max={selected.capacity}
            label={`${tableLabel(selected.value)} avec ce billet`}
            detail={<FitText t={selected} partySize={partySize} />}
          />
        </div>
      )}
    </fieldset>
  );
}

function FitText({ t, partySize }: { t: TableFill; partySize: number }) {
  const after = t.seats + partySize;
  const left = t.capacity - after;
  if (left < 0) return <>{t.capacity - t.seats > 0 ? `plus que ${t.capacity - t.seats} place libre` : 'table complète'}</>;
  return (
    <>
      <strong className="text-ink">{after}</strong> / {t.capacity} · {left ? `${left} libre${left > 1 ? 's' : ''}` : 'complète'}
    </>
  );
}

function TableButton({ t, partySize, selected, onPick, wide = false }: { t: TableFill; partySize: number; selected: boolean; onPick: () => void; wide?: boolean }) {
  const left = t.capacity - t.seats;
  const fits = left >= partySize;
  const ratio = Math.min(1, t.seats / t.capacity);
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={!fits && !selected}
      aria-pressed={selected}
      aria-label={`${tableLabel(t.value)} : ${left > 0 ? `${left} place${left > 1 ? 's' : ''} libre${left > 1 ? 's' : ''}` : 'complète'}`}
      className={`relative flex min-h-[56px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 px-1 pb-1.5 leading-none transition ${
        wide ? 'min-w-[5.5rem] px-3' : ''
      } ${
        selected
          ? 'border-primary bg-primary text-white'
          : fits
            ? 'border-ink/15 bg-white text-ink hover:border-primary/50'
            : 'cursor-not-allowed border-transparent bg-ink/5 text-ink/35'
      }`}
    >
      <span className="font-engraved text-lg font-bold">{wide ? t.value : t.key}</span>
      <span className={`mt-1 text-[11px] font-semibold ${selected ? 'text-white/85' : left <= 0 ? 'text-red-700/70' : left < 3 ? 'text-amber-700' : 'text-ink/55'}`}>
        {left > 0 ? `${left} libre${left > 1 ? 's' : ''}` : left === 0 ? 'complète' : `${-left} de trop`}
      </span>
      {/* jauge de la table */}
      <span className={`absolute inset-x-1.5 bottom-1 h-1 overflow-hidden rounded-full ${selected ? 'bg-white/25' : 'bg-ink/10'}`} aria-hidden="true">
        <span
          className={`block h-full rounded-full ${t.seats > t.capacity ? 'bg-red-600' : ratio >= 0.9 ? 'bg-amber-500' : selected ? 'bg-soft' : 'bg-accent'}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </span>
    </button>
  );
}
