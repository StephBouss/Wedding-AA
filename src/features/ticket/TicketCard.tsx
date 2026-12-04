import { forwardRef, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { wedding } from '@/config/wedding';
import { Hour } from '@/components/Hour';
import { Icon } from '@/components/Icon';
import type { Ticket } from '@/lib/api';
import { tableLabel } from '@/lib/table';
import { eventDateLong, program, ticketMoment, ticketQrText } from '@/lib/event';

type Props = { token: string; ticket: Ticket };

/**
 * Carte billet. Le QR code ne contient QUE l'URL du billet (jeton aléatoire)
 * et son numéro de référence, jamais le nom de l'invité. Ce composant sert aussi à l'export PNG.
 * Tant que les mariés n'ont pas validé le billet, il n'y a pas de QR code.
 */
export const TicketCard = forwardRef<HTMLDivElement, Props>(function TicketCard({ token, ticket }, ref) {
  const [qr, setQr] = useState<string | null>(null);
  const confirmed = ticket.confirmed !== false;

  useEffect(() => {
    if (!confirmed) return;
    QRCode.toDataURL(ticketQrText(token, ticket.ref), {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 720,
      color: { dark: '#0B1236', light: '#FFFFFF' },
    }).then(setQr);
  }, [token, ticket.ref, confirmed]);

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
          <p className="font-serif text-[19px] italic text-gold">{event.title}</p>
          <p className="mt-1 font-sans text-[15px] font-semibold text-ink">{eventDateLong}</p>
          <dl className="mx-auto mt-3 grid max-w-[18rem] grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-left">
            {program.map((m) => (
              <div key={m.id} className="contents">
                <dt className="text-[16px] font-semibold text-gold"><Hour date={m.start} /></dt>
                <dd className="font-sans text-[14px] font-semibold leading-snug text-primary">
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
          <h1>
            <span className="block font-serif text-[17px] italic text-gold">Billet de</span>
            <span className="mt-0.5 block break-words font-serif text-[30px] font-semibold leading-tight text-primary">{ticket.full_name}</span>
          </h1>
          {ticket.companions && <p className="mt-1 text-sm text-ink/75">avec {ticket.companions}</p>}
          {confirmed ? (
            <>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <p className="inline-flex items-center rounded-full bg-primary px-4 py-1.5 text-base font-bold text-white">
              {ticket.party_size} {ticket.party_size > 1 ? 'places' : 'place'}
            </p>
            {/* La table n'apparaît qu'une fois attribuée par les mariés */}
            {tableLabel(ticket.table_number) && (
              <p className="inline-flex items-center rounded-full border-2 border-accent px-4 py-1 font-serif text-[19px] font-semibold text-primary">
                {tableLabel(ticket.table_number)}
              </p>
            )}
          </div>

          <div className="mx-auto mt-4 w-[240px] max-w-full rounded-2xl border border-ink/10 bg-white p-2">
            {qr ? (
              <img src={qr} alt="QR code du billet" width={224} height={224} className="block h-auto w-full [image-rendering:pixelated]" />
            ) : (
              <div className="aspect-square w-full animate-pulse rounded-xl bg-ink/5" />
            )}
          </div>
          {ticket.ref && (
            <p className="mt-2 text-[13px] text-ink/70">
              Billet n° <span className="font-mono text-[15px] font-bold tracking-wider text-primary">{ticket.ref}</span>
            </p>
          )}
          <p className="mt-2 text-sm font-semibold text-primary">Présentez ce QR code à l'entrée de la {ticketMoment.title.toLowerCase()}</p>
            </>
          ) : (
            <div className="mx-auto mt-4 flex w-[260px] max-w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-accent/60 bg-cream px-4 py-6">
              <Icon name="hourglass" className="h-9 w-9 text-gold" />
              <p className="font-serif text-[21px] font-semibold leading-snug text-primary">En attente de validation</p>
              <p className="text-sm leading-snug text-ink/75">Votre table et votre QR code s’afficheront ici dès que les mariés auront validé votre billet.</p>
            </div>
          )}
        </div>
      </article>
    </div>
  );
});
