-- =====================================================================
--  Billets numériques — Mariage d'Alida & Arnaud
--  Migration initiale : tables, sécurité (RLS) et fonctions RPC
-- =====================================================================
--  Principe de sécurité :
--   * RLS activée sur toutes les tables, AUCUNE policy pour anon /
--     authenticated, et tous les privilèges de table révoqués :
--     la liste des invités n'est jamais lisible depuis le navigateur.
--   * Tout passe par des fonctions RPC « security definer » qui
--     appliquent les règles métier dans la transaction.
--   * Les fonctions internes sont dans le schéma `private`, qui n'est
--     pas exposé (ni par /api/rpc, ni par une API de données Neon/Supabase).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Rôles « API » (Supabase : anon/authenticated ; Neon Data API : authenticated).
-- On les crée s'ils manquent, uniquement pour pouvoir leur RETIRER tout droit.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
--  Tables
-- ---------------------------------------------------------------------

create table public.settings (
  id               int primary key default 1 check (id = 1),
  capacity         int not null default 300 check (capacity >= 0),
  max_party_size   int not null default 2 check (max_party_size between 1 and 10),
  rsvp_open        boolean not null default true,
  rsvp_deadline    timestamptz,
  hostess_pin_hash text,
  admin_pin_hash   text,
  updated_at       timestamptz not null default now()
);

insert into public.settings (id, capacity, max_party_size, rsvp_open, rsvp_deadline)
values (1, 300, 2, true, '2026-12-20 23:59:00+01');

create table public.guests (
  id                  uuid primary key default gen_random_uuid(),
  token               text not null unique,
  full_name           text not null check (char_length(full_name) between 2 and 120),
  phone               text not null unique,
  party_size          int  not null check (party_size between 1 and 10),
  companions          text check (char_length(companions) <= 300),
  message             text check (char_length(message) <= 1000),
  checked_in_count    int  not null default 0,
  first_checked_in_at timestamptz,
  last_checked_in_at  timestamptz,
  created_at          timestamptz not null default now(),
  constraint checked_in_range check (checked_in_count between 0 and party_size)
);

create index guests_full_name_idx on public.guests (lower(full_name));

-- Journal des entrées (traçabilité + idempotence de la synchro hors ligne)
create table public.checkins (
  id         bigint generated always as identity primary key,
  guest_id   uuid not null references public.guests(id) on delete cascade,
  count      int  not null check (count > 0),
  client_id  uuid unique,          -- identifiant généré par le téléphone de l'hôtesse
  scanned_at timestamptz not null default now(),  -- heure réelle du scan (peut être hors ligne)
  created_at timestamptz not null default now()
);

