import type { ReactNode } from 'react';

/**
 * Barre de remplissage (salle, réservations, table). Or tant qu'il reste de
 * la place, ambre à partir de 90 %, rouge au-delà de la capacité.
 */
export function FillBar({
  value,
  max,
  label,
  detail,
  size = 'md',
  onDark = false,
  ariaLabel,
  decorative = false,
}: {
  value: number;
  max: number;
  label?: ReactNode;
  /** texte à droite ; par défaut « value / max » */
  detail?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** sur fond sombre (écran des hôtesses) */
  onDark?: boolean;
  /** nom lu par les lecteurs d’écran (par défaut : le libellé) */
  ariaLabel?: string;
  /** déjà décrite par l’élément parent (ex. bouton avec aria-label) : masquée aux lecteurs d’écran */
  decorative?: boolean;
}) {
  const ratio = max > 0 ? value / max : 0;
  const over = value > max;
  const tone = over ? 'bg-red-600' : ratio >= 0.9 ? 'bg-amber-500' : onDark ? 'bg-emerald-400' : 'bg-accent';
  const h = size === 'lg' ? 'h-4' : size === 'md' ? 'h-2.5' : 'h-1.5';
  const track = onDark ? 'bg-white/20' : 'bg-ink/10';

  return (
    <div className="w-full">
      {(label || detail !== null) && size !== 'sm' && (
        <div className={`mb-1.5 flex items-baseline justify-between gap-3 text-sm ${onDark ? 'text-white/85' : 'text-ink/75'}`}>
          {label && <span className="font-semibold">{label}</span>}
          <span className={`ml-auto tabular-nums ${over ? 'font-bold text-red-600' : ''}`}>
            {detail ?? (
              <>
                <strong className={onDark ? 'text-white' : 'text-ink'}>{value}</strong> / {max}
              </>
            )}
          </span>
        </div>
      )}
      <div
        className={`${h} overflow-hidden rounded-full ${track}`}
        {...(decorative
          ? { 'aria-hidden': true }
          : {
              role: 'progressbar',
              'aria-valuemin': 0,
              'aria-valuemax': max,
              'aria-valuenow': value,
              'aria-valuetext': `${value} sur ${max}`,
              'aria-label': ariaLabel ?? (typeof label === 'string' ? label : 'Remplissage'),
            })}
      >
        <div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
    </div>
  );
}
