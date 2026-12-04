import { useMemo, useState, type FormEvent } from 'react';
import { api, errorMessage, UnauthorizedError, type Guest } from '@/lib/api';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { fmtDateTime, ticketUrl } from '@/lib/event';
import { tableKey, tableLabel, tablePlan } from '@/lib/table';
import { wedding } from '@/config/wedding';
import { TablePicker } from './TablePicker';
import { ticketMessage, whatsappLink } from '@/lib/messages';
import { Icon } from '@/components/Icon';

const STATUS_MESSAGES: Record<string, string> = {
  duplicate: 'Ce numéro est déjà utilisé par un autre invité.',
  invalid_phone: 'Numéro de téléphone invalide.',
  invalid: 'Valeurs invalides (le nombre d’entrées ne peut pas dépasser le nombre de places ; table : 30 caractères au plus).',
  not_found: 'Cet invité n’existe plus.',
  table_required: 'Attribuez une table avant de valider le billet.',
};

/** Billet tel qu'il vient d'être enregistré : sert au message WhatsApp */
type Sent = { full_name: string; token: string; party_size: number; table_number: string | null; phone: string };

/**
 * Ajout / modification / suppression d'un invité.
 * Une inscription arrive « en attente » : l'admin choisit la table et le
 * nombre de places, valide, puis envoie le billet à l'invité sur WhatsApp.
 */
