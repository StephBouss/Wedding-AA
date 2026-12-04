import { useMemo, useState, type FormEvent } from 'react';
import { api, errorMessage, UnauthorizedError, type Invitation } from '@/lib/api';
import { fmtDateTime } from '@/lib/event';
import { commonInvitationMessage, commonInviteUrl, invitationMessage, inviteUrl, whatsappLink } from '@/lib/messages';
import { Icon } from '@/components/Icon';

type Filter = 'all' | 'free' | 'used';

/**
 * Lien commun : le même pour tous, à diffuser (groupes WhatsApp…). Chaque
 * réponse arrive « en attente » et les mariés la valident.
 * Liens personnels (facultatifs) : un par invité, utilisable une seule fois.
 */
export function InvitationsPanel({
  session,
  invitations,
  onChanged,
  onUnauthorized,
}: {
  session: string;
  invitations: Invitation[];
  onChanged: () => void;
  onUnauthorized: () => void;
}) {
  const [label, setLabel] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Invitation | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    const used = invitations.filter((i) => i.used_at).length;
    return { all: invitations.length, used, free: invitations.length - used };
  }, [invitations]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return invitations.filter(
      (i) =>
        (filter === 'all' || (filter === 'used') === !!i.used_at) &&
        (!q || (i.label ?? '').toLowerCase().includes(q) || (i.guest_name ?? '').toLowerCase().includes(q)),
    );
  }, [invitations, filter, query]);

  function handle(e: unknown) {
    if (e instanceof UnauthorizedError) onUnauthorized();
    else setError(errorMessage(e));
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const r = await api.adminCreateInvitation(session, label);
      if (r.status === 'ok') {
        setCreated(r.invitation);
        setLabel('');
        onChanged();
      } else setError('Nom trop long (80 caractères au plus).');
    } catch (err) {
      handle(err);
    } finally {
      setPending(false);
    }
  }

  async function revoke(i: Invitation) {
    if (!confirm(`Supprimer le lien${i.label ? ` de « ${i.label} »` : ''} ? Il ne fonctionnera plus.`)) return;
    setError(null);
    try {
      const r = await api.adminDeleteInvitation(session, i.id);
      if (r.status === 'used') setError('Ce lien vient d’être utilisé : il ne peut plus être supprimé.');
      if (created?.id === i.id) setCreated(null);
      onChanged();
    } catch (err) {
      handle(err);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-3xl border-2 border-accent bg-white p-4 shadow-sm">
        <h2 className="font-display text-base font-bold text-primary">Lien d’invitation commun</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink/70">
          Le même lien pour tous vos invités : envoyez-le dans vos groupes WhatsApp ou à chacun. Chaque réponse arrive dans « Invités », en
          attente : vous choisissez la table et le nombre de places, validez, puis envoyez le billet personnel par WhatsApp.
        </p>
        <p className="mt-2 break-all rounded-xl bg-cream px-3 py-2 font-mono text-[13px] text-ink/80">{commonInviteUrl()}</p>
        <ShareActions text={commonInvitationMessage()} primary />
      </div>

      <form onSubmit={onCreate} className="card flex flex-col gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-primary">
            Lien personnel <span className="font-normal text-ink/70">(facultatif)</span>
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/70">
            Pour un invité précis. Il ne sert qu’à une seule inscription : transféré à quelqu’un d’autre après usage, il ne donne accès à rien.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="inv-label">
            Pour qui ?
          </label>
          <input
            id="inv-label"
            className="input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={80}
            placeholder="Ex. Tante Marie"
            aria-describedby="inv-label-hint"
          />
          <p id="inv-label-hint" className="mt-1 text-sm text-ink/70">
            Visible par vous seuls. Le message d’invitation commence par « Bonjour {label.trim() || '…'} ».
          </p>
        </div>
        {error && (
          <p className="alert-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn-primary" disabled={pending}>
          <Icon name="link" />
          {pending ? 'Création…' : 'Créer le lien'}
        </button>
      </form>

      {/* Lien qui vient d'être créé : prêt à envoyer */}
      {created && (
        <div className="pop rounded-3xl border-2 border-accent bg-white p-4 shadow-sm">
          <p className="flex items-center gap-2 font-semibold text-emerald-800">
            <Icon name="check" />
            Lien créé{created.label ? ` pour ${created.label}` : ''}
          </p>
          <p className="mt-2 break-all rounded-xl bg-cream px-3 py-2 font-mono text-[13px] text-ink/80">{inviteUrl(created.code)}</p>
          <ShareActions text={invitationMessage(created.code, created.label)} primary />
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input flex-1" placeholder="Rechercher un nom…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher un lien" />
        <div className="grid grid-cols-3 gap-1 rounded-full bg-ink/5 p-1 sm:w-80" role="group" aria-label="Filtrer les liens">
          {(
            [
              ['all', `Tous (${counts.all})`],
              ['free', `Libres (${counts.free})`],
              ['used', `Utilisés (${counts.used})`],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              className={`min-h-[44px] rounded-full px-2 text-sm font-semibold transition ${filter === k ? 'bg-white text-primary shadow' : 'text-ink/70'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <ul className="flex flex-col gap-2">
        {list.map((i) => (
          <li key={i.id} className="rounded-2xl border border-ink/10 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-bold">{i.label ?? <span className="font-normal italic text-ink/70">Sans nom</span>}</p>
                <p className="text-sm text-ink/65">
                  {i.used_at
                    ? `${i.guest_name ? `Inscrit : ${i.guest_name}` : 'Invité supprimé'} · ${fmtDateTime(i.used_at)}`
                    : `Créé le ${fmtDateTime(i.created_at)}`}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${
                  i.used_at ? 'bg-emerald-50 text-emerald-800' : 'border border-dashed border-accent text-ink/75'
                }`}
              >
                {i.used_at ? 'Utilisé' : 'Libre'}
              </span>
            </div>
            {!i.used_at && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ShareActions text={invitationMessage(i.code, i.label)} />
                <button type="button" onClick={() => revoke(i)} className="ml-auto min-h-[40px] rounded-full px-3 text-sm font-semibold text-red-700 hover:bg-red-50">
                  Supprimer
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!list.length && (
        <p className="py-8 text-center text-ink/70">
          {invitations.length ? 'Aucun lien pour ce filtre.' : 'Aucun lien personnel : le lien commun suffit, ceux-ci sont facultatifs.'}
        </p>
      )}
    </section>
  );
}

/** Envoyer un lien : WhatsApp, partage du téléphone, ou copie */
function ShareActions({ text, primary = false }: { text: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Copiez le message :', text);
    }
  }
  async function share() {
    try {
      await navigator.share({ text });
    } catch {
      /* partage annulé */
    }
  }

  const small = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold';
  if (primary) {
    return (
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <a href={whatsappLink(text)} target="_blank" rel="noopener noreferrer" className="btn min-h-[48px] bg-[#17703D] text-white hover:bg-[#125a31]">
          <Icon name="whatsapp" />
          WhatsApp
        </a>
        {canShare && (
          <button type="button" onClick={share} className="btn-outline min-h-[48px]">
            <Icon name="share" />
            Partager
          </button>
        )}
        <button type="button" onClick={copy} className="btn-outline min-h-[48px]">
          <Icon name={copied ? 'check' : 'copy'} />
          {copied ? 'Copié' : 'Copier'}
        </button>
      </div>
    );
  }
  return (
    <>
      <a href={whatsappLink(text)} target="_blank" rel="noopener noreferrer" className={`${small} bg-[#1F8F4E]/10 text-[#17703d] hover:bg-[#1F8F4E]/15`}>
        <Icon name="whatsapp" className="h-4 w-4" />
        WhatsApp
      </a>
      <button type="button" onClick={copy} className={`${small} bg-primary/5 text-primary hover:bg-primary/10`}>
        <Icon name={copied ? 'check' : 'copy'} className="h-4 w-4" />
        {copied ? 'Copié' : 'Copier'}
      </button>
    </>
  );
}
