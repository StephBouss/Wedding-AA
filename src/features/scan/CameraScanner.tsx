import { useEffect, useRef, useState } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

// Les démarrages / arrêts de caméra sont enchaînés pour éviter deux
// instances simultanées (remontage rapide du composant).
let chain: Promise<unknown> = Promise.resolve();

/**
 * Caméra arrière plein écran (html5-qrcode, fiable sur Android et iPhone).
 * `paused` : les codes détectés sont ignorés pendant l'affichage d'un résultat.
 */
export function CameraScanner({ onScan, paused }: { onScan: (text: string) => void; paused: boolean }) {
  const pausedRef = useRef(paused);
  const onScanRef = useRef(onScan);
  const last = useRef({ text: '', at: 0 });
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  pausedRef.current = paused;
  onScanRef.current = onScan;

  useEffect(() => {
    let active = true;
    let qr: Html5Qrcode | null = null;

    chain = chain.then(async () => {
      if (!active) return;
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import('html5-qrcode');
      qr = new Html5Qrcode('qr-reader', { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      try {
        await qr.start(
          { facingMode: 'environment' },
          // pas de `qrbox` : toute l'image est analysée, le viseur n'est qu'un repère visuel
          { fps: 12 },
          (text) => {
            if (pausedRef.current) return;
            const now = Date.now();
            // évite les lectures en rafale du même code
            if (text === last.current.text && now - last.current.at < 2500) return;
            last.current = { text, at: now };
            onScanRef.current(text);
          },
          () => {},
        );
        if (active) setStarting(false);
      } catch (e) {
        if (!active) return;
        const msg = String((e as Error)?.message ?? e);
        setStarting(false);
        setError(
          /permission|notallowed/i.test(msg)
            ? 'Accès à la caméra refusé. Autorisez la caméra dans les réglages du navigateur, puis rechargez la page.'
            : /notfound|no camera|overconstrained/i.test(msg)
              ? 'Aucune caméra détectée sur cet appareil.'
              : 'Impossible de démarrer la caméra. Ouvrez la page dans Chrome (Android) ou Safari (iPhone), en HTTPS.',
        );
      }
    });

    return () => {
      active = false;
      chain = chain.then(async () => {
        try {
          if (qr?.isScanning) await qr.stop();
          qr?.clear();
        } catch {
          /* déjà arrêtée */
        }
      });
    };
  }, []);

  return (
    <div className="absolute inset-0 bg-black">
      <div id="qr-reader" className="h-full w-full [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover" />
      {/* Viseur */}
      {!error && !starting && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <div className="aspect-square w-[72vmin] rounded-3xl border-4 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]" />
        </div>
      )}
      {starting && <p className="absolute inset-0 flex items-center justify-center text-lg text-white">Démarrage de la caméra…</p>}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <p className="rounded-2xl bg-white p-5 text-center text-base font-medium text-ink">{error}</p>
        </div>
      )}
    </div>
  );
}
