import { wedding } from '@/config/wedding';
import { Ornament } from '@/components/Ornament';

/** « 074004960 » → « 074 00 49 60 » */
const prettyPhone = (p: string) => p.replace(/^(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');

/** Le mot des mariés, la citation et leurs contacts, sur papier ivoire */
export function Letter() {
  const { texts, contacts, images } = wedding;
  return (
    <section aria-label="Le mot des mariés" className="paper relative overflow-hidden px-6 pb-36 pt-28 md:pb-24 md:pt-20">
      {/* Fleurs du faire-part aux coins, sur le papier */}
      <img
        src={images.flowersTop}
        alt=""
        aria-hidden="true"
        width={260}
        height={330}
        loading="lazy"
        className="pointer-events-none absolute -right-4 -top-6 w-[150px] [mask-image:radial-gradient(ellipse_at_top_right,#000_62%,transparent_82%)] md:w-[230px]"
      />
      <img
        src={images.flowersBottom}
        alt=""
        aria-hidden="true"
        width={330}
        height={270}
        loading="lazy"
        className="pointer-events-none absolute -bottom-3 -left-4 w-[175px] [mask-image:radial-gradient(ellipse_at_bottom_left,#000_55%,transparent_78%)] md:w-[260px]"
      />
      <div className="relative mx-auto max-w-[34rem] text-center">
        <p data-reveal="" className="font-serif text-[20px] leading-[1.6] text-ink/90 md:text-[22px]">{texts.support}</p>
        <p data-reveal="" className="mt-5 font-serif text-[20px] italic [--d:0.15s] leading-[1.6] text-primary md:text-[22px]">{texts.thanks}</p>

        <Ornament className="my-9" reveal />

        <blockquote data-reveal="write" className="font-script text-[34px] leading-[1.2] text-accent md:text-[42px]">
          {texts.quote.replace(/[«»]/g, '').trim()}
        </blockquote>

        <div className="mt-12 grid gap-8 sm:grid-cols-2">
          {contacts.map((c, i) => (
            <div key={c.name} data-reveal="" style={{ ['--d' as string]: `${i * 0.15}s` }}>
              <p className="font-script text-[38px] leading-none text-primary">{c.name}</p>
              <div className="mt-3 flex flex-col gap-2">
                {c.phones.map((p) => (
                  <a
                    key={p}
                    href={`tel:${p}`}
                    className="mx-auto inline-flex min-h-[44px] w-full max-w-[220px] items-center justify-center gap-2 rounded-full border border-accent/60 font-sans text-[15px] font-semibold tabular-nums text-ink transition hover:bg-accent/10"
                    aria-label={`Appeler ${c.name} au ${prettyPhone(p)}`}
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-accent" aria-hidden="true">
                      <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z" />
                    </svg>
                    {prettyPhone(p)}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