export function GuestEditor({
  session,
  guest,
  guests,
  maxPartySize,
  seatsPerTable,
  onClose,
  onSaved,
  onUnauthorized,
}: {
  session: string;
  guest: Guest | null;
  /** tous les invités : places restantes de chaque table */
  guests: Guest[];
  maxPartySize: number;
  seatsPerTable: number;
  onClose: () => void;
  /** keepOpen : la liste est rechargée mais la fenêtre reste ouverte (étape d'envoi) */
  onSaved: (keepOpen?: boolean) => void;
  onUnauthorized: () => void;
}) {
  const isNew = !guest;
  const isPending = guest?.confirmed === false;
  const [fullName, setFullName] = useState(guest?.full_name ?? '');
  const [phone, setPhone] = useState(guest?.phone ? formatPhone(guest.phone) : '');
  const [partySize, setPartySize] = useState(guest?.party_size ?? 1);
  const [companions, setCompanions] = useState(guest?.companions ?? '');
  const [tableNumber, setTableNumber] = useState(guest?.table_number ?? '');
  const [checkedIn, setCheckedIn] = useState(guest?.checked_in_count ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const maxOption = Math.max(maxPartySize, guest?.party_size ?? 1);
  // plan de salle sans l'invité en cours (ses places sont recomptées avec le billet choisi)
  const plan = useMemo(
    () => tablePlan(guests, { count: wedding.rsvp.tables, seats: seatsPerTable }, guest?.id),
    [guests, guest?.id, seatsPerTable],
  );

  async function run(
    fn: () => Promise<{ status: string; field?: string; token?: string; table?: string; free?: number }>,
    after?: (r: { token?: string }) => void,
  ) {
    setError(null);
    setPending(true);
    try {
      const r = await fn();
      if (r.status === 'ok') {
        if (after) after(r);
        else onSaved();
      } else if (r.status === 'table_full') {
        // refusé par le serveur : la table s'est remplie entre-temps
        setError(fullMessage(r.table ?? tableNumber, r.free ?? 0));
        onSaved(true); // recharge le plan pour afficher les places à jour
      } else if (r.status === 'invalid' && r.field === 'table_number' && !tableNumber.trim()) {
        setError(STATUS_MESSAGES.table_required);
      } else setError(STATUS_MESSAGES[r.status] ?? 'Opération impossible.');
    } catch (e) {
      if (e instanceof UnauthorizedError) onUnauthorized();
      else setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }

  /**
   * validate : valider le billet (nouvel invité ou inscription en attente) ;
   * draft    : enregistrer une inscription sans la valider ;
   * update   : modifier un billet déjà validé.
   */
  function save(mode: 'validate' | 'draft' | 'update') {
    const normalized = normalizePhone(phone);
    if (fullName.trim().length < 2) return setError('Nom trop court.');
    if (!normalized) return setError(STATUS_MESSAGES.invalid_phone);
    if (mode === 'validate' && !tableNumber.trim()) return setError(STATUS_MESSAGES.table_required);
    // table pleine : seulement si l'invité change de table ou de nombre de places
    const t = plan.find((x) => x.key === tableKey(tableNumber));
    const unchanged = !!guest && tableKey(guest.table_number) === tableKey(tableNumber) && partySize <= guest.party_size;
    if (t && t.seats + partySize > t.capacity && !unchanged) return setError(fullMessage(t.value, Math.max(t.capacity - t.seats, 0)));
    // billet déjà validé : on propose de renvoyer le billet si la table ou les places changent
    const changed = !!guest && (tableNumber.trim() !== (guest.table_number ?? '') || partySize !== guest.party_size);

    const showSend = (token: string) => {
      setSent({ full_name: fullName.trim().replace(/\s+/g, ' '), token, party_size: partySize, table_number: tableNumber.trim() || null, phone: normalized });
      onSaved(true);
    };

    if (isNew) {
      // ajouté par les mariés : billet validé d'office
      return run(
        () => api.adminAddGuest(session, { fullName, phone: normalized, partySize, companions, tableNumber }),
        (r) => r.token && showSend(r.token),
      );
    }
    run(
      () =>
        api.adminUpdateGuest(session, {
          id: guest.id,
          fullName,
          phone: normalized,
          partySize,
          companions,
          tableNumber,
          checkedIn: Math.min(checkedIn, partySize),
          ...(mode === 'validate' ? { confirmed: true } : {}),
        }),
      mode === 'validate' || (mode === 'update' && changed) ? () => showSend(guest.token) : undefined,
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    save(isNew || isPending ? 'validate' : 'update');
  }

  function onDelete() {
    if (!guest) return;
    if (!confirm(`Supprimer ${guest.full_name} ? Son billet ne sera plus valide.`)) return;
    run(() => api.adminDeleteGuest(session, guest.id));
  }

  const title = sent ? 'Billet validé' : isNew ? 'Ajouter un invité' : isPending ? 'Valider l’inscription' : 'Modifier l’invité';

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form onSubmit={onSubmit} className="pop max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-primary">{title}</h2>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-ink/5" aria-label="Fermer">
            <Icon name="close" />
          </button>
        </div>

        {sent ? (
          <SendStep sent={sent} onClose={onClose} />
        ) : (
          <div className="flex flex-col gap-4">
            {guest && (
              <p
                className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[15px] font-semibold ${
                  isPending ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'
                }`}
              >
                <Icon name={isPending ? 'hourglass' : 'check'} className="h-5 w-5 shrink-0" />
                {isPending ? 'En attente : choisissez la table et le nombre de places, puis validez.' : `Billet validé${guest.confirmed_at ? ` le ${fmtDateTime(guest.confirmed_at)}` : ''}`}
              </p>
            )}
            {guest?.invitation_label && (
              <p className="-mt-2 text-sm text-ink/70">
                Inscrit avec le lien « <strong>{guest.invitation_label}</strong> »
              </p>
            )}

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
            {/* Placement : décidé par les mariés (l'invité ne choisit rien) */}
            <fieldset>
              <legend className="label">Billet valable pour</legend>
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: maxOption }, (_, i) => i + 1).map((n) => (
                  <label
                    key={n}
                    className={`flex min-h-[54px] cursor-pointer items-center justify-center rounded-xl border-2 px-2 text-center text-[15px] font-semibold transition has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-soft ${
                      partySize === n ? 'border-primary bg-primary text-white' : 'border-ink/15 bg-white text-ink'
                    }`}
                  >
                    <input type="radio" name="ge-size" value={n} checked={partySize === n} onChange={() => setPartySize(n)} className="sr-only" />
                    {n === 1 ? '1 personne' : `${n} personnes`}
                  </label>
                ))}
              </div>
            </fieldset>
            <TablePicker plan={plan} value={tableNumber} onChange={setTableNumber} partySize={partySize} describedBy="ge-table-hint" />
            <p id="ge-table-hint" className="-mt-2 text-sm text-ink/70">
              Le chiffre sous chaque table indique les places encore libres. La table et le nombre de places s’affichent sur le billet de l’invité et sur l’écran des hôtesses.
            </p>

            {!isNew && !isPending && (
              <div className="grid grid-cols-2 gap-3">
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
              </div>
            )}
            <div>
              <label className="label" htmlFor="ge-comp">
                Accompagnant(s)
              </label>
              <input id="ge-comp" className="input" value={companions} onChange={(e) => setCompanions(e.target.value)} />
            </div>

            {guest && (
              <div className="rounded-2xl bg-cream p-3 text-sm text-ink/75">
                {guest.ref && (
                  <p>
                    Billet n° <span className="font-mono font-bold text-primary">{guest.ref}</span>
                  </p>
                )}
                <p>Inscrit le {fmtDateTime(guest.created_at)}</p>
                {/* chaque entrée validée : combien, quand, par quelle hôtesse */}
                {guest.checkins?.length ? (
                  <ul className="my-1">
                    {guest.checkins.map((c, i) => (
                      <li key={i}>
                        {c.count} entrée{c.count > 1 ? 's' : ''} le {fmtDateTime(c.at)}
                        {c.by ? ` · scanné par ${c.by}` : ''}
                      </li>
                    ))}
                  </ul>
                ) : (
                  guest.first_checked_in_at && <p>1re arrivée : {fmtDateTime(guest.first_checked_in_at)}</p>
                )}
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

            {isPending ? (
              <>
                <button className="btn-gold" disabled={pending}>
                  <Icon name="check" />
                  {pending ? 'Validation…' : 'Valider le billet'}
                </button>
                <button type="button" className="btn-outline min-h-[48px]" onClick={() => save('draft')} disabled={pending}>
                  Enregistrer sans valider
                </button>
              </>
            ) : (
              <>
                <button className="btn-primary" disabled={pending}>
                  {pending ? 'Enregistrement…' : isNew ? 'Ajouter (billet validé)' : 'Enregistrer'}
                </button>
                {guest && guest.phone && (
                  <a
                    href={whatsappLink(ticketMessage(guest), guest.phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn min-h-[48px] border border-[#1F8F4E] text-[#17703d] hover:bg-emerald-50"
                  >
                    <Icon name="whatsapp" />
                    Renvoyer le billet sur WhatsApp
                  </a>
                )}
              </>
            )}
            {!isNew && (
              <button type="button" className="btn min-h-[48px] text-red-700 hover:bg-red-50" onClick={onDelete} disabled={pending}>
                Supprimer cet invité
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

function fullMessage(table: string, free: number) {
  return `${tableLabel(table)} n’a plus ${free ? `que ${free} place libre` : 'de place libre'} : choisissez une autre table.`;
}

/** Après validation : envoyer le billet à l'invité, message prêt */
function SendStep({ sent, onClose }: { sent: Sent; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = ticketMessage(sent);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copiez le message :', text);
    }
  }

  return (
    <div className="flex flex-col gap-4 text-center">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
        <Icon name="check" className="h-9 w-9" />
      </span>
      <div>
        <p className="font-serif text-[24px] font-semibold leading-tight text-primary">{sent.full_name}</p>
        <p className="mt-1 text-[15px] text-ink/75">
          {tableLabel(sent.table_number) ?? 'Sans table'} · {sent.party_size} {sent.party_size > 1 ? 'places' : 'place'} · {formatPhone(sent.phone)}
        </p>
      </div>
      <p className="text-[15px] leading-relaxed text-ink/80">
        Le billet est validé : son QR code est actif. Envoyez maintenant la confirmation à l’invité.
      </p>
      <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-cream p-3 text-left font-sans text-sm text-ink/80">{text}</pre>
      <a href={whatsappLink(text, sent.phone)} target="_blank" rel="noopener noreferrer" className="btn bg-[#1F8F4E] text-white shadow-lg hover:bg-[#1a7a43]">
        <Icon name="whatsapp" className="h-6 w-6" />
        Envoyer le billet sur WhatsApp
      </a>
      <button type="button" className="btn-outline min-h-[48px]" onClick={copy}>
        <Icon name={copied ? 'check' : 'copy'} />
        {copied ? 'Message copié' : 'Copier le message (SMS…)'}
      </button>
      <button type="button" className="btn-ghost" onClick={onClose}>
        Fermer
      </button>
    </div>
  );
}
