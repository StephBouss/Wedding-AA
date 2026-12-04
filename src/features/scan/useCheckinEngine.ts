import { useCallback, useEffect, useRef, useState } from 'react';
import { api, NetworkError, UnauthorizedError, type Guest, type LiveStats, type ScanStatus } from '@/lib/api';
import { applyQueue, matchesRef, loadQueue, loadSnapshot, saveQueue, saveSnapshot, statusOf, uuid, type Pending } from './offline';

export type LookupResult = { status: ScanStatus; guest?: Guest; offline: boolean };
export type AdmitResult =
  | { status: 'ok'; guest: Guest; queued: boolean }
  | { status: 'exceeds' | 'pending'; guest: Guest }
  | { status: 'invalid' };

const SYNC_EVERY = 10_000;
const STATS_EVERY = 15_000;
const SNAPSHOT_EVERY = 120_000;

/**
 * Logique du scanner : en ligne, le serveur fait foi ; hors ligne, on vérifie
 * sur la copie locale et on met les validations en file d'attente.
 */
export function useCheckinEngine(session: string, onUnauthorized: () => void) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [snapshotAt, setSnapshotAt] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [serverStats, setServerStats] = useState<LiveStats | null>(null);
  const guestsRef = useRef<Guest[]>([]);
  const syncing = useRef(false);

  const handleError = useCallback(
    (e: unknown) => {
      if (e instanceof UnauthorizedError) onUnauthorized();
      else if (e instanceof NetworkError) setOnline(false);
      else throw e;
    },
    [onUnauthorized],
  );

  // Mise à jour de la copie locale (mémoire + IndexedDB)
  const putGuests = useCallback(async (list: Guest[], generatedAt?: string) => {
    guestsRef.current = list;
    setGuests(list);
    const at = generatedAt ?? (await loadSnapshot())?.generated_at ?? new Date().toISOString();
    if (generatedAt) setSnapshotAt(generatedAt);
    await saveSnapshot({ generated_at: at, guests: list });
  }, []);

  const upsertGuest = useCallback(
    (g: Guest) => {
      const list = guestsRef.current.some((x) => x.token === g.token)
        ? guestsRef.current.map((x) => (x.token === g.token ? { ...x, ...g } : x))
        : [...guestsRef.current, g];
      return putGuests(list);
    },
    [putGuests],
  );

  const refreshSnapshot = useCallback(async () => {
    try {
      const s = await api.snapshot(session);
      const queue = await loadQueue();
      await putGuests(applyQueue(s.guests, queue), s.generated_at);
      setOnline(true);
    } catch (e) {
      handleError(e);
    }
  }, [session, putGuests, handleError]);

  const refreshStats = useCallback(async () => {
    try {
      setServerStats(await api.liveStats(session));
      setOnline(true);
    } catch (e) {
      handleError(e);
    }
  }, [session, handleError]);

  // Envoi de la file d'attente (rejouable grâce au client_id)
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      let queue = await loadQueue();
      while (queue.length) {
        const p = queue[0];
        const r = await api.checkIn(p.token, session, p.count, p.client_id, p.scanned_at);
        if (r.status === 'exceeds') setConflicts((c) => c + 1);
        if (r.status === 'ok' || r.status === 'exceeds' || r.status === 'pending') await upsertGuest(r.guest);
        queue = (await loadQueue()).filter((x) => x.client_id !== p.client_id);
        await saveQueue(queue);
        setPending(queue.length);
      }
      setOnline(true);
    } catch (e) {
      handleError(e);
    } finally {
      syncing.current = false;
    }
  }, [session, upsertGuest, handleError]);

  // Démarrage : copie locale immédiate, puis serveur
  useEffect(() => {
    (async () => {
      const [snap, queue] = await Promise.all([loadSnapshot(), loadQueue()]);
      if (snap) {
        guestsRef.current = snap.guests;
        setGuests(snap.guests);
        setSnapshotAt(snap.generated_at);
      }
      setPending(queue.length);
      await sync();
      await Promise.all([refreshSnapshot(), refreshStats()]);
    })();

    const onUp = () => {
      setOnline(true);
      sync().then(refreshStats);
    };
    const onDown = () => setOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    const t1 = setInterval(
      () =>
        loadQueue().then((q) => {
          if (q.length) sync();
        }),
      SYNC_EVERY,
    );
    const t2 = setInterval(refreshStats, STATS_EVERY);
    const t3 = setInterval(refreshSnapshot, SNAPSHOT_EVERY);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      clearInterval(t1);
      clearInterval(t2);
      clearInterval(t3);
    };
  }, [sync, refreshSnapshot, refreshStats]);

  /** Vérifie un billet scanné */
  const lookup = useCallback(
    async (token: string): Promise<LookupResult> => {
      try {
        const r = await api.scan(token, session);
        setOnline(true);
        if (r.guest) await upsertGuest(r.guest);
        return { ...r, offline: false };
      } catch (e) {
        handleError(e);
        const g = guestsRef.current.find((x) => x.token === token);
        return g ? { status: statusOf(g), guest: g, offline: true } : { status: 'invalid', offline: true };
      }
    },
    [session, upsertGuest, handleError],
  );

  /** Valide l'entrée de `count` personnes */
  const admit = useCallback(
    async (guest: Guest, count: number): Promise<AdmitResult> => {
      const p: Pending = { client_id: uuid(), token: guest.token, count, scanned_at: new Date().toISOString() };
      try {
        const r = await api.checkIn(p.token, session, p.count, p.client_id, p.scanned_at);
        setOnline(true);
        if (r.status === 'ok' || r.status === 'exceeds' || r.status === 'pending') {
          await upsertGuest(r.guest);
          refreshStats();
          return r.status === 'ok' ? { status: 'ok', guest: r.guest, queued: false } : r;
        }
        return { status: 'invalid' };
      } catch (e) {
        handleError(e);
        // Hors ligne : contrôle local puis mise en file d'attente
        const g = guestsRef.current.find((x) => x.token === guest.token) ?? guest;
        if (g.confirmed === false) return { status: 'pending', guest: g };
        if (g.checked_in_count + count > g.party_size) return { status: 'exceeds', guest: g };
        const queue = [...(await loadQueue()), p];
        await saveQueue(queue);
        setPending(queue.length);
        const [updated] = applyQueue([g], [p]);
        await upsertGuest(updated);
        return { status: 'ok', guest: updated, queued: true };
      }
    },
    [session, upsertGuest, refreshStats, handleError],
  );

  /** Recherche manuelle (serveur, ou copie locale hors ligne) */
  const search = useCallback(
    async (q: string): Promise<Guest[]> => {
      try {
        const r = await api.search(q, session);
        setOnline(true);
        return r;
      } catch (e) {
        handleError(e);
        const s = q.trim().toLowerCase();
        const digits = s.replace(/\D/g, '');
        return guestsRef.current
          .filter(
            (g) =>
              g.full_name.toLowerCase().includes(s) ||
              (g.companions ?? '').toLowerCase().includes(s) ||
              // hors ligne : seuls les 4 derniers chiffres du numéro sont connus
              (digits.length >= 4 && ((g.phone ?? '').includes(digits) || (!!g.phone_hint && digits.endsWith(g.phone_hint)))) ||
              matchesRef(g.ref, s),
          )
          .slice(0, 20);
      }
    },
    [session, handleError],
  );

  // Compteurs : serveur si en ligne, sinon calcul local
  const local = guests.reduce((a, g) => ({ reserved: a.reserved + g.party_size, checked_in: a.checked_in + g.checked_in_count }), {
    reserved: 0,
    checked_in: 0,
  });
  const stats = online && serverStats && pending === 0 ? serverStats : { ...local, guests: guests.length, capacity: serverStats?.capacity ?? 0 };

  return { online, stats, pending, conflicts, snapshotAt, guestCount: guests.length, lookup, admit, search, sync };
}
