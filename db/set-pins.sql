-- =====================================================================
--  Définir (ou changer) le code PIN des mariés (espace admin) — à
--  exécuter dans Neon > SQL Editor, APRÈS avoir remplacé la valeur
--  (plus simple : npm run db:pins -- <PIN_ADMIN>).
-- =====================================================================
--  * Choisissez un PIN de 6 chiffres minimum.
--  * Le PIN est haché (bcrypt via pgcrypto) : jamais stocké en clair.
--  * Changer le PIN déconnecte les appareils des mariés.
--  * Les hôtesses ont chacune leur propre code, généré depuis l'espace
--    des mariés (onglet « Hôtesses ») : rien à faire ici.
--  * Ne conservez pas ce fichier avec le vrai PIN dans Git.
-- =====================================================================

update public.settings set
  admin_pin_hash = extensions.crypt('CHANGEZ-MOI-ADMIN', extensions.gen_salt('bf', 10)),
  updated_at = now()
where id = 1;

delete from public.staff_sessions where role = 'admin';
