/**
 * Sonda de COMPORTAMIENTO de «¿este lote está en la papelera?» en el cotizador USA
 * (`vehicle_trash_lookup`) y de lo que `trash_restore_preview` agregó para el modal
 * (migración 20261031120000, P4). Corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot`; al snapshot llegan etiquetas, nunca uuids ni fechas.
 *
 * QUÉ FIJA
 *
 *   · QUIÉN VE QUÉ. Con un vehículo en la papelera cuyo lote creó el asesor A:
 *     admin, dueño y A reciben `can_restore` con el lote y el vehículo; otro asesor
 *     recibe sólo que existe (todo lo demás NULL, también `match_count`). Con otro
 *     vehículo creado por A pero mandado a la papelera por el dueño, A tampoco puede
 *     (la puerta es la de `trash_restore`: creador del LOTE). A bloqueado, tampoco.
 *     `anon`: 42501.
 *   · CÓMO ENCUENTRA. Por clave de origen; por (plataforma, lote); la fila sin
 *     plataforma con la plataforma conocida; por lote suelto. Un vivo no cuenta.
 *     Sin clave ni lote, 0 filas. Dos del mismo listado: `match_count` 2 y elige el
 *     más antiguo.
 *   · EL PLAN. La rama por clave y la de lote salen por sus índices parciales
 *     (`idx_vehicles_trashed_source_key`, `idx_vehicles_trashed_lot`); con volumen
 *     lo mide `scripts/medicion-papelera-lookup.sql`.
 *   · LA VISTA PREVIA. Una raíz cuyo listado ya tiene un vivo es bloqueante (con su
 *     motivo); `returns` cuenta cotizaciones de este lote y de otro, documentos y
 *     pagos vivos, y `web`. Restaurar esa raíz la muestra en `web.vehiculos_usa` (el
 *     `web` de la vista previa y la vista dicen lo mismo), y `trash_restore` salta
 *     la bloqueante.
 *   · ACL e índices.
 */

interface LookupRow {
  match_count: number | null
  can_restore: boolean
  batch: string | null
  vehicle: string | null
  name: string | null
  lot: string | null
}

interface LookupCall {
  sqlstate: string | null
  rows: LookupRow[]
}

export interface VehicleTrashLookupProbeSnapshot {
  who: {
    admin: LookupCall
    owner: LookupCall
    batchCreator: LookupCall
    otherAdvisor: LookupCall
    vehicleCreatorTrashedByOwner: LookupCall
    blocked: LookupCall
    anon: LookupCall
  }
  how: {
    byPlatformLot: LookupCall
    platformNullRow: LookupCall
    looseLot: LookupCall
    liveOnly: LookupCall
    empty: LookupCall
    twoCandidates: LookupCall
  }
  plan: { key: boolean; lot: boolean }
  preview: {
    sameListingConflict: { blocking: boolean; reason: string } | null
    returnsPublished: Record<string, number | boolean> | null
    lotPublished: string | null
    returnsNoState: Record<string, number | boolean> | null
  }
  restore: {
    publishedInWebBefore: boolean
    publishedInWebAfter: boolean
    skippedSameListing: boolean
  }
  indexes: Record<string, string>
  acl: { anonExecute: boolean; authenticatedExecute: boolean }
}

