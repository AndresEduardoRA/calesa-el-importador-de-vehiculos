/**
 * Sonda de COMPORTAMIENTO de 20261008220000 (docs/DECISIONES.md, 2026-10-09): `authenticated` ya no ejecuta
 * `_trash_purge_one`, `_trash_preview` ni `_trash_traveling_quote_ids`. Hermana de
 * `papelera-auditoria-notas-probe.ts`, con el mismo mecanismo: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot sólo llegan códigos SQLSTATE, conteos y booleanos (nunca uuids ni
 * fechas).
 *
 * QUÉ MIDE:
 *
 *   direct      Para cada actor —dueño, admin, asesor, bloqueado y anon— la llamada DIRECTA por la API
 *               (`set local role` + jwt, como PostgREST) a las tres funciones: el SQLSTATE (esperado 42501)
 *               y, para `_trash_purge_one`, que el lote SIGUE en la papelera después del intento (un lote
 *               por intento, vencido o no). Antes de la migración el asesor lo purgaba.
 *   acl         `has_function_privilege` de authenticated / anon / service_role sobre las cinco funciones
 *               `_` que eran ejecutables por la API, y sobre `trash_purge_due` (documentada, NO tocada).
 *   legit       Que lo que sí tiene que andar sigue andando, con los actores reales:
 *               - `trash_preview` (el envoltorio) como dueño, admin y asesor: devuelve la raíz;
 *               - `trash_vehicles` como admin (llama a los dos ayudantes) y `trash_bulk_candidates`;
 *               - `trash_purge_batch` como dueño purga un lote ANTES de tiempo; como admin y como asesor
 *                 sigue negado con su mensaje, y el lote queda en la papelera;
 *               - `trash_purge_due` como postgres y el comando literal del job `papelera-purgar` de
 *                 pg_cron purgan un lote vencido.
 */

export interface CerrarPurgaDirectaProbeSnapshot {
  direct: Record<
    'owner' | 'admin' | 'advisor' | 'blocked' | 'anon',
    {
      /** SQLSTATE de `_trash_purge_one(lote, actor)`; `null` = la llamada anduvo. */
      purgeOne: string | null
      /** El lote sigue en la papelera (status = 'trashed') tras el intento. */
      batchStillTrashed: boolean
      /** SQLSTATE de `_trash_preview(raíces)`. */
      preview: string | null
      /** SQLSTATE de `_trash_traveling_quote_ids(raíces)`. */
      travelingQuoteIds: string | null
    }
  >
  /** Por firma: `[authenticated, anon, service_role]` ejecutan. */
  acl: Record<string, [boolean, boolean, boolean]>
  legit: {
    previewByRole: Record<'owner' | 'admin' | 'advisor', { roots: number }>
    bulkCandidatesRows: number
    trashVehiclesByAdmin: { batchCreated: boolean }
    ownerEarlyPurge: { purged: boolean; batchStatus: string }
    adminPurge: { message: string; batchStatus: string }
    advisorPurge: { message: string; batchStatus: string }
    jobFunction: { purged: number; batchStatus: string }
    cronCommand: { command: string; purged: number; batchStatus: string }
  }
}

