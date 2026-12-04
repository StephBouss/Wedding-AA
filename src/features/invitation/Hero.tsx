import { Link } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { eventStart, program, TZ } from '@/lib/event';
import { Icon } from '@/components/Icon';
import { Hour } from '@/components/Hour';
import { Countdown } from './Countdown';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: TZ }).format(eventStart);
const weekday = fmt({ weekday: 'long' });
const dayMonthYear = fmt({ day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Ouverture de l'invitation, sur velours bleu nuit :
 * la photo des mariés dans une arche dorée (motif du faire-part), fleurs aux
 * coins de l'arche, prénoms en or feuille, date, compte à rebours et action.
 */
export function Hero({ savedToken, onRegisterAnother }: { savedToken: string | null; onRegisterAnother: () => void }) {
  const { texts, couple } = wedding;
  const [first, second] = couple.shortNames.split('&').map((s) => s.trim());

  return (
    <header className="velvet relative overflow-hidden">
      <Sparkles />
      <div className="relative mx-auto grid max-w-5xl items-center px-6 pb-16 pt-10 md:grid-cols-[1fr_1.05fr] md:gap-14 md:px-10 md:pb-24 md:pt-16">
        <ArchPhoto alt={`${couple.bride.firstName} et ${couple.groom.firstName}, les futurs mariés`} />

        <div className="mt-10 text-center md:mt-0">
          {/* Chaque prénom s'écrit en or, puis un reflet passe dessus */}
          <h1 className="font-script leading-[0.95]">
            <span className="foil foil-shine foil-script reveal-name block text-[64px] [--d:0.7s] xs:text-[72px] md:text-[96px]">{first}</span>
            <span className="foil foil-shine foil-script reveal-name block text-[38px] [--d:1.6s] md:text-[48px]">&amp;</span>
            <span className="foil foil-shine foil-script reveal-name block text-[64px] [--d:1.9s] xs:text-[72px] md:text-[96px]">{second}</span>
          </h1>

          <p className="rise mx-auto mt-5 [--d:2.7s] max-w-[22rem] font-serif text-[20px] italic leading-snug text-cream/90 md:text-[22px]">{texts.announce}</p>

          {/* Date et programme de la journée */}
          <div className="rise mx-auto mt-8 max-w-xs border-y [--d:2.95s] border-accent/50 py-5">
            <p className="font-serif text-[19px] italic capitalize text-cream/80">{weekday}</p>
            <p className="font-engraved text-[27px] font-medium leading-tight tracking-wide text-cream xs:text-[30px] md:text-[34px]">{dayMonthYear}</p>
            <dl className="mx-auto mt-4 grid max-w-[17rem] grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-left">
              {program.map((m) => (
                <div key={m.id} className="contents">
                  <dt className="text-[18px] font-medium tabular-nums text-soft"><Hour date={m.start} /></dt>
                  <dd className="font-sans text-[15px] leading-snug text-cream/85">
                    <span className="font-semibold text-cream">{m.title}</span>
                    <br />
                    {m.place.name}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rise mx-auto mt-8 max-w-sm [--d:3.2s]">
            <Countdown tone="velvet" />
          </div>

          <div className="rise mx-auto mt-10 flex max-w-xs flex-col gap-3 [--d:3.4s]">
            {savedToken ? (
              <>
                <Link to={`/billet/${savedToken}`} className="btn-gold text-lg">
                  <Icon name="ticket" />
                  Voir mon billet
                </Link>
                <a href="#inscription" onClick={onRegisterAnother} className="inline-flex min-h-[44px] items-center justify-center font-sans text-sm text-cream/75 underline underline-offset-4">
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

/**
 * Photo dans une arche à double filet or, monogramme au sommet. Une fois
 * posée, l'arche flotte doucement et la photo respire (zoom très lent).
 */
function ArchPhoto({ alt }: { alt: string }) {
  const { images } = wedding;
  return (
    <div className="relative mx-auto mt-3 w-[min(72vw,310px)] md:w-full md:max-w-[390px]">
      <div className="float-photo relative">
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
                className="settle absolute inset-x-0 bottom-0 w-full origin-bottom [mask-image:linear-gradient(to_bottom,#000_84%,transparent)]"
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
    </div>
  );
}

/**
 * Paillettes d'or qui scintillent sur le velours. Positions fixes (pas de
 * hasard au rendu) pour un résultat identique sur tous les téléphones.
 */
const SPARKLES: [left: number, top: number, size: number, delay: number, dur: number][] = [
  [6, 12, 4, 0.2, 4.2],
  [14, 48, 3, 1.6, 5],
  [9, 78, 5, 2.8, 4.6],
  [22, 26, 3, 3.4, 3.8],
  [30, 90, 4, 0.9, 5.4],
  [41, 6, 3, 2.1, 4.4],
  [52, 58, 2, 3.9, 3.6],
  [63, 18, 5, 1.2, 5.2],
  [71, 84, 3, 0.5, 4],
  [78, 40, 4, 2.5, 4.8],
  [86, 9, 3, 3.1, 4.2],
  [92, 64, 5, 1.8, 5.6],
  [96, 30, 3, 0.1, 3.9],
  [47, 96, 4, 2.9, 4.5],
];

function Sparkles() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {SPARKLES.map(([left, top, size, delay, dur], i) => (
        <span
          key={i}
          className="sparkle"
          style={{ left: `${left}%`, top: `${top}%`, ['--s' as string]: `${size}px`, ['--d' as string]: `${delay}s`, ['--t' as string]: `${dur}s` }}
        />
      ))}
    </div>
  );
}
