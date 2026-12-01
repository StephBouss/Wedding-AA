import { Link } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { eventHour, eventStart, TZ } from '@/lib/event';
import { Icon } from '@/components/Icon';
import { Countdown } from './Countdown';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: TZ }).format(eventStart);
const weekday = fmt({ weekday: 'long' });
const dayMonthYear = fmt({ day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Ouverture de l'invitation, sur velours bleu nuit :
 * la photo des mariés dans une arche dorée (motif du faire-part), fleurs aux
 * coins de l'arche, prénoms en or feuille, date, compte à rebours et action.
 */
export function Hero({ savedToken }: { savedToken: string | null }) {
  const { texts, venue, event, couple } = wedding;
  const [first, second] = couple.shortNames.split('&').map((s) => s.trim());

  return (
    <header className="velvet relative overflow-hidden">
      <div className="mx-auto grid max-w-5xl items-center px-6 pb-16 pt-10 md:grid-cols-[1fr_1.05fr] md:gap-14 md:px-10 md:pb-24 md:pt-16">
        <ArchPhoto alt={`${couple.bride.firstName} et ${couple.groom.firstName}, les futurs mariés`} />

        <div className="mt-10 text-center md:mt-0">
          <h1 className="reveal-names font-script leading-[0.95]">
            <span className="foil block text-[64px] xs:text-[72px] md:text-[96px]">{first}</span>
            <span className="foil block text-[38px] md:text-[48px]">&amp;</span>
            <span className="foil block text-[64px] xs:text-[72px] md:text-[96px]">{second}</span>
          </h1>

          <p className="mx-auto mt-5 max-w-[22rem] font-serif text-[20px] italic leading-snug text-cream/90 md:text-[22px]">{texts.announce}</p>

          {/* Date : la seule information à retenir */}
          <div className="mx-auto mt-8 max-w-xs border-y border-accent/50 py-5">
            <p className="font-serif text-[19px] italic capitalize text-cream/80">{weekday}</p>
            <p className="font-engraved text-[27px] font-medium leading-tight tracking-wide text-cream xs:text-[30px] md:text-[34px]">{dayMonthYear}</p>
            <p className="mt-1 font-sans text-[15px] text-cream/80">
              {event.showTime ? `à ${eventHour}, ` : ''}
              {venue.name}, {venue.city}
            </p>
          </div>

          <div className="mx-auto mt-8 max-w-sm">
            <Countdown tone="velvet" />
          </div>

          <div className="mx-auto mt-10 flex max-w-xs flex-col gap-3">
            {savedToken ? (
              <>
                <Link to={`/billet/${savedToken}`} className="btn-gold text-lg">
                  <Icon name="ticket" />
                  Voir mon billet
                </Link>
                <a href="#inscription" className="font-sans text-sm text-cream/75 underline underline-offset-4">
                  Inscrire une autre personne
                </a>
              </>
            ) : (
              <a href="#inscription" className="btn-gold text-lg">
                Confirmer ma présence
              </a>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

/** Photo dans une arche à double filet or, monogramme au sommet */
function ArchPhoto({ alt }: { alt: string }) {
  const { images } = wedding;
  return (
    <div className="relative mx-auto mt-3 w-[min(72vw,310px)] md:w-full md:max-w-[390px]">
      <div className="reveal-arch rounded-b-[30px] rounded-t-full p-[3px] shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] gold-rule">
        <div className="rounded-b-[27px] rounded-t-full bg-white p-[7px]">
          <div className="relative aspect-[4/5] overflow-hidden rounded-b-[21px] rounded-t-full border border-accent/70 bg-white">
            <img src={images.logo} alt="" width={256} height={256} className="absolute left-1/2 top-[6%] w-[24%] -translate-x-1/2" />
            <img
              src={images.couple}
              alt={alt}
              width={800}
              height={755}
              decoding="async"
              className="absolute inset-x-0 bottom-0 w-full [mask-image:linear-gradient(to_bottom,#000_84%,transparent)]"
            />
          </div>
        </div>
      </div>
      {/* Second filet gravé autour de l'arche */}
      <div
        className="reveal-arch pointer-events-none absolute -inset-[14px] rounded-b-[42px] rounded-t-full border border-accent/45"
        aria-hidden="true"
      />
    </div>
  );
}
