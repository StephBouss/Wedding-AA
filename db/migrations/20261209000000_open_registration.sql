-- Lien d'invitation commun : la même adresse peut être envoyée à tous.
-- Sans code, l'inscription est ouverte (dans la limite des règles : date
-- limite, inscriptions ouvertes, capacité, un numéro = une inscription).
-- Le billet reste « en attente » tant que les mariés ne l'ont pas validé
-- (table + nombre de places) : c'est cette validation qui le rend valable.
-- Les liens personnels (/i/<code>) continuent de fonctionner.

create or replace function public.register_guest(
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
  -- Le lien commun circule dans les groupes WhatsApp : beaucoup d'invités
  -- peuvent partager la même adresse IP (réseau mobile), d'où une limite large.
  if not private.rate_limit('register:' || private.client_ip(), 60, interval '10 minutes') then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  -- Lien commun : toujours 1 place, les mariés ajustent à la validation
  if coalesce(p_invite_code, '') = '' then
    return private.insert_guest(p_full_name, p_phone, 1, null, p_message, true);
  end if;

  select * into i from public.invitations where code = p_invite_code for update;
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
