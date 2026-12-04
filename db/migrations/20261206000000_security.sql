-- =====================================================================
--  Renforcement de la sécurité
--  1. Accès au scanner limité dans le temps : par défaut, les hôtesses ne
--     peuvent se connecter (et leurs sessions ne marchent) que le jour J.
--     Les mariés peuvent l'ouvrir à la main (tests) ou le fermer.
--     Hors de cette fenêtre, impossible de tester des codes hôtesses.
--  2. Les hôtesses ne reçoivent plus les numéros de téléphone complets,
--     seulement les 4 derniers chiffres (la recherche par numéro reste
--     faite par le serveur). Un téléphone d'hôtesse perdu ne contient plus
--     la liste des numéros des invités.
--  3. Anti force brute séparé par rôle : une attaque sur les codes
--     hôtesses ne bloque plus la connexion des mariés, et inversement.
--  4. « Retrouver mon billet » : plafond global en plus du plafond par IP
--     (contre une énumération des numéros depuis de nombreuses adresses).
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. Fenêtre d'accès du scanner
-- ---------------------------------------------------------------------
alter table public.settings
  -- auto : seulement entre scanner_from et scanner_to · open : toujours · closed : jamais
  add column scanner_access text not null default 'auto' check (scanner_access in ('auto', 'open', 'closed')),
  add column scanner_from timestamptz not null default '2026-12-25 06:00:00+01',
  add column scanner_to   timestamptz not null default '2026-12-26 12:00:00+01';

create function private.scanner_open()
returns boolean language sql stable
set search_path = public, extensions, pg_temp
as $$
  select case s.scanner_access
           when 'open' then true
           when 'closed' then false
           else now() between s.scanner_from and s.scanner_to end
    from public.settings s where s.id = 1;
$$;
revoke execute on function private.scanner_open() from public, anon, authenticated;