-- Sessions hôtesses / admin (le jeton n'est stocké que haché)
create table public.staff_sessions (
  token_hash text primary key,
  role       text not null check (role in ('hostess', 'admin')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Limitation des envois répétés (anti-spam / anti force brute)
create table public.rate_limits (
  id         bigint generated always as identity primary key,
  bucket     text not null,
  created_at timestamptz not null default now()
);
create index rate_limits_bucket_idx on public.rate_limits (bucket, created_at);

-- ---------------------------------------------------------------------
--  Verrouillage : RLS sans policy + révocation des privilèges
-- ---------------------------------------------------------------------
alter table public.settings       enable row level security;
alter table public.guests         enable row level security;
alter table public.checkins       enable row level security;
alter table public.staff_sessions enable row level security;
alter table public.rate_limits    enable row level security;

revoke all on public.settings, public.guests, public.checkins,
              public.staff_sessions, public.rate_limits
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Fonctions internes (schéma private, non exposé)
-- ---------------------------------------------------------------------

-- Chaîne aléatoire URL-safe (n octets d'aléa : 24 octets = 192 bits)
create or replace function private.random_token(n_bytes int default 24)
returns text language sql volatile
set search_path = public, extensions, pg_temp
as $$
  select translate(encode(extensions.gen_random_bytes(n_bytes), 'base64'), E'+/=\n', '-_');
$$;

create or replace function private.sha256(t text)
returns text language sql immutable
set search_path = public, extensions, pg_temp
as $$ select encode(extensions.digest(t, 'sha256'), 'hex'); $$;

-- Normalisation des numéros (même logique que src/lib/phone.ts).
-- Gabon : +241 suivi de 8 chiffres (ex. 077 12 34 56 → +24177123456).
-- Numéros étrangers acceptés au format international (+33…, 0033…).
-- Retourne NULL si le numéro est invalide.
create or replace function private.normalize_phone(p text)
returns text language plpgsql immutable
as $$
declare
  s text := regexp_replace(coalesce(p, ''), '[\s\.\-\(\)/]', '', 'g');
  d text;
begin
  if s like '00%' then s := '+' || substr(s, 3); end if;

  if s like '+%' then
    d := substr(s, 2);
    if d !~ '^[0-9]+$' then return null; end if;
    if d like '241%' then
      d := substr(d, 4);
      if length(d) = 9 and d like '0%' then d := substr(d, 2); end if;
      if length(d) = 8 then return '+241' || d; end if;
      return null;
    end if;
    if length(d) between 8 and 15 then return '+' || d; end if;
    return null;
  end if;

  if s !~ '^[0-9]+$' then return null; end if;
  if length(s) = 11 and s like '241%' then return '+' || s; end if;
  if length(s) = 9 and s like '0%' then return '+241' || substr(s, 2); end if;
  if length(s) = 8 and s not like '0%' then return '+241' || s; end if;
  return null;
end;
$$;

-- Adresse IP du client (transmise par /api/rpc via request.headers)
create or replace function private.client_ip()
returns text language sql stable
as $$
  select coalesce(
    nullif(trim(split_part(
      (nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for'),
      ',', 1)), ''),
    'unknown');
$$;

-- Retourne true si l'action est autorisée, puis l'enregistre.
create or replace function private.rate_limit(p_bucket text, p_max int, p_window interval)
returns boolean language plpgsql volatile
set search_path = public, extensions, pg_temp
as $$
declare n int;
begin
  -- petit ménage
  delete from public.rate_limits where created_at < now() - interval '1 day';
  select count(*) into n from public.rate_limits
   where bucket = p_bucket and created_at > now() - p_window;
  if n >= p_max then return false; end if;
  insert into public.rate_limits (bucket) values (p_bucket);
  return true;
end;
$$;

-- Vérifie une session ; un admin a aussi les droits hôtesse.
create or replace function private.require_session(p_session text, p_role text)
returns text language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
declare r text;
begin
  select role into r from public.staff_sessions
   where token_hash = private.sha256(coalesce(p_session, ''))
     and expires_at > now();
  if r is null or (p_role = 'admin' and r <> 'admin') then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
  return r;
end;
$$;

create or replace function private.guest_json(g public.guests, include_private boolean default false)
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', g.id,
    'token', g.token,
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'checked_in_count', g.checked_in_count,
    'remaining', g.party_size - g.checked_in_count,
    'first_checked_in_at', g.first_checked_in_at,
    'last_checked_in_at', g.last_checked_in_at
  ) || case when include_private then jsonb_build_object(
    'phone', g.phone,
    'message', g.message,
    'created_at', g.created_at
  ) else '{}'::jsonb end;
$$;

-- Insertion commune (inscription publique ou ajout par l'admin)
create or replace function private.insert_guest(
  p_full_name text, p_phone text, p_party_size int,
  p_companions text, p_message text, p_enforce_rules boolean
) returns jsonb language plpgsql volatile
set search_path = public, extensions, pg_temp
as $$
declare
  s public.settings;
  v_phone text := private.normalize_phone(p_phone);
  v_name  text := regexp_replace(trim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_reserved int;
  v_token text;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object('status', 'invalid', 'field', 'full_name');
  end if;
  if v_phone is null then
    return jsonb_build_object('status', 'invalid_phone');
  end if;

  -- Verrou sur la ligne settings : les inscriptions sont sérialisées,
  -- la capacité ne peut donc pas être dépassée par deux envois simultanés.
  select * into s from public.settings where id = 1 for update;

  if p_party_size is null or p_party_size < 1
     or (p_enforce_rules and p_party_size > s.max_party_size)
     or p_party_size > 10 then
    return jsonb_build_object('status', 'invalid', 'field', 'party_size', 'max', s.max_party_size);
  end if;

  if exists (select 1 from public.guests where phone = v_phone) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  if p_enforce_rules then
    if not s.rsvp_open then
      return jsonb_build_object('status', 'closed');
    end if;
    if s.rsvp_deadline is not null and now() > s.rsvp_deadline then
      return jsonb_build_object('status', 'deadline');
    end if;
  end if;

  select coalesce(sum(party_size), 0) into v_reserved from public.guests;
  if p_enforce_rules and v_reserved + p_party_size > s.capacity then
    return jsonb_build_object('status', 'full', 'remaining', greatest(s.capacity - v_reserved, 0));
  end if;

  v_token := private.random_token(24);
  insert into public.guests (token, full_name, phone, party_size, companions, message)
  values (v_token, v_name, v_phone, p_party_size,
          nullif(left(trim(coalesce(p_companions, '')), 300), ''),
          nullif(left(trim(coalesce(p_message, '')), 1000), ''));

  return jsonb_build_object('status', 'ok', 'token', v_token);
exception
  when unique_violation then
    return jsonb_build_object('status', 'duplicate');
end;
$$;

-- ---------------------------------------------------------------------
--  RPC publiques (invités)
-- ---------------------------------------------------------------------

-- État public des inscriptions (aucune donnée personnelle)
create or replace function public.get_public_status()
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare s public.settings; v_reserved int;
begin
  select * into s from public.settings where id = 1;
  select coalesce(sum(party_size), 0) into v_reserved from public.guests;
  return jsonb_build_object(
    'rsvp_open', s.rsvp_open,
    'rsvp_deadline', s.rsvp_deadline,
    'max_party_size', s.max_party_size,
    'remaining', greatest(s.capacity - v_reserved, 0),
    'accepting', s.rsvp_open
                 and (s.rsvp_deadline is null or now() <= s.rsvp_deadline)
                 and s.capacity - v_reserved > 0,
    'reason', case
      when not s.rsvp_open then 'closed'
      when s.rsvp_deadline is not null and now() > s.rsvp_deadline then 'deadline'
      when s.capacity - v_reserved <= 0 then 'full'
      else null end
  );
end;
$$;

-- Inscription. p_website = champ « honeypot » (doit rester vide).
create or replace function public.register_guest(
  p_full_name text, p_phone text, p_party_size int,
  p_companions text default null, p_message text default null,
  p_website text default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if coalesce(p_website, '') <> '' then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit('register:' || private.client_ip(), 30, interval '10 minutes') then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  return private.insert_guest(p_full_name, p_phone, p_party_size, p_companions, p_message, true);
end;
$$;

-- Billet par jeton (seulement les infos du billet lui-même)
create or replace function public.get_ticket(p_token text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare g public.guests;
begin
  select * into g from public.guests where token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'checked_in_count', g.checked_in_count
  );
end;
$$;

-- Retrouver son billet par son numéro (limité pour empêcher l'énumération)
create or replace function public.find_ticket_by_phone(p_phone text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_phone text := private.normalize_phone(p_phone); v_token text;
begin
  if not private.rate_limit('find:' || private.client_ip(), 30, interval '10 minutes') then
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
--  Connexion du personnel (PIN haché avec pgcrypto / bcrypt)
-- ---------------------------------------------------------------------
create or replace function public.staff_login(p_role text, p_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare s public.settings; v_hash text; v_session text; v_exp timestamptz;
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

  select * into s from public.settings where id = 1;
  v_hash := case p_role when 'admin' then s.admin_pin_hash else s.hostess_pin_hash end;
  if v_hash is null then
    return jsonb_build_object('status', 'not_configured');
  end if;

  if extensions.crypt(coalesce(p_pin, ''), v_hash) <> v_hash then
    insert into public.rate_limits (bucket) values ('pinfail:' || private.client_ip());
    return jsonb_build_object('status', 'invalid_pin');
  end if;

  delete from public.staff_sessions where expires_at < now();
  v_session := private.random_token(32);
  v_exp := now() + case p_role when 'admin' then interval '7 days' else interval '18 hours' end;
  insert into public.staff_sessions (token_hash, role, expires_at)
  values (private.sha256(v_session), p_role, v_exp);

  return jsonb_build_object('status', 'ok', 'session', v_session, 'role', p_role, 'expires_at', v_exp);
end;
$$;

create or replace function public.staff_logout(p_session text)
returns void language sql volatile security definer
set search_path = public, extensions, pg_temp
as $$
  delete from public.staff_sessions where token_hash = private.sha256(coalesce(p_session, ''));
$$;

create or replace function public.staff_check(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare r public.staff_sessions;
begin
  select * into r from public.staff_sessions
   where token_hash = private.sha256(coalesce(p_session, '')) and expires_at > now();
  if not found then return jsonb_build_object('valid', false); end if;
  return jsonb_build_object('valid', true, 'role', r.role, 'expires_at', r.expires_at);
end;
$$;

-- ---------------------------------------------------------------------
--  RPC hôtesses (scanner)
-- ---------------------------------------------------------------------

-- Lecture d'un billet scanné : valid / partial / complete / invalid
create or replace function public.scan_ticket(p_token text, p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare g public.guests;
begin
  perform private.require_session(p_session, 'hostess');
  select * into g from public.guests where token = p_token;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;
  return jsonb_build_object(
    'status', case
      when g.checked_in_count = 0 then 'valid'
      when g.checked_in_count < g.party_size then 'partial'
      else 'complete' end,
    'guest', private.guest_json(g));
end;
$$;

-- Validation d'entrée ATOMIQUE : la condition est dans l'UPDATE, deux
-- hôtesses ne peuvent donc pas faire entrer plus de personnes que prévu.
-- p_client_id rend l'appel idempotent (rejeu de la file hors ligne).
create or replace function public.check_in(
  p_token text, p_session text, p_count int,
  p_client_id uuid default null, p_scanned_at timestamptz default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare g public.guests; v_at timestamptz;
begin
  perform private.require_session(p_session, 'hostess');

  if p_client_id is not null and exists (select 1 from public.checkins where client_id = p_client_id) then
    select g2.* into g from public.guests g2 where g2.token = p_token;
    return jsonb_build_object('status', 'ok', 'replayed', true, 'guest', private.guest_json(g));
  end if;

  if p_count is null or p_count < 1 then
    return jsonb_build_object('status', 'invalid_count');
  end if;

  -- heure du scan : celle du téléphone si hors ligne (bornée à « maintenant »)
  v_at := least(coalesce(p_scanned_at, now()), now());

  update public.guests
     set checked_in_count    = checked_in_count + p_count,
         first_checked_in_at = coalesce(first_checked_in_at, v_at),
         last_checked_in_at  = v_at
   where token = p_token
     and checked_in_count + p_count <= party_size
  returning * into g;

  if not found then
    select * into g from public.guests where token = p_token;
    if not found then
      return jsonb_build_object('status', 'invalid');
    end if;
    return jsonb_build_object('status', 'exceeds', 'guest', private.guest_json(g));
  end if;

  insert into public.checkins (guest_id, count, client_id, scanned_at)
  values (g.id, p_count, p_client_id, v_at);

  return jsonb_build_object('status', 'ok', 'guest', private.guest_json(g));
end;
$$;

-- Recherche manuelle (nom ou téléphone), 20 résultats max
create or replace function public.search_guests(p_query text, p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare q text := lower(trim(coalesce(p_query, ''))); digits text;
begin
  perform private.require_session(p_session, 'hostess');
  if char_length(q) < 2 then return '[]'::jsonb; end if;
  digits := regexp_replace(q, '\D', '', 'g');
  return coalesce((
    select jsonb_agg(private.guest_json(x.g) || jsonb_build_object('phone', (x.g).phone)
                     order by (x.g).full_name)
      from (select g from public.guests g
             where lower(g.full_name) like '%' || q || '%'
                or lower(coalesce(g.companions, '')) like '%' || q || '%'
                or (char_length(digits) >= 4 and g.phone like '%' || digits || '%')
             order by g.full_name limit 20) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_live_stats(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'hostess');
  return (
    select jsonb_build_object(
      'guests', count(*),
      'reserved', coalesce(sum(party_size), 0),
      'checked_in', coalesce(sum(checked_in_count), 0),
      'capacity', (select capacity from public.settings where id = 1))
    from public.guests);
end;
$$;

-- Liste complète pour le mode hors ligne du scanner
create or replace function public.hostess_snapshot(p_session text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'hostess');
  return jsonb_build_object(
    'generated_at', now(),
    'guests', coalesce((select jsonb_agg(private.guest_json(g) || jsonb_build_object('phone', g.phone))
                          from public.guests g), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
--  RPC admin (mariés)
-- ---------------------------------------------------------------------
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
      'hostess_pin_set', s.hostess_pin_hash is not null),
    'guests', coalesce((select jsonb_agg(private.guest_json(g, true) order by g.created_at desc)
                          from public.guests g), '[]'::jsonb));
end;
$$;

create or replace function public.admin_add_guest(
  p_session text, p_full_name text, p_phone text, p_party_size int,
  p_companions text default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'admin');
  -- l'admin peut ajouter un invité même si les inscriptions sont fermées
  return private.insert_guest(p_full_name, p_phone, p_party_size, p_companions, null, false);
end;
$$;

create or replace function public.admin_update_guest(
  p_session text, p_id uuid, p_full_name text, p_phone text,
  p_party_size int, p_companions text, p_checked_in_count int
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_phone text := private.normalize_phone(p_phone);
begin
  perform private.require_session(p_session, 'admin');
  if v_phone is null then return jsonb_build_object('status', 'invalid_phone'); end if;
  if p_party_size is null or p_party_size not between 1 and 10 then
    return jsonb_build_object('status', 'invalid', 'field', 'party_size');
  end if;
  if p_checked_in_count is null or p_checked_in_count not between 0 and p_party_size then
    return jsonb_build_object('status', 'invalid', 'field', 'checked_in_count');
  end if;
  update public.guests set
    full_name = regexp_replace(trim(p_full_name), '\s+', ' ', 'g'),
    phone = v_phone,
    party_size = p_party_size,
    companions = nullif(trim(coalesce(p_companions, '')), ''),
    checked_in_count = p_checked_in_count,
    first_checked_in_at = case when p_checked_in_count = 0 then null else first_checked_in_at end,
    last_checked_in_at  = case when p_checked_in_count = 0 then null else last_checked_in_at end
  where id = p_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  return jsonb_build_object('status', 'ok');
exception
  when unique_violation then return jsonb_build_object('status', 'duplicate');
  when check_violation  then return jsonb_build_object('status', 'invalid');
end;
$$;

create or replace function public.admin_delete_guest(p_session text, p_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'admin');
  delete from public.guests where id = p_id;
  return jsonb_build_object('status', case when found then 'ok' else 'not_found' end);
end;
$$;

create or replace function public.admin_update_settings(
  p_session text, p_capacity int, p_max_party_size int,
  p_rsvp_open boolean, p_rsvp_deadline timestamptz
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'admin');
  if p_capacity is null or p_capacity < 0
     or p_max_party_size is null or p_max_party_size not between 1 and 10 then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.settings set
    capacity = p_capacity, max_party_size = p_max_party_size,
    rsvp_open = coalesce(p_rsvp_open, rsvp_open),
    rsvp_deadline = p_rsvp_deadline, updated_at = now()
  where id = 1;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------
--  Droits d'exécution
-- ---------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;

revoke execute on all functions in schema public from public;
grant execute on function
  public.get_public_status(),
  public.register_guest(text, text, int, text, text, text),
  public.get_ticket(text),
  public.find_ticket_by_phone(text),
  public.staff_login(text, text),
  public.staff_logout(text),
  public.staff_check(text),
  public.scan_ticket(text, text),
  public.check_in(text, text, int, uuid, timestamptz),
  public.search_guests(text, text),
  public.get_live_stats(text),
  public.hostess_snapshot(text),
  public.admin_overview(text),
  public.admin_add_guest(text, text, text, int, text),
  public.admin_update_guest(text, uuid, text, text, int, text, int),
  public.admin_delete_guest(text, uuid),
  public.admin_update_settings(text, int, int, boolean, timestamptz)
to anon, authenticated;
