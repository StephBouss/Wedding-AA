/** @type {import('tailwindcss').Config} */
// Les couleurs sont des variables CSS définies à partir de src/config/wedding.ts
// (voir src/lib/theme.ts) : changer le thème ne demande pas de toucher à ce fichier.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: v('night'), // velours bleu nuit
        primary: v('primary'), // bleu roi
        accent: v('accent'), // or
        gold: v('gold'), // or profond lisible sur fond clair
        soft: v('soft'), // jaune fleur
        cream: v('cream'), // papier ivoire
        ink: v('ink'), // encre
      },
      fontFamily: {
        // Cormorant : titres et textes du faire-part
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        // Cinzel : chiffres gravés (compte à rebours, date)
        engraved: ['Cinzel', 'Georgia', 'serif'],
        // Great Vibes : uniquement les prénoms
        script: ['"Great Vibes"', 'cursive'],
        // Barlow : interface (formulaires, boutons, chiffres)
        sans: ['Barlow', 'system-ui', 'sans-serif'],
      },
      screens: { xs: '360px' },
    },
  },
  plugins: [],
};
