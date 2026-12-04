-- =====================================================================
--  1. Dix profils d'hôtesses, chacune avec son propre code PIN.
--     Chaque entrée validée enregistre l'hôtesse qui a scanné le billet.
--     Le PIN commun des hôtesses (settings.hostess_pin_hash) n'est plus
--     utilisé : les mariés génèrent les codes depuis leur espace.
--  2. Numéro de référence lisible sur chaque billet (« AA-001 »), aussi
--     inscrit dans le QR code.
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. Hôtesses
-- ---------------------------------------------------------------------
create table public.hostesses (
  id         smallint primary key check (id between 1 and 10),
  name       text not null check (char_length(name) between 1 and 40),
  pin_hash   text,                       -- bcrypt ; null = profil inactif
  pin_set_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.hostesses enable row level security;
revoke all on public.hostesses from public, anon, authenticated;

insert into public.hostesses (id, name)
select n, 'Hôtesse ' || n from generate_series(1, 10) n;

-- La session sait quelle hôtesse est connectée (null pour les mariés)
alter table public.staff_sessions
  add column hostess_id smallint references public.hostesses(id) on delete cascade;

-- Chaque entrée sait qui l'a validée
alter table public.checkins
  add column hostess_id smallint references public.hostesses(id) on delete set null,
  add column staff_role text check (staff_role in ('hostess', 'admin'));

-- Les sessions ouvertes avec l'ancien PIN commun ne disent pas qui scanne
delete from public.staff_sessions where role = 'hostess';

-- Nom de la personne qui a validé une entrée
create function private.checkin_by(c public.checkins)
returns text language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce((select h.name from public.hostesses h where h.id = c.hostess_id),
                  case c.staff_role when 'admin' then 'Les mariés' end);
$$;

-- ---------------------------------------------------------------------
--  2. Numéro de référence
-- ---------------------------------------------------------------------
create function private.format_ref(n bigint)
returns text language sql immutable
as $$ select 'AA-' || lpad(n::text, greatest(3, length(n::text)), '0'); $$;

create sequence public.guest_ref_seq;
revoke all on sequence public.guest_ref_seq from public, anon, authenticated;

create function private.next_guest_ref()
returns text language sql volatile
set search_path = public, extensions, pg_temp
as $$ select private.format_ref(nextval('public.guest_ref_seq')); $$;

alter table public.guests add column ref text;
-- billets déjà émis : numérotés dans l'ordre d'inscription
update public.guests g set ref = private.format_ref(o.n)
  from (select id, row_number() over (order by created_at, id) n from public.guests) o
 where o.id = g.id;
select setval('public.guest_ref_seq', greatest((select count(*) from public.guests), 1),
              (select count(*) from public.guests) > 0);
alter table public.guests
  alter column ref set default private.next_guest_ref(),
  alter column ref set not null,
  add constraint guests_ref_key unique (ref);

revoke execute on function private.checkin_by(public.checkins) from public, anon, authenticated;
revoke execute on function private.format_ref(bigint) from public, anon, authenticated;
revoke execute on function private.next_guest_ref() from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Données renvoyées
-- ---------------------------------------------------------------------
create or replace function private.guest_json(g public.guests, include_private boolean default false)
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', g.id,
    'token', g.token,
    'ref', g.ref,
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'table_number', g.table_number,
    'confirmed', g.confirmed_at is not null,
    'checked_in_count', g.checked_in_count,
    'remaining', g.party_size - g.checked_in_count,
    'first_checked_in_at', g.first_checked_in_at,
    'last_checked_in_at', g.last_checked_in_at,
    -- dernière personne à avoir validé une entrée pour ce billet
    'checked_in_by', (select private.checkin_by(c) from public.checkins c
                       where c.guest_id = g.id order by c.scanned_at desc, c.id desc limit 1)
  ) || case when include_private then jsonb_build_object(
    'phone', g.phone,
    'message', g.message,
    'created_at', g.created_at,
    'confirmed_at', g.confirmed_at,
    'invitation_label', (select i.label from public.invitations i where i.guest_id = g.id),
    -- historique complet des entrées : combien, quand, par qui
    'checkins', coalesce((select jsonb_agg(jsonb_build_object(
                            'count', c.count, 'at', c.scanned_at,
                            'by', private.checkin_by(c), 'hostess_id', c.hostess_id)
                          order by c.scanned_at, c.id)
                          from public.checkins c where c.guest_id = g.id), '[]'::jsonb)
  ) else '{}'::jsonb end;
