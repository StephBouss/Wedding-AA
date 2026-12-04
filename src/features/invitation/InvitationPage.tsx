import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { KEYS, storage } from '@/lib/storage';
import { eventDateLong } from '@/lib/event';
import { Icon } from '@/components/Icon';
import { Hero } from './Hero';
import { Letter } from './Letter';
import { Venue } from './Venue';
import { DressCode } from './DressCode';
import { InviteGate } from '../rsvp/InviteGate';
import { RsvpForm } from '../rsvp/RsvpForm';
import { useScrollReveal } from '@/lib/useScrollReveal';

export default function InvitationPage() {
  const { code } = useParams();
  const [savedToken] = useState(() => storage.get(KEYS.ticket));
  // Déjà inscrit sur ce téléphone, mais inscrit un proche avec le lien commun
  const [another, setAnother] = useState(false);
  useScrollReveal();

  return (
    <div className="min-h-dvh">
      <Hero savedToken={savedToken} onRegisterAnother={() => setAnother(true)} />
      <Letter />
      <Venue />
      <DressCode />

      {/* Inscription : carte ivoire posée sur le velours */}
      <section id="inscription" aria-labelledby="titre-inscription" className="velvet scroll-mt-4 px-4 pb-16 pt-16">
        <div className="mx-auto max-w-lg">
          <h2 id="titre-inscription" data-reveal="" className="text-center font-serif text-[34px] font-medium italic leading-tight text-cream xs:text-[38px] md:text-[44px]">
            Confirmer ma présence
          </h2>

          <div data-reveal="" className="relative mt-8 rounded-[28px] bg-cream [--d:0.15s] p-5 text-ink shadow-[0_30px_60px_-25px_rgba(0,0,0,0.7)] xs:p-7">
            {/* filet or intérieur, comme une carte gravée */}
            <span className="pointer-events-none absolute inset-[7px] rounded-[22px] border border-accent/45" aria-hidden="true" />
            <div className="relative">
              {/* Lien commun (/) : formulaire ouvert à tous ; lien personnel (/i/<code>) : vérifié d'abord */}
              {code ? (
                <InviteGate code={code} savedToken={savedToken} />
              ) : savedToken && !another ? (
                <div className="flex flex-col gap-4 py-2 text-center">
                  <p className="font-serif text-[22px] italic text-primary">Vous êtes inscrit(e) sur ce téléphone. Votre billet vous attend.</p>
                  <Link to={`/billet/${savedToken}`} className="btn-gold">
                    <Icon name="ticket" />
                    Voir mon billet
                  </Link>
                  <button type="button" onClick={() => setAnother(true)} className="btn-outline min-h-[48px]">
                    <Icon name="users" />
                    Inscrire une autre personne
                  </button>
                </div>
              ) : (
                <RsvpForm />
              )}
            </div>
          </div>

          <p className="mt-6 text-center font-sans text-[15px] text-cream/80">
            Déjà inscrit(e) ?{' '}
            <Link to="/retrouver" className="inline-flex min-h-[44px] items-center font-semibold text-soft underline underline-offset-4">
              Retrouver mon billet
            </Link>
          </p>
        </div>

        <footer data-reveal="" className="mt-16 text-center">
          <img src={wedding.images.logo} alt="" width={88} height={88} loading="lazy" className="mx-auto h-[88px] w-[88px] rounded-full ring-1 ring-accent/60 ring-offset-4 ring-offset-night" />
          <p className="foil foil-script mt-4 font-script text-[40px] leading-none">{wedding.couple.shortNames}</p>
          <p className="mt-2 font-serif text-[17px] italic text-cream/70">{eventDateLong}, {wedding.event.city}</p>
        </footer>
      </section>
    </div>
  );
}
