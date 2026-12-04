import { mapsDirectionsUrl, mapsEmbedUrl } from '@/lib/maps';
import { eventDateLong, momentTime, program, type Moment } from '@/lib/event';
import { downloadIcs, googleCalendarUrl } from '@/lib/ics';
import { Icon } from '@/components/Icon';
import { Hour } from '@/components/Hour';

/**
 * Le jour J : le programme en deux temps (cérémonie puis soirée).
 * Chaque moment a sa carte dans une arche (sans clé API) et son itinéraire.
 */
export function Venue() {
  return (
    <section aria-labelledby="jour-j" className="paper border-t border-accent/25 px-6 py-16">
      <div className="mx-auto max-w-md md:max-w-5xl">
        <h2 id="jour-j" data-reveal="" className="section-title">
          Le jour J
        </h2>
        <p data-reveal="" className="mt-3 text-center font-serif text-[22px] text-ink [--d:0.1s]">{eventDateLong}</p>

        <ol className="relative mt-10 grid gap-14 md:grid-cols-2 md:gap-x-10 md:gap-y-0">
          {program.map((m, i) => (
            <MomentCard key={m.id} moment={m} last={i === program.length - 1} />
          ))}
        </ol>

        <div data-reveal="" className="mx-auto mt-12 flex max-w-xs flex-col items-center gap-2">
          <button type="button" onClick={downloadIcs} className="btn-outline">
            <Icon name="calendar" />
            Ajouter à mon agenda
          </button>
          <p className="font-sans text-[13px] text-ink/70">Ajoute la cérémonie et la soirée, avec un rappel la veille.</p>
        </div>
      </div>
    </section>
  );
}

function MomentCard({ moment: m, last }: { moment: Moment; last: boolean }) {
  const directions = mapsDirectionsUrl(m.place);
  return (
    // Grand écran : sous-grille pour aligner titres, cartes et boutons des deux colonnes
    <li className="relative pl-10 md:row-span-3 md:grid md:grid-rows-subgrid md:gap-y-6 md:pl-0">
      {/* Frise : pastille or + filet vers le moment suivant (mobile) */}
      <span className="absolute left-0 top-2 h-4 w-4 rounded-full gold-rule ring-4 ring-cream md:hidden" aria-hidden="true" />
      {!last && <span className="absolute -bottom-14 left-[7px] top-7 w-px bg-accent/40 md:hidden" aria-hidden="true" />}

      <div data-reveal="" className="md:text-center">
        <p className="text-[32px] font-medium leading-none text-gold">
          <Hour date={m.start} />
        </p>
        <h3 className="mt-2 font-serif text-[28px] font-semibold leading-tight text-primary">{m.title}</h3>
        {m.fromTime && <p className="mt-1 font-serif text-[19px] italic text-ink/80">{momentTime(m)}</p>}
        <p className="mt-4 font-sans text-[16px] font-semibold text-ink">{m.place.name}</p>
        <p className="font-sans text-[15px] leading-snug text-ink/70">
          {m.place.address}, {m.place.city}
        </p>
        {m.ticketEntry && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-night px-3 py-1 font-sans text-[13px] font-semibold text-cream">
            <Icon name="ticket" className="h-4 w-4 text-soft" />
            Billet demandé à l'entrée
          </p>
        )}
      </div>

      {/* Carte dans une arche : toucher la carte lance l'itinéraire */}
      <a
        href={directions}
        target="_blank"
        rel="noopener noreferrer"
        data-reveal="arch"
        className="relative mt-6 block w-full max-w-[320px] [--d:0.15s] md:mx-auto md:mt-0"
        aria-label={`Itinéraire vers ${m.place.name} dans Google Maps`}
      >
        <div className="rounded-b-[22px] rounded-t-full p-[2px] gold-rule">
          <div className="relative aspect-[5/6] overflow-hidden rounded-b-[20px] rounded-t-full bg-[#eef1f7]">
            {/* Visible tant que la carte charge */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-primary" aria-hidden="true">
              <Icon name="pin" className="h-9 w-9 text-gold" />
              <span className="font-serif text-[19px] italic">{m.place.name}</span>
            </div>
            <iframe
              title={`Carte : ${m.place.name}`}
              src={mapsEmbedUrl(m.place)}
              className="pointer-events-none absolute inset-0 h-full w-full"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              tabIndex={-1}
            />
          </div>
        </div>
      </a>

      <div data-reveal="" className="mt-5 flex w-full max-w-[320px] flex-col items-center gap-2 [--d:0.25s] md:mx-auto md:mt-0">
        <a href={directions} target="_blank" rel="noopener noreferrer" className="btn-gold">
          <Icon name="route" className="h-5 w-5" />
          Itinéraire
        </a>
        <a href={googleCalendarUrl(m)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center px-3 font-sans text-sm text-primary underline underline-offset-4">
          Ajouter à Google Agenda
        </a>
      </div>
    </li>
  );
}
