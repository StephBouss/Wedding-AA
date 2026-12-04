import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { wedding } from '@/config/wedding';
import { api, errorMessage, NetworkError } from '@/lib/api';
import { KEYS, storage } from '@/lib/storage';

type Role = 'hostess' | 'admin';

const SCANNER_CLOSED = 'Le scanner n’est pas encore ouvert : il s’ouvre le jour du mariage. Pour un essai avant, demandez aux mariés de l’ouvrir.';

/**
 * Écran de code PIN. Le PIN est vérifié côté serveur, qui renvoie un jeton
 * de session conservé sur l'appareil (la session reste ouverte pour la soirée).
 */
export function PinGate({
  role,
  title,
  dark = false,
  children,
}: {
  role: Role;
  title: string;
  dark?: boolean;
  /** `who` : nom de l'hôtesse connectée (null pour les mariés) */
  children: (session: string, logout: () => void, who: string | null) => ReactNode;
}) {
  const key = KEYS.session(role);
  const whoKey = `${key}.qui`;
  const [session, setSession] = useState<string | null>(() => storage.get(key));
  const [who, setWho] = useState<string | null>(() => storage.get(whoKey));
  const remember = useCallback(
    (name: string | null | undefined) => {
      if (name) storage.set(whoKey, name);
      else storage.remove(whoKey);
      setWho(name ?? null);
    },
    [whoKey],
  );
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // 1re connexion d'une hôtesse : code provisoire accepté, elle choisit le sien
  const [change, setChange] = useState<{ pin: string; name: string } | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const open = (s: string, name?: string | null) => {
    storage.set(key, s);
    remember(name);
    setSession(s);
    setPin('');
    setChange(null);
    setNewPin('');
    setConfirmPin('');
  };

  const logout = useCallback(() => {
    const s = storage.get(key);
    storage.remove(key);
    storage.remove(whoKey);
    setSession(null);
    setWho(null);
    if (s) api.logout(s).catch(() => {});
  }, [key, whoKey]);

  // Vérifie que la session enregistrée est toujours valide (hors ligne : on lui fait confiance)
  useEffect(() => {
    const s = storage.get(key);
    if (!s) return;
    api
      .checkSession(s)
      .then((r) => {
        if (!r.valid) {
          storage.remove(key);
          setSession(null);
        } else remember(r.hostess?.name);
      })
      .catch(() => {});
  }, [key, remember]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (pin.trim().length < 4) {
      setError('Saisissez le code PIN.');
      return;
    }
    setPending(true);
    try {
      const r = await api.login(role, pin.trim());
      if (r.status === 'ok') open(r.session, r.hostess?.name);
      else if (r.status === 'change_required') setChange({ pin: pin.trim(), name: r.hostess?.name ?? '' });
      else if (r.status === 'invalid_pin') setError('Code PIN incorrect.');
      else if (r.status === 'rate_limited') setError('Trop de tentatives. Patientez 15 minutes.');
      else if (r.status === 'scanner_closed') setError(SCANNER_CLOSED);
      else if (r.status === 'not_configured')
        setError(role === 'hostess' ? 'Aucun code hôtesse n’a encore été créé : demandez-le aux mariés.' : 'Le code PIN n’a pas encore été défini (voir README).');
      else setError('Erreur inattendue.');
    } catch (err) {
      setError(err instanceof NetworkError ? 'Pas de connexion : la première connexion nécessite internet.' : errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  async function onChoose(e: FormEvent) {
    e.preventDefault();
    if (!change) return;
    setError(null);
    if (!/^\d{6}$/.test(newPin)) return setError('Votre code doit faire exactement 6 chiffres.');
    if (newPin !== confirmPin) return setError('Les deux codes ne sont pas identiques.');
    setPending(true);
    try {
      const r = await api.setHostessPin(change.pin, newPin);
      if (r.status === 'ok') open(r.session, r.hostess?.name);
      else if (r.status === 'weak') {
        setError('Ce code n’est pas accepté (trop simple ou déjà pris). Choisissez-en un autre.');
        setNewPin('');
        setConfirmPin('');
      } else if (r.status === 'invalid_format') setError('Votre code doit faire exactement 6 chiffres.');
      else if (r.status === 'scanner_closed') setError(SCANNER_CLOSED);
      else if (r.status === 'rate_limited') setError('Trop de tentatives. Patientez 15 minutes.');
      else {
        // le code provisoire n'est plus valable (déjà changé, ou régénéré par les mariés)
        setChange(null);
        setPin('');
        setError('Code provisoire refusé. Reconnectez-vous avec votre code.');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (session) return <>{children(session, logout, who)}</>;

  if (change) {
    const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);
    return (
      <main className={`flex min-h-dvh items-center justify-center px-4 ${dark ? 'bg-ink' : ''}`}>
        <form onSubmit={onChoose} className="card w-full max-w-sm">
          <img src={wedding.images.logo} alt="" width={80} height={80} className="mx-auto h-20 w-20 rounded-full" />
          <h1 className="section-title mt-3">Bienvenue{change.name ? `, ${change.name}` : ''}</h1>
          <p className="mt-2 text-center text-[15px] text-ink/75">
            Choisissez votre code personnel à 6 chiffres. Vous l’utiliserez pour vous connecter au scanner ; ne le donnez à personne.
          </p>
          <label htmlFor="new-pin" className="label mt-5 text-center">
            Votre nouveau code
          </label>
          <input
            id="new-pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            className="input text-center text-2xl tracking-[0.5em]"
            value={newPin}
            onChange={(e) => setNewPin(digits(e.target.value))}
            autoFocus
          />
          <label htmlFor="confirm-pin" className="label mt-4 text-center">
            Confirmez votre code
          </label>
          <input
            id="confirm-pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            className="input text-center text-2xl tracking-[0.5em]"
            value={confirmPin}
            onChange={(e) => setConfirmPin(digits(e.target.value))}
          />
          <p className="mt-2 text-center text-[13px] text-ink/70">Évitez 123456, 000000 ou le code reçu des mariés.</p>
          {error && (
            <p className="alert-error mt-3" role="alert">
              {error}
            </p>
          )}
          <button className="btn-primary mt-4" disabled={pending}>
            {pending ? 'Enregistrement…' : 'Enregistrer mon code'}
          </button>
          <button
            type="button"
            className="mt-2 w-full py-2 text-sm font-semibold text-ink/70 underline"
            onClick={() => {
              setChange(null);
              setPin('');
              setError(null);
            }}
          >
            Annuler
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className={`flex min-h-dvh items-center justify-center px-4 ${dark ? 'bg-ink' : ''}`}>
      <form onSubmit={onSubmit} className="card w-full max-w-sm">
        <img src={wedding.images.logo} alt="" width={80} height={80} className="mx-auto h-20 w-20 rounded-full" />
        <h1 className="section-title mt-3">{title}</h1>
        <label htmlFor="pin" className="label mt-5 text-center">
          {role === 'hostess' ? 'Votre code personnel' : 'Code PIN'}
        </label>
        <input
          id="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          className="input text-center text-2xl tracking-[0.5em]"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          autoFocus
        />
        {error && (
          <p className="alert-error mt-3" role="alert">
            {error}
          </p>
        )}
        <button className="btn-primary mt-4" disabled={pending}>
          {pending ? 'Vérification…' : 'Entrer'}
        </button>
      </form>
    </main>
  );
}
