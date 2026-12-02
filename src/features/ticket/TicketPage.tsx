import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toPng } from 'html-to-image';
import { wedding } from '@/config/wedding';
import { api, errorMessage, type Ticket } from '@/lib/api';
import { KEYS, storage } from '@/lib/storage';
import { program, ticketMoment, ticketUrl } from '@/lib/event';
import { mapsDirectionsUrl } from '@/lib/maps';
import { Spinner } from '@/components/Spinner';
import { Icon } from '@/components/Icon';
import { Countdown } from '../invitation/Countdown';
import { TicketCard } from './TicketCard';
import { Congrats } from './Congrats';

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export default function TicketPage() {
  const { token = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Arrivée juste après l'inscription : on affiche les félicitations une seule fois
  const [showCongrats, setShowCongrats] = useState(() => !!(location.state as { fresh?: boolean } | null)?.fresh);
  const closeCongrats = () => {
    setShowCongrats(false);
    navigate(location.pathname, { replace: true, state: null }); // pas de nouvel affichage si la page est rechargée
  };

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'notfound' | 'error'>('loading');
  const [error, setError] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const load = () => {
    setState('loading');
    api
      .getTicket(token)
      .then((t) => {
        if (!t) {
          setState('notfound');
          if (storage.get(KEYS.ticket) === token) storage.remove(KEYS.ticket);
          return;
        }
        setTicket(t);
        setState('ok');
        storage.set(KEYS.ticket, token); // l'invité retrouvera son billet en rouvrant le lien
      })
      .catch((e) => {
        setError(errorMessage(e));
        setState('error');
      });
  };
  useEffect(load, [token]);

  // En attente de validation : on vérifie régulièrement, et au retour sur la page
  const waiting = state === 'ok' && ticket?.confirmed === false;
  useEffect(() => {
    if (!waiting) return;
    const refresh = () =>
      api
        .getTicket(token)
        .then((t) => t && setTicket(t))
        .catch(() => {}); // hors ligne : on garde l'affichage actuel
    const onVis = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVis);
    const t = setInterval(refresh, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(t);
    };
  }, [waiting, token]);

  async function download() {
    if (!cardRef.current || !ticket) return;
    setExporting(true);
    try {
      await document.fonts?.ready;
      const opts = { pixelRatio: 3, cacheBust: true, backgroundColor: wedding.theme.night };
      // Safari n'intègre pas toujours les images au premier passage : on génère deux fois
      if (isIOS()) await toPng(cardRef.current, opts);
      const png = await toPng(cardRef.current, opts);
      setImage(png);

      if (!isIOS()) {
        const a = document.createElement('a');
        a.href = png;
        a.download = `billet-${slug(wedding.couple.shortNames)}-${slug(ticket.full_name)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e) {
      console.error(e);
      alert('Impossible de créer l’image. Faites une capture d’écran de votre billet.');
    } finally {
      setExporting(false);
    }
  }

  async function shareImage() {
    if (!image || !ticket) return;
    try {
      const blob = await (await fetch(image)).blob();
      const file = new File([blob], `billet-${slug(ticket.full_name)}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Mon billet' });
    } catch {
      /* partage annulé */
    }
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Mon billet pour le mariage d'${wedding.couple.shortNames} 💍\n${ticketUrl(token)}`,
  )}`;

  if (state === 'loading') return <Spinner full label="Chargement du billet…" />;

  if (state !== 'ok' || !ticket) {
    return (
      <main className="container-page flex min-h-dvh flex-col items-center justify-center gap-5 text-center">
        <p className="font-display text-xl font-bold text-accent">{state === 'notfound' ? 'Billet introuvable' : 'Oups…'}</p>
        <p className="text-ink/80">
          {state === 'notfound' ? 'Ce lien ne correspond à aucun billet. Vérifiez le lien ou retrouvez votre billet avec votre numéro.' : error}
        </p>
        {state === 'error' && (
          <button className="btn-primary max-w-xs" onClick={load}>
            Réessayer
          </button>
        )}
        <Link to="/retrouver" className="btn-outline max-w-xs">
          Retrouver mon billet
        </Link>
        <Link to="/" className="btn-ghost">
          Voir l'invitation
        </Link>
      </main>
    );
  }

  const used = ticket.checked_in_count >= ticket.party_size;
  const confirmed = ticket.confirmed !== false;

  return (
    <main className="velvet min-h-dvh"><div className="container-page flex flex-col gap-4 py-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      {showCongrats && <Congrats name={ticket.full_name} onClose={closeCongrats} />}
      {used && confirmed && <p className="alert-info text-center">Ce billet a déjà été utilisé à l'entrée. Bonne fête !</p>}
      {!confirmed && (
        <div className="mx-auto flex w-full max-w-[400px] flex-col gap-3 rounded-3xl border border-accent/50 bg-white/5 px-5 py-4 text-center">
          <p className="font-serif text-[21px] italic leading-snug text-cream">Votre réservation est bien enregistrée.</p>
          <p className="font-sans text-[15px] leading-relaxed text-cream/80">
            Les mariés vont valider votre billet et vous attribuer votre table. Vous recevrez la confirmation sur WhatsApp, et votre QR
            code apparaîtra sur cette page.
          </p>
          <button type="button" className="btn min-h-[48px] border border-accent/70 text-cream hover:bg-white/5" onClick={load}>
            Actualiser
          </button>
        </div>
      )}

      <div className="mx-auto w-full max-w-[400px]">
        <TicketCard ref={cardRef} token={token} ticket={ticket} />
      </div>

      <div className="mx-auto flex w-full max-w-[400px] flex-col gap-3">
        {/* Pas de billet à télécharger tant qu'il n'est pas validé */}
        {confirmed && (
          <>
            <button className="btn-gold text-lg" onClick={download} disabled={exporting}>
              <Icon name="download" className="h-6 w-6" />
              {exporting ? 'Création de l’image…' : 'Télécharger mon billet'}
            </button>
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn bg-[#1F8F4E] text-white shadow-lg hover:bg-[#1a7a43]">
              <Icon name="whatsapp" className="h-6 w-6" />
              Partager sur WhatsApp
            </a>
          </>
        )}
        {/* Itinéraire principal : le lieu où le billet est contrôlé ; les autres en lien */}
        <a
          href={mapsDirectionsUrl(ticketMoment.place)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn border border-accent/70 text-cream hover:bg-white/5"
        >
          <Icon name="route" />
          Itinéraire : {ticketMoment.title.toLowerCase()} ({ticketMoment.place.name.replace(/^Salle /, '')})
        </a>
        {program
          .filter((m) => m.id !== ticketMoment.id)
          .map((m) => (
            <a
              key={m.id}
              href={mapsDirectionsUrl(m.place)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-center font-sans text-sm text-cream/80 underline underline-offset-4"
            >
              Itinéraire : {m.title.toLowerCase()} à {m.hour} ({m.place.name})
            </a>
          ))}

        <div className="mt-4 border-y border-accent/40 py-5">
          <p className="mb-4 text-center font-serif text-[20px] italic text-cream/85">Le grand jour dans</p>
          <Countdown compact tone="velvet" />
        </div>

        <Link to="/" className="btn min-h-[44px] text-cream/80 underline-offset-4 hover:underline">
          ← Voir l'invitation
        </Link>
      </div>

      {/* Aperçu de l'image : appui long pour l'enregistrer (fiable sur iPhone et dans WhatsApp) */}
      {image && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Image du billet"
        >
          <img src={image} alt="Votre billet" className="max-h-[68dvh] w-auto max-w-full rounded-2xl shadow-2xl" />
          <p className="max-w-sm text-center text-[15px] font-medium text-white">
            {isIOS()
              ? 'Appuyez longuement sur l’image puis choisissez « Enregistrer dans Photos ».'
              : 'L’image a été téléchargée. Sinon, appuyez longuement dessus pour l’enregistrer.'}
          </p>
          <div className="flex w-full max-w-sm flex-col gap-2">
            {'canShare' in navigator && (
              <button className="btn-gold" onClick={shareImage}>
                Enregistrer / partager l'image
              </button>
            )}
            <button className="btn bg-white text-ink" onClick={() => setImage(null)}>
              Fermer
            </button>
          </div>
        </div>
      )}
      </div>
    </main>
  );
}
