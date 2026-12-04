import { useState } from 'react';
import { api, errorMessage, UnauthorizedError, type Hostess } from '@/lib/api';
import { fmtDateTime, fmtTime } from '@/lib/event';

/**
 * Les 10 profils d'hôtesses. Chaque hôtesse a son propre code : les mariés
 * le génèrent ici et le lui transmettent. Le code n'est affiché qu'une
 * fois (seul son hachage est conservé) ; en cas d'oubli, on en génère un
 * nouveau, ce qui déconnecte son téléphone.
 */
export function HostessesPanel({
  session,
  hostesses,
  onChanged,
  onUnauthorized,
}: {
  session: string;
  hostesses: Hostess[];
  onChanged: () => void;
  onUnauthorized: () => void;
}) {
  // code tout juste généré, affiché une seule fois
  const [shown, setShown] = useState<{ id: number; pin: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = hostesses.filter((h) => h.pin_set).length;
  const people = hostesses.reduce((s, h) => s + h.people, 0);

  async function run<T>(fn: () => Promise<T>): Promise<T | null> {
    setError(null);
    try {
      return await fn();
    } catch (e) {
      if (e instanceof UnauthorizedError) onUnauthorized();
      else setError(errorMessage(e));
      return null;
    }
  }

  async function pin(h: Hostess, action: 'generate' | 'clear') {
    if (action === 'clear' && !confirm(`Retirer le code de ${h.name} ? Son téléphone sera déconnecté du scanner.`)) return;
    if (action === 'generate' && h.pin_set && !confirm(`Remplacer le code de ${h.name} ? L'ancien code ne marchera plus.`)) return;
    const r = await run(() => api.adminHostessPin(session, h.id, action));
    if (!r) return;
    if (r.status === 'ok') {
      setShown(r.pin ? { id: h.id, pin: r.pin } : null);
      onChanged();
    } else setError('Impossible de modifier ce code. Réessayez.');
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="card flex flex-col gap-2 text-[15px] text-ink/80">
        <p>
          <strong className="text-ink">{active}</strong> hôtesse{active > 1 ? 's' : ''} sur {hostesses.length} {active > 1 ? 'ont' : 'a'} un code
          {people > 0 && (
            <>
              {' '}
              · <strong className="text-ink">{people}</strong> personne{people > 1 ? 's' : ''} entrée{people > 1 ? 's' : ''} par leurs scans
            </>
          )}
          .
        </p>
        <p className="text-sm text-ink/65">
          Chaque hôtesse se connecte au scanner avec son propre code : chaque entrée enregistre qui l’a validée. Le code que vous générez est
          provisoire : à sa première connexion, l’hôtesse choisit son propre code à 6 chiffres, que vous ne connaissez pas. S’il est oublié,
          générez un nouveau code provisoire.
        </p>
      </div>

      {error && (
        <p className="alert-error" role="alert">
          {error}
        </p>
      )}

      <ul className="grid gap-2 md:grid-cols-2">
        {hostesses.map((h) => (
          <li key={h.id} className="flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-engraved text-[17px] font-bold ${
                  h.pin_set ? 'bg-primary text-white' : 'bg-ink/5 text-ink/50'
                }`}
                aria-hidden="true"
              >
                {h.id}
              </span>
              <div className="min-w-0 flex-1">
                <NameField h={h} onSave={(name) => run(() => api.adminRenameHostess(session, h.id, name)).then((r) => r && onChanged())} />
                <p className="mt-1 text-sm text-ink/65">
                  {!h.pin_set
                    ? 'Pas de code : ne peut pas scanner'
                    : h.pin_temporary
                      ? `Code provisoire du ${fmtDateTime(h.pin_set_at)} : elle choisira le sien à la 1re connexion`
                      : `Code personnel choisi le ${fmtDateTime(h.pin_set_at)}`}
                </p>
                {h.scans > 0 && (
                  <p className="text-sm text-ink/80">
                    <strong>{h.people}</strong> personne{h.people > 1 ? 's' : ''} entrée{h.people > 1 ? 's' : ''} ({h.scans} scan
                    {h.scans > 1 ? 's' : ''}) · dernier à {fmtTime(h.last_scan_at!)}
                  </p>
                )}
              </div>
            </div>

            {shown?.id === h.id && (
              <div className="rounded-2xl border-2 border-accent bg-cream px-4 py-3 text-center" role="status">
                <p className="text-sm text-ink/75">Code provisoire de {h.name}</p>
                <p className="font-mono text-[34px] font-bold tracking-[0.3em] text-primary">{shown.pin}</p>
                <p className="text-[13px] text-ink/65">
                  Notez-le et transmettez-le : il ne sera plus affiché. À sa 1re connexion, elle choisira son propre code.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-outline min-h-[44px] flex-1 text-sm" onClick={() => pin(h, 'generate')}>
                {h.pin_set ? 'Nouveau code' : 'Générer un code'}
              </button>
              {h.pin_set && (
                <button type="button" className="min-h-[44px] rounded-full px-4 text-sm font-semibold text-red-800 hover:bg-red-50" onClick={() => pin(h, 'clear')}>
                  Retirer le code
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Nom modifiable sur place (enregistré en quittant le champ) */
function NameField({ h, onSave }: { h: Hostess; onSave: (name: string) => void }) {
  const [name, setName] = useState(h.name);
  const save = () => {
    const v = name.trim().replace(/\s+/g, ' ');
    if (!v || v.length > 40) return setName(h.name);
    if (v !== h.name) onSave(v);
  };
  return (
    <input
      className="w-full rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-[17px] font-bold text-ink hover:border-ink/15 focus:border-primary focus:bg-white focus:outline-none"
      value={name}
      maxLength={40}
      onChange={(e) => setName(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      aria-label={`Nom de l'hôtesse ${h.id}`}
    />
  );
}
