import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { wedding } from '@/config/wedding';
import { api, errorMessage, NetworkError } from '@/lib/api';
import { KEYS, storage } from '@/lib/storage';

type Role = 'hostess' | 'admin';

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
      if (r.status === 'ok') {
        storage.set(key, r.session);
        remember(r.hostess?.name);
        setSession(r.session);
        setPin('');
      } else if (r.status === 'invalid_pin') setError('Code PIN incorrect.');
      else if (r.status === 'rate_limited') setError('Trop de tentatives. Patientez 15 minutes.');
      else if (r.status === 'not_configured')
        setError(role === 'hostess' ? 'Aucun code hôtesse n’a encore été créé : demandez-le aux mariés.' : 'Le code PIN n’a pas encore été défini (voir README).');
      else setError('Erreur inattendue.');
    } catch (err) {
      setError(err instanceof NetworkError ? 'Pas de connexion : la première connexion nécessite internet.' : errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (session) return <>{children(session, logout, who)}</>;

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
