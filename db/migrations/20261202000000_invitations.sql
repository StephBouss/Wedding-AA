-- =====================================================================
--  Invitations personnelles, places, tables et validation des billets :
--  c'est l'administrateur qui décide.
--
--  1. L'invité ne choisit plus le nombre de places : toute inscription
--     donne 1 place, sans accompagnant (p_party_size et p_companions sont
--     ignorés, gardés pour la compatibilité avec la passerelle /api/rpc).
--  2. Numéro de table, attribué par l'administrateur (1 à 30 caractères :
--     « 12 » ou « Honneur »). Visible sur le billet et par les hôtesses.
--  3. Validation : une inscription est « en attente » jusqu'à ce que
--     l'administrateur la valide (avec une table). Un billet en attente n'a
--     pas de QR code et est refusé à l'entrée.
--  4. Invitations : l'administrateur crée un lien personnel par invité.
--     Un lien ne sert qu'à UNE inscription ; transféré après usage, il ne
--     donne accès à rien (ni formulaire, ni billet).
-- =====================================================================

-- ---------------------------------------------------------------------
--  2. Numéro de table
-- ---------------------------------------------------------------------
alter table public.guests
  add column table_number text check (char_length(table_number) between 1 and 30);

-- ---------------------------------------------------------------------
--  3. Validation par l'administrateur
-- ---------------------------------------------------------------------
alter table public.guests add column confirmed_at timestamptz;
-- Les billets déjà émis restent valables
update public.guests set confirmed_at = created_at where confirmed_at is null;

-- ---------------------------------------------------------------------
--  4. Invitations personnelles (lien à usage unique)
-- ---------------------------------------------------------------------
create table public.invitations (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  -- « Tante Marie », « Collègue de Steph »… : visible par l'admin seulement
  label      text check (char_length(label) between 1 and 80),
  created_at timestamptz not null default now(),
  used_at    timestamptz,
  guest_id   uuid unique references public.guests(id) on delete set null
);
alter table public.invitations enable row level security;
revoke all on public.invitations from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Données renvoyées
-- ---------------------------------------------------------------------

create or replace function private.guest_json(g public.guests, include_private boolean default false)
returns jsonb language sql stable
as $$
  select jsonb_build_object(
    'id', g.id,
    'token', g.token,
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'table_number', g.table_number,
    'confirmed', g.confirmed_at is not null,
    'checked_in_count', g.checked_in_count,
    'remaining', g.party_size - g.checked_in_count,
    'first_checked_in_at', g.first_checked_in_at,
    'last_checked_in_at', g.last_checked_in_at
  ) || case when include_private then jsonb_build_object(
    'phone', g.phone,
    'message', g.message,
    'created_at', g.created_at,
    'confirmed_at', g.confirmed_at,
    'invitation_label', (select i.label from public.invitations i where i.guest_id = g.id)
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
    'full_name', g.full_name,
    'party_size', g.party_size,
    'companions', g.companions,
    'table_number', g.table_number,
    'confirmed', g.confirmed_at is not null,
    'checked_in_count', g.checked_in_count
  );
end;
$$;

-- Les fonctions admin gagnent un paramètre p_table_number (facultatif, en
-- dernier) : on remplace l'ancienne signature.
drop function public.admin_add_guest(text, text, text, int, text);
drop function public.admin_update_guest(text, uuid, text, text, int, text, int);

