import { wedding } from '@/config/wedding';

/** Destination : coordonnées GPS si connues, sinon recherche par nom. */
const destination = () => {
  const { latitude, longitude, mapsQuery } = wedding.venue;
  return latitude != null && longitude != null ? `${latitude},${longitude}` : mapsQuery;
};

/** Carte intégrée (iframe) — sans clé API */
export const mapsEmbedUrl = () =>
  `https://www.google.com/maps?q=${encodeURIComponent(destination())}&z=16&output=embed`;

/** Itinéraire depuis la position de l'invité (ouvre l'appli Maps sur mobile) */
export const mapsDirectionsUrl = () =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination())}&travelmode=driving`;
