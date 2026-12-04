-- Jour J : les hôtesses partagent souvent la même adresse IP (Wi-Fi de la salle,
-- NAT de l'opérateur mobile). Avec un compteur commun de 10 échecs / 15 min,
-- quelques fautes de frappe suffisaient à bloquer toutes les hôtesses — et les
-- mariés — sur ce réseau.
--   • chaque rôle a désormais son propre compteur par IP : les fautes des
--     hôtesses ne bloquent plus les mariés (et inversement) ;
--   • hôtesses : 30 échecs / 15 min par IP (10 personnes sur un même réseau) ;
--   • mariés : 10 échecs / 15 min par IP (inchangé) ;
--   • plafond global par rôle inchangé : 100 échecs / heure.
-- Le plafond global (100 essais / h, toutes IP confondues) borne toujours la
-- force brute : avec 10 codes à 6 chiffres, ≈ 0,1 % de chance par heure, et
-- uniquement pendant l'ouverture du scanner.

create or replace function private.pin_blocked(p_role text)
returns boolean language sql stable
set search_path = public, extensions, pg_temp
as $$
  select (select count(*) from public.rate_limits
           where bucket = 'pinfail:' || p_role || ':' || private.client_ip()
             and created_at > now() - interval '15 minutes')
           >= case when p_role = 'hostess' then 30 else 10 end
      or (select count(*) from public.rate_limits
           where bucket like 'pinfail:' || p_role || ':%'
             and created_at > now() - interval '1 hour') >= 100;
$$;
revoke execute on function private.pin_blocked(text) from public, anon, authenticated;
