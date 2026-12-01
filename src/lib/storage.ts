/** localStorage sans risque (navigation privée, stockage bloqué…) */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignoré */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignoré */
    }
  },
};

export const KEYS = {
  ticket: 'mariage.billet',
  session: (role: 'hostess' | 'admin') => `mariage.session.${role}`,
  lastSubmit: 'mariage.dernier-envoi',
};
