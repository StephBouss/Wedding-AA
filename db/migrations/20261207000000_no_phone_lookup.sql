-- =====================================================================
--  Suppression de « Retrouver mon billet » par numéro de téléphone
--
--  Connaître le numéro d'un invité suffisait pour afficher son billet et
--  son QR code (et entrer à sa place). Désormais, le billet n'est
--  accessible que par son lien personnel ; en cas de perte, les mariés le
--  renvoient sur WhatsApp depuis leur espace.
-- =====================================================================

drop function if exists public.find_ticket_by_phone(text);

delete from public.rate_limits where bucket like 'find:%';
