import { Link } from 'react-router-dom';
import { wedding } from '@/config/wedding';
import { Icon } from '@/components/Icon';
import { whatsappLink } from '@/lib/messages';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { KEYS, storage } from '@/lib/storage';

const LOST_MESSAGE = `Bonjour, je ne retrouve plus le lien de mon billet pour le mariage de ${wedding.couple.shortNames}. Pouvez-vous me le renvoyer ? Mon nom : `;

/**
 * Billet perdu. Il n'y a volontairement pas de recherche par numéro de
 * téléphone : connaître le numéro d'un invité ne doit pas suffire pour
 * afficher son billet. Le billet est ouvert depuis ce téléphone s'il y a
 * déjà été affiché ; sinon les mariés le renvoient sur WhatsApp.
 */
export default function FindTicketPage() {
  const saved = storage.get(KEYS.ticket);

  return (
    <main className="container-page flex min-h-dvh flex-col justify-center py-10">
      <div className="card text-center">
        <img src={wedding.images.logo} alt="" width={88} height={88} className="mx-auto h-[88px] w-[88px] rounded-full" />
        <h1 className="section-title mt-3">Retrouver mon billet</h1>

        {saved && (
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-ink/75">Votre billet a déjà été ouvert sur ce téléphone.</p>
            <Link to={`/billet/${saved}`} className="btn-gold">
              <Icon name="ticket" />
              Voir mon billet
            </Link>
          </div>
        )}

        <p className="mt-4 text-[15px] leading-relaxed text-ink/80">
          {saved ? 'Ce n’est pas le vôtre ? ' : ''}Votre billet est dans le lien que vous avez reçu sur WhatsApp. Vous ne le retrouvez plus ?
          Écrivez aux mariés : ils vous le renverront.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {wedding.contacts.map((c) => (
            <div key={c.name}>
              <p className="font-script text-[32px] leading-none text-primary">{c.name}</p>
              <div className="mt-2 flex flex-col gap-2">
                {c.phones.map((p) => {
                  const e164 = normalizePhone(p) ?? p;
                  return (
                    <a
                      key={p}
                      href={whatsappLink(LOST_MESSAGE, e164)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1F8F4E]/10 px-4 text-[15px] font-semibold tabular-nums text-[#17703d] hover:bg-[#1F8F4E]/15"
                      aria-label={`Écrire à ${c.name} sur WhatsApp au ${formatPhone(e164)}`}
                    >
                      <Icon name="whatsapp" />
                      {formatPhone(e164)}
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <Link to="/" className="btn-ghost mt-4">
        ← Retour à l'invitation
      </Link>
    </main>
  );
}
