import { useEffect, useState } from 'react';
import { eventEnd, eventStart } from '@/lib/event';

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Compte à rebours jusqu'au mariage, titré « Jour J − 23 » : chiffres en
 * serif, séparés par des filets or. `tone` adapte les couleurs au fond.
 */
export function Countdown({ tone = 'paper', compact = false }: { tone?: 'paper' | 'velvet'; compact?: boolean }) {
  const now = useNow();
  const diff = eventStart.getTime() - now;
  const onVelvet = tone === 'velvet';

  if (diff <= 0) {
    const ongoing = now < eventEnd.getTime();
    return (
      <p className={`text-center font-script text-4xl ${onVelvet ? 'foil foil-script' : 'text-primary'}`} role="status">
        {ongoing ? 'C’est aujourd’hui !' : 'Merci d’avoir partagé ce jour avec nous'}
      </p>
    );
  }

  const s = Math.floor(diff / 1000);
  const units = [
    { v: Math.floor(s / 86400), l: 'jours', l1: 'jour' },
    { v: Math.floor((s % 86400) / 3600), l: 'heures', l1: 'heure' },
    { v: Math.floor((s % 3600) / 60), l: 'minutes', l1: 'minute' },
    { v: s % 60, l: 'secondes', l1: 'seconde' },
  ];

  const days = units[0].v;
  return (
    <div>
      <p className={`mb-4 text-center font-serif italic leading-none ${onVelvet ? 'foil' : 'text-accent'} ${compact ? 'text-[24px]' : 'text-[28px] md:text-[32px]'}`}>
        {days > 0 ? (
          <>
            Jour J <span className="font-engraved not-italic">−</span> <span className="font-engraved font-semibold not-italic tabular-nums">{days}</span>
          </>
        ) : (
          'C’est le jour J !'
        )}
      </p>
      <div
        className="grid grid-cols-4"
        role="timer"
        aria-label={`Plus que ${units[0].v} jours, ${units[1].v} heures et ${units[2].v} minutes avant le mariage`}
      >
        {units.map((u, i) => (
          <div
            key={u.l}
            className={`flex flex-col items-center ${i > 0 ? `border-l ${onVelvet ? 'border-accent/45' : 'border-accent/35'}` : ''}`}
            aria-hidden="true"
          >
            {/* La clé change à chaque nouvelle valeur : le chiffre « tombe » en place */}
            <span
              key={u.v}
              className={`tick font-engraved font-medium tabular-nums leading-none ${onVelvet ? 'foil' : 'text-primary'} ${
                compact ? 'text-[28px]' : 'text-[34px] xs:text-[38px] md:text-[46px]'
              }`}
            >
              {String(u.v).padStart(2, '0')}
            </span>
            <span className={`mt-1.5 font-sans text-[12px] font-medium ${onVelvet ? 'text-cream/70' : 'text-ink/60'}`}>
              {u.v === 1 ? u.l1 : u.l}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
