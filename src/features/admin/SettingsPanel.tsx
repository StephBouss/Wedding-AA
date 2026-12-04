import { useState, type FormEvent } from 'react';
import { api, errorMessage, UnauthorizedError, type AdminSettings } from '@/lib/api';

/** ISO → valeur pour <input type="datetime-local"> (heure locale de l'appareil) */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function SettingsPanel({
  session,
  settings,
  reserved,
  onSaved,
  onUnauthorized,
}: {
  session: string;
  settings: AdminSettings;
  reserved: number;
  onSaved: () => void;
  onUnauthorized: () => void;
}) {
  const [rsvpOpen, setRsvpOpen] = useState(settings.rsvp_open);
  const [capacity, setCapacity] = useState(String(settings.capacity));
  const [maxParty, setMaxParty] = useState(String(settings.max_party_size));
  const [deadline, setDeadline] = useState(toLocalInput(settings.rsvp_deadline));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function save(e?: FormEvent, override?: { rsvpOpen: boolean }) {
    e?.preventDefault();
    setMsg(null);
    const cap = Number(capacity);
    const max = Number(maxParty);
    if (!Number.isInteger(cap) || cap < 0) return setMsg({ ok: false, text: 'Capacité invalide.' });
    if (!Number.isInteger(max) || max < 1 || max > 10) return setMsg({ ok: false, text: 'Places par inscription : entre 1 et 10.' });
    setPending(true);
    try {
      const r = await api.adminUpdateSettings(session, {
        capacity: cap,
        maxPartySize: max,
        rsvpOpen: override?.rsvpOpen ?? rsvpOpen,
        deadline: deadline ? new Date(deadline).toISOString() : null,
      });
      if (r.status === 'ok') {
        setMsg({ ok: true, text: 'Réglages enregistrés.' });
        onSaved();
      } else setMsg({ ok: false, text: 'Valeurs invalides.' });
    } catch (err) {
      if (err instanceof UnauthorizedError) onUnauthorized();
      else setMsg({ ok: false, text: errorMessage(err) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={save} className="card flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Inscriptions</p>
          <p className="text-sm text-ink/65">{rsvpOpen ? 'Ouvertes : les invités peuvent s’inscrire.' : 'Fermées : le formulaire est masqué.'}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={rsvpOpen}
          aria-label="Inscriptions ouvertes"
          disabled={pending}
          onClick={() => {
            const next = !rsvpOpen;
            setRsvpOpen(next);
            save(undefined, { rsvpOpen: next });
          }}
          className={`relative h-9 w-16 shrink-0 rounded-full transition ${rsvpOpen ? 'bg-emerald-600' : 'bg-ink/25'}`}
        >
          <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${rsvpOpen ? 'left-8' : 'left-1'}`} />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cap" className="label">
            Capacité totale (personnes)
          </label>
          <input id="cap" className="input" type="number" inputMode="numeric" min={0} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          <p className="mt-1 text-sm text-ink/70">{reserved} places déjà réservées</p>
        </div>
        <div>
          <label htmlFor="maxp" className="label">
            Places max par inscription
          </label>
          <input id="maxp" className="input" type="number" inputMode="numeric" min={1} max={10} value={maxParty} onChange={(e) => setMaxParty(e.target.value)} />
          <p className="mt-1 text-sm text-ink/70">2 = place unique ou deux places</p>
        </div>
      </div>

      <div>
        <label htmlFor="deadline" className="label">
          Date limite d’inscription
        </label>
        <input id="deadline" className="input" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        <p className="mt-1 text-sm text-ink/70">Laisser vide pour ne pas fixer de limite.</p>
      </div>

      {msg && (
        <p className={msg.ok ? 'alert-success' : 'alert-error'} role="status">
          {msg.text}
        </p>
      )}
      <button className="btn-primary" disabled={pending}>
        {pending ? 'Enregistrement…' : 'Enregistrer les réglages'}
      </button>
    </form>
  );
}
