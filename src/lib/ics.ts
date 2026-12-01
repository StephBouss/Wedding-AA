import { wedding } from '@/config/wedding';
import { eventEnd, eventStart, siteUrl, venueLine } from './event';

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n');

const title = () => `${wedding.event.title} — ${wedding.couple.shortNames}`;
const location = () => `${wedding.venue.name}, ${venueLine}, ${wedding.venue.country}`;

/** Fichier .ics généré dans le navigateur (avec rappel la veille) */
export function buildIcs(): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mariage//Billets//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:mariage-${icsDate(eventStart)}@${new URL(siteUrl).hostname}`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(eventStart)}`,
    `DTEND:${icsDate(eventEnd)}`,
    `SUMMARY:${esc(title())}`,
    `LOCATION:${esc(location())}`,
    `DESCRIPTION:${esc(`Pensez à votre billet : ${siteUrl}`)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Rappel mariage',
    'TRIGGER:-P1D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadIcs() {
  const blob = new Blob([buildIcs()], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'mariage-alida-arnaud.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Solution de secours : Google Agenda (utile dans le navigateur de WhatsApp) */
export const googleCalendarUrl = () =>
  'https://calendar.google.com/calendar/render?action=TEMPLATE' +
  `&text=${encodeURIComponent(title())}` +
  `&dates=${icsDate(eventStart)}/${icsDate(eventEnd)}` +
  `&location=${encodeURIComponent(location())}` +
  `&details=${encodeURIComponent(`Billet : ${siteUrl}`)}`;
