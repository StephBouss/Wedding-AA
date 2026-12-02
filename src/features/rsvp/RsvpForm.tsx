import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, errorMessage, type PublicStatus } from '@/lib/api';
import { normalizePhone } from '@/lib/phone';
import { KEYS, storage } from '@/lib/storage';
import { fmtDateTime } from '@/lib/event';
import { Spinner } from '@/components/Spinner';
import { Icon } from '@/components/Icon';

const CLOSED_MESSAGES: Record<NonNullable<PublicStatus['reason']>, string> = {
  closed: 'Les inscriptions sont fermées. Pour toute question, contactez directement les mariés.',
  deadline: 'La date limite d’inscription est passée. Pour toute question, contactez directement les mariés.',
  full: 'Toutes les places ont été réservées. Merci de votre compréhension !',
};

type Errors = Partial<Record<'fullName' | 'phone' | 'form', string>>;

/** Formulaire d'inscription, ouvert par un lien d'invitation personnel */
export function RsvpForm({ inviteCode, onInviteUsed }: { inviteCode: string; onInviteUsed: () => void }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // honeypot

  const [errors, setErrors] = useState<Errors>({});
  const [duplicate, setDuplicate] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    api
      .publicStatus()
      .then(setStatus)
      .catch(() => setStatus(null)) // hors ligne : on affiche quand même le formulaire, le serveur tranchera
      .finally(() => setStatusLoaded(true));
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setDuplicate(false);
    const errs: Errors = {};
    if (fullName.trim().length < 2) errs.fullName = 'Merci d’indiquer votre nom complet.';
    const normalized = normalizePhone(phone);
    if (!normalized) errs.phone = 'Numéro invalide. Exemple : 077 12 34 56 ou +241 77 12 34 56.';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    // Limitation côté appareil (le serveur limite aussi)
    const last = Number(storage.get(KEYS.lastSubmit) || 0);
    if (Date.now() - last < 4000) {
      setErrors({ form: 'Merci de patienter quelques secondes avant de réessayer.' });
      return;
    }
    storage.set(KEYS.lastSubmit, String(Date.now()));

    setPending(true);
    try {
      const r = await api.register({ inviteCode, fullName, phone: normalized!, message, website });
      switch (r.status) {
        case 'ok':
          storage.set(KEYS.ticket, r.token);
          navigate(`/billet/${r.token}`, { state: { fresh: true } });
          return;
        case 'duplicate':
          setDuplicate(true);
          break;
        case 'invite_used':
          onInviteUsed(); // quelqu'un vient de s'inscrire avec ce lien
          return;
        case 'invalid_invite':
          setErrors({ form: 'Ce lien d’invitation n’est plus valide. Demandez aux mariés de vous en envoyer un nouveau.' });
          break;
        case 'full':
          setErrors({ form: CLOSED_MESSAGES.full });
          break;
        case 'closed':
        case 'deadline': {
          const reason = r.status as 'closed' | 'deadline';
          setStatus((s) => (s ? { ...s, accepting: false, reason } : s));
          setErrors({ form: CLOSED_MESSAGES[reason] });
          break;
        }
        case 'invalid_phone':
          setErrors({ phone: 'Numéro invalide. Exemple : 077 12 34 56.' });
          break;
        case 'rate_limited':
          setErrors({ form: 'Trop de tentatives depuis ce réseau. Réessayez dans quelques minutes.' });
          break;
        default:
          setErrors({ form: 'Certaines informations sont invalides. Vérifiez le formulaire.' });
      }
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setPending(false);
    }
  }

  async function recoverTicket() {
    setPending(true);
    try {
      const r = await api.findTicket(normalizePhone(phone) ?? phone);
      if (r.status === 'ok') {
        storage.set(KEYS.ticket, r.token);
        navigate(`/billet/${r.token}`);
      } else {
        setErrors({ form: 'Impossible de retrouver le billet pour le moment. Réessayez plus tard.' });
      }
    } catch (err) {
      setErrors({ form: errorMessage(err) });
    } finally {
      setPending(false);
    }
  }

  if (!statusLoaded) {
    return (
      <div className="py-8">
        <Spinner />
      </div>
    );
  }

  if (status && !status.accepting && status.reason) {
    return <p className="alert-info mt-4 text-center">{CLOSED_MESSAGES[status.reason]}</p>;
  }

  return (
    <form onSubmit={onSubmit} noValidate className="mt-5 flex flex-col gap-5">
      {status?.rsvp_deadline && (
        <p className="text-center text-sm text-ink/75">
          Merci de répondre avant le <strong>{fmtDateTime(status.rsvp_deadline).replace(' ', ' à ')}</strong>
        </p>
      )}
      {status && status.remaining > 0 && status.remaining <= 20 && (
        <p className="alert-info text-center text-sm">
          Plus que <strong>{status.remaining}</strong> place{status.remaining > 1 ? 's' : ''} disponible{status.remaining > 1 ? 's' : ''} !
        </p>
      )}

      <div>
        <label htmlFor="fullName" className="label">
          Nom complet <span className="text-red-700">*</span>
        </label>
        <input
          id="fullName"
          className="input"
          autoComplete="name"
          autoCapitalize="words"
          maxLength={120}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          aria-invalid={!!errors.fullName}
          aria-describedby={errors.fullName ? 'err-name' : undefined}
          placeholder="Prénom et nom"
        />
        {errors.fullName && (
          <p id="err-name" className="mt-1 text-sm font-medium text-red-700">
            {errors.fullName}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="phone" className="label">
          Téléphone / WhatsApp <span className="text-red-700">*</span>
        </label>
        <input
          id="phone"
          className="input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={!!errors.phone}
          aria-describedby="hint-phone"
          placeholder="077 12 34 56"
        />
        <p id="hint-phone" className={`mt-1 text-sm ${errors.phone ? 'font-medium text-red-700' : 'text-ink/60'}`}>
          {errors.phone ?? 'Il vous permettra de retrouver votre billet.'}
        </p>
      </div>

      {/* Le nombre de places n'est pas choisi ici : les mariés l'ajustent eux-mêmes */}
      <p className="flex items-start gap-3 rounded-2xl border border-accent/40 bg-accent/5 px-4 py-3 text-left text-[15px] leading-snug text-ink/85">
        <Icon name="ticket" className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <span>
          Votre billet est nominatif. Après votre réponse, les mariés le valident et vous attribuent votre table et le nombre de places
          (si vous venez accompagné(e)). Vous recevrez la confirmation sur WhatsApp.
        </span>
      </p>

      <div>
        <label htmlFor="message" className="label">
          Un petit mot pour les mariés <span className="font-normal text-ink/60">(facultatif)</span>
        </label>
        <textarea
          id="message"
          className="input min-h-[96px] py-3"
          maxLength={1000}
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Vos vœux de bonheur…"
        />
      </div>

      {/* Honeypot anti-robots : ne pas remplir */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor="website">Site web</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>

      {errors.form && (
        <p className="alert-error" role="alert">
          {errors.form}
        </p>
      )}

      {duplicate && (
        <div className="alert-info flex flex-col gap-3" role="alert">
          <p>Ce numéro est déjà inscrit. Vous avez déjà un billet !</p>
          <button type="button" className="btn-primary" onClick={recoverTicket} disabled={pending}>
            Retrouver mon billet
          </button>
        </div>
      )}

      <button type="submit" className="btn-gold text-lg" disabled={pending}>
        {pending ? 'Envoi en cours…' : 'Je confirme ma présence'}
      </button>
    </form>
  );
}
