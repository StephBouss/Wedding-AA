import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage, type InvitationStatus } from '@/lib/api';
import { Spinner } from '@/components/Spinner';
import { Icon } from '@/components/Icon';
import { RsvpForm } from './RsvpForm';

/**
 * Lien d'invitation personnel (/i/<code>) : le formulaire n'apparaît que si
 * le lien est encore libre. Un lien déjà utilisé ne montre ni formulaire ni
 * billet : transféré à quelqu'un d'autre, il ne donne accès à rien.
 */
export function InviteGate({ code, savedToken }: { code: string; savedToken: string | null }) {
  const [state, setState] = useState<InvitationStatus['status'] | 'loading' | 'error'>('loading');
  const [error, setError] = useState('');

  const load = () => {
    setState('loading');
    api
      .getInvitation(code)
      .then((r) => setState(r.status))
      .catch((e) => {
        setError(errorMessage(e));
        setState('error');
      });
  };
  useEffect(load, [code]);

  if (state === 'loading') {
    return (
      <div className="py-8">
        <Spinner />
      </div>
    );
  }

  if (state === 'ok') return <RsvpForm inviteCode={code} onInviteUsed={() => setState('used')} />;

  if (state === 'error') {
    return (
      <div className="flex flex-col gap-4 py-2 text-center">
        <p className="alert-error">{error}</p>
        <button type="button" className="btn-primary" onClick={load}>
          Réessayer
        </button>
      </div>
    );
  }

  // Lien déjà utilisé, ou inconnu
  return (
    <div className="flex flex-col gap-4 py-2 text-center">
      <Icon name="link" className="mx-auto h-9 w-9 text-accent" />
      <p className="font-serif text-[24px] italic leading-snug text-primary">
        {state === 'used' ? 'Ce lien d’invitation a déjà été utilisé.' : 'Ce lien d’invitation n’est pas valide.'}
      </p>
      <p className="text-[15px] leading-relaxed text-ink/80">
        {state === 'used'
          ? 'Chaque lien est personnel et ne sert qu’une seule fois. Si c’est votre invitation, votre billet vous attend : il est dans le lien reçu sur WhatsApp, et les mariés peuvent vous le renvoyer.'
          : 'Vérifiez que le lien reçu est complet, ou demandez aux mariés de vous en envoyer un nouveau.'}
      </p>
      {savedToken ? (
        <Link to={`/billet/${savedToken}`} className="btn-gold">
          <Icon name="ticket" />
          Voir mon billet
        </Link>
      ) : (
        state === 'used' && (
          <Link to="/retrouver" className="btn-gold">
            <Icon name="search" />
            Retrouver mon billet
          </Link>
        )
      )}
    </div>
  );
}

/** Page d'accueil sans lien personnel : l'inscription se fait sur invitation */
export function ByInvitationOnly() {
  return (
    <div className="flex flex-col gap-3 py-2 text-center">
      <Icon name="link" className="mx-auto h-9 w-9 text-accent" />
      <p className="font-serif text-[24px] italic leading-snug text-primary">L’inscription se fait sur invitation personnelle.</p>
      <p className="text-[15px] leading-relaxed text-ink/80">
        Les mariés envoient à chaque invité son propre lien, par WhatsApp ou SMS. Ouvrez ce lien pour confirmer votre présence : il ne
        fonctionne qu’une seule fois.
      </p>
    </div>
  );
}