$$;

create or replace function public.get_ticket(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare g public.guests;
begin
  select * into g from public.guests where token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'ref', g.ref,
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'table_number', g.table_number,
    'confirmed', g.confirmed_at is not null,
    'checked_in_count', g.checked_in_count
  );
end;
$$;

-- ---------------------------------------------------------------------
--  Connexion : chaque hôtesse avec son propre PIN
-- ---------------------------------------------------------------------
create or replace function public.staff_login(p_role text, p_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare
  s public.settings;
  h public.hostesses;
  v_session text;
  v_exp timestamptz;
begin
  if p_role not in ('hostess', 'admin') then
    return jsonb_build_object('status', 'invalid');
  end if;

  -- Anti force brute : 10 échecs / 15 min par IP, 100 échecs / heure au total
  if (select count(*) from public.rate_limits
       where bucket = 'pinfail:' || private.client_ip()
         and created_at > now() - interval '15 minutes') >= 10
     or (select count(*) from public.rate_limits
          where bucket like 'pinfail:%' and created_at > now() - interval '1 hour') >= 100 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_role = 'admin' then
    select * into s from public.settings where id = 1;
    if s.admin_pin_hash is null then
      return jsonb_build_object('status', 'not_configured');
    end if;
    if extensions.crypt(coalesce(p_pin, ''), s.admin_pin_hash) <> s.admin_pin_hash then
      insert into public.rate_limits (bucket) values ('pinfail:' || private.client_ip());
      return jsonb_build_object('status', 'invalid_pin');
    end if;
  else
    if not exists (select 1 from public.hostesses where pin_hash is not null) then
      return jsonb_build_object('status', 'not_configured');
    end if;
    -- les PIN sont uniques : au plus une hôtesse correspond
    select * into h from public.hostesses
     where pin_hash is not null and extensions.crypt(coalesce(p_pin, ''), pin_hash) = pin_hash
     limit 1;
    if not found then
      insert into public.rate_limits (bucket) values ('pinfail:' || private.client_ip());
      return jsonb_build_object('status', 'invalid_pin');
    end if;
  end if;

  delete from public.staff_sessions where expires_at < now();
  v_session := private.random_token(32);
  v_exp := now() + case p_role when 'admin' then interval '7 days' else interval '18 hours' end;
  insert into public.staff_sessions (token_hash, role, expires_at, hostess_id)
  values (private.sha256(v_session), p_role, v_exp, h.id);

  return jsonb_build_object('status', 'ok', 'session', v_session, 'role', p_role, 'expires_at', v_exp,
    'hostess', case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name) end);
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
  if not found then return jsonb_build_object('valid', false); end if;
  select * into h from public.hostesses where id = r.hostess_id;
  return jsonb_build_object('valid', true, 'role', r.role, 'expires_at', r.expires_at,
    'hostess', case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name) end);
end;
$$;

