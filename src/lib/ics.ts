import { wedding } from '@/config/wedding';
import { placeLine, program, siteUrl, type Moment } from './event';

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n');

const title = (m: Moment) => `${m.title} — mariage d'${wedding.couple.shortNames}`;
const location = (m: Moment) => `${m.place.name}, ${placeLine(m.place)}, ${m.place.country}`;
const details = (m: Moment) => (m.ticketEntry ? `Présentez votre billet à l'entrée : ${siteUrl}` : `Invitation : ${siteUrl}`);

/** Fichier .ics généré dans le navigateur : un événement par moment, rappel la veille */
export function buildIcs(): string {
  const host = new URL(siteUrl).hostname;
  const events = program.flatMap((m) => [
    'BEGIN:VEVENT',
    `UID:mariage-${m.id}-${icsDate(m.start)}@${host}`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(m.start)}`,
    `DTEND:${icsDate(m.end)}`,
    `SUMMARY:${esc(title(m))}`,
    `LOCATION:${esc(location(m))}`,
    `DESCRIPTION:${esc(details(m))}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(m.title)}`,
    'TRIGGER:-P1D',
    'END:VALARM',
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mariage//Billets//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events, 'END:VCALENDAR'].join('\r\n');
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
export const googleCalendarUrl = (m: Moment) =>
  'https://calendar.google.com/calendar/render?action=TEMPLATE' +
  `&text=${encodeURIComponent(title(m))}` +
  `&dates=${icsDate(m.start)}/${icsDate(m.end)}` +
  `&location=${encodeURIComponent(location(m))}` +
  `&details=${encodeURIComponent(details(m))}`;
