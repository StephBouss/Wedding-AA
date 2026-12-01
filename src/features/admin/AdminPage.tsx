import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PinGate } from '@/components/PinGate';
import { Icon } from '@/components/Icon';
import { Spinner } from '@/components/Spinner';
import { api, errorMessage, UnauthorizedError, type AdminOverview, type Guest } from '@/lib/api';
import { fmtDateTime, ticketUrl } from '@/lib/event';
import { formatPhone } from '@/lib/phone';
import { downloadCsv, toCsv } from '@/lib/csv';
import { wedding } from '@/config/wedding';
import { GuestEditor } from './GuestEditor';
import { SettingsPanel } from './SettingsPanel';

export default function AdminPage() {
  return (
    <PinGate role="admin" title="Espace des mariés">
      {(session, logout) => <Dashboard session={session} logout={logout} />}
    </PinGate>
  );
}

type Tab = 'guests' | 'messages' | 'settings';
type Sort = 'recent' | 'name' | 'size' | 'arrived';

function Dashboard({ session, logout }: { session: string; logout: () => void }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('guests');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [editing, setEditing] = useState<Guest | 'new' | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.adminOverview(session));
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
      else setError(errorMessage(e));
    }
  }, [session, logout]);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000); // rafraîchissement automatique (jour J)
    return () => clearInterval(t);
  }, [load]);

  const guests = data?.guests ?? [];
  const stats = useMemo(() => {
    const reserved = guests.reduce((s, g) => s + g.party_size, 0);
    const arrived = guests.reduce((s, g) => s + g.checked_in_count, 0);
    const singles = guests.filter((g) => g.party_size === 1).length;
    return { count: guests.length, reserved, arrived, singles, doubles: guests.length - singles };
  }, [guests]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const list = guests.filter(
      (g) =>
        !q ||
        g.full_name.toLowerCase().includes(q) ||
        (g.companions ?? '').toLowerCase().includes(q) ||
        (digits.length >= 3 && (g.phone ?? '').includes(digits)),
    );
    const by: Record<Sort, (a: Guest, b: Guest) => number> = {
      recent: (a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''),
      name: (a, b) => a.full_name.localeCompare(b.full_name, 'fr'),
      size: (a, b) => b.party_size - a.party_size || a.full_name.localeCompare(b.full_name, 'fr'),
      arrived: (a, b) => (b.first_checked_in_at ?? '').localeCompare(a.first_checked_in_at ?? ''),
    };
    return [...list].sort(by[sort]);
  }, [guests, query, sort]);

  function exportCsv() {
    const rows = [
      ['Nom', 'Téléphone', 'Places', 'Accompagnants', 'Entrés', 'Première arrivée', 'Inscrit le', 'Message', 'Lien du billet'],
      ...guests.map((g) => [
        g.full_name,
        g.phone ? formatPhone(g.phone) : '',
        g.party_size,
        g.companions,
        g.checked_in_count,
        fmtDateTime(g.first_checked_in_at),
        fmtDateTime(g.created_at),
        g.message,
        ticketUrl(g.token),
      ]),
    ];
    downloadCsv(`invites-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows));
  }

  if (!data && !error) return <Spinner full />;

  const capacity = data?.settings.capacity ?? 0;
  const messages = guests.filter((g) => g.message);

  return (
    <div className="min-h-dvh pb-16">
      <header className="sticky top-0 z-20 border-b border-accent/30 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <img src={wedding.images.logo} alt="" width={40} height={40} className="h-10 w-10 rounded-full" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold text-primary">{wedding.couple.shortNames}</p>
            <p className="text-xs text-ink/60">Tableau de bord</p>
          </div>
          <button onClick={load} className="rounded-full px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/5">
            Actualiser
          </button>
          <button onClick={logout} className="flex h-10 w-10 items-center justify-center rounded-full bg-ink/5" aria-label="Se déconnecter">
            <Icon name="logout" />
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-5">
        {error && (
          <p className="alert-error" role="alert">
            {error}
          </p>
        )}
        {data && !data.settings.hostess_pin_set && (
          <p className="alert-info">⚠️ Le PIN des hôtesses n'est pas encore défini (voir README, « set-pins.sql »).</p>
        )}

        {/* Statistiques */}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Statistiques">
          <Stat label="Inscriptions" value={stats.count} sub={`${stats.singles} uniques · ${stats.doubles} doubles`} />
          <Stat label="Places réservées" value={stats.reserved} sub={`sur ${capacity}`} />
          <Stat label="Capacité restante" value={Math.max(capacity - stats.reserved, 0)} sub={data?.settings.rsvp_open ? 'Inscriptions ouvertes' : 'Inscriptions fermées'} />
          <Stat label="Personnes arrivées" value={stats.arrived} sub={stats.reserved ? `${Math.round((stats.arrived / stats.reserved) * 100)} %` : '—'} />
        </section>

        <div className="h-2 overflow-hidden rounded-full bg-ink/10" aria-hidden="true">
          <div className="h-full bg-accent" style={{ width: `${capacity ? Math.min(100, (stats.reserved / capacity) * 100) : 0}%` }} />
        </div>

        {/* Onglets */}
        <nav className="grid grid-cols-3 gap-1 rounded-full bg-ink/5 p-1" role="tablist">
          {(
            [
              ['guests', `Invités (${stats.count})`],
              ['messages', `Messages (${messages.length})`],
              ['settings', 'Réglages'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`min-h-[44px] rounded-full px-2 text-sm font-semibold transition ${tab === k ? 'bg-white text-primary shadow' : 'text-ink/70'}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === 'guests' && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input className="input flex-1" placeholder="Rechercher un nom, un téléphone…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher" />
              <select className="input sm:w-56" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
                <option value="recent">Plus récents</option>
                <option value="name">Nom (A → Z)</option>
                <option value="size">Nombre de places</option>
                <option value="arrived">Arrivées récentes</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-outline min-h-[48px]" onClick={() => setEditing('new')}>
                + Ajouter
              </button>
              <button className="btn-primary min-h-[48px]" onClick={exportCsv} disabled={!guests.length}>
                <Icon name="download" />
                Export CSV
              </button>
            </div>

            <ul className="flex flex-col gap-2">
              {filtered.map((g) => (
                <li key={g.id}>
                  <button
                    onClick={() => setEditing(g)}
                    className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-2xl border border-ink/10 bg-white px-4 py-3 text-left shadow-sm hover:border-primary/40 md:grid-cols-[2fr_1.3fr_auto_auto]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{g.full_name}</span>
                      {g.companions && <span className="block truncate text-sm text-ink/65">avec {g.companions}</span>}
                    </span>
                    <span className="order-3 col-span-2 text-sm text-ink/65 md:order-none md:col-span-1">
                      {g.phone ? formatPhone(g.phone) : ''} · {fmtDateTime(g.created_at)}
                    </span>
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-bold text-primary">
                      {g.party_size} pl.
                    </span>
                    <span
                      className={`hidden rounded-full px-3 py-1 text-sm font-bold md:inline ${
                        g.checked_in_count ? 'bg-emerald-50 text-emerald-800' : 'bg-ink/5 text-ink/50'
                      }`}
                    >
                      {g.checked_in_count ? `${g.checked_in_count}/${g.party_size} arrivé${g.checked_in_count > 1 ? 's' : ''}` : 'pas arrivé'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!filtered.length && <p className="py-8 text-center text-ink/60">Aucun invité{query ? ' pour cette recherche' : ' pour le moment'}.</p>}
          </section>
        )}

        {tab === 'messages' && (
          <section className="flex flex-col gap-3">
            {!messages.length && <p className="py-8 text-center text-ink/60">Aucun message pour le moment.</p>}
            {messages.map((g) => (
              <figure key={g.id} className="card">
                <blockquote className="whitespace-pre-line text-[17px] italic leading-relaxed text-ink">« {g.message} »</blockquote>
                <figcaption className="mt-3 text-sm font-semibold text-accent">
                  — {g.full_name} <span className="font-normal text-ink/50">· {fmtDateTime(g.created_at)}</span>
                </figcaption>
              </figure>
            ))}
          </section>
        )}

        {tab === 'settings' && data && <SettingsPanel session={session} settings={data.settings} reserved={stats.reserved} onSaved={load} onUnauthorized={logout} />}

        <p className="pt-4 text-center text-sm text-ink/60">
          <Link to="/" className="underline">
            Voir l'invitation
          </Link>{' '}
          ·{' '}
          <Link to="/scan" className="underline">
            Ouvrir le scanner
          </Link>
        </p>
      </main>

      {editing && (
        <GuestEditor
          session={session}
          guest={editing === 'new' ? null : editing}
          maxPartySize={data?.settings.max_party_size ?? 2}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
          onUnauthorized={logout}
        />
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-3xl border border-accent/30 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">{label}</p>
      <p className="mt-1 text-3xl font-extrabold tabular-nums text-primary md:text-4xl">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink/60">{sub}</p>}
    </div>
  );
}
