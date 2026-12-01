import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { api, errorMessage } from '@/lib/api';
import { normalizePhone } from '@/lib/phone';
import { KEYS, storage } from '@/lib/storage';

/** L'invité saisit son téléphone pour retrouver son billet (RPC, sans exposer la liste) */
export default function FindTicketPage() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotFound(false);
    const normalized = normalizePhone(phone);
    if (!normalized) {
      setError('Numéro invalide. Exemple : 077 12 34 56 ou +241 77 12 34 56.');
      return;
    }
    setPending(true);
    try {
      const r = await api.findTicket(normalized);
      if (r.status === 'ok') {
        storage.set(KEYS.ticket, r.token);
        navigate(`/billet/${r.token}`);
      } else if (r.status === 'not_found') setNotFound(true);
      else if (r.status === 'rate_limited') setError('Trop de tentatives. Réessayez dans quelques minutes.');
      else setError('Numéro invalide.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="container-page flex min-h-dvh flex-col justify-center py-10">
      <div className="card">
        <img src={wedding.images.logo} alt="" width={88} height={88} className="mx-auto h-[88px] w-[88px] rounded-full" />
        <h1 className="section-title mt-3">Retrouver mon billet</h1>
        <p className="mt-2 text-center text-ink/75">Saisissez le numéro utilisé lors de votre inscription.</p>

        <form onSubmit={onSubmit} noValidate className="mt-5 flex flex-col gap-4">
          <div>
            <label htmlFor="find-phone" className="label">
              Téléphone / WhatsApp
            </label>
            <input
              id="find-phone"
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="077 12 34 56"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoFocus
            />
          </div>
          {error && (
            <p className="alert-error" role="alert">
              {error}
            </p>
          )}
          {notFound && (
            <div className="alert-info" role="alert">
              Aucun billet n'est associé à ce numéro.{' '}
              <Link to="/#inscription" className="font-semibold text-primary underline">
                Je m'inscris
              </Link>
            </div>
          )}
          <button className="btn-primary" disabled={pending}>
            {pending ? 'Recherche…' : 'Afficher mon billet'}
          </button>
        </form>
      </div>
      <Link to="/" className="btn-ghost mt-4">
        ← Retour à l'invitation
      </Link>
    </main>
  );
}
