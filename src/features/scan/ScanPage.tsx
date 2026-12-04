import { useCallback, useEffect, useState } from 'react';
import { PinGate } from '@/components/PinGate';
import { Icon } from '@/components/Icon';
import { FillBar } from '@/components/FillBar';
import { errorMessage, type Guest } from '@/lib/api';
import { fmtTime } from '@/lib/event';
import { CameraScanner } from './CameraScanner';
import { ManualSearch } from './ManualSearch';
import { ResultPanel, type PanelState } from './ResultPanel';
import { useCheckinEngine } from './useCheckinEngine';
import { clearSnapshot, feedback, parseQr, statusOf, unlockAudio } from './offline';

export default function ScanPage() {
  return (
    <PinGate role="hostess" title="Accueil des invités" dark>
      {(session, logout, who) => <Scanner session={session} logout={logout} who={who} />}
    </PinGate>
  );
}

function Scanner({ session, logout: signOut, who }: { session: string; logout: () => void; who: string | null }) {
  // à la déconnexion (ou session refusée), la liste des invités quitte le téléphone
  const logout = useCallback(() => {
    clearSnapshot();
    signOut();
  }, [signOut]);
  const engine = useCheckinEngine(session, logout);
  const [started, setStarted] = useState(false);
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);

  // Garde l'écran allumé pendant le scan
  useEffect(() => {
    if (!started || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const req = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => (lock = l))
        .catch(() => {});
    req();
    const onVis = () => document.visibilityState === 'visible' && req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, [started]);

  // `ref` : référence lue dans le QR code ; elle doit être celle du billet
  const showLookup = useCallback(
    async (token: string, ref: string | null = null) => {
      setPanel({ kind: 'loading' });
      try {
        const r = await engine.lookup(token);
        if (ref && r.guest?.ref && r.guest.ref.toUpperCase() !== ref) {
          feedback('error');
          setPanel({
            kind: 'result',
            status: 'invalid',
            offline: r.offline,
            note: `La référence du QR code (${ref}) ne correspond pas à celle du billet (${r.guest.ref}). QR code modifié : appelez un responsable.`,
          });
          return;
        }
        feedback(r.status === 'valid' ? 'ok' : r.status === 'invalid' || r.status === 'pending' ? 'error' : 'warn');
        setPanel({ kind: 'result', ...r });
      } catch (e) {
        feedback('error');
        setPanel({ kind: 'error', message: errorMessage(e) });
      }
    },
    [engine],
  );

  const onScan = useCallback(
    (text: string) => {
      const qr = parseQr(text);
      if (!qr) {
        feedback('error');
        setPanel({ kind: 'result', status: 'invalid', offline: false });
        return;
      }
      showLookup(qr.token, qr.ref);
    },
    [showLookup],
  );

  async function onAdmit(guest: Guest, count: number) {
    setBusy(true);
    try {
      const r = await engine.admit(guest, count);
      if (r.status === 'ok') {
        feedback('ok');
        setPanel({ kind: 'admitted', guest: r.guest, count, queued: r.queued });
      } else if (r.status === 'pending') {
        feedback('error');
        setPanel({ kind: 'result', status: 'pending', guest: r.guest, offline: !engine.online });
      } else if (r.status === 'exceeds') {
        feedback('warn');
        setPanel({
          kind: 'result',
          status: statusOf(r.guest),
          guest: r.guest,
          offline: !engine.online,
          note: 'Une autre hôtesse vient de valider ce billet. Vérifiez le nombre de places restantes.',
        });
      } else {
        feedback('error');
        setPanel({ kind: 'result', status: 'invalid', offline: !engine.online });
      }
    } catch (e) {
      setPanel({ kind: 'error', message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  const closePanel = useCallback(() => setPanel(null), []);
  const { stats } = engine;

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink text-white">
      {started ? (
        <CameraScanner onScan={onScan} paused={!!panel || searching} />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 px-6 text-center">
          <Icon name="camera" className="h-16 w-16 text-soft" />
          <h1 className="text-xl font-semibold">Prête pour l'accueil des invités</h1>
          <button
            className="btn-gold max-w-sm text-xl"
            onClick={() => {
              unlockAudio(); // le son doit être activé par un toucher (iPhone)
              setStarted(true);
            }}
          >
            Démarrer le scanner
          </button>
          <button className="btn max-w-sm border-2 border-white/30 text-white" onClick={() => setSearching(true)}>
            <Icon name="search" />
            Recherche manuelle
          </button>
        </div>
      )}

      {/* Barre du haut : réseau + compteurs */}
      <header className="absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/80 to-transparent px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
              engine.online ? 'bg-emerald-700' : 'bg-red-600'
            }`}
            role="status"
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            {engine.online ? 'En ligne' : 'Hors ligne'}
          </span>
          {who && (
            <span className="max-w-[40%] truncate rounded-full bg-white/15 px-3 py-1 text-sm font-semibold" title="Hôtesse connectée">
              {who}
            </span>
          )}
          {engine.pending > 0 && (
            <span className="rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-ink">{engine.pending} en attente de synchro</span>
          )}
          <button onClick={logout} className="ml-auto flex h-10 w-10 items-center justify-center rounded-full bg-white/15" aria-label="Se déconnecter">
            <Icon name="logout" />
          </button>
        </div>
        <div className="mt-2 flex items-end justify-center gap-6 text-center">
          <div>
            <p className="text-4xl font-black tabular-nums leading-none">{stats.checked_in}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/75">entrés</p>
          </div>
          <p className="pb-4 text-2xl text-white/50">/</p>
          <div>
            <p className="text-4xl font-black tabular-nums leading-none">{stats.reserved}</p>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/75">réservés</p>
          </div>
        </div>
        <div className="mx-auto mt-2 max-w-xs">
          <FillBar size="sm" value={stats.checked_in} max={stats.reserved} onDark ariaLabel="Invités entrés" />
        </div>
        {!engine.online && (
          <p className="mt-2 text-center text-xs text-white/80">
            Liste locale : {engine.guestCount} billets{engine.snapshotAt ? `, à jour de ${fmtTime(engine.snapshotAt)}` : ''}
          </p>
        )}
        {engine.conflicts > 0 && (
          <p className="mt-2 text-center text-xs font-semibold text-amber-300">
            {engine.conflicts} validation(s) hors ligne refusée(s) à la synchro (billet déjà utilisé ailleurs)
          </p>
        )}
      </header>

      {started && (
        <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
          <button className="btn mx-auto max-w-md bg-white text-lg text-ink" onClick={() => setSearching(true)}>
            <Icon name="search" />
            Recherche manuelle
          </button>
        </div>
      )}

      {searching && (
        <div className="text-ink">
          <ManualSearch
            search={engine.search}
            onClose={() => setSearching(false)}
            onPick={(g) => {
              setSearching(false);
              showLookup(g.token);
            }}
          />
        </div>
      )}

      {panel && <ResultPanel state={panel} onAdmit={onAdmit} onClose={closePanel} busy={busy} />}
    </main>
  );
}