create function public.admin_add_guest(
  p_session text, p_full_name text, p_phone text, p_party_size int,
  p_companions text default null, p_table_number text default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare r jsonb;
begin
  perform private.require_session(p_session, 'admin');
  if char_length(trim(coalesce(p_table_number, ''))) > 30 then
    return jsonb_build_object('status', 'invalid', 'field', 'table_number');
  end if;
  -- l'admin peut ajouter un invité même si les inscriptions sont fermées
  r := private.insert_guest(p_full_name, p_phone, p_party_size, p_companions, null, false);
  if r->>'status' = 'ok' then
    -- ajouté par l'admin : billet validé d'office
    update public.guests set table_number = nullif(trim(coalesce(p_table_number, '')), ''),
                             confirmed_at = now()
    where token = r->>'token';
  end if;
  return r;
end;
$$;

create function public.admin_update_guest(
  p_session text, p_id uuid, p_full_name text, p_phone text,
  p_party_size int, p_companions text, p_checked_in_count int,
  p_table_number text default null,
  -- true : valider le billet · false : le remettre en attente · null : inchangé
  p_confirmed boolean default null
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
  if char_length(trim(coalesce(p_table_number, ''))) > 30 then
    return jsonb_build_object('status', 'invalid', 'field', 'table_number');
  end if;
  -- on ne valide pas un billet sans lui avoir attribué de table
  if p_confirmed and trim(coalesce(p_table_number, '')) = '' then
    return jsonb_build_object('status', 'invalid', 'field', 'table_number', 'reason', 'required');
  end if;
  update public.guests set
    full_name = regexp_replace(trim(p_full_name), '\s+', ' ', 'g'),
    phone = v_phone,
    party_size = p_party_size,
    companions = nullif(trim(coalesce(p_companions, '')), ''),
    table_number = nullif(trim(coalesce(p_table_number, '')), ''),
    checked_in_count = p_checked_in_count,
    confirmed_at = case
      when p_confirmed is null then confirmed_at
      when p_confirmed then coalesce(confirmed_at, now())
      else null end,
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

-- ---------------------------------------------------------------------
--  Scanner : un billet en attente n'entre pas
-- ---------------------------------------------------------------------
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
      when g.confirmed_at is null then 'pending'
      when g.checked_in_count = 0 then 'valid'
      when g.checked_in_count < g.party_size then 'partial'
      else 'complete' end,
    'guest', private.guest_json(g));
end;
$$;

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

  insert into public.checkins (guest_id, count, client_id, scanned_at)
  values (g.id, p_count, p_client_id, v_at);

  return jsonb_build_object('status', 'ok', 'guest', private.guest_json(g));
end;
$$;

-- ---------------------------------------------------------------------
--  Invitations : fonctions
-- ---------------------------------------------------------------------
create function private.invitation_json(i public.invitations)
returns jsonb language sql stable
set search_path = public, extensions, pg_temp
as $$
  select jsonb_build_object(
    'id', i.id, 'code', i.code, 'label', i.label,
    'created_at', i.created_at, 'used_at', i.used_at, 'guest_id', i.guest_id,
    'guest_name', (select g.full_name from public.guests g where g.id = i.guest_id));
$$;
revoke execute on function private.invitation_json(public.invitations) from public, anon, authenticated;

-- État d'un lien (aucune donnée personnelle). Les codes font 128 bits :
-- impossibles à deviner, inutile de limiter le nombre d'essais.
create function public.get_invitation(p_code text)
returns jsonb language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare i public.invitations;
begin
  select * into i from public.invitations where code = coalesce(p_code, '');
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if i.used_at is not null then return jsonb_build_object('status', 'used'); end if;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- Inscription : uniquement avec un lien d'invitation encore libre.
-- Le lien est verrouillé (FOR UPDATE) puis consommé dans la même
-- transaction : deux personnes ne peuvent pas s'inscrire avec le même lien.
drop function public.register_guest(text, text, int, text, text, text);
create function public.register_guest(
  p_full_name text, p_phone text, p_party_size int default 1,
  p_companions text default null, p_message text default null,
  p_website text default null, p_invite_code text default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare i public.invitations; r jsonb;
begin
  if coalesce(p_website, '') <> '' then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit('register:' || private.client_ip(), 30, interval '10 minutes') then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  select * into i from public.invitations where code = coalesce(p_invite_code, '') for update;
  if not found then return jsonb_build_object('status', 'invalid_invite'); end if;
  if i.used_at is not null then return jsonb_build_object('status', 'invite_used'); end if;

  r := private.insert_guest(p_full_name, p_phone, 1, null, p_message, true);
  if r->>'status' = 'ok' then
    update public.invitations
       set used_at = now(),
           guest_id = (select g.id from public.guests g where g.token = r->>'token')
     where id = i.id;
  end if;
  return r;
end;
$$;

create function public.admin_create_invitation(p_session text, p_label text default null)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_label text := nullif(regexp_replace(trim(coalesce(p_label, '')), '\s+', ' ', 'g'), '');
  i public.invitations;
begin
  perform private.require_session(p_session, 'admin');
  if char_length(v_label) > 80 then
    return jsonb_build_object('status', 'invalid', 'field', 'label');
  end if;
  insert into public.invitations (code, label)
  values (private.random_token(16), v_label)   -- 128 bits, 22 caractères
  returning * into i;
  return jsonb_build_object('status', 'ok', 'invitation', private.invitation_json(i));
end;
$$;

-- Seul un lien encore libre peut être supprimé (révoqué)
create function public.admin_delete_invitation(p_session text, p_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform private.require_session(p_session, 'admin');
  delete from public.invitations where id = p_id and used_at is null;
  if found then return jsonb_build_object('status', 'ok'); end if;
  if exists (select 1 from public.invitations where id = p_id) then
    return jsonb_build_object('status', 'used');
  end if;
  return jsonb_build_object('status', 'not_found');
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
      'hostess_pin_set', s.hostess_pin_hash is not null),
    'guests', coalesce((select jsonb_agg(private.guest_json(g, true) order by g.created_at desc)
                          from public.guests g), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(private.invitation_json(i) order by i.created_at desc)
                               from public.invitations i), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
--  Droits : une nouvelle fonction est exécutable par PUBLIC par défaut
-- ---------------------------------------------------------------------
revoke execute on function
  public.get_invitation(text),
  public.register_guest(text, text, int, text, text, text, text),
  public.admin_add_guest(text, text, text, int, text, text),
  public.admin_update_guest(text, uuid, text, text, int, text, int, text, boolean),
  public.admin_create_invitation(text, text),
  public.admin_delete_invitation(text, uuid)
from public;
grant execute on function
  public.get_invitation(text),
  public.register_guest(text, text, int, text, text, text, text),
  public.admin_add_guest(text, text, text, int, text, text),
  public.admin_update_guest(text, uuid, text, text, int, text, int, text, boolean),
  public.admin_create_invitation(text, text),
  public.admin_delete_invitation(text, uuid)
to anon, authenticated;
