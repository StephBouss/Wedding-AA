-- =====================================================================
--  Définir (ou changer) les codes PIN — à exécuter dans
--  Neon > SQL Editor, APRÈS avoir remplacé les deux valeurs
--  (plus simple : npm run db:pins -- <PIN_HOTESSES> <PIN_ADMIN>).
-- =====================================================================
--  * Choisissez des PIN de 6 chiffres minimum, différents l'un de l'autre.
--  * Les PIN sont hachés (bcrypt via pgcrypto) : ils ne sont jamais
--    stockés en clair.
--  * Changer un PIN déconnecte tous les appareils connectés.
--  * Ne conservez pas ce fichier avec les vrais PIN dans Git.
-- =====================================================================

update public.settings set
  hostess_pin_hash = extensions.crypt('CHANGEZ-MOI-HOTESSES', extensions.gen_salt('bf', 10)),
  admin_pin_hash   = extensions.crypt('CHANGEZ-MOI-ADMIN',    extensions.gen_salt('bf', 10)),
  updated_at = now()
where id = 1;

delete from public.staff_sessions;

-- Pour ne changer QUE le PIN hôtesses, utilisez plutôt :
-- update public.settings set hostess_pin_hash = extensions.crypt('123456', extensions.gen_salt('bf', 10)) where id = 1;
-- delete from public.staff_sessions where role = 'hostess';
