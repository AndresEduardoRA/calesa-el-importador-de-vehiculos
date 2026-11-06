/**
 * Alta sólo por invitación, medida por COMPORTAMIENTO (docs/DECISIONES.md, 2026-11-06; migración
 * `20261106131000_alta_por_invitacion.sql`).
 *
 * Lo que fija esta sonda y un test de texto no puede fijar:
 *   · el rol de la persona sale de LA INVITACIÓN (una tabla que sólo escriben las RPC), nunca de `raw_user_meta_data`:
 *     un metadata que dice `role: owner` no le da nada;
 *   · el dominio de roles se aplica en el servidor (un admin que invita con el rol de dueño recibe 42501);
 *   · `auth.users` no admite altas sin invitación pendiente (la segunda pared tras `enable_signup = false`);
 *   · el perfil nace AL ACEPTAR (al confirmar el correo), no al crearse el usuario de auth;
 *   · una invitación revocada no se puede aceptar.
 *
 * Corre como `supabase_admin` (superusuario del contenedor local) porque imita a GoTrue con `SET LOCAL ROLE
 * supabase_auth_admin`: `postgres` no puede asumir ese rol, y es el rol que de verdad inserta y confirma en `auth.users`.
 * Cada caso corre en una subtransacción que se deshace; la sonda entera termina en ROLLBACK. Sólo texto fijo: nada de uuids
 * ni de fechas.
 */
export interface InvitacionesProbeSnapshot {
  /** `caso/dato` → texto. */
  cells: Record<string, string>
}

