export function Spinner({ full = false, label = 'Chargement…' }: { full?: boolean; label?: string }) {
  const el = (
    <div role="status" className="flex flex-col items-center gap-3 text-ink/70">
      <span className="h-9 w-9 animate-spin rounded-full border-4 border-accent/30 border-t-accent" />
      <span className="text-sm">{label}</span>
    </div>
  );
  return full ? <div className="flex min-h-dvh items-center justify-center">{el}</div> : el;
}
