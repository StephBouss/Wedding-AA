import { wedding } from '@/config/wedding';

export const TZ = 'Africa/Libreville';

type ProgramItem = (typeof wedding.program)[number];
export type Place = ProgramItem['place'];

/** Moments de la journée, enrichis des dates calculées */
export const program = wedding.program.map((m) => {
  const start = new Date(m.startISO);
  return {
    ...m,
    fromTime: 'fromTime' in m ? Boolean(m.fromTime) : false,
    start,
    end: new Date(start.getTime() + m.durationHours * 3600_000),
    /** « 15 h » ou « 20 h 30 », avec espaces insécables */
    hour: hourFr(start),
  };
});
export type Moment = (typeof program)[number];

/** Le moment contrôlé à l'entrée (billet / QR code) */
export const ticketMoment = program.find((m) => m.ticketEntry) ?? program[program.length - 1];

/** Début et fin de la journée */
export const eventStart = program[0].start;
export const eventEnd = program[program.length - 1].end;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function hourFr(d: Date) {
  return new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: TZ })
    .format(d)
    .replace(/^(\d+):00$/, '$1 h')
    .replace(/^(\d+):(\d+)$/, '$1 h $2');
}

/** « 15 h » pour le premier moment (compatibilité) */
export const eventHour = program[0].hour;

/** « Vendredi 25 décembre 2026 » */
export const eventDateLong = cap(
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(eventStart),
);

/** « 25.12.2026 » */
export const eventDateShort = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ })
  .format(eventStart)
  .replace(/\//g, '.');

/** « à 15 h » ou « à partir de 20 h » */
export const momentTime = (m: Moment) => (m.fromTime ? `à partir de ${m.hour}` : `à ${m.hour}`);

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso)).replace(':', 'h') : '';

export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso))
    : '';

/** Adresse d'un lieu sur une ligne */
export const placeLine = (p: Place) => [p.address, p.city].filter(Boolean).join(', ');

/** Lien public du site (pour les QR codes et les partages) */
export const siteUrl = (__SITE_URL__ || window.location.origin).replace(/\/$/, '');
export const ticketUrl = (token: string) => `${siteUrl}/billet/${token}`;
/** Contenu du QR code : l'URL du billet suivie de sa référence (contrôlée au scan) */
export const ticketQrText = (token: string, ref?: string) => (ref ? `${ticketUrl(token)}?ref=${encodeURIComponent(ref)}` : ticketUrl(token));