-- ---------------------------------------------------------------------
--  Entrée : on enregistre qui a validé
-- ---------------------------------------------------------------------
create or replace function public.check_in(
  p_token text, p_session text, p_count int,
  p_client_id uuid default null, p_scanned_at timestamptz default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare g public.guests; v_at timestamptz; st public.staff_sessions;
begin
  perform private.require_session(p_session, 'hostess');
  select * into st from public.staff_sessions where token_hash = private.sha256(p_session);

  if p_client_id is not null and exists (select 1 from public.checkins where client_id = p_client_id) then
    select g2.* into g from public.guests g2 where g2.token = p_token;
    return jsonb_build_object('status', 'ok', 'replayed', true, 'guest', private.guest_json(g));
  end if;

  if p_count is null or p_count < 1 then
    return jsonb_build_object('status', 'invalid_count');
  end if;

  v_at := least(coalesce(p_scanned_at, now()), now());

  update public.guests
     set checked_in_count    = checked_in_count + p_count,
         first_checked_in_at = coalesce(first_checked_in_at, v_at),
         last_checked_in_at  = v_at
   where token = p_token
     and confirmed_at is not null
     and checked_in_count + p_count <= party_size
  returning * into g;

  if not found then
    select * into g from public.guests where token = p_token;
    if not found then
      return jsonb_build_object('status', 'invalid');
    end if;
    if g.confirmed_at is null then
      return jsonb_build_object('status', 'pending', 'guest', private.guest_json(g));
    end if;
    return jsonb_build_object('status', 'exceeds', 'guest', private.guest_json(g));
  end if;

  insert into public.checkins (guest_id, count, client_id, scanned_at, hostess_id, staff_role)
  values (g.id, p_count, p_client_id, v_at, st.hostess_id, st.role);

  return jsonb_build_object('status', 'ok', 'guest', private.guest_json(g));
end;
$$;

-- Recherche manuelle : nom, accompagnant, téléphone ou référence (« AA-012 », « 12 »)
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
    select jsonb_agg(private.guest_json(x.g) || jsonb_build_object('phone', (x.g).phone)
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

-- ---------------------------------------------------------------------
--  Admin : profils des hôtesses
-- ---------------------------------------------------------------------
create function private.hostesses_json()
returns jsonb language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id, 'name', h.name,
    'pin_set', h.pin_hash is not null, 'pin_set_at', h.pin_set_at,
    'scans', (select count(*) from public.checkins c where c.hostess_id = h.id),
    'people', (select coalesce(sum(c.count), 0) from public.checkins c where c.hostess_id = h.id),
    'last_scan_at', (select max(c.scanned_at) from public.checkins c where c.hostess_id = h.id))
    order by h.id), '[]'::jsonb)
  from public.hostesses h;
$$;
revoke execute on function private.hostesses_json() from public, anon, authenticated;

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
      -- au moins une hôtesse peut se connecter
      'hostess_pin_set', exists (select 1 from public.hostesses where pin_hash is not null)),
    'guests', coalesce((select jsonb_agg(private.guest_json(g, true) order by g.created_at desc)
                          from public.guests g), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(private.invitation_json(i) order by i.created_at desc)
                               from public.invitations i), '[]'::jsonb),
    'hostesses', private.hostesses_json());
end;
$$;

-- Renommer une hôtesse (« Hôtesse 3 » → « Sandrine »)
create function public.admin_rename_hostess(p_session text, p_id int, p_name text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  perform private.require_session(p_session, 'admin');
  if char_length(v_name) not between 1 and 40 then
    return jsonb_build_object('status', 'invalid', 'field', 'name');
  end if;
  update public.hostesses set name = v_name where id = p_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- Nouveau code PIN (6 chiffres, tiré au hasard, différent de ceux des
-- autres hôtesses) ou suppression du code. Le PIN n'est renvoyé qu'une
-- fois : seul son hachage est conservé. L'hôtesse est déconnectée.
create function public.admin_hostess_pin(p_session text, p_id int, p_action text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_pin text; v_try int := 0;
begin
  perform private.require_session(p_session, 'admin');
  if p_action not in ('generate', 'clear') then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform 1 from public.hostesses where id = p_id for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  if p_action = 'clear' then
    update public.hostesses set pin_hash = null, pin_set_at = null where id = p_id;
  else
    loop
      v_try := v_try + 1;
      v_pin := lpad((abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
      exit when not exists (
        select 1 from public.hostesses
         where id <> p_id and pin_hash is not null and extensions.crypt(v_pin, pin_hash) = pin_hash);
      if v_try >= 20 then return jsonb_build_object('status', 'error'); end if;
    end loop;
    update public.hostesses
       set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 8)), pin_set_at = now()
     where id = p_id;
  end if;

  delete from public.staff_sessions where hostess_id = p_id;
  return jsonb_build_object('status', 'ok', 'pin', v_pin);
end;
$$;

-- ---------------------------------------------------------------------
--  Droits
-- ---------------------------------------------------------------------
revoke execute on function
  public.admin_rename_hostess(text, int, text),
  public.admin_hostess_pin(text, int, text)
from public;
grant execute on function
  public.admin_rename_hostess(text, int, text),
  public.admin_hostess_pin(text, int, text)
to anon, authenticated;
