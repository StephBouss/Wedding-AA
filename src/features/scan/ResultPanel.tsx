import { useEffect, useState } from 'react';
import type { Guest, ScanStatus } from '@/lib/api';
import { fmtTime } from '@/lib/event';
import { tableLabel } from '@/lib/table';

/** Numéro de référence du billet (« N° AA-012 ») */
function Ref({ guest }: { guest: Guest }) {
  if (!guest.ref) return null;
  return <p className="font-mono text-lg font-bold tracking-wider opacity-90">N° {guest.ref}</p>;
}

/** Table de l'invité, en grand : l'hôtesse peut l'y conduire tout de suite */
function TableBadge({ table }: { table?: string | null }) {
  const label = tableLabel(table);
  if (!label) return null;
  return <p className="inline-flex self-center rounded-full bg-white/90 px-5 py-1.5 text-2xl font-extrabold text-ink shadow">{label}</p>;
}

export type PanelState =
  | { kind: 'loading' }
  | { kind: 'result'; status: ScanStatus; guest?: Guest; offline: boolean; note?: string }
  | { kind: 'admitted'; guest: Guest; count: number; queued: boolean }
  | { kind: 'error'; message: string };

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/**
 * Résultat du scan, en très grand :
 * vert = valide · orange = déjà scanné · rouge = invalide ou non validé
 */
