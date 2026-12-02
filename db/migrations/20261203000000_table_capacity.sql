-- =====================================================================
--  Plan de salle : chaque table a un nombre de places limité (10).
--  Le serveur refuse de placer un invité à une table qui n'a plus assez
--  de places libres pour son billet, même si deux personnes valident en
--  même temps (verrou par table).
-- =====================================================================

alter table public.settings
  add column seats_per_table int not null default 10 check (seats_per_table between 1 and 100);

-- ---------------------------------------------------------------------
--  Clé d'une table : « Table 05 », « table 5 » et « 5 » sont la même
--  table ; « Honneur » et « honneur » aussi. Même règle que l'application
--  (src/lib/table.ts, tableKey).
-- ---------------------------------------------------------------------
create function private.table_key(t text)
returns text language sql immutable
as $$
  select case
    when v = '' then null
    when v ~ '^\d+$' then coalesce(nullif(ltrim(v, '0'), ''), '0')
    else lower(v) end
  from (select trim(regexp_replace(trim(coalesce(t, '')), '^table\s*', '', 'i')) as v) x
$$;

-- ---------------------------------------------------------------------
--  Places libres à une table, sans compter l'invité p_exclude.
--  Renvoie null si le billet tient, sinon { status: 'table_full', … }.
--  Le verrou (jusqu'à la fin de la transaction) empêche deux placements
--  simultanés à la même table de dépasser sa capacité.
-- ---------------------------------------------------------------------
create function private.check_table_room(p_table text, p_party int, p_exclude uuid)
returns jsonb language plpgsql volatile
set search_path = public, extensions, pg_temp
as $$
declare
  k text := private.table_key(p_table);
  v_seats int;
  v_taken int;
begin
  if k is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('wedding-table:' || k));
  select seats_per_table into v_seats from public.settings where id = 1;
  select coalesce(sum(party_size), 0) into v_taken
    from public.guests
   where private.table_key(table_number) = k and id is distinct from p_exclude;
  if v_taken + coalesce(p_party, 1) > v_seats then
    return jsonb_build_object('status', 'table_full', 'field', 'table_number',
      'table', trim(p_table), 'free', greatest(v_seats - v_taken, 0), 'seats', v_seats);
  end if;
  return null;
end;
$$;

revoke execute on function private.table_key(text) from public, anon, authenticated;
revoke execute on function private.check_table_room(text, int, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Ajout par l'admin : la table doit avoir la place
-- ---------------------------------------------------------------------
create or replace function public.admin_add_guest(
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
  r := private.check_table_room(p_table_number, p_party_size, null);
  if r is not null then return r; end if;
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

-- ---------------------------------------------------------------------
--  Modification : contrôle seulement si l'invité change de table ou
--  prend plus de places (on peut toujours corriger son nom ou son
--  téléphone, même si sa table a été remplie entre-temps).
-- ---------------------------------------------------------------------
create or replace function public.admin_update_guest(
  p_session text, p_id uuid, p_full_name text, p_phone text,
  p_party_size int, p_companions text, p_checked_in_count int,
  p_table_number text default null,
  -- true : valider le billet · false : le remettre en attente · null : inchangé
  p_confirmed boolean default null
) returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_phone text := private.normalize_phone(p_phone);
  old public.guests;
  v_full jsonb;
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

  select * into old from public.guests where id = p_id for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if not (private.table_key(old.table_number) is not distinct from private.table_key(p_table_number)
          and p_party_size <= old.party_size) then
    v_full := private.check_table_room(p_table_number, p_party_size, p_id);
    if v_full is not null then return v_full; end if;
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
  return jsonb_build_object('status', 'ok');
exception
  when unique_violation then return jsonb_build_object('status', 'duplicate');
  when check_violation  then return jsonb_build_object('status', 'invalid');
end;
$$;

-- ---------------------------------------------------------------------
--  Tableau de bord : expose le nombre de places par table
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
      'seats_per_table', s.seats_per_table,
      'hostess_pin_set', s.hostess_pin_hash is not null),
    'guests', coalesce((select jsonb_agg(private.guest_json(g, true) order by g.created_at desc)
                          from public.guests g), '[]'::jsonb),
    'invitations', coalesce((select jsonb_agg(private.invitation_json(i) order by i.created_at desc)
                               from public.invitations i), '[]'::jsonb));
end;
$$;
