/**
 * ============================================================
 *  CONFIGURATION DU MARIAGE — tout ce qui est modifiable est ici
 * ============================================================
 * Les valeurs marquées « À CONFIRMER » sont provisoires.
 *
 * NB : la capacité, le nombre max de places et la date limite sont
 * aussi enregistrés côté serveur (table `settings`) et modifiables
 * depuis /admin. Ce sont les valeurs du serveur qui font foi ; celles
 * d'ici servent à l'affichage par défaut.
 */

export const wedding = {
  couple: {
    /** Affichage court (titres, billet, partage) */
    shortNames: 'Alida & Arnaud',
    bride: { firstName: 'Alida', lastName: 'BINDANG BI NGUEMA' },
    groom: { firstName: 'Cédric Arnaud', lastName: 'BOUASSA MPIRA' },
    initials: 'A & A',
  },

  event: {
    title: 'Mariage civil',
    /** Ville affichée avec la date */
    city: 'Akanda',
  },

  /**
   * Programme de la journée, dans l'ordre. Le compte à rebours vise le
   * premier moment. Le moment marqué `ticketEntry` est celui où le billet
   * (QR code) est contrôlé par les hôtesses.
   *
   * Coordonnées GPS : tant qu'elles valent null, la carte et l'itinéraire
   * utilisent la recherche par nom (`mapsQuery`). Pour être précis : dans
   * Google Maps, appui long sur le lieu → copier « lat, lng ».
   */
  program: [
    {
      id: 'ceremonie',
      title: 'Cérémonie civile',
      /** Date et heure ISO, fuseau du Gabon (UTC+1) */
      startISO: '2026-12-25T15:00:00+01:00',
      durationHours: 2,
      ticketEntry: false,
      place: {
        name: 'État civil d’Angondjé',
        address: 'Angondjé Château, sur la route du Cap Caravane',
        city: 'Akanda',
        country: 'Gabon',
        latitude: null as number | null, // À CONFIRMER (géolocalisation à venir)
        longitude: null as number | null,
        mapsQuery: 'Angondjé Château, route du Cap Caravane, Akanda, Gabon',
      },
    },
    {
      id: 'soiree',
      title: 'Soirée',
      startISO: '2026-12-25T19:00:00+01:00',
      durationHours: 6,
      /** « à partir de 19 h » */
      fromTime: true,
      ticketEntry: true,
      place: {
        name: 'Salle Le Kevazingo',
        address: 'À côté du Stade',
        city: 'Akanda',
        country: 'Gabon',
        latitude: null as number | null, // À CONFIRMER
        longitude: null as number | null,
        mapsQuery: 'Salle Le Kevazingo, Akanda, Gabon',
      },
    },
  ],

  dressCode: {
    /** Couleurs reprises du faire-part — À CONFIRMER */
    colors: [
      { name: 'Bleu roi', hex: '#1E3F9E' },
      { name: 'Or', hex: '#B8933A' },
      { name: 'Jaune', hex: '#F2C94C' },
    ],
    text: 'Tenue chic de rigueur. Merci d’éviter le blanc, réservé à la mariée.',
  },

  rsvp: {
    /** Places par billet : 1 (place unique) ou 2 (deux places) */
    maxPartySize: 2,
    /** Capacité totale de la salle (valeur initiale du serveur) */
    capacity: 300,
    /** Plan de salle : nombre de tables numérotées (1 à N) et places par table */
    tables: 30,
    seatsPerTable: 10,
    /** Date limite d'inscription (valeur initiale du serveur) — À CONFIRMER */
    deadlineISO: '2026-12-20T23:59:00+01:00',
  },

  /** Textes du faire-part (repris du « save the date », cérémonie civile uniquement) */
  texts: {
    announce: 'sont heureux de vous annoncer leur union et vous invitent à la célébration de leur mariage civil',
    support:
      'À l’occasion de cet heureux événement, ils seraient particulièrement honorés de vous compter parmi les leurs et de recevoir vos témoignages d’affection et vos prières. Votre précieux soutien, qu’il soit moral, matériel, spirituel ou financier, contribuera à la réussite de cette célébration.',
    thanks: 'Dans la joie de partager avec vous ce moment unique, ils vous adressent leurs sincères remerciements.',
    quote: '« L’amour est le plus beau des voyages lorsqu’il est partagé. »',
  },

  /** Contacts des mariés (affichés en bas du faire-part, cliquables) */
  contacts: [
    { name: 'Alida', phones: ['074004960', '066210833'] },
    { name: 'Arnaud', phones: ['066116635', '074116635'] },
  ],

  /** Visuels (dans public/design/) */
  images: {
    couple: '/design/couple.webp', // photo des futurs mariés
    logo: '/design/logo.webp',
    rings: '/design/rings.webp',
    flowersTop: '/design/flowers-top.webp',
    flowersBottom: '/design/flowers-bottom.webp',
  },

  /**
   * Couleurs de l'application (format hex). Elles alimentent les
   * variables CSS utilisées par Tailwind : night, primary, accent, soft, cream, ink.
   */
  theme: {
    night: '#0E1F5E', // velours bleu nuit (fonds premium)
    primary: '#1E3F9E', // bleu roi
    accent: '#B8933A', // or (décors, bordures, fonds sombres)
    gold: '#8A6A1F', // or profond : textes et icônes sur fond clair (contraste ≥ 4,5)
    soft: '#F2C94C', // jaune fleur
    cream: '#FFFCF5', // papier ivoire
    ink: '#1A2140', // encre
  },
} as const;

export type WeddingConfig = typeof wedding;
