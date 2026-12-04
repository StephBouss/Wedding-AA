-- =====================================================================
--  Code personnel des hôtesses : le code généré par les mariés est
--  PROVISOIRE. À la première connexion, l'hôtesse doit choisir son propre
--  code à 6 chiffres ; tant qu'elle ne l'a pas fait, aucune session n'est
--  ouverte (pas d'accès au scanner).
-- =====================================================================

alter table public.hostesses add column pin_temporary boolean not null default false;
-- Les codes déjà générés l'ont été par les mariés : ils sont provisoires
update public.hostesses set pin_temporary = true where pin_hash is not null;

-- Ouvre une session (jeton renvoyé une seule fois, stocké haché)
create function private.open_session(p_role text, p_hostess_id smallint)
returns jsonb language plpgsql volatile
set search_path = public, extensions, pg_temp
as $$
declare v_session text := private.random_token(32); v_exp timestamptz; h public.hostesses;
begin
  delete from public.staff_sessions where expires_at < now();
  v_exp := now() + case p_role when 'admin' then interval '7 days' else interval '18 hours' end;
  insert into public.staff_sessions (token_hash, role, expires_at, hostess_id)
  values (private.sha256(v_session), p_role, v_exp, p_hostess_id);
  select * into h from public.hostesses where id = p_hostess_id;
  return jsonb_build_object('status', 'ok', 'session', v_session, 'role', p_role, 'expires_at', v_exp,
    'hostess', case when h.id is null then null else jsonb_build_object('id', h.id, 'name', h.name) end);
end;
$$;

-- Trop de PIN erronés depuis cette IP (ou au total) ?
create function private.pin_blocked()
returns boolean language sql stable
set search_path = public, extensions, pg_temp
as $$
  select (select count(*) from public.rate_limits
           where bucket = 'pinfail:' || private.client_ip()
             and created_at > now() - interval '15 minutes') >= 10
      or (select count(*) from public.rate_limits
           where bucket like 'pinfail:%' and created_at > now() - interval '1 hour') >= 100;
$$;

create function private.pin_failed()
returns void language sql volatile
set search_path = public, extensions, pg_temp
as $$ insert into public.rate_limits (bucket) values ('pinfail:' || private.client_ip()); $$;

-- Code trop facile à deviner : 6 chiffres identiques ou suite (123456, 987654…)
create function private.weak_pin(p text)
returns boolean language sql immutable
as $$
  select p ~ '^(\d)\1{5}$'
      or position(p in '01234567890123456789') > 0
      or position(p in '98765432109876543210') > 0;
$$;

revoke execute on function private.open_session(text, smallint) from public, anon, authenticated;
revoke execute on function private.pin_blocked() from public, anon, authenticated;
revoke execute on function private.pin_failed() from public, anon, authenticated;
revoke execute on function private.weak_pin(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Connexion : un code provisoire ne donne pas de session
-- ---------------------------------------------------------------------
create or replace function public.staff_login(p_role text, p_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare s public.settings; h public.hostesses;
begin
  if p_role not in ('hostess', 'admin') then
    return jsonb_build_object('status', 'invalid');
  end if;
  if private.pin_blocked() then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_role = 'admin' then
    select * into s from public.settings where id = 1;
    if s.admin_pin_hash is null then
      return jsonb_build_object('status', 'not_configured');
    end if;
    if extensions.crypt(coalesce(p_pin, ''), s.admin_pin_hash) <> s.admin_pin_hash then
      perform private.pin_failed();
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
    perform private.pin_failed();
    return jsonb_build_object('status', 'invalid_pin');
  end if;
  if h.pin_temporary then
    -- première connexion : l'hôtesse doit d'abord choisir son code
    return jsonb_build_object('status', 'change_required', 'hostess', jsonb_build_object('id', h.id, 'name', h.name));
  end if;
  return private.open_session('hostess', h.id);
end;
$$;

-- ---------------------------------------------------------------------
--  Première connexion : l'hôtesse remplace le code provisoire par le sien
-- ---------------------------------------------------------------------
create function public.hostess_set_pin(p_pin text, p_new_pin text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare h public.hostesses;
begin
  if private.pin_blocked() then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  -- un seul changement de code à la fois (unicité des codes)
  perform pg_advisory_xact_lock(hashtext('wedding-hostess-pins'));

  select * into h from public.hostesses
   where pin_hash is not null and pin_temporary
     and extensions.crypt(coalesce(p_pin, ''), pin_hash) = pin_hash
   limit 1
   for update;
  if not found then
    perform private.pin_failed();
    return jsonb_build_object('status', 'invalid_pin');
  end if;

  if coalesce(p_new_pin, '') !~ '^\d{6}$' then
    return jsonb_build_object('status', 'invalid_format');
  end if;
  if p_new_pin = p_pin or private.weak_pin(p_new_pin) then
    return jsonb_build_object('status', 'weak');
  end if;
  -- déjà le code d'une autre hôtesse : même réponse qu'un code trop simple,
  -- et compté comme un échec (on ne peut pas sonder les codes des autres)
  if exists (select 1 from public.hostesses
              where id <> h.id and pin_hash is not null
                and extensions.crypt(p_new_pin, pin_hash) = pin_hash) then
    perform private.pin_failed();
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
--  Admin : un code généré est provisoire
-- ---------------------------------------------------------------------
create or replace function public.admin_hostess_pin(p_session text, p_id int, p_action text)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions, pg_temp
as $$
declare v_pin text; v_try int := 0;
begin
  perform private.require_session(p_session, 'admin');
  if p_action not in ('generate', 'clear') then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtext('wedding-hostess-pins'));
  perform 1 from public.hostesses where id = p_id for update;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  if p_action = 'clear' then
    update public.hostesses set pin_hash = null, pin_set_at = null, pin_temporary = false where id = p_id;
  else
    loop
      v_try := v_try + 1;
      v_pin := lpad((abs(('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
      exit when not private.weak_pin(v_pin) and not exists (
        select 1 from public.hostesses
         where id <> p_id and pin_hash is not null and extensions.crypt(v_pin, pin_hash) = pin_hash);
      if v_try >= 20 then return jsonb_build_object('status', 'error'); end if;
    end loop;
    update public.hostesses
       set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 8)),
           pin_temporary = true, pin_set_at = now()
     where id = p_id;
  end if;

  delete from public.staff_sessions where hostess_id = p_id;
  return jsonb_build_object('status', 'ok', 'pin', v_pin);
end;
$$;

create or replace function private.hostesses_json()
returns jsonb language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id, 'name', h.name,
    'pin_set', h.pin_hash is not null, 'pin_set_at', h.pin_set_at,
    -- true : code provisoire des mariés, pas encore remplacé par l'hôtesse
    'pin_temporary', h.pin_hash is not null and h.pin_temporary,
    'scans', (select count(*) from public.checkins c where c.hostess_id = h.id),
    'people', (select coalesce(sum(c.count), 0) from public.checkins c where c.hostess_id = h.id),
    'last_scan_at', (select max(c.scanned_at) from public.checkins c where c.hostess_id = h.id))
    order by h.id), '[]'::jsonb)
  from public.hostesses h;
$$;

revoke execute on function public.hostess_set_pin(text, text) from public;
grant execute on function public.hostess_set_pin(text, text) to anon, authenticated;
