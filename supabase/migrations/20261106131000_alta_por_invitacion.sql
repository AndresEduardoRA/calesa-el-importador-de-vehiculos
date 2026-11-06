-- (4a) Alta sólo por invitación (docs/DECISIONES.md, 2026-11-06; docs/PLAN.md, «auth — (4a)»).
--
-- El problema. Con `app_settings.registration_open = true` cualquiera con Google conseguía cuenta: el primer ingreso insertaba en
-- `auth.users`, `handle_new_user` creaba el perfil con el rol por defecto (advisor) y los triggers de `profiles` lo metían en la
-- cola de asesores de la web y le sembraban un embudo. Con el registro cerrado (producción) el trigger
-- `trg_block_signup_when_closed` frenaba TODA alta, también una invitación.
--
-- Qué hace, por partes (un solo BEGIN … COMMIT):
--   1. `team_invitations`: quién invitó a quién, con qué rol base. La escriben sólo las RPC (no hay política de escritura).
--      El rol elegido vive acá y nunca en `user_metadata`: el propio usuario lo edita con `updateUser({ data })`.
--   2. Cuatro RPC `SECURITY DEFINER` con el gate de `rbac_grant_role` (`rbac.user_role.write` + dominancia del rol):
--      `team_invitation_create`, `_resend`, `_mark_sent`, `_revoke`. Un valor esperado viejo (ya no está pendiente) levanta PT409.
--   3. El perfil nace AL ACEPTAR, no al crearse el usuario de auth: `_accept_team_invitation` lo crea con el rol de la invitación.
--      Lo llaman `handle_new_user` (usuario que nace ya confirmado) y `accept_team_invitation_on_confirm` (GoTrue `Confirm()`
--      hace `UPDATE auth.users SET email_confirmed_at`, tanto al verificar el enlace como al vincular Google). Así un invitado
--      pendiente no entra a la cola de la web, no recibe embudo y no aparece en Equipo.
--   4. `auth.users` sólo admite altas con una invitación pendiente para ese correo (segunda pared tras `enable_signup = false`:
--      cubre `admin.createUser`, el «Invite user» del panel de Supabase y a quien reabra el alta por error). Los seeds, que
--      insertan por SQL, pasan con `SET LOCAL ip.alta_sin_invitacion = 'on'`; GoTrue nunca lo fija.
--      ⚠ El trigger NO se borra: `auth.users` es de `supabase_auth_admin` y `postgres` sólo tiene el privilegio TRIGGER, no es
--      dueño (DROP TRIGGER exige serlo). Se reemplaza el CUERPO de `block_signup_when_closed()` y la función se renombra a
--      `auth_users_require_invitation()`; el trigger apunta por OID y conserva su nombre viejo `trg_block_signup_when_closed`.
--   5. Se van `get_registration_open()` (el sitio público no la usa: docs/DECISIONES.md, 2026-11-06) y la columna
--      `app_settings.registration_open`. `anon` queda sin ninguna función SECURITY DEFINER de `public`.
--
-- Depende de 20261106130000 (los valores de `log_action`). Producción: aplicarla DESPUÉS de aquélla y ANTES del código.

BEGIN;

-- ── 1. La tabla ──────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE public.team_invitations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  email text NOT NULL,
  role_id uuid NOT NULL,
  invited_by uuid,
  user_id uuid,
  status text DEFAULT 'pending' NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  last_sent_at timestamp with time zone DEFAULT now() NOT NULL,
  send_count integer DEFAULT 1 NOT NULL,
  accepted_at timestamp with time zone,
  revoked_at timestamp with time zone,
  revoked_by uuid,
  revoke_reason text,
  CONSTRAINT team_invitations_pkey PRIMARY KEY (id),
  CONSTRAINT team_invitations_email_format CHECK (
    email = lower(btrim(email))
    AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  CONSTRAINT team_invitations_status_check CHECK (status IN ('pending', 'accepted', 'revoked')),
  CONSTRAINT team_invitations_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.roles(id),
  CONSTRAINT team_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT team_invitations_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT team_invitations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL
);

