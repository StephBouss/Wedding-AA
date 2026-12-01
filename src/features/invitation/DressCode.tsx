import { wedding } from '@/config/wedding';

/** Dress code : pastilles de couleur cerclées d'or */
export function DressCode() {
  const { colors, text } = wedding.dressCode;
  return (
    <section aria-labelledby="dresscode" className="paper border-t border-accent/25 px-6 py-16">
      <div className="mx-auto max-w-md text-center">
        <h2 id="dresscode" data-reveal="" className="section-title">
          Dress code
        </h2>
        <ul className="mt-8 flex justify-center gap-6 xs:gap-8">
          {colors.map((c, i) => (
            <li key={c.hex} data-reveal="pop" className="flex flex-col items-center gap-3" style={{ ['--d' as string]: `${0.1 + i * 0.12}s` }}>
              <span
                className="h-[68px] w-[68px] rounded-full shadow-[0_10px_20px_-10px_rgba(14,31,94,0.6)] ring-1 ring-accent ring-offset-[5px] ring-offset-cream xs:h-[76px] xs:w-[76px]"
                style={{ backgroundColor: c.hex }}
                aria-hidden="true"
              />
              <span className="font-serif text-[19px] italic text-ink">{c.name}</span>
            </li>
          ))}
        </ul>
        <p data-reveal="" className="mx-auto mt-8 max-w-sm font-serif [--d:0.3s] text-[19px] leading-relaxed text-ink/85">{text}</p>
      </div>
    </section>
  );
}
