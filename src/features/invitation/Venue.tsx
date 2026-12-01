import { wedding } from '@/config/wedding';
import { mapsDirectionsUrl, mapsEmbedUrl } from '@/lib/maps';
import { eventDateLong, eventHour } from '@/lib/event';
import { downloadIcs, googleCalendarUrl } from '@/lib/ics';
import { Icon } from '@/components/Icon';

/** Le jour J : date, lieu, carte dans une arche (sans clé API), itinéraire et agenda */
export function Venue() {
  const { venue, event } = wedding;
  const directions = mapsDirectionsUrl();
  return (
    <section aria-labelledby="jour-j" className="paper border-t border-accent/25 px-6 py-16">
      <div className="mx-auto max-w-md text-center md:max-w-4xl md:grid md:grid-cols-2 md:items-center md:gap-12 md:text-left">
        <div>
          <h2 id="jour-j" className="section-title md:text-left">
            Le jour J
          </h2>
          <p className="mt-4 font-serif text-[22px] leading-snug text-ink">
            {eventDateLong}
            {event.showTime && <>, à{' '}{eventHour}</>}
          </p>
          <p className="mt-6 font-serif text-[28px] font-semibold leading-tight text-primary">{venue.name}</p>
          <p className="font-sans text-[15px] text-ink/70">
            {venue.address}, {venue.city}
          </p>

          <div className="mt-8 hidden flex-col gap-3 md:flex">
            <Actions directions={directions} />
          </div>
        </div>

        {/* Carte dans une arche : toucher la carte lance l'itinéraire */}
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative mx-auto mt-8 block w-full max-w-[340px] md:mt-0"
          aria-label="Ouvrir l'itinéraire vers la salle dans Google Maps"
        >
          <div className="rounded-b-[24px] rounded-t-full p-[2px] gold-rule">
            <div className="relative aspect-[4/5] overflow-hidden rounded-b-[22px] rounded-t-full bg-[#eef1f7]">
              {/* Affiché tant que la carte charge (connexion lente) */}
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-primary" aria-hidden="true">
                <Icon name="pin" className="h-10 w-10 text-accent" />
                <span className="font-serif text-[20px] italic">{venue.name}</span>
              </div>
              <iframe
                title={`Carte : ${venue.name}`}
                src={mapsEmbedUrl()}
                className="pointer-events-none absolute inset-0 h-full w-full grayscale-[35%]"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                tabIndex={-1}
              />
              <span className="absolute inset-x-0 bottom-4 mx-auto w-max rounded-full bg-night/90 px-4 py-2 font-sans text-sm font-semibold text-cream shadow-lg">
                Touchez pour l'itinéraire
              </span>
            </div>
          </div>
        </a>

        <div className="mx-auto mt-8 flex max-w-xs flex-col gap-3 md:hidden">
          <Actions directions={directions} />
        </div>
      </div>
    </section>
  );
}

function Actions({ directions }: { directions: string }) {
  return (
    <>
      <a href={directions} target="_blank" rel="noopener noreferrer" className="btn-gold text-lg md:max-w-xs">
        <Icon name="route" className="h-6 w-6" />
        Itinéraire
      </a>
      <button type="button" onClick={downloadIcs} className="btn-outline md:max-w-xs">
        <Icon name="calendar" />
        Ajouter à mon agenda
      </button>
      <a href={googleCalendarUrl()} target="_blank" rel="noopener noreferrer" className="font-sans text-sm text-primary underline underline-offset-4">
        ou l'ajouter à Google Agenda
      </a>
    </>
  );
}
