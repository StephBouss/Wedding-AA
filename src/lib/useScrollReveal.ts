import { useEffect } from 'react';

/**
 * Fait apparaître une seule fois, au défilement, les éléments marqués
 * `data-reveal` (variantes CSS : "", "arch", "write", "pop").
 *
 * Le contenu reste visible sans JavaScript, sans IntersectionObserver ou si
 * l'appareil demande moins de mouvement : l'état caché n'existe que sous la
 * classe `.reveal-on`, posée ici.
 */
export function useScrollReveal() {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const root = document.documentElement;
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }
      },
      // Seuil 0 : Chrome tient compte du clip-path de l'élément, dont la surface
      // visible vaut 0 au départ (variantes « arch » et « write »).
      // La marge du bas déclenche l'apparition un peu après l'entrée à l'écran.
      { rootMargin: '0px 0px -12% 0px', threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    root.classList.add('reveal-on');

    return () => {
      io.disconnect();
      root.classList.remove('reveal-on');
    };
  }, []);
}
