import { wedding } from '@/config/wedding';

const hexToRgb = (hex: string) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

/** Injecte les couleurs de wedding.theme dans les variables CSS utilisées par Tailwind. */
export function applyTheme() {
  const root = document.documentElement;
  for (const [key, hex] of Object.entries(wedding.theme)) {
    root.style.setProperty(`--c-${key}`, hexToRgb(hex));
  }
}
