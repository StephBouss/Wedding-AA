/** Séparateur : deux filets or qui s'affinent et un cœur bleu, repris du faire-part */
export function Ornament({
  className = '',
  tone = 'paper',
  reveal = false,
}: {
  className?: string;
  tone?: 'paper' | 'velvet';
  /** Au défilement, les filets se déploient depuis le cœur */
  reveal?: boolean;
}) {
  const heart = tone === 'velvet' ? 'fill-soft' : 'fill-primary';
  return (
    <div className={`ornament flex items-center justify-center gap-3 ${className}`} data-reveal={reveal ? '' : undefined} aria-hidden="true">
      <span className="h-px w-16 bg-gradient-to-l from-accent to-transparent xs:w-20" />
      <svg viewBox="0 0 24 24" className={`h-4 w-4 ${heart}`}>
        <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.6 4.5c2.2 0 3.7 1.3 4.4 2.6.7-1.3 2.2-2.6 4.4-2.6 3.7 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z" />
      </svg>
      <span className="h-px w-16 bg-gradient-to-r from-accent to-transparent xs:w-20" />
    </div>
  );
}