ALTER TABLE public.team_invitations OWNER TO postgres;

COMMENT ON TABLE public.team_invitations IS 'Invitaciones al equipo (alta sólo por invitación, docs/DECISIONES.md 2026-11-06). Una fila por invitación; el rol base elegido vive acá y NUNCA se lee de user_metadata. La escriben sólo team_invitation_create/_resend/_mark_sent/_revoke y _accept_team_invitation (sin política de escritura). `email` va en minúsculas (CHECK); `user_id` se enlaza cuando GoTrue crea el usuario de auth.';

-- Una sola pendiente por correo (y es la que busca el alta: igualdad sobre la columna normalizada, sin ILIKE).
CREATE UNIQUE INDEX team_invitations_pending_email_key ON public.team_invitations (email) WHERE status = 'pending';
-- El listado de Equipo: pendientes, la más reciente primero, paginadas con .range().
CREATE INDEX team_invitations_pending_order ON public.team_invitations (created_at DESC, id DESC) WHERE status = 'pending';
-- Aceptar: la pendiente de un usuario de auth.
CREATE INDEX team_invitations_pending_user ON public.team_invitations (user_id) WHERE status = 'pending' AND user_id IS NOT NULL;

ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "team_invitations: leer" ON public.team_invitations
  FOR SELECT TO authenticated
  USING ((SELECT public.has_permission('rbac.user_role.write')));

CREATE POLICY "team_invitations: no bloqueado (leer)" ON public.team_invitations
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

REVOKE ALL ON TABLE public.team_invitations FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.team_invitations FROM authenticated;

