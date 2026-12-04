import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import InvitationPage from './features/invitation/InvitationPage';
import { Spinner } from './components/Spinner';

// Pages chargées à la demande : la page d'invitation reste légère
const TicketPage = lazy(() => import('./features/ticket/TicketPage'));
const FindTicketPage = lazy(() => import('./features/rsvp/FindTicketPage'));
const ScanPage = lazy(() => import('./features/scan/ScanPage'));
const AdminPage = lazy(() => import('./features/admin/AdminPage'));

export default function App() {
  return (
    <Suspense fallback={<Spinner full />}>
      <Routes>
        <Route path="/" element={<InvitationPage />} />
        {/* lien d'invitation personnel, à usage unique */}
        <Route path="/i/:code" element={<InvitationPage />} />
        <Route path="/billet/:token" element={<TicketPage />} />
        <Route path="/retrouver" element={<FindTicketPage />} />
        <Route path="/scan" element={<ScanPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

function NotFound() {
  return (
    <main className="container-page flex min-h-dvh flex-col items-center justify-center gap-6 text-center">
      <h1 className="font-display text-2xl text-gold">Page introuvable</h1>
      <Link to="/" className="btn-primary max-w-xs">
        Voir l'invitation
      </Link>
    </main>
  );
}
