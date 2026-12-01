import { forwardRef, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { wedding } from '@/config/wedding';
import { Hour } from '@/components/Hour';
import type { Ticket } from '@/lib/api';
import { eventDateLong, program, ticketMoment, ticketUrl } from '@/lib/event';

type Props = { token: string; ticket: Ticket };

/**
 * Carte billet. Le QR code ne contient QUE l'URL du billet (jeton aléatoire),
 * jamais le nom de l'invité. Ce composant sert aussi à l'export PNG.
 */
export const TicketCard = forwardRef<HTMLDivElement, Props>(function TicketCard({ token, ticket }, ref) {
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    QRCode.toDataURL(ticketUrl(token), {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 720,
      color: { dark: '#0B1236', light: '#FFFFFF' },
    }).then(setQr);
  }, [token]);

  const { couple, event, images } = wedding;

  return (
    <div ref={ref} className="p-3">
      <article className="relative overflow-hidden rounded-[28px] border-2 border-accent bg-white">
        {/* Bandeau haut */}
        <div className="relative px-5 pb-4 text-center">
          {/* Photo des mariés + fleurs (charte du save the date) */}
          <img
            src={images.flowersTop}
            alt=""
            width={260}
            height={330}
            className="pointer-events-none absolute -right-2 -top-3 z-10 w-[92px] [mask-image:radial-gradient(ellipse_at_top_right,#000_60%,transparent_80%)]"
          />
          <img src={images.logo} alt="" width={64} height={64} className="absolute left-3 top-3 z-10 h-16 w-16 rounded-full" />
          <img
            src={images.couple}
            alt={`${couple.bride.firstName} et ${couple.groom.firstName}`}
            width={800}
            height={755}
            className="mx-auto -mb-3 block h-[190px] w-auto pt-3 [mask-image:linear-gradient(to_bottom,#000_70%,transparent)]"
          />
          <img src={images.rings} alt="" width={160} height={111} className="relative mx-auto h-auto w-11" />
          <p className="font-script text-[38px] leading-tight text-primary">{couple.shortNames}</p>
          <p className="font-serif text-[19px] italic text-accent">{event.title}</p>
          <p className="mt-1 font-sans text-[15px] font-semibold text-ink">{eventDateLong}</p>
          <dl className="mx-auto mt-3 grid max-w-[18rem] grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-left">
            {program.map((m) => (
              <div key={m.id} className="contents">
                <dt className="text-[16px] font-semibold text-accent"><Hour date={m.start} /></dt>
                <dd className={`font-sans text-[14px] leading-snug ${m.ticketEntry ? 'font-semibold text-primary' : 'text-ink/80'}`}>
                  {m.title}
                  <br />
                  <span className="font-normal text-ink/70">{m.place.name}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Perforation */}
        <div className="relative flex items-center" aria-hidden="true">
          <span className="absolute -left-3 h-6 w-6 rounded-full border-2 border-accent bg-night" />
          <span className="mx-5 h-0 flex-1 border-t-2 border-dashed border-accent/50" />
          <span className="absolute -right-3 h-6 w-6 rounded-full border-2 border-accent bg-night" />
        </div>

        {/* Invité */}
        <div className="px-5 pb-5 pt-4 text-center">
          <p className="font-serif text-[17px] italic text-accent">Billet de</p>
          <p className="mt-0.5 break-words font-serif text-[30px] font-semibold leading-tight text-primary">{ticket.full_name}</p>
          {ticket.companions && <p className="mt-1 text-sm text-ink/75">avec {ticket.companions}</p>}
          <p className="mt-3 inline-flex items-center rounded-full bg-primary px-4 py-1.5 text-base font-bold text-white">
            {ticket.party_size} {ticket.party_size > 1 ? 'places' : 'place'}
          </p>

          <div className="mx-auto mt-4 w-[240px] max-w-full rounded-2xl border border-ink/10 bg-white p-2">
            {qr ? (
              <img src={qr} alt="QR code du billet" width={224} height={224} className="block h-auto w-full [image-rendering:pixelated]" />
            ) : (
              <div className="aspect-square w-full animate-pulse rounded-xl bg-ink/5" />
            )}
          </div>
          <p className="mt-3 text-sm font-semibold text-primary">Présentez ce QR code à l'entrée de la {ticketMoment.title.toLowerCase()}</p>
        </div>
      </article>
    </div>
  );
});
