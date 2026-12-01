import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { api, errorMessage, type PublicStatus } from '@/lib/api';
import { normalizePhone } from '@/lib/phone';
import { KEYS, storage } from '@/lib/storage';
import { fmtDateTime } from '@/lib/event';
import { Spinner } from '@/components/Spinner';

const CLOSED_MESSAGES: Record<NonNullable<PublicStatus['reason']>, string> = {
  closed: 'Les inscriptions sont fermées. Pour toute question, contactez directement les mariés.',
  deadline: 'La date limite d’inscription est passée. Pour toute question, contactez directement les mariés.',
  full: 'Toutes les places ont été réservées. Merci de votre compréhension !',
};

const PARTY_LABELS: Record<number, string> = { 1: 'Place unique', 2: 'Deux places' };

type Errors = Partial<Record<'fullName' | 'phone' | 'form', string>>;

export function RsvpForm() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [partySize, setPartySize] = useState(1);
  const [companions, setCompanions] = useState('');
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

  const maxParty = status?.max_party_size ?? wedding.rsvp.maxPartySize;
  const partyOptions = Array.from({ length: maxParty }, (_, i) => i + 1);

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
      const r = await api.register({ fullName, phone: normalized!, partySize, companions, message, website });
      switch (r.status) {
        case 'ok':
          storage.set(KEYS.ticket, r.token);
          navigate(`/billet/${r.token}`, { state: { fresh: true } });
          return;
        case 'duplicate':
          setDuplicate(true);
          break;
        case 'full':
          setErrors({
            form:
              r.remaining > 0
                ? `Il ne reste que ${r.remaining} place${r.remaining > 1 ? 's' : ''}. Réduisez le nombre de personnes.`
                : CLOSED_MESSAGES.full,
          });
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

      <fieldset>
        <legend className="label">
          Nombre de personnes <span className="text-red-700">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-3">
          {partyOptions.map((n) => (
            <label
              key={n}
              className={`flex min-h-[76px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 px-2 text-center transition ${
                partySize === n ? 'border-accent bg-night text-cream shadow-lg shadow-night/30' : 'border-ink/15 bg-white text-ink'
              }`}
            >
              <input
                type="radio"
                name="partySize"
                value={n}
                checked={partySize === n}
                onChange={() => setPartySize(n)}
                className="sr-only"
              />
              <span className="font-engraved text-[30px] font-semibold leading-none">{n}</span>
              <span className="mt-1 text-sm font-medium">{PARTY_LABELS[n] ?? `${n} places`}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {partySize > 1 && (
        <div className="pop">
          <label htmlFor="companions" className="label">
            {partySize === 2 ? 'Nom de votre accompagnant(e)' : 'Noms des accompagnants'}{' '}
            <span className="font-normal text-ink/60">(facultatif)</span>
          </label>
          <input
            id="companions"
            className="input"
            maxLength={300}
            value={companions}
            onChange={(e) => setCompanions(e.target.value)}
            autoCapitalize="words"
          />
        </div>
      )}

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
