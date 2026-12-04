import { useEffect, useRef } from 'react';
import { wedding } from '@/config/wedding';
import { eventDateLong, ticketMoment } from '@/lib/event';
import { Icon } from '@/components/Icon';

/** Confettis or : positions calculées une fois (pas de hasard au rendu) */
const CONFETTI = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 2 ? 0.18 : 0);
  const dist = 120 + ((i * 37) % 90);
  return {
    x: Math.round(Math.cos(angle) * dist),
    y: Math.round(Math.sin(angle) * dist * 0.8 + 70), // un peu de gravité
    r: ((i * 83) % 540) - 270,
    d: (i % 7) * 0.03,
    w: i % 3 === 0 ? 6 : 9,
    round: i % 4 === 0,
  };
});

/**
 * Félicitations affichées juste après l'inscription, par-dessus le billet.
 * Boîte de dialogue native : focus piégé, fermeture avec Échap.
 */
export function Congrats({ name, onClose }: { name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="congrats-title"
      className="pop m-auto w-[min(calc(100vw-2rem),420px)] overflow-visible rounded-[30px] bg-transparent p-0 text-cream backdrop:bg-night/85 backdrop:backdrop-blur-sm"
    >
      <div className="velvet velvet-card relative overflow-hidden rounded-[30px] px-6 pb-7 pt-10 text-center shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)]">
        {/* filet or intérieur, comme sur l'invitation */}
        <span className="pointer-events-none absolute inset-[8px] rounded-[24px] border border-accent/50" aria-hidden="true" />

        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {CONFETTI.map((c, i) => (
            <span
              key={i}
              className="confetti"
              style={{
                width: c.w,
                height: c.round ? c.w : c.w * 1.7,
                borderRadius: c.round ? 9999 : 2,
                ['--x' as string]: `${c.x}px`,
                ['--y' as string]: `${c.y}px`,
                ['--r' as string]: `${c.r}deg`,
                ['--d' as string]: `${c.d + 0.25}s`,
              }}
            />
          ))}
        </div>

        <div className="relative">
          <img src={wedding.images.rings} alt="" width={96} height={96} className="mx-auto h-16 w-auto" />
          <h2 id="congrats-title" className="mt-3 font-script leading-none">
            <span className="foil foil-script reveal-name inline-block text-[56px] [--d:0.15s]">Félicitations !</span>
          </h2>
          <p className="rise mt-4 font-serif text-[22px] leading-snug text-cream [--d:0.9s]">
            <span className="font-semibold">{name}</span>, votre réponse est bien enregistrée.
          </p>
          <p className="rise mx-auto mt-3 max-w-[20rem] font-serif text-[18px] italic leading-snug text-cream/85 [--d:1.05s]">
            {wedding.couple.shortNames} seront heureux de vous accueillir le {eventDateLong.toLowerCase()}.
          </p>

          <ul className="rise mx-auto mt-6 flex max-w-[20rem] flex-col gap-2.5 text-left font-sans text-[15px] leading-snug text-cream/85 [--d:1.2s]">
            <li className="flex gap-2.5">
              <Icon name="ticket" className="mt-0.5 h-5 w-5 shrink-0 text-soft" />
              <span>Les mariés vont valider votre billet et vous attribuer votre table. Vous recevrez la confirmation sur WhatsApp.</span>
            </li>
            <li className="flex gap-2.5">
              <Icon name="pin" className="mt-0.5 h-5 w-5 shrink-0 text-soft" />
              <span>
                Gardez ce lien : votre billet et son QR code s’y afficheront, à présenter à l’entrée de la {ticketMoment.title.toLowerCase()}.
              </span>
            </li>
          </ul>

          <form method="dialog" className="rise mt-7 [--d:1.35s]">
            <button className="btn-gold text-lg" autoFocus>
              Voir ma réservation
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
