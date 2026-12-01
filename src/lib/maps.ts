import type { Place } from './event';

/** Destination : coordonnées GPS si connues, sinon recherche par nom. */
const destination = (p: Place) => (p.latitude != null && p.longitude != null ? `${p.latitude},${p.longitude}` : p.mapsQuery);

/** Carte intégrée (iframe) — sans clé API */
export const mapsEmbedUrl = (p: Place) => `https://www.google.com/maps?q=${encodeURIComponent(destination(p))}&z=16&output=embed`;

/** Itinéraire depuis la position de l'invité (ouvre l'appli Maps sur mobile) */
export const mapsDirectionsUrl = (p: Place) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination(p))}&travelmode=driving`;