export function vehicleTrashLookupProbeSql(): string {
  return `
begin;

create temp table _sonda_papelera_lookup (payload jsonb) on commit drop;
create temp table _sonda_tags (id uuid primary key, tag text not null) on commit drop;
grant select on _sonda_tags to authenticated;

-- Las filas de la función como p_uid, con uuids pasados a etiquetas, o el SQLSTATE.
create function pg_temp.lookup_as(p_uid uuid, p_key text, p_platform public.auction_platform,
                                  p_lot text, p_role text default 'authenticated') returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_rows  jsonb := '[]'::jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      case when p_uid is null then '' else jsonb_build_object('sub', p_uid, 'role', p_role)::text end, true);
    execute format('set local role %I', p_role);
    select coalesce(jsonb_agg(jsonb_build_object(
             'match_count', x.match_count,
             'can_restore', x.can_restore,
             'batch', (select tag from _sonda_tags where id = x.batch_id),
             'vehicle', (select tag from _sonda_tags where id = x.vehicle_id),
             'name', x.name,
             'lot', x.lot)), '[]'::jsonb)
      into v_rows
      from public.vehicle_trash_lookup(p_key, p_platform, p_lot) x;
    execute 'reset role';
  exception
    when others then
      v_state := sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'rows', v_rows);
end
$f$;

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end
$f$;

do $sonda$
declare
  v_owner  uuid;
  v_admin  uuid;
  v_a      uuid;
  v_b      uuid;
  v_lead   uuid;
  v_doctype uuid;
  v_state  uuid;
  v_ba     uuid; -- lote creado por el asesor A
  v_bo     uuid; -- lote creado por el dueño
  v_bq     uuid; -- otro lote, para una cotización que quedó en otro lado
  v_x1 uuid; v_x2 uuid; v_x3 uuid; v_x4 uuid; v_x5 uuid;
  v_who    jsonb;
  v_how    jsonb;
  v_plan_k json;
  v_plan_l json;
  v_prev   jsonb;
  v_root   jsonb;
  v_web_before boolean;
  v_web_after  boolean;
  v_res    jsonb;
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_a from public.profiles where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_b from public.profiles where role = 'advisor' and is_active and not is_blocked and id <> v_a order by email limit 1;
  select id into v_lead from public.leads where deleted_at is null order by created_at limit 1;
  select id into v_doctype from public.document_types order by name limit 1;
  select id into v_state from public.vehicle_states where is_public_listing and is_active order by name limit 1;
  if v_owner is null or v_admin is null or v_a is null or v_b is null or v_lead is null
     or v_doctype is null or v_state is null then
    raise exception 'La sonda de la papelera en el cotizador necesita owner, admin, dos asesores, un lead, un tipo de documento y una fase de vitrina en el seed.';
  end if;

  insert into public.trash_batches (kind, created_by, purge_after) values ('single', v_a, now() + interval '30 days') returning id into v_ba;
  insert into public.trash_batches (kind, created_by, purge_after) values ('bulk', v_owner, now() + interval '30 days') returning id into v_bo;
  insert into public.trash_batches (kind, created_by, purge_after) values ('single', v_owner, now() + interval '30 days') returning id into v_bq;
  insert into _sonda_tags values (v_ba, 'lote-del-asesor'), (v_bo, 'lote-del-dueno'), (v_bq, 'otro-lote');

  -- X1: Copart, lote del asesor A. X4: el mismo listado, más nuevo, en el lote del dueño.
  insert into public.vehicles (lot, name, created_by, platform, source_url, created_at, deleted_at, deleted_by, trash_batch_id)
  values ('91990001', 'SondaPapelera X1', v_a, 'copart', 'https://www.copart.com/lot/91990001',
          now() - interval '2 days', now(), v_a, v_ba) returning id into v_x1;
  insert into public.vehicles (lot, name, created_by, platform, source_url, created_at, deleted_at, deleted_by, trash_batch_id)
  values ('91990004', 'SondaPapelera X4', v_owner, 'copart', 'https://copart.com/lot/91990001/otro-slug',
          now() - interval '1 day', now(), v_owner, v_bo) returning id into v_x4;
  -- X2: IAAI creado por A y mandado a la papelera por el dueño; su listado ya tiene un vivo (L2).
  insert into public.vehicles (lot, name, created_by, platform, source_url, deleted_at, deleted_by, trash_batch_id)
  values ('45990777', 'SondaPapelera X2', v_a, 'iaai', 'https://www.iaai.com/VehicleDetail/45990001~US',
          now(), v_owner, v_bo) returning id into v_x2;
  insert into public.vehicles (lot, name, created_by, platform, source_url)
  values ('45990888', 'SondaPapelera L2 vivo', v_owner, 'iaai', 'https://www.iaai.com/VehicleDetail/45990001');
  -- X3: sin plataforma ni URL, sin fase.
  insert into public.vehicles (lot, name, created_by, deleted_at, deleted_by, trash_batch_id)
  values ('91990003', 'SondaPapelera X3', v_owner, now(), v_owner, v_bo) returning id into v_x3;
  -- X5: publicado en una fase de vitrina, con una cotización de este lote, otra de otro
  -- lote, un documento, un pago vivo y uno borrado.
  insert into public.vehicles (lot, name, created_by, platform, source_url, is_public, current_state_id,
                               deleted_at, deleted_by, trash_batch_id)
  values ('91990005', 'SondaPapelera X5', v_owner, 'copart', 'https://www.copart.com/lot/91990005', true, v_state,
          now(), v_owner, v_bo) returning id into v_x5;
  insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title, deleted_at, trash_batch_id)
  values (v_owner, 'usa', 'preliminary', 'active', v_x5, 'SondaPapelera q1', now(), v_bo),
         (v_owner, 'usa', 'preliminary', 'active', v_x5, 'SondaPapelera q2', now(), v_bq);
  insert into public.vehicle_documents (vehicle_id, document_type_id) values (v_x5, v_doctype);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd)
  values (v_x5, v_lead, 'SondaPapelera vivo', v_owner, 1);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd, deleted_at)
  values (v_x5, v_lead, 'SondaPapelera borrado', v_owner, 1, now());
  -- Un vivo con su propio listado: no es de la papelera.
  insert into public.vehicles (lot, name, created_by, platform, source_url)
  values ('91990009', 'SondaPapelera vivo', v_owner, 'copart', 'https://www.copart.com/lot/91990009');

  insert into _sonda_tags values (v_x1, 'X1'), (v_x2, 'X2'), (v_x3, 'X3'), (v_x4, 'X4'), (v_x5, 'X5');

  v_who := jsonb_build_object(
    'admin', pg_temp.lookup_as(v_admin, 'copart:91990005', null, null),
    'owner', pg_temp.lookup_as(v_owner, 'copart:91990005', null, null),
    'batchCreator', pg_temp.lookup_as(v_a, null, 'copart', '91990001'),
    'otherAdvisor', pg_temp.lookup_as(v_b, null, 'copart', '91990001'),
    'vehicleCreatorTrashedByOwner', pg_temp.lookup_as(v_a, 'iaai:45990001', 'iaai', null),
    'anon', pg_temp.lookup_as(null, 'copart:91990005', null, null, 'anon'));

  v_how := jsonb_build_object(
    'byPlatformLot', pg_temp.lookup_as(v_owner, null, 'copart', '91990005'),
    'platformNullRow', pg_temp.lookup_as(v_owner, null, 'copart', '91990003'),
    'looseLot', pg_temp.lookup_as(v_owner, null, null, '91990003'),
    'liveOnly', pg_temp.lookup_as(v_owner, 'copart:91990009', 'copart', '91990009'),
    'empty', pg_temp.lookup_as(v_owner, null, null, '  '),
    'twoCandidates', pg_temp.lookup_as(v_admin, 'copart:91990001', null, null));

  update public.profiles set is_blocked = true where id = v_a;
  v_who := v_who || jsonb_build_object('blocked', pg_temp.lookup_as(v_a, null, 'copart', '91990001'));
  update public.profiles set is_blocked = false where id = v_a;

  -- El plan, con estadísticas reales: con dos o tres filas en la papelera los dos índices
  -- parciales empatan y el planificador elige cualquiera (lo mismo le pasó a la sonda de la
  -- clave de origen). 300 en la papelera con claves y lotes distintos, y ANALYZE.
  insert into public.vehicles (lot, name, created_by, platform, source_url, deleted_at, deleted_by, trash_batch_id)
  select (92000000 + g)::text, 'ZZ sonda papelera ' || g, v_owner, 'copart',
         'https://www.copart.com/lot/' || (93000000 + g), now(), v_owner, v_bq
    from generate_series(1, 300) g;
  analyze public.vehicles;

  set local enable_seqscan = off;
  execute $q$explain (format json) select v.id from public.vehicles v
    where v.source_key = 'copart:91990001' and v.deleted_at is not null$q$ into v_plan_k;
  execute $q$explain (format json) select v.id from public.vehicles v
    where v.lot = '91990005' and v.platform = 'copart' and v.deleted_at is not null$q$ into v_plan_l;
  reset enable_seqscan;

  -- La vista previa y la restauración, como el dueño.
  perform pg_temp.as_user(v_owner);
  v_prev := public.trash_restore_preview(v_bo);
  select count(*) > 0 into v_web_before from web.vehiculos_usa where id = v_x5;
  perform public.trash_restore(v_bo, jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_x5)));
  select count(*) > 0 into v_web_after from web.vehiculos_usa where id = v_x5;
  v_res := public.trash_restore(v_bo);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);

  insert into _sonda_papelera_lookup values (jsonb_build_object(
    'who', v_who,
    'how', v_how,
    'plan', jsonb_build_object(
      'key', v_plan_k::text like '%idx_vehicles_trashed_source_key%',
      'lot', v_plan_l::text like '%idx_vehicles_trashed_lot%'),
    'preview', jsonb_build_object(
      'sameListingConflict', (select r -> 'conflict' from jsonb_array_elements(v_prev -> 'roots') r where (r ->> 'id')::uuid = v_x2),
      'returnsPublished', (select r -> 'returns' from jsonb_array_elements(v_prev -> 'roots') r where (r ->> 'id')::uuid = v_x5),
      'lotPublished', (select r ->> 'lot' from jsonb_array_elements(v_prev -> 'roots') r where (r ->> 'id')::uuid = v_x5),
      'returnsNoState', (select r -> 'returns' from jsonb_array_elements(v_prev -> 'roots') r where (r ->> 'id')::uuid = v_x3)),
    'restore', jsonb_build_object(
      'publishedInWebBefore', v_web_before,
      'publishedInWebAfter', v_web_after,
      'skippedSameListing', exists (select 1 from jsonb_array_elements(v_res -> 'skipped') s where (s ->> 'id')::uuid = v_x2))));
end
$sonda$;

select (
  (select payload from _sonda_papelera_lookup)
  || jsonb_build_object(
    'indexes', jsonb_build_object(
      'idx_vehicles_trashed_source_key', pg_get_indexdef('public.idx_vehicles_trashed_source_key'::regclass),
      'idx_vehicles_trashed_lot', pg_get_indexdef('public.idx_vehicles_trashed_lot'::regclass)),
    'acl', jsonb_build_object(
      'anonExecute', has_function_privilege('anon', 'public.vehicle_trash_lookup(text, public.auction_platform, text)', 'execute'),
      'authenticatedExecute', has_function_privilege('authenticated', 'public.vehicle_trash_lookup(text, public.auction_platform, text)', 'execute')))
)::text;

rollback;
`
}

export function parseVehicleTrashLookupProbe(
  raw: string,
): VehicleTrashLookupProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la papelera en el cotizador no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleTrashLookupProbeSnapshot
}
