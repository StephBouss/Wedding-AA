import { wedding } from '@/config/wedding';

export const TZ = 'Africa/Libreville';
export const eventStart = new Date(wedding.event.startISO);
export const eventEnd = new Date(eventStart.getTime() + wedding.event.durationHours * 3600_000);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « Vendredi 25 décembre 2026 » */
export const eventDateLong = cap(
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }).format(eventStart),
);

/** « 15h00 » */
export const eventTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
  .format(eventStart)
  .replace(':', 'h');

/** « 25.12.2026 » */
export const eventDateShort = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ })
  .format(eventStart)
  .replace(/\//g, '.');

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso)).replace(':', 'h') : '';

export const fmtDateTime = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso))
    : '';

/** Adresse complète du lieu */
export const venueLine = [wedding.venue.address, wedding.venue.city].filter(Boolean).join(', ');

/** Lien public du site (pour les QR codes et les partages) */
export const siteUrl = (__SITE_URL__ || window.location.origin).replace(/\/$/, '');
export const ticketUrl = (token: string) => `${siteUrl}/billet/${token}`;

/** « 15 h » ou « 15 h 30 », avec espaces insécables (ne se coupe pas en fin de ligne) */
export const eventHour = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: TZ })
  .format(eventStart)
  .replace(/^(\d+):00$/, '$1\u00a0h')
  .replace(/^(\d+):(\d+)$/, '$1\u00a0h\u00a0$2');