-- Une session hôtesse ne vaut rien quand le scanner est fermé
-- (les mariés gardent l'accès au scanner avec leur session).
create or replace function private.require_session(p_session text, p_role text)
returns text language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
declare r public.staff_sessions;
begin
  select * into r from public.staff_sessions
   where token_hash = private.sha256(coalesce(p_session, ''))
     and expires_at > now();
  if not found
     or (p_role = 'admin' and r.role <> 'admin')
     or (r.role = 'hostess' and not private.scanner_open()) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
  return r.role;
end;
$$;

create or replace function public.staff_check(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare r public.staff_sessions; h public.hostesses;
begin
  select * into r from public.staff_sessions
   where token_hash = private.sha256(coalesce(p_session, '')) and expires_at > now();
  if not found or (r.role = 'hostess' and not private.scanner_open()) then
    return jsonb_build_object('valid', false);
  end if;
  select * into h from public.hostesses where id = r.hostess_id;
  return jsonb_build_object('valid', true, 'role', r.role, 'expires_at', r.expires_at,
    'hostess', case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name) end);
end;
$$;

-- ---------------------------------------------------------------------
--  3. Anti force brute par rôle
--     par IP : 10 échecs / 15 min (tous rôles) ; au total : 100 échecs /
--     heure PAR RÔLE.
-- ---------------------------------------------------------------------
drop function private.pin_blocked();
drop function private.pin_failed();

create function private.pin_blocked(p_role text)
returns boolean language sql stable
set search_path = public, extensions, pg_temp
as $$
  select (select count(*) from public.rate_limits
           where bucket in ('pinfail:hostess:' || private.client_ip(), 'pinfail:admin:' || private.client_ip())
             and created_at > now() - interval '15 minutes') >= 10
      or (select count(*) from public.rate_limits
           where bucket like 'pinfail:' || p_role || ':%'
             and created_at > now() - interval '1 hour') >= 100;
$$;

create function private.pin_failed(p_role text)
returns void language sql volatile
set search_path = public, extensions, pg_temp
as $$ insert into public.rate_limits (bucket) values ('pinfail:' || p_role || ':' || private.client_ip()); $$;

revoke execute on function private.pin_blocked(text) from public, anon, authenticated;
revoke execute on function private.pin_failed(text) from public, anon, authenticated;

create or replace function public.staff_login(p_role text, p_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare s public.settings; h public.hostesses;
begin
  if p_role not in ('hostess', 'admin') then
    return jsonb_build_object('status', 'invalid');
  end if;
  -- scanner fermé : on ne vérifie même pas le code (rien à deviner)
  if p_role = 'hostess' and not private.scanner_open() then
    return jsonb_build_object('status', 'scanner_closed');
  end if;
  if private.pin_blocked(p_role) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_role = 'admin' then
    select * into s from public.settings where id = 1;
    if s.admin_pin_hash is null then
      return jsonb_build_object('status', 'not_configured');
    end if;
    if extensions.crypt(coalesce(p_pin, ''), s.admin_pin_hash) <> s.admin_pin_hash then
      perform private.pin_failed('admin');
      return jsonb_build_object('status', 'invalid_pin');
    end if;
    return private.open_session('admin', null);
  end if;

  if not exists (select 1 from public.hostesses where pin_hash is not null) then
    return jsonb_build_object('status', 'not_configured');
  end if;
  select * into h from public.hostesses
   where pin_hash is not null and extensions.crypt(coalesce(p_pin, ''), pin_hash) = pin_hash
   limit 1;
  if not found then
    perform private.pin_failed('hostess');
    return jsonb_build_object('status', 'invalid_pin');
  end if;
  if h.pin_temporary then
    return jsonb_build_object('status', 'change_required', 'hostess', jsonb_build_object('id', h.id, 'name', h.name));
  end if;
  return private.open_session('hostess', h.id);
end;
$$;

create or replace function public.hostess_set_pin(p_pin text, p_new_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare h public.hostesses;
begin
  if not private.scanner_open() then
    return jsonb_build_object('status', 'scanner_closed');
  end if;
  if private.pin_blocked('hostess') then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  perform pg_advisory_xact_lock(hashtext('wedding-hostess-pins'));

  select * into h from public.hostesses
   where pin_hash is not null and pin_temporary
     and extensions.crypt(coalesce(p_pin, ''), pin_hash) = pin_hash
   limit 1
   for update;
  if not found then
    perform private.pin_failed('hostess');
    return jsonb_build_object('status', 'invalid_pin');
  end if;

  if coalesce(p_new_pin, '') !~ '^\d{6}$' then
    return jsonb_build_object('status', 'invalid_format');
  end if;
  if p_new_pin = p_pin or private.weak_pin(p_new_pin) then
    return jsonb_build_object('status', 'weak');
  end if;
  if exists (select 1 from public.hostesses
              where id <> h.id and pin_hash is not null
                and extensions.crypt(p_new_pin, pin_hash) = pin_hash) then
    perform private.pin_failed('hostess');
    return jsonb_build_object('status', 'weak');
  end if;

  update public.hostesses
     set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 8)),
         pin_temporary = false, pin_set_at = now()
   where id = h.id;
  delete from public.staff_sessions where hostess_id = h.id;
  return private.open_session('hostess', h.id);
end;
$$;

-- ---------------------------------------------------------------------
--  2. Téléphones masqués pour les hôtesses (4 derniers chiffres)
-- ---------------------------------------------------------------------
create or replace function public.search_guests(p_query text, p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare
  q text := lower(trim(coalesce(p_query, '')));
  digits text;
  compact text;
begin
  perform private.require_session(p_session, 'hostess');
  if char_length(q) < 2 then return '[]'::jsonb; end if;
  digits := regexp_replace(q, '\D', '', 'g');
  compact := regexp_replace(q, '[\s-]', '', 'g');
  return coalesce((
    select jsonb_agg(private.guest_json(x.g) || jsonb_build_object('phone_hint', right((x.g).phone, 4))
                     order by (x.g).full_name)
      from (select g from public.guests g
             where lower(g.full_name) like '%' || q || '%'
                or lower(coalesce(g.companions, '')) like '%' || q || '%'
                or (char_length(digits) >= 4 and g.phone like '%' || digits || '%')
                or (digits <> '' and replace(lower(g.ref), '-', '') like '%' || compact || '%')
             order by g.full_name limit 20) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.hostess_snapshot(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'hostess');
  return jsonb_build_object(
    'generated_at', now(),
    'guests', coalesce((select jsonb_agg(private.guest_json(g) || jsonb_build_object('phone_hint', right(g.phone, 4)))
                          from public.guests g), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
--  4. « Retrouver mon billet » : 30 / 10 min par IP et 300 / heure au total
-- ---------------------------------------------------------------------
create or replace function public.find_ticket_by_phone(p_phone text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_phone text := private.normalize_phone(p_phone); v_token text;
begin
  if not private.rate_limit('find:' || private.client_ip(), 30, interval '10 minutes')
     or not private.rate_limit('find:*', 300, interval '1 hour') then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if v_phone is null then
    return jsonb_build_object('status', 'invalid_phone');
  end if;
  select token into v_token from public.guests where phone = v_phone;
  if v_token is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  return jsonb_build_object('status', 'ok', 'token', v_token);
end;
$$;

-- ---------------------------------------------------------------------
--  Admin : réglage de l'accès au scanner
-- ---------------------------------------------------------------------
create function public.admin_set_scanner_access(p_session text, p_mode text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'admin');
  if p_mode not in ('auto', 'open', 'closed') then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.settings set scanner_access = p_mode, updated_at = now() where id = 1;
  -- fermé : les hôtesses sont déconnectées
  if p_mode = 'closed' then delete from public.staff_sessions where role = 'hostess'; end if;
  return jsonb_build_object('status', 'ok', 'open', private.scanner_open());
end;
$$;

create or replace function public.admin_overview(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare s public.settings;
begin
  perform private.require_session(p_session, 'admin');
  select * into s from public.settings where id = 1;
  return jsonb_build_object(
    'settings', jsonb_build_object(
      'capacity', s.capacity, 'max_party_size', s.max_party_size,
      'rsvp_open', s.rsvp_open, 'rsvp_deadline', s.rsvp_deadline,
      'seats_per_table', s.seats_per_table,
      'hostess_pin_set', exists (select 1 from public.hostesses where pin_hash is not null),
      'scanner_access', s.scanner_access, 'scanner_from', s.scanner_from, 'scanner_to', s.scanner_to,
      'scanner_open', private.scanner_open()),
    'guests', coalesce((select jsonb_agg(private.guest_json(g, true) order by g.created_at desc)
                          from public.guests g), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(private.invitation_json(i) order by i.created_at desc)
                               from public.invitations i), '[]'::jsonb),
    'hostesses', private.hostesses_json());
end;
$$;

revoke execute on function public.admin_set_scanner_access(text, text) from public;
grant execute on function public.admin_set_scanner_access(text, text) to anon, authenticated;
