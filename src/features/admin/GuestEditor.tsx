import { useState, type FormEvent } from 'react';
import { api, errorMessage, UnauthorizedError, type Guest } from '@/lib/api';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { fmtDateTime, ticketUrl } from '@/lib/event';
import { Icon } from '@/components/Icon';

const STATUS_MESSAGES: Record<string, string> = {
  duplicate: 'Ce numéro est déjà utilisé par un autre invité.',
  invalid_phone: 'Numéro de téléphone invalide.',
  invalid: 'Valeurs invalides (le nombre d’entrées ne peut pas dépasser le nombre de places).',
  not_found: 'Cet invité n’existe plus.',
};

/** Ajout / modification / suppression d'un invité */
export function GuestEditor({
  session,
  guest,
  maxPartySize,
  onClose,
  onSaved,
  onUnauthorized,
}: {
  session: string;
  guest: Guest | null;
  maxPartySize: number;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const isNew = !guest;
  const [fullName, setFullName] = useState(guest?.full_name ?? '');
  const [phone, setPhone] = useState(guest?.phone ? formatPhone(guest.phone) : '');
  const [partySize, setPartySize] = useState(guest?.party_size ?? 1);
  const [companions, setCompanions] = useState(guest?.companions ?? '');
  const [checkedIn, setCheckedIn] = useState(guest?.checked_in_count ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const maxOption = Math.max(maxPartySize, guest?.party_size ?? 1);

  async function run(fn: () => Promise<{ status: string }>) {
    setError(null);
    setPending(true);
    try {
      const r = await fn();
      if (r.status === 'ok') onSaved();
      else setError(STATUS_MESSAGES[r.status] ?? 'Opération impossible.');
    } catch (e) {
      if (e instanceof UnauthorizedError) onUnauthorized();
      else setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const normalized = normalizePhone(phone);
    if (fullName.trim().length < 2) return setError('Nom trop court.');
    if (!normalized) return setError(STATUS_MESSAGES.invalid_phone);
    run(() =>
      isNew
        ? api.adminAddGuest(session, { fullName, phone: normalized, partySize, companions })
        : api.adminUpdateGuest(session, { id: guest.id, fullName, phone: normalized, partySize, companions, checkedIn: Math.min(checkedIn, partySize) }),
    );
  }

  function onDelete() {
    if (!guest) return;
    if (!confirm(`Supprimer ${guest.full_name} ? Son billet ne sera plus valide.`)) return;
    run(() => api.adminDeleteGuest(session, guest.id));
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={isNew ? 'Ajouter un invité' : 'Modifier un invité'}>
      <form onSubmit={onSubmit} className="pop max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-primary">{isNew ? 'Ajouter un invité' : 'Modifier l’invité'}</h2>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-ink/5" aria-label="Fermer">
            <Icon name="close" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <label className="label" htmlFor="ge-name">
              Nom complet
            </label>
            <input id="ge-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ge-phone">
              Téléphone
            </label>
            <input id="ge-phone" className="input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ge-size">
                Places
              </label>
              <select id="ge-size" className="input" value={partySize} onChange={(e) => setPartySize(Number(e.target.value))}>
                {Array.from({ length: maxOption }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            {!isNew && (
              <div>
                <label className="label" htmlFor="ge-in">
                  Déjà entrés
                </label>
                <select id="ge-in" className="input" value={checkedIn} onChange={(e) => setCheckedIn(Number(e.target.value))}>
                  {Array.from({ length: partySize + 1 }, (_, i) => i).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="label" htmlFor="ge-comp">
              Accompagnant(s)
            </label>
            <input id="ge-comp" className="input" value={companions} onChange={(e) => setCompanions(e.target.value)} />
          </div>

          {guest && (
            <div className="rounded-2xl bg-cream p-3 text-sm text-ink/75">
              <p>Inscrit le {fmtDateTime(guest.created_at)}</p>
              {guest.first_checked_in_at && <p>1re arrivée : {fmtDateTime(guest.first_checked_in_at)}</p>}
              <a href={ticketUrl(guest.token)} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
                Ouvrir son billet
              </a>
              {guest.message && <p className="mt-2 italic">« {guest.message} »</p>}
            </div>
          )}

          {error && (
            <p className="alert-error" role="alert">
              {error}
            </p>
          )}

          <button className="btn-primary" disabled={pending}>
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {!isNew && (
            <button type="button" className="btn min-h-[48px] text-red-700 hover:bg-red-50" onClick={onDelete} disabled={pending}>
              Supprimer cet invité
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
