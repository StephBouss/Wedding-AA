import { useEffect, useState } from 'react';
import type { Guest } from '@/lib/api';
import { formatPhone } from '@/lib/phone';
import { tableLabel } from '@/lib/table';
import { Icon } from '@/components/Icon';

/** Recherche de secours par nom ou téléphone (téléphone déchargé, écran cassé…) */
export function ManualSearch({
  search,
  onPick,
  onClose,
}: {
  search: (q: string) => Promise<Guest[]>;
  onPick: (g: Guest) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Guest[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    let stale = false;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await search(q);
        if (!stale) setResults(r);
      } catch {
        if (!stale) setResults([]);
      } finally {
        if (!stale) setLoading(false);
      }
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, search]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-cream" role="dialog" aria-modal="true" aria-label="Recherche manuelle">
      <div className="flex items-center gap-2 border-b border-ink/10 bg-white px-3 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink/50" />
          <input
            className="input pl-11 text-lg"
            placeholder="Nom, téléphone ou n° de billet"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            aria-label="Nom, téléphone ou numéro de billet"
          />
        </div>
        <button onClick={onClose} className="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-ink/5" aria-label="Fermer">
          <Icon name="close" className="h-6 w-6" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {loading && <p className="py-6 text-center text-ink/60">Recherche…</p>}
        {!loading && results?.length === 0 && <p className="py-6 text-center text-lg text-ink/70">Aucun invité trouvé.</p>}
        {!loading && !results && <p className="py-6 text-center text-ink/60">Tapez au moins 2 lettres du nom, 4 chiffres du téléphone, ou le n° du billet (AA-012).</p>}
        <ul className="flex flex-col gap-2">
          {results?.map((g) => {
            const done = g.remaining === 0;
            return (
              <li key={g.token}>
                <button
                  onClick={() => onPick(g)}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white px-4 py-3 text-left shadow-sm active:bg-ink/5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-bold">{g.full_name}</span>
                    <span className="block text-sm text-ink/65">
                      {g.ref ? `${g.ref} · ` : ''}
                      {g.phone ? formatPhone(g.phone) : g.phone_hint ? `tél. •• ${g.phone_hint}` : ''}
                      {g.table_number ? ` · ${tableLabel(g.table_number)}` : ''}
                      {g.companions ? ` · avec ${g.companions}` : ''}
                    </span>
                  </span>
                  {g.confirmed === false ? (
                    <span className="shrink-0 rounded-full bg-red-50 px-3 py-1 text-sm font-bold text-red-800">non validé</span>
                  ) : (
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${
                      done ? 'bg-amber-100 text-amber-900' : g.checked_in_count ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {g.checked_in_count}/{g.party_size}
                  </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