export function ResultPanel({
  state,
  onAdmit,
  onClose,
  busy,
}: {
  state: PanelState;
  onAdmit: (guest: Guest, count: number) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const remaining = state.kind === 'result' && state.guest ? state.guest.remaining : 0;
  const [count, setCount] = useState(remaining);
  useEffect(() => setCount(remaining), [remaining]);

  // Fermeture automatique après une entrée validée
  useEffect(() => {
    if (state.kind !== 'admitted') return;
    const t = setTimeout(onClose, 2200);
    return () => clearTimeout(t);
  }, [state, onClose]);

  if (state.kind === 'loading') {
    return (
      <Shell tone="neutral">
        <p className="text-2xl font-bold">Vérification…</p>
      </Shell>
    );
  }

  if (state.kind === 'error') {
    return (
      <Shell tone="red" onClose={onClose}>
        <Big>Erreur</Big>
        <p className="text-xl">{state.message}</p>
        <CloseButton onClose={onClose} />
      </Shell>
    );
  }

  if (state.kind === 'admitted') {
    return (
      <Shell tone="green" onClose={onClose}>
        <Mark>✓</Mark>
        <Big>Entrée validée</Big>
        <p className="text-3xl font-bold">{state.guest.full_name}</p>
        <Ref guest={state.guest} />
        <TableBadge table={state.guest.table_number} />
        <p className="text-2xl">{plural(state.count, 'personne entre', 'personnes entrent')}</p>
        {state.guest.remaining > 0 && <p className="text-lg opacity-90">Reste {plural(state.guest.remaining, 'place', 'places')} pour plus tard</p>}
        {state.queued && <Badge>Enregistré hors ligne — sera synchronisé</Badge>}
        <CloseButton onClose={onClose} label="Scanner le suivant" />
      </Shell>
    );
  }

  const { status, guest, offline, note } = state;

  if (status === 'invalid' || !guest) {
    return (
      <Shell tone="red" onClose={onClose}>
        <Mark>✕</Mark>
        <Big>Billet invalide</Big>
        <p className="text-xl">{note ?? 'Ce QR code ne correspond à aucun billet.'}</p>
        {offline && <Badge>Vérifié hors ligne — liste locale</Badge>}
        <CloseButton onClose={onClose} />
      </Shell>
    );
  }

  // Inscrit mais pas encore validé par les mariés : pas d'entrée
  if (status === 'pending') {
    return (
      <Shell tone="red" onClose={onClose}>
        <Mark>!</Mark>
        <Big>Billet non validé</Big>
        <p className="break-words text-[30px] font-extrabold leading-tight">{guest.full_name}</p>
        <Ref guest={guest} />
        <p className="text-xl">Les mariés n’ont pas encore validé ce billet. Appelez un responsable avant de laisser entrer.</p>
        {offline && <Badge>Vérifié hors ligne — liste locale</Badge>}
        <CloseButton onClose={onClose} />
      </Shell>
    );
  }

  const canAdmit = guest.remaining > 0;
  const tone = status === 'valid' ? 'green' : 'orange';

  return (
    <Shell tone={tone} onClose={onClose}>
      <Mark>{status === 'valid' ? '✓' : '!'}</Mark>
      <Big>{status === 'valid' ? 'Billet valide' : 'Déjà scanné'}</Big>
      <p className="break-words text-[34px] font-extrabold leading-tight">{guest.full_name}</p>
      <Ref guest={guest} />
      {guest.companions && <p className="text-lg opacity-90">avec {guest.companions}</p>}
      <TableBadge table={guest.table_number} />
      <p className="text-2xl font-semibold">{plural(guest.party_size, 'personne', 'personnes')}</p>

      {status !== 'valid' && (
        <div className="rounded-2xl bg-black/10 px-4 py-3 text-lg">
          <p>
            <strong>
              {guest.checked_in_count} / {guest.party_size}
            </strong>{' '}
            déjà entrée{guest.checked_in_count > 1 ? 's' : ''}
          </p>
          {guest.first_checked_in_at && <p>1er passage à {fmtTime(guest.first_checked_in_at)}</p>}
          {guest.checked_in_by && <p>Scanné par {guest.checked_in_by}</p>}
          {canAdmit ? (
            <p className="font-bold">Il reste {plural(guest.remaining, 'place', 'places')}</p>
          ) : (
            <p className="font-bold">Billet entièrement utilisé</p>
          )}
        </div>
      )}

      {note && <p className="rounded-xl bg-black/15 px-3 py-2 text-base font-semibold">{note}</p>}
      {offline && <Badge>Vérifié hors ligne — liste locale</Badge>}

      {canAdmit && (
        <div className="mt-1 flex w-full flex-col gap-3">
          {guest.remaining > 1 && (
            <div>
              <p className="mb-2 text-lg font-semibold">Combien de personnes entrent ?</p>
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${guest.remaining}, minmax(0, 1fr))` }}>
                {Array.from({ length: guest.remaining }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    aria-pressed={count === n}
                    className={`min-h-[64px] rounded-2xl text-3xl font-extrabold transition ${
                      count === n ? 'bg-white text-ink shadow-lg' : 'bg-black/15'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={busy || count < 1}
            onClick={() => onAdmit(guest, Math.max(1, Math.min(count, guest.remaining)))}
            className="min-h-[72px] w-full rounded-full bg-white text-2xl font-extrabold text-ink shadow-xl active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? 'Validation…' : `Valider l'entrée (${count})`}
          </button>
        </div>
      )}
      <CloseButton onClose={onClose} label={canAdmit ? 'Annuler' : 'Fermer'} subtle={canAdmit} />
    </Shell>
  );
}

const tones = {
  green: 'bg-emerald-700 text-white',
  orange: 'bg-amber-400 text-ink',
  red: 'bg-red-700 text-white',
  neutral: 'bg-ink/90 text-white',
};

function Shell({ tone, children }: { tone: keyof typeof tones; onClose?: () => void; children: React.ReactNode }) {
  return (
    <div
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 overflow-y-auto px-5 py-8 text-center ${tones[tone]}`}
      role="alertdialog"
      aria-live="assertive"
    >
      <div className="flex w-full max-w-md flex-col items-center gap-3">{children}</div>
    </div>
  );
}
const Mark = ({ children }: { children: React.ReactNode }) => (
  <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white/20 text-6xl font-black" aria-hidden="true">
    {children}
  </span>
);
const Big = ({ children }: { children: React.ReactNode }) => <p className="text-4xl font-black uppercase tracking-wide">{children}</p>;
const Badge = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full bg-black/20 px-3 py-1 text-sm font-semibold">{children}</span>
);
function CloseButton({ onClose, label = 'Fermer', subtle = false }: { onClose: () => void; label?: string; subtle?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className={`mt-2 min-h-[56px] w-full rounded-full text-xl font-bold ${subtle ? 'border-2 border-black/25' : 'bg-black/20'}`}
    >
      {label}
    </button>
  );
}