export function invitacionesProbeSql(): string {
  return `
begin;

create temp table _sonda_inv (payload jsonb) on commit drop;

-- Llama una sentencia como un usuario de la app (rol authenticated + claims) y devuelve el resultado o 'err:<sqlstate>'.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql into v;
  exception when others then
    v := 'err:' || sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return coalesce(v, 'null');
end
$f$;

-- Lo mismo como GoTrue: el rol supabase_auth_admin, dueño de auth.users.
create function pg_temp.as_gotrue(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute 'set local role supabase_auth_admin';
  begin
    execute p_sql;
    v := 'ok';
  exception when others then
    v := 'err:' || sqlstate;
  end;
  execute 'reset role';
  return v;
end
$f$;

create function pg_temp.new_user(p_email text, p_meta jsonb, p_confirmed boolean) returns text language sql as $f$
  select pg_temp.as_gotrue(format(
    'insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at)
     values (gen_random_uuid(), ''00000000-0000-0000-0000-000000000000'', ''authenticated'', ''authenticated'', %L, %L::jsonb, %s)',
    p_email, p_meta::text, case when p_confirmed then 'now()' else 'null' end))
$f$;

create function pg_temp.confirm(p_email text) returns text language sql as $f$
  select pg_temp.as_gotrue(format('update auth.users set email_confirmed_at = now() where email = %L', p_email))
$f$;

do $sonda$
declare
  v_admin    uuid;
  v_advisor  uuid;
  v_advmail  text;
  v_r_owner  uuid;
  v_r_admin  uuid;
  v_r_adv    uuid;
  v_inv      uuid;
  v_res      jsonb := '{}'::jsonb;
  v_ret      text;
begin
  select id into v_admin   from public.profiles where role = 'admin'   and is_active and not is_blocked order by id limit 1;
  select id, email into v_advisor, v_advmail
                           from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_r_owner from public.roles where "key" = 'owner';
  select id into v_r_admin from public.roles where "key" = 'admin';
  select id into v_r_adv   from public.roles where "key" = 'advisor';
  if v_admin is null or v_advisor is null then
    raise exception 'La sonda de invitaciones necesita en el seed un admin y un asesor activos';
  end if;

  -- 1. Un admin no puede invitar con el rol de dueño (dominancia, en el servidor): 42501 y ninguna fila.
  begin
    v_res := v_res || jsonb_build_object('adminInvitaDueno/devuelve',
      pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-1@example.com', v_r_owner)));
    v_res := v_res || jsonb_build_object('adminInvitaDueno/filas',
      (select count(*)::text from public.team_invitations where email = 'sonda-1@example.com'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 2. Un asesor no invita (ni con su propio rol).
  begin
    v_res := v_res || jsonb_build_object('asesorInvita/devuelve',
      pg_temp.as_user(v_advisor, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-2@example.com', v_r_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 3. Un admin invita como administrador; el correo se normaliza; una segunda invitación al mismo correo se rechaza.
  begin
    v_ret := pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', '  Sonda-3@Example.com ', v_r_admin));
    v_res := v_res || jsonb_build_object('adminInvitaAdmin/devuelve', case when v_ret ~ '^[0-9a-f-]{36}$' then 'uuid' else v_ret end);
    v_res := v_res || jsonb_build_object('adminInvitaAdmin/email', (select email from public.team_invitations where email like 'sonda-3@%'));
    v_res := v_res || jsonb_build_object('adminInvitaAdmin/estado', (select status from public.team_invitations where email = 'sonda-3@example.com'));
    v_res := v_res || jsonb_build_object('pendienteDuplicada/devuelve',
      pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-3@example.com', v_r_admin)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 4. Quien ya tiene cuenta no se invita.
  begin
    v_res := v_res || jsonb_build_object('cuentaActiva/devuelve',
      pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', v_advmail, v_r_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 5. Un alta en auth.users SIN invitación se rechaza; con ip.alta_sin_invitacion (los seeds) pasa.
  begin
    v_res := v_res || jsonb_build_object('altaSinInvitacion/devuelve', pg_temp.new_user('sonda-5@example.com', '{}'::jsonb, false));
    v_res := v_res || jsonb_build_object('altaSinInvitacion/usuarios', (select count(*)::text from auth.users where email = 'sonda-5@example.com'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform set_config('ip.alta_sin_invitacion', 'on', true);
    v_res := v_res || jsonb_build_object('seedConBypass/devuelve', pg_temp.new_user('sonda-5b@example.com', '{}'::jsonb, false));
    v_res := v_res || jsonb_build_object('seedConBypass/perfiles', (select count(*)::text from public.profiles where email = 'sonda-5b@example.com'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 6. Invitar → el usuario de auth nace sin perfil → confirmar crea el perfil con el rol DE LA INVITACIÓN aunque el metadata
  --    diga otra cosa → ya no se puede reenviar ni revocar.
  begin
    v_ret := pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-6@example.com', v_r_admin));
    v_inv := v_ret::uuid;
    v_res := v_res || jsonb_build_object('aceptar/altaDeAuth', pg_temp.new_user('sonda-6@example.com', '{"role":"owner","full_name":"Sonda Seis"}'::jsonb, false));
    v_res := v_res || jsonb_build_object('aceptar/perfilesAntes', (select count(*)::text from public.profiles where email = 'sonda-6@example.com'));
    v_res := v_res || jsonb_build_object('aceptar/enlazada', (select case when user_id is not null then 'si' else 'no' end from public.team_invitations where id = v_inv));
    v_res := v_res || jsonb_build_object('aceptar/confirmar', pg_temp.confirm('sonda-6@example.com'));
    v_res := v_res || jsonb_build_object('aceptar/rolDelPerfil', (select role::text from public.profiles where email = 'sonda-6@example.com'));
    v_res := v_res || jsonb_build_object('aceptar/nombre', (select full_name from public.profiles where email = 'sonda-6@example.com'));
    v_res := v_res || jsonb_build_object('aceptar/rolPrimario', (select string_agg(r."key", ',') from public.user_roles ur
                                join public.roles r on r.id = ur.role_id join public.profiles p on p.id = ur.user_id
                               where p.email = 'sonda-6@example.com' and ur.is_primary));
    v_res := v_res || jsonb_build_object('aceptar/estado', (select status from public.team_invitations where id = v_inv));
    v_res := v_res || jsonb_build_object('aceptar/auditoria', (select count(*)::text from public.audit_logs where action::text = 'team_invitation_accepted' and target_id = v_inv));
    v_res := v_res || jsonb_build_object('aceptar/reenviar', pg_temp.as_user(v_admin, format('select public.team_invitation_resend(%L::uuid)', v_inv)));
    v_res := v_res || jsonb_build_object('aceptar/revocar', pg_temp.as_user(v_admin, format('select public.team_invitation_revoke(%L::uuid, null)::text', v_inv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 7. Un usuario que nace YA confirmado (admin.createUser con email_confirm) se acepta en el acto.
  begin
    perform pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-7@example.com', v_r_adv));
    v_res := v_res || jsonb_build_object('naceConfirmado/altaDeAuth', pg_temp.new_user('sonda-7@example.com', '{"role":"owner"}'::jsonb, true));
    v_res := v_res || jsonb_build_object('naceConfirmado/rolDelPerfil', (select role::text from public.profiles where email = 'sonda-7@example.com'));
    v_res := v_res || jsonb_build_object('naceConfirmado/estado', (select status from public.team_invitations where email = 'sonda-7@example.com'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 8. Revocar una invitación con el usuario de auth ya creado: devuelve su user_id y, aunque el usuario NO se borre, ya no
  --    se puede aceptar (confirmar levanta y no queda perfil).
  begin
    v_ret := pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-8@example.com', v_r_adv));
    v_inv := v_ret::uuid;
    perform pg_temp.new_user('sonda-8@example.com', '{}'::jsonb, false);
    v_ret := pg_temp.as_user(v_admin, format('select public.team_invitation_revoke(%L::uuid, %L)::text', v_inv, 'sonda'));
    v_res := v_res || jsonb_build_object('revocada/devuelveUserId', case when v_ret ~ '^[0-9a-f-]{36}$' then 'uuid' else v_ret end);
    v_res := v_res || jsonb_build_object('revocada/estado', (select status from public.team_invitations where id = v_inv));
    v_res := v_res || jsonb_build_object('revocada/confirmar', pg_temp.confirm('sonda-8@example.com'));
    v_res := v_res || jsonb_build_object('revocada/perfiles', (select count(*)::text from public.profiles where email = 'sonda-8@example.com'));
    v_res := v_res || jsonb_build_object('revocada/otraVez', pg_temp.as_user(v_admin, format('select public.team_invitation_revoke(%L::uuid, null)::text', v_inv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 9. Un asesor no lee invitaciones; un admin sí.
  begin
    perform pg_temp.as_user(v_admin, format('select public.team_invitation_create(%L, %L::uuid)::text', 'sonda-9@example.com', v_r_adv));
    v_res := v_res || jsonb_build_object('lectura/admin', pg_temp.as_user(v_admin, 'select count(*)::text from public.team_invitations where email = ''sonda-9@example.com'''));
    v_res := v_res || jsonb_build_object('lectura/asesor', pg_temp.as_user(v_advisor, 'select count(*)::text from public.team_invitations where email = ''sonda-9@example.com'''));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 10. anon no ejecuta ninguna función nueva; get_registration_open y su columna ya no existen.
  v_res := v_res || jsonb_build_object(
    'anon/team_invitation_create', has_function_privilege('anon', 'public.team_invitation_create(text,uuid)', 'EXECUTE')::text,
    'anon/team_invitation_resend', has_function_privilege('anon', 'public.team_invitation_resend(uuid)', 'EXECUTE')::text,
    'anon/team_invitation_mark_sent', has_function_privilege('anon', 'public.team_invitation_mark_sent(uuid)', 'EXECUTE')::text,
    'anon/team_invitation_revoke', has_function_privilege('anon', 'public.team_invitation_revoke(uuid,text)', 'EXECUTE')::text,
    'anon/_accept_team_invitation', has_function_privilege('anon', 'public._accept_team_invitation(uuid,text,jsonb)', 'EXECUTE')::text,
    'anon/accept_team_invitation_on_confirm', has_function_privilege('anon', 'public.accept_team_invitation_on_confirm()', 'EXECUTE')::text,
    'anon/auth_users_require_invitation', has_function_privilege('anon', 'public.auth_users_require_invitation()', 'EXECUTE')::text,
    'anon/tabla', has_table_privilege('anon', 'public.team_invitations', 'SELECT')::text,
    'registroAbierto/funcion', coalesce(to_regprocedure('public.get_registration_open()')::text, 'no existe'),
    'registroAbierto/columna', case when exists (select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'app_settings' and column_name = 'registration_open')
        then 'existe' else 'no existe' end);

  insert into _sonda_inv values (v_res);
end
$sonda$;

select payload::text from _sonda_inv;

rollback;
`
}

export function parseInvitacionesProbe(raw: string): InvitacionesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de invitaciones no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return { cells: JSON.parse(line) as Record<string, string> }
}
