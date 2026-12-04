import { wedding } from '@/config/wedding';
import { eventDateLong, momentTime, program, siteUrl, ticketMoment, ticketUrl } from '@/lib/event';
import { tableLabel } from '@/lib/table';

/** Lien d'invitation commun : le même pour tous les invités */
export const commonInviteUrl = () => `${siteUrl}/`;

/** Lien d'invitation personnel (une seule inscription possible) */
export const inviteUrl = (code: string) => `${siteUrl}/i/${code}`;

/**
 * Lien WhatsApp « click-to-chat » : ouvre la conversation avec le message
 * prêt à envoyer. Sans numéro, WhatsApp demande à qui l'envoyer.
 */
export function whatsappLink(text: string, phone?: string | null) {
  const digits = (phone ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const programLines = () => program.map((m) => `• ${capFirst(momentTime(m))} : ${m.title.toLowerCase()}, ${m.place.name}`).join('\n');
const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « de Paul » mais « d’Alida » */
const de = (s: string) => (/^[aeiouyhàâéèêîïôû]/i.test(s) ? `d’${s}` : `de ${s}`);

/** Message qui accompagne le lien d'invitation */
export function invitationMessage(code: string, label?: string | null) {
  const hello = label ? `Bonjour ${label},` : 'Bonjour,';
  return [
    hello,
    '',
    `${wedding.couple.shortNames} ont la joie de vous inviter à leur ${wedding.event.title.toLowerCase()}, le ${eventDateLong.toLowerCase()} à ${wedding.event.city}.`,
    '',
    'Merci de confirmer votre présence avec votre lien personnel :',
    inviteUrl(code),
    '',
    'Ce lien est réservé à vous seul(e) et ne fonctionne qu’une seule fois : merci de ne pas le transférer.',
  ].join('\n');
}

/** Message qui accompagne le lien commun (groupes WhatsApp, diffusion…) */
export function commonInvitationMessage() {
  return [
    'Bonjour,',
    '',
    `${wedding.couple.shortNames} ont la joie de vous inviter à leur ${wedding.event.title.toLowerCase()}, le ${eventDateLong.toLowerCase()} à ${wedding.event.city}.`,
    '',
    'Merci de confirmer votre présence en remplissant ce formulaire :',
    commonInviteUrl(),
    '',
    'Les mariés valident chaque réponse, puis vous envoient votre billet personnel sur WhatsApp.',
  ].join('\n');
}

/** Message de confirmation envoyé à l'invité une fois son billet validé */
export function ticketMessage(g: { full_name: string; token: string; party_size: number; table_number?: string | null }) {
  const places = `${g.party_size} ${g.party_size > 1 ? 'places' : 'place'}`;
  const table = tableLabel(g.table_number);
  return [
    `Bonjour ${g.full_name},`,
    '',
    `Votre présence au ${wedding.event.title.toLowerCase()} ${de(wedding.couple.shortNames)} est confirmée.`,
    '',
    `Billet : ${places}${table ? ` · ${table}` : ''}`,
    `Date : ${eventDateLong}`,
    programLines(),
    '',
    `Votre billet numérique et son QR code, à télécharger et à présenter à l’entrée de la ${ticketMoment.title.toLowerCase()} :`,
    ticketUrl(g.token),
    '',
    `Au plaisir de vous accueillir,`,
    wedding.couple.shortNames,
  ].join('\n');
}