export function cerrarPurgaDirectaProbeSql(): string {
  return `
begin;

create temp table _sonda_cpd (payload jsonb) on commit drop;

-- Mandar UNA raíz a la papelera como el admin (la RPC real), y devolver su lote.
create function pg_temp.trash(p_origin text, p_id uuid) returns uuid
language plpgsql as $f$
declare
  v_res jsonb;
  v_admin uuid;
begin
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', p_origin, 'id', p_id)),
    'single', 'sonda de test/sql-parity/cerrar-purga-directa-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return (v_res->>'batch_id')::uuid;
end
$f$;

-- Ejecutar un SQL como un actor (null = anon) y devolver {sqlstate, message, result}.
create function pg_temp.as_actor(p_actor uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_res text;
begin
  if p_actor is not null then
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
  else
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'set local role anon';
  end if;
  begin
    execute p_sql into v_res;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return jsonb_build_object('sqlstate', null, 'message', null, 'result', v_res);
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return jsonb_build_object('sqlstate', sqlstate, 'message', sqlerrm, 'result', null);
  end;
end
$f$;

do $sonda$
declare
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 12);
  v_owner   uuid;
  v_admin   uuid;
  v_advisor uuid;
  v_blocked uuid;
  v_actor   uuid;
  v_who     text;
  v_off     uuid;
  v_roots   text;
  v_batch   uuid;
  v_r       jsonb;
  v_direct  jsonb := '{}'::jsonb;
  v_acl     jsonb := '{}'::jsonb;
  v_sig     text;
  v_prev    jsonb := '{}'::jsonb;
  v_cmd     text;
  v_job     jsonb;
  v_b_owner uuid;
  v_b_admin uuid;
  v_b_adv   uuid;
  v_b_job   uuid;
  v_b_cron  uuid;
  v_off2    uuid;
  v_status  text;
  v_res     jsonb;
  v_bulk    int;
  v_created boolean;
  v_purge_state text;
  v_prev_state  text;
  v_still       boolean;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  select id into v_advisor from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by created_at limit 1;
  select id into v_blocked from public.profiles
   where role = 'advisor' and is_blocked order by created_at limit 1;
  if v_owner is null or v_admin is null or v_advisor is null or v_blocked is null then
    raise exception 'La sonda de la purga directa necesita un owner, un admin, un asesor y un bloqueado en la base local (supabase/seed).';
  end if;

  -- ═══ La llamada DIRECTA, por actor ═══
  -- Un lote de Oficina por intento (si la llamada anduviera, lo purgaría y se vería): sin vencer, que es
  -- el caso que importa (saltarse los 30 días con un p_actor no nulo).
  foreach v_who in array array['owner', 'admin', 'advisor', 'blocked', 'anon'] loop
    v_actor := case v_who when 'owner' then v_owner when 'admin' then v_admin
                          when 'advisor' then v_advisor when 'blocked' then v_blocked else null end;
    insert into public.office_vehicles (brand, title, model, created_by, status)
    values ('SondaCpd' || v_tag, 'SondaCpd ' || v_who || v_tag, 'X', v_owner, 'available')
    returning id into v_off;
    v_batch := pg_temp.trash('oficina', v_off);
    v_roots := format('jsonb_build_array(jsonb_build_object(%L, %L, %L, %L))', 'origin', 'oficina', 'id', v_off);

    -- Cada paso es su propio statement: el estado del lote se lee DESPUÉS del intento, no con el snapshot
    -- del statement que lo intentó.
    v_r := pg_temp.as_actor(v_actor,
      format('select public._trash_purge_one(%L::uuid, %L::uuid)::text', v_batch, coalesce(v_actor, v_owner)));
    v_purge_state := v_r->>'sqlstate';
    select status = 'trashed' into v_still from public.trash_batches where id = v_batch;
    v_r := pg_temp.as_actor(v_actor,
      format('select public._trash_preview(%s)::text', v_roots));
    v_prev_state := v_r->>'sqlstate';
    v_r := pg_temp.as_actor(v_actor,
      format('select count(*)::text from public._trash_traveling_quote_ids(%s)', v_roots));

    v_direct := v_direct || jsonb_build_object(v_who, jsonb_build_object(
      'purgeOne', v_purge_state,
      'batchStillTrashed', v_still,
      'preview', v_prev_state,
      'travelingQuoteIds', v_r->>'sqlstate'));
  end loop;

  -- ═══ El ACL ═══
  foreach v_sig in array array[
    'public._trash_purge_one(uuid,uuid)', 'public._trash_preview(jsonb)',
    'public._trash_traveling_quote_ids(jsonb)', 'public._vehicle_parts_wait(uuid,uuid)',
    'public._vehicle_customs_fact(uuid,text)', 'public.trash_purge_due(integer)',
    'public.trash_purge_batch(uuid)', 'public.trash_preview(jsonb)'] loop
    v_acl := v_acl || jsonb_build_object(v_sig, jsonb_build_array(
      has_function_privilege('authenticated', v_sig, 'execute'),
      has_function_privilege('anon', v_sig, 'execute'),
      has_function_privilege('service_role', v_sig, 'execute')));
  end loop;

  -- ═══ Lo que tiene que seguir andando ═══
  -- trash_preview (el envoltorio, DEFINER) llama a los dos ayudantes: tiene que seguir devolviendo la raíz.
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaCpd' || v_tag, 'SondaCpd preview' || v_tag, 'X', v_owner, 'available')
  returning id into v_off;
  v_roots := format('jsonb_build_array(jsonb_build_object(%L, %L, %L, %L))', 'origin', 'oficina', 'id', v_off);
  foreach v_who in array array['owner', 'admin', 'advisor'] loop
    v_actor := case v_who when 'owner' then v_owner when 'admin' then v_admin else v_advisor end;
    v_r := pg_temp.as_actor(v_actor, format(
      'select jsonb_array_length(public.trash_preview(%s) -> %L)::text', v_roots, 'roots'));
    v_prev := v_prev || jsonb_build_object(v_who, jsonb_build_object('roots', coalesce((v_r->>'result')::int, -1)));
  end loop;

  -- trash_bulk_candidates (DEFINER, llama a _trash_preview) como el admin.
  v_r := pg_temp.as_actor(v_admin, format(
    'select count(*)::text from public.trash_bulk_candidates(%L)', 'oficina'));
  v_bulk := coalesce((v_r->>'result')::int, -1);

  -- trash_vehicles como el admin (llama a los dos ayudantes).
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaCpd' || v_tag, 'SondaCpd admin' || v_tag, 'X', v_owner, 'available')
  returning id into v_off2;
  v_b_admin := pg_temp.trash('oficina', v_off2);
  v_created := v_b_admin is not null
    and exists (select 1 from public.trash_batches where id = v_b_admin and status = 'trashed');

  -- trash_purge_batch: el dueño purga ANTES de tiempo; el admin y el asesor siguen negados.
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaCpd' || v_tag, 'SondaCpd dueño' || v_tag, 'X', v_owner, 'available')
  returning id into v_off;
  v_b_owner := pg_temp.trash('oficina', v_off);
  v_r := pg_temp.as_actor(v_owner, format('select public.trash_purge_batch(%L::uuid)::text', v_b_owner));
  select status into v_status from public.trash_batches where id = v_b_owner;

  v_res := jsonb_build_object(
    'ownerEarlyPurge', jsonb_build_object(
      'purged', coalesce((v_r->>'result')::jsonb->>'purged', 'false')::boolean,
      'batchStatus', v_status));

  v_r := pg_temp.as_actor(v_admin, format('select public.trash_purge_batch(%L::uuid)::text', v_b_admin));
  select status into v_status from public.trash_batches where id = v_b_admin;
  v_res := v_res || jsonb_build_object('adminPurge', jsonb_build_object(
    'message', v_r->>'message', 'batchStatus', v_status));

  v_r := pg_temp.as_actor(v_advisor, format('select public.trash_purge_batch(%L::uuid)::text', v_b_admin));
  select status into v_status from public.trash_batches where id = v_b_admin;
  v_res := v_res || jsonb_build_object('advisorPurge', jsonb_build_object(
    'message', v_r->>'message', 'batchStatus', v_status));

  -- El job: trash_purge_due como postgres (sin jwt) sobre un lote vencido…
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaCpd' || v_tag, 'SondaCpd job' || v_tag, 'X', v_owner, 'available')
  returning id into v_off;
  v_b_job := pg_temp.trash('oficina', v_off);
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_b_job;
  v_job := public.trash_purge_due(50);
  select status into v_status from public.trash_batches where id = v_b_job;
  v_res := v_res || jsonb_build_object('jobFunction', jsonb_build_object(
    'purged', (select count(*) from jsonb_array_elements(v_job->'batches') b
                where (b->>'batch_id')::uuid = v_b_job and (b->>'purged')::boolean),
    'batchStatus', v_status));

  -- … y el comando LITERAL del job de pg_cron, tal como lo ejecuta el programador (rol postgres).
  select command into v_cmd from cron.job where jobname = 'papelera-purgar';
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaCpd' || v_tag, 'SondaCpd cron' || v_tag, 'X', v_owner, 'available')
  returning id into v_off;
  v_b_cron := pg_temp.trash('oficina', v_off);
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_b_cron;
  execute v_cmd;
  select status into v_status from public.trash_batches where id = v_b_cron;
  v_res := v_res || jsonb_build_object('cronCommand', jsonb_build_object(
    'command', v_cmd,
    'purged', case when v_status = 'purged' then 1 else 0 end,
    'batchStatus', v_status));

  insert into _sonda_cpd (payload)
  select jsonb_build_object(
    'direct', v_direct,
    'acl', v_acl,
    'legit', jsonb_build_object(
      'previewByRole', v_prev,
      'bulkCandidatesRows', v_bulk,
      'trashVehiclesByAdmin', jsonb_build_object('batchCreated', v_created)) || v_res);
end
$sonda$;

select payload::text from _sonda_cpd;

rollback;
`
}

export function parseCerrarPurgaDirectaProbe(
  raw: string,
): CerrarPurgaDirectaProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la purga directa (20261008220000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as CerrarPurgaDirectaProbeSnapshot
}