-- ── 2. Aceptar: el perfil nace con el rol de la invitación ───────────────────────────────────────────────────────────────
CREATE FUNCTION public._accept_team_invitation(p_user_id uuid, p_email text, p_meta jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_inv      public.team_invitations%rowtype;
  v_role_key text;
begin
  -- Quien ya tiene perfil no necesita invitación (un usuario previo sin confirmar, el «recuperar contraseña» de la 4b).
  if exists (select 1 from public.profiles p where p.id = p_user_id) then
    return;
  end if;

  -- FOR UPDATE: revocar y aceptar a la vez no pueden ganar los dos.
  select i.* into v_inv
    from public.team_invitations i
   where i.status = 'pending'
     and (i.user_id = p_user_id or (i.user_id is null and i.email = v_email))
   order by i.created_at, i.id
   limit 1
     for update;

  if not found then
    raise exception 'alta_solo_por_invitacion: no hay una invitación pendiente para este correo.'
      using hint = 'La invitación se revocó o nunca existió. Pídele al administrador una nueva.';
  end if;

  select r."key" into v_role_key from public.roles r where r.id = v_inv.role_id;

  -- Nombre y avatar salen del metadata (visibles y editables en /perfil). El ROL, jamás.
  insert into public.profiles (id, email, full_name, avatar_url, role)
  values (
    p_user_id,
    p_email,
    coalesce(nullif(btrim(p_meta->>'full_name'), ''), split_part(v_email, '@', 1)),
    p_meta->>'avatar_url',
    v_role_key::public.user_role
  );

  update public.team_invitations
     set status = 'accepted', accepted_at = now(), user_id = p_user_id
   where id = v_inv.id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('team_invitation_accepted', p_user_id, 'team_invitations', v_inv.id,
          jsonb_build_object('email', v_email, 'role', v_role_key));
end;
$$;

ALTER FUNCTION public._accept_team_invitation(uuid, text, jsonb) OWNER TO postgres;
COMMENT ON FUNCTION public._accept_team_invitation(uuid, text, jsonb) IS 'INTERNA: crea el perfil de un usuario de auth con el rol de su invitación pendiente (FOR UPDATE), la marca aceptada y audita. Sin invitación pendiente LEVANTA: así la verificación del enlace falla y una invitación revocada no sirve. Si el usuario ya tiene perfil no hace nada. La llaman handle_new_user y accept_team_invitation_on_confirm; sin EXECUTE para nadie más.';
REVOKE ALL ON FUNCTION public._accept_team_invitation(uuid, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._accept_team_invitation(uuid, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public._accept_team_invitation(uuid, text, jsonb) FROM authenticated;

CREATE FUNCTION public.accept_team_invitation_on_confirm() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public._accept_team_invitation(new.id, new.email, new.raw_user_meta_data);
  return null;
end;
$$;

ALTER FUNCTION public.accept_team_invitation_on_confirm() OWNER TO postgres;
COMMENT ON FUNCTION public.accept_team_invitation_on_confirm() IS 'Trigger AFTER UPDATE OF email_confirmed_at en auth.users (sólo cuando pasa de NULL a un valor): GoTrue Confirm() lo dispara al verificar el enlace de invitación o al vincular una cuenta de Google verificada. Acepta la invitación pendiente.';
REVOKE ALL ON FUNCTION public.accept_team_invitation_on_confirm() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_team_invitation_on_confirm() FROM anon;
REVOKE ALL ON FUNCTION public.accept_team_invitation_on_confirm() FROM authenticated;

CREATE TRIGGER trg_accept_team_invitation_on_confirm
  AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  WHEN (old.email_confirmed_at IS NULL AND new.email_confirmed_at IS NOT NULL)
  EXECUTE FUNCTION public.accept_team_invitation_on_confirm();

-- ── 3. handle_new_user: sin invitación pendiente ya no nace un perfil «advisor» ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_email text := lower(btrim(coalesce(new.email, '')));
begin
  -- Hay invitación pendiente: se enlaza el usuario de auth y el perfil NACE AL ACEPTAR (con el rol de la invitación). Si el
  -- usuario ya nace confirmado (admin.createUser con email_confirm, o «Create user» del panel de Supabase) no habrá un UPDATE
  -- posterior: se acepta en el acto.
  if exists (select 1 from public.team_invitations i where i.status = 'pending' and i.email = v_email) then
    update public.team_invitations
       set user_id = new.id
     where status = 'pending' and email = v_email and user_id is distinct from new.id;
    if new.email_confirmed_at is not null then
      perform public._accept_team_invitation(new.id, new.email, new.raw_user_meta_data);
    end if;
    return new;
  end if;

  -- Sin invitación sólo llegan acá los seeds (SET LOCAL ip.alta_sin_invitacion); el BEFORE INSERT ya rechazó el resto.
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon;

-- ── 4. La segunda pared: auth.users sólo admite altas con invitación ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.block_signup_when_closed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_email text := lower(btrim(coalesce(new.email, '')));
begin
  if current_setting('ip.alta_sin_invitacion', true) = 'on' then
    return new;
  end if;

  if exists (select 1 from public.team_invitations i where i.status = 'pending' and i.email = v_email) then
    return new;
  end if;

  raise exception 'alta_solo_por_invitacion'
    using hint = 'El panel es sólo por invitación: un dueño o admin invita desde Configuración › Equipo.';
end;
$$;

ALTER FUNCTION public.block_signup_when_closed() RENAME TO auth_users_require_invitation;
COMMENT ON FUNCTION public.auth_users_require_invitation() IS 'BEFORE INSERT en auth.users (el trigger conserva su nombre viejo, trg_block_signup_when_closed: auth.users no es de postgres y DROP TRIGGER exige ser dueño). Sólo deja insertar con una invitación pendiente para ese correo, o con ip.alta_sin_invitacion = on (los seeds). Segunda pared tras auth.enable_signup = false.';
REVOKE ALL ON FUNCTION public.auth_users_require_invitation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auth_users_require_invitation() FROM anon;
REVOKE ALL ON FUNCTION public.auth_users_require_invitation() FROM authenticated;

-- ── 5. Las RPC de Equipo ─────────────────────────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.team_invitation_create(p_email text, p_role_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_role    public.roles%rowtype;
  v_keys    text[];
  v_profile record;
  v_auth    record;
  v_id      uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Escribe un correo válido.' using errcode = '22023';
  end if;

  select r.* into v_role from public.roles r where r.id = p_role_id;
  if not found then
    raise exception 'El rol no existe.' using errcode = '22023';
  end if;
  if not v_role.is_system then
    raise exception 'Sólo se puede invitar con un rol base (Dueño, Administrador o Asesor). Los roles adicionales se agregan después de que acepte.'
      using errcode = '22023';
  end if;

  select coalesce(array_agg(rp.permission_key), array[]::text[]) into v_keys
    from public.role_permissions rp where rp.role_id = p_role_id;
  perform public.rbac_assert_dominates_keys(v_keys, format('invitar con el rol "%s"', v_role.name));

  -- profiles es una tabla acotada por diseño (el equipo: decenas de filas), sin índice sobre lower(email).
  select p.id, p.is_blocked into v_profile from public.profiles p where lower(p.email) = v_email limit 1;
  if found then
    if v_profile.is_blocked then
      raise exception 'Esa persona ya tiene una cuenta y está bloqueada. Desbloquéala desde la lista del equipo.';
    end if;
    raise exception 'Esa persona ya tiene una cuenta activa en el equipo.';
  end if;

  if exists (select 1 from public.team_invitations i where i.status = 'pending' and i.email = v_email) then
    raise exception 'Ya hay una invitación pendiente para ese correo. Reenvíala desde la lista.';
  end if;

  -- GoTrue guarda el correo en minúsculas: igualdad sobre el índice único de auth.users.
  select u.id, u.email_confirmed_at into v_auth from auth.users u where u.email = v_email limit 1;
  if found and v_auth.email_confirmed_at is not null then
    raise exception 'Ese correo ya tiene un usuario de acceso sin perfil en el equipo. Contacta a soporte antes de invitarlo.';
  end if;

  begin
    insert into public.team_invitations (email, role_id, invited_by, user_id)
    values (v_email, p_role_id, auth.uid(), case when found then v_auth.id else null end)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay una invitación pendiente para ese correo. Reenvíala desde la lista.';
  end;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('team_invitation_created', auth.uid(), 'team_invitations', v_id,
          jsonb_build_object('email', v_email, 'role', v_role."key"));

  return v_id;
end;
$$;

ALTER FUNCTION public.team_invitation_create(text, uuid) OWNER TO postgres;
COMMENT ON FUNCTION public.team_invitation_create(text, uuid) IS 'Invita a una persona con un ROL BASE. Gate: rbac.user_role.write + dominancia del rol (42501 si el invitador no lo domina, la misma regla de rbac_grant_role). Rechaza con mensaje en español: correo inválido, cuenta activa o bloqueada, invitación pendiente, usuario de auth confirmado sin perfil. Devuelve el id; el correo lo manda la action con el cliente de servicio DESPUÉS de esta llamada.';
REVOKE ALL ON FUNCTION public.team_invitation_create(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.team_invitation_create(text, uuid) FROM anon;
GRANT ALL ON FUNCTION public.team_invitation_create(text, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.team_invitation_create(text, uuid) TO service_role;

CREATE FUNCTION public.team_invitation_resend(p_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_inv  public.team_invitations%rowtype;
  v_role public.roles%rowtype;
  v_keys text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  select i.* into v_inv from public.team_invitations i where i.id = p_id for update;
  if not found then
    raise exception 'La invitación no existe.' using errcode = '22023';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'La invitación ya no está pendiente. Recarga la lista.' using errcode = 'PT409';
  end if;

  select r.* into v_role from public.roles r where r.id = v_inv.role_id;
  select coalesce(array_agg(rp.permission_key), array[]::text[]) into v_keys
    from public.role_permissions rp where rp.role_id = v_inv.role_id;
  perform public.rbac_assert_dominates_keys(v_keys, format('reenviar la invitación con el rol "%s"', v_role.name));

  if v_inv.user_id is not null
     and exists (select 1 from auth.users u where u.id = v_inv.user_id and u.email_confirmed_at is not null) then
    raise exception 'La persona ya aceptó la invitación. Recarga la lista.' using errcode = 'PT409';
  end if;

  return v_inv.email;
end;
$$;

ALTER FUNCTION public.team_invitation_resend(uuid) OWNER TO postgres;
COMMENT ON FUNCTION public.team_invitation_resend(uuid) IS 'Valida un reenvío (gate, dominancia, sigue pendiente y sin confirmar; PT409 si no) y devuelve el correo. NO escribe: la action manda el correo y, si salió bien, llama a team_invitation_mark_sent.';
REVOKE ALL ON FUNCTION public.team_invitation_resend(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.team_invitation_resend(uuid) FROM anon;
GRANT ALL ON FUNCTION public.team_invitation_resend(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.team_invitation_resend(uuid) TO service_role;

CREATE FUNCTION public.team_invitation_mark_sent(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_email text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  update public.team_invitations
     set send_count = send_count + 1, last_sent_at = now()
   where id = p_id and status = 'pending'
  returning email into v_email;

  if not found then
    raise exception 'La invitación ya no está pendiente. Recarga la lista.' using errcode = 'PT409';
  end if;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('team_invitation_resent', auth.uid(), 'team_invitations', p_id, jsonb_build_object('email', v_email));
end;
$$;

ALTER FUNCTION public.team_invitation_mark_sent(uuid) OWNER TO postgres;
COMMENT ON FUNCTION public.team_invitation_mark_sent(uuid) IS 'Registra un reenvío que SALIÓ BIEN: suma send_count, last_sent_at = now() y audita. Va después del envío para que un correo fallido no deje «enviada hace 0 min».';
REVOKE ALL ON FUNCTION public.team_invitation_mark_sent(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.team_invitation_mark_sent(uuid) FROM anon;
GRANT ALL ON FUNCTION public.team_invitation_mark_sent(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.team_invitation_mark_sent(uuid) TO service_role;

CREATE FUNCTION public.team_invitation_revoke(p_id uuid, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_inv  public.team_invitations%rowtype;
  v_role public.roles%rowtype;
  v_keys text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  select i.* into v_inv from public.team_invitations i where i.id = p_id for update;
  if not found then
    raise exception 'La invitación no existe.' using errcode = '22023';
  end if;
  if v_inv.status = 'accepted' then
    raise exception 'La persona ya aceptó la invitación: bloquéala desde el equipo.' using errcode = 'PT409';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'La invitación ya no está pendiente. Recarga la lista.' using errcode = 'PT409';
  end if;

  select r.* into v_role from public.roles r where r.id = v_inv.role_id;
  select coalesce(array_agg(rp.permission_key), array[]::text[]) into v_keys
    from public.role_permissions rp where rp.role_id = v_inv.role_id;
  perform public.rbac_assert_dominates_keys(v_keys, format('revocar la invitación con el rol "%s"', v_role.name));

  update public.team_invitations
     set status = 'revoked', revoked_at = now(), revoked_by = auth.uid(), revoke_reason = p_reason
   where id = p_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('team_invitation_revoked', auth.uid(), 'team_invitations', p_id,
          jsonb_build_object('email', v_inv.email, 'role', v_role."key", 'reason', p_reason));

  return v_inv.user_id;
end;
$$;

ALTER FUNCTION public.team_invitation_revoke(uuid, text) OWNER TO postgres;
COMMENT ON FUNCTION public.team_invitation_revoke(uuid, text) IS 'Retira una invitación pendiente (gate + dominancia; PT409 si ya no está pendiente, con mensaje propio si ya la aceptaron). Devuelve el user_id de auth (o NULL) para que la action borre ese usuario con el cliente de servicio; aunque el borrado falle, _accept_team_invitation rechaza la aceptación.';
REVOKE ALL ON FUNCTION public.team_invitation_revoke(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.team_invitation_revoke(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public.team_invitation_revoke(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public.team_invitation_revoke(uuid, text) TO service_role;

-- ── 6. Se va el registro abierto ─────────────────────────────────────────────────────────────────────────────────────────
DROP FUNCTION public.get_registration_open();
ALTER TABLE public.app_settings DROP COLUMN registration_open;

UPDATE public.permissions
   SET enforced_at = enforced_at || ', fn:team_invitation_create, fn:team_invitation_resend, fn:team_invitation_mark_sent, fn:team_invitation_revoke'
 WHERE "key" = 'rbac.user_role.write';

COMMIT;
