/**
 * Bloquear a un usuario le cierra las sesiones, pero el bloqueo NUNCA falla por el cierre de sesiones (docs/DECISIONES.md,
 * 2026-11-05, «las sesiones y el cierre de las lecturas DEFINER»; `20261105150000_bloqueo_api_lecturas.sql`).
 *
 * `set_user_blocked(id, true)` es DEFINER de `postgres`, y en Supabase alojado no está comprobado que `postgres` pueda borrar en
 * `auth.sessions`. Por eso el bloqueo se aplica SIEMPRE y el borrado va en su propio bloque con EXCEPTION: si falla (por permisos
 * o por cualquier otro error del esquema `auth`) el usuario queda bloqueado igual y la función devuelve `false` («no se
 * cerraron las sesiones»); si anduvo, devuelve `true`. Desbloquear devuelve `true` y no toca sesiones.
 *
 * La falta de permiso se SIMULA con el rol que de verdad podría faltar: esta sonda corre como `supabase_admin` (superusuario del
 * contenedor local), y dentro de su `BEGIN … ROLLBACK` le hace `REVOKE DELETE ON auth.sessions FROM postgres`. Otro error del
 * esquema `auth` se simula con una tabla con FK `ON DELETE RESTRICT` hacia `auth.sessions`. Cada caso corre en su propia
 * subtransacción que se deshace: nada queda, ni en la base ni entre casos.
 *
 * Casos (cada uno con el dueño del seed llamando y un asesor activo como blanco; otro asesor con una sesión sirve de testigo):
 *   normal                — bloquear con permiso.
 *   sinPermiso            — bloquear con `postgres` sin DELETE sobre `auth.sessions` (insufficient_privilege).
 *   otroError             — bloquear con un FK RESTRICT que impide borrar una de las sesiones.
 *   desbloquearNormal     — desbloquear a alguien ya bloqueado, con permiso.
 *   desbloquearSinPermiso — desbloquear sin permiso de borrar: no hace falta, no se intenta.
 * Por caso se anota: lo que devuelve, si el blanco quedó bloqueado, cuántas sesiones y refresh tokens le quedan, cuántas le
 * quedan al testigo y el `sessions_closed` que dejó la fila de auditoría. Sólo texto fijo: nada de uuids ni fechas.
 */
export interface BloqueoSesionesProbeSnapshot {
  /** `caso/dato` → texto. */
  cells: Record<string, string>
}

export const BLOQUEO_SESIONES_CASES = [
  'normal',
  'sinPermiso',
  'otroError',
  'desbloquearNormal',
  'desbloquearSinPermiso',
] as const

export function bloqueoSesionesProbeSql(): string {
  const cases = `array[${BLOQUEO_SESIONES_CASES.map((c) => `'${c}'`).join(', ')}]::text[]`
  return `
begin;

create temp table _sonda_ses (payload jsonb) on commit drop;

do $sonda$
declare
  v_owner  uuid;
  v_victim uuid;
  v_other  uuid;
  v_case   text;
  v_ret    text;
  v_res    jsonb := '{}'::jsonb;
  v_block  boolean;
begin
  select id into v_owner  from public.profiles where role = 'owner'   and is_active and not is_blocked order by id limit 1;
  select id into v_victim from public.profiles where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_other  from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_victim order by id limit 1;
  if v_owner is null or v_victim is null or v_other is null then
    raise exception 'La sonda de sesiones necesita en el seed un dueño y dos asesores activos';
  end if;

  foreach v_case in array ${cases} loop
    begin
      -- Dos sesiones del blanco (con su refresh token) y una del testigo.
      insert into auth.sessions (id, user_id)
      values ('5e55a000-0000-4000-8000-000000000001', v_victim),
             ('5e55a000-0000-4000-8000-000000000002', v_victim),
             ('5e55a000-0000-4000-8000-000000000003', v_other);
      insert into auth.refresh_tokens (token, user_id, session_id)
      values ('sonda-ses-1', v_victim::text, '5e55a000-0000-4000-8000-000000000001'),
             ('sonda-ses-2', v_victim::text, '5e55a000-0000-4000-8000-000000000002'),
             ('sonda-ses-3', v_other::text,  '5e55a000-0000-4000-8000-000000000003');

      v_block := v_case not like 'desbloquear%';
      if not v_block then
        update public.profiles set is_blocked = true where id = v_victim;
      end if;
      if v_case in ('sinPermiso', 'desbloquearSinPermiso') then
        execute 'revoke delete on auth.sessions from postgres';
      end if;
      if v_case = 'otroError' then
        create table public._sonda_ses_fk (sid uuid references auth.sessions (id) on delete restrict);
        insert into public._sonda_ses_fk values ('5e55a000-0000-4000-8000-000000000002');
      end if;

      -- La llamada, como el dueño (la RPC es DEFINER de postgres). Si levanta, se deshace entera: así se ve qué queda.
      perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
      begin
        execute 'set local role authenticated';
        select public.set_user_blocked(v_victim, v_block, 'sonda')::text into v_ret;
      exception when others then
        v_ret := 'err:' || sqlstate;
      end;
      execute 'reset role';

      v_res := v_res || jsonb_build_object(
        v_case || '/devuelve', coalesce(v_ret, 'null'),
        v_case || '/bloqueado', (select p.is_blocked::text from public.profiles p where p.id = v_victim),
        v_case || '/sesionesDelBlanco', (select count(*)::text from auth.sessions s where s.user_id = v_victim),
        v_case || '/refreshTokensDelBlanco', (select count(*)::text from auth.refresh_tokens t where t.user_id = v_victim::text),
        v_case || '/sesionesDelTestigo', (select count(*)::text from auth.sessions s where s.user_id = v_other),
        v_case || '/auditoria', coalesce((select a.new_data ->> 'sessions_closed' from public.audit_logs a
                                           where a.target_id = v_victim and a.action::text in ('user_blocked', 'user_unblocked')
                                           order by a.id desc limit 1), 'sin dato'));
      raise exception 'sonda rollback' using errcode = 'RB004';
    exception
      when sqlstate 'RB004' then null;
    end;
  end loop;

  insert into _sonda_ses values (v_res);
end
$sonda$;

select payload::text from _sonda_ses;

rollback;
`
}

export function parseBloqueoSesionesProbe(
  raw: string,
): BloqueoSesionesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de sesiones del bloqueo no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return {
    cells: JSON.parse(line) as Record<string, string>,
  }
}
