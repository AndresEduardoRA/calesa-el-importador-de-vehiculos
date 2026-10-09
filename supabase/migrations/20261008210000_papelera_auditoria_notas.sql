-- Después de la serie «chapería, llegadas y vencimientos» (docs/papelera-vehiculos.md §6.5;
-- docs/DECISIONES.md, 2026-10-09): LA AUDITORÍA DE LA PURGA CUENTA LAS NOTAS Y LA CHAPERÍA.
--
-- El problema. _trash_purge_one escribe, por cada vehículo USA que purga, una fila 'vehicle_purged' en
-- audit_logs con 'counts' por tabla hija. La serie agregó dos hijas de public.vehicles que se borran por
-- CASCADE y no figuraban en esos conteos: vehicle_notes (el bloc de notas, 20261008100000) y
-- vehicle_bodywork (la chapería, 20261008120000). La purga ya funcionaba —todas sus FK son ON DELETE
-- CASCADE—; el defecto era sólo de auditoría: el rastro de lo que se destruyó quedaba incompleto.
--
-- El arreglo. Se reemplaza (CREATE OR REPLACE) public._trash_purge_one(uuid, uuid) partiendo del cuerpo
-- vigente (20261007120000_esquema.sql: ninguna migración posterior la redefinía) con DOS claves nuevas
-- en el 'counts' del bloque de USA: 'notes' (count(*) de vehicle_notes del vehículo, TODAS: vivas y
-- borradas suavemente) y 'bodywork' (count(*) de vehicle_bodywork, 0 o 1). Más una línea de comentario.
-- Nada más cambia: ni los invariantes, ni el encolado de storage, ni el orden de borrado, ni lo que
-- devuelve, ni los conteos de China y Oficina. papelera-auditoria-notas.sql-parity.test.ts fija el diff
-- contra el cuerpo del esquema, línea por línea.
--
-- Qué no cambia: la firma, SECURITY DEFINER, search_path=public, el OWNER y el ACL. Los REVOKE/GRANT de
-- abajo son los que la función tiene HOY (el volcado del esquema, sección ACL), repetidos porque la red de
-- anon mira cada migración; un CREATE OR REPLACE conserva el ACL igual. Ojo: hoy authenticated tiene
-- EXECUTE, aunque el COMMENT dice «sin GRANT»; esta migración no lo arregla ni lo empeora (docs/DECISIONES.md,
-- 2026-10-09, pendiente). Sin tabla, política, clave de permiso ni GRANT de columna nuevos: rbac-smoke
-- --check no cambia. Las filas viejas de 'vehicle_purged' no llevan las dos claves; quien las lee
-- (Actividad, audit-detail-drawer.tsx) muestra 'counts' tal cual, sin un mapa de claves.
--
-- APLICARLA NO PURGA NADA. En producción esta función la ejecutan el job de pg_cron papelera-purgar (por
-- trash_purge_due, p_actor NULL) y el dueño (por trash_purge_batch); un CREATE OR REPLACE sólo reemplaza
-- el cuerpo y no llama a ninguno de los dos. lotes_en_papelera tiene que dar lo mismo antes y después.
--
-- DEPENDE de 20261008100000 (vehicle_notes), 20261008120000 (vehicle_bodywork) y 20261008200000 (la
-- anterior del orden de aplicación manual: esta migración va al FINAL), aplicadas ANTES que ésta. Sin
-- ellas, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: la función existe y todavía
-- no cuenta notas (sin_notas = true), las dos tablas existen y la anterior del orden está aplicada
-- (aviso_sin_fecha = true).
--
--   SELECT to_regprocedure('public._trash_purge_one(uuid,uuid)') IS NOT NULL               AS funcion_existe,
--          pg_get_functiondef(to_regprocedure('public._trash_purge_one(uuid,uuid)'))
--            NOT LIKE '%public.vehicle_notes%'                                              AS sin_notas,
--          to_regclass('public.vehicle_notes') IS NOT NULL                                  AS notas_existe,
--          to_regclass('public.vehicle_bodywork') IS NOT NULL                               AS chaperia_existe,
--          (SELECT prosrc LIKE '%bool_and(vd.expires_on is not null)%'
--             FROM pg_proc WHERE oid = to_regprocedure('public.notify_document_expiry()'))  AS aviso_sin_fecha,
--          (SELECT count(*) FROM public.trash_batches WHERE status = 'trashed')             AS lotes_en_papelera;
--
-- Y DESPUÉS: la definición trae las dos claves (true, true), anon no la ejecuta (false), authenticated
-- sigue como antes (true: el pendiente de arriba) y lotes_en_papelera da lo mismo que antes.
--
--   SELECT pg_get_functiondef(to_regprocedure('public._trash_purge_one(uuid,uuid)'))
--            LIKE '%''notes'',%public.vehicle_notes%'                                      AS con_notas,
--          pg_get_functiondef(to_regprocedure('public._trash_purge_one(uuid,uuid)'))
--            LIKE '%''bodywork'',%public.vehicle_bodywork%'                                AS con_chaperia,
--          has_function_privilege('anon', 'public._trash_purge_one(uuid,uuid)', 'execute')          AS anon_ejecuta,
--          has_function_privilege('authenticated', 'public._trash_purge_one(uuid,uuid)', 'execute') AS authenticated_ejecuta,
--          (SELECT count(*) FROM public.trash_batches WHERE status = 'trashed')                   AS lotes_en_papelera;

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.vehicle_notes') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008100000_vehicle_notes.sql (vehicle_notes): va antes que ésta.';
  END IF;
  IF to_regclass('public.vehicle_bodywork') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008120000_chaperia.sql (vehicle_bodywork): va antes que ésta.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
     WHERE oid = to_regprocedure('public.notify_document_expiry()')
       AND prosrc LIKE '%bool_and(vd.expires_on is not null)%'
  ) THEN
    RAISE EXCEPTION 'Falta 20261008200000_aviso_vencimientos_sin_fecha.sql: va antes que ésta.';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_batch    public.trash_batches;
  v_now      timestamptz := now();
  v_usa      uuid[];
  v_china    uuid[];
  v_oficina  uuid[];
  v_quotes   uuid[];
  v_detail   text;
  v_queued   integer := 0;
  v_root     record;
  v_deleted  jsonb;
begin
  -- 1. El lote, o salir. `skip locked`: si otro proceso lo tiene (cron y dueño
  --    a la vez), éste lo saltea en vez de esperarlo, y cuando vuelva a
  --    mirarlo el status ya no va a ser 'trashed'.
  select * into v_batch
    from public.trash_batches
   where id = p_batch_id and status = 'trashed'
   for update skip locked;
  if not found then
    return jsonb_build_object('batch_id', p_batch_id, 'purged', false,
                              'reason', 'no_esta_en_la_papelera');
  end if;

  -- p_actor NULL = el job: respeta la retención. El dueño (p_actor no nulo)
  -- puede vaciar antes de tiempo (§10).
  if p_actor is null and v_batch.purge_after > v_now then
    return jsonb_build_object('batch_id', p_batch_id, 'purged', false,
                              'reason', 'todavia_no_vence',
                              'purge_after', v_batch.purge_after);
  end if;

  select coalesce(array_agg(id), '{}') into v_usa
    from public.vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_china
    from public.catalog_vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_oficina
    from public.office_vehicles where trash_batch_id = p_batch_id;
  select coalesce(array_agg(id), '{}') into v_quotes
    from public.quotes where trash_batch_id = p_batch_id;

  -- 2. Invariantes que no deberían poder fallar (§6.4). Si fallan, error y el
  --    lote queda entero: la purga no decide por su cuenta qué sacrificar.
  select string_agg(distinct format('%s-%s', qi.series, qi.number), ', ' order by format('%s-%s', qi.series, qi.number))
    into v_detail
    from public.quote_invoices qi
   where qi.quote_id = any(v_quotes);
  if v_detail is not null then
    raise exception 'El lote % tiene cotizaciones con comprobante emitido (%). Una cotización con comprobante no entra a la papelera (docs/papelera-vehiculos.md §7); si llegó igual, resolvelo a mano antes de purgar.',
      p_batch_id, v_detail;
  end if;

  -- Una cotización de AFUERA del lote apuntando por vehicle_id (NO ACTION) a
  -- un USA del lote: el DELETE abortaría con un 23503 ilegible.
  select string_agg(distinct q.id::text, ', ' order by q.id::text) into v_detail
    from public.quotes q
   where q.vehicle_id = any(v_usa)
     and q.trash_batch_id is distinct from p_batch_id;
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las cotizaciones % siguen ancladas a un vehículo del lote y no son parte de él (quotes.vehicle_id es NO ACTION).',
      p_batch_id, v_detail;
  end if;

  -- Ídem opportunities.vehicle_id (NO ACTION). Al entrar a la papelera se
  -- cortan (§2.4); una oportunidad creada DESPUÉS sobre el vehículo escondido
  -- no pasa por ahí.
  select string_agg(distinct o.id::text, ', ' order by o.id::text) into v_detail
    from public.opportunities o
   where o.vehicle_id = any(v_usa);
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las oportunidades % siguen apuntando a un vehículo del lote (opportunities.vehicle_id es NO ACTION). Desvinculalas primero.',
      p_batch_id, v_detail;
  end if;

  -- Una cotización FINAL de afuera que se quedaría sin ninguna ancla viva
  -- después del SET NULL: reventaría quotes_final_requires_vehicle (23514).
  select string_agg(distinct q.id::text, ', ' order by q.id::text) into v_detail
    from public.quotes q
   where q.trash_batch_id is distinct from p_batch_id
     and q.kind = 'final'
     and (q.catalog_vehicle_id = any(v_china) or q.office_vehicle_id = any(v_oficina))
     and not (
       (q.import_source = 'china' and (
            (q.catalog_vehicle_id is not null and not (q.catalog_vehicle_id = any(v_china)))
         or (q.office_vehicle_id  is not null and not (q.office_vehicle_id  = any(v_oficina)))))
       or (q.import_source = 'office'
           and q.office_vehicle_id is not null
           and not (q.office_vehicle_id = any(v_oficina)))
     );
  if v_detail is not null then
    raise exception 'El lote % no se puede purgar: las cotizaciones finales % se quedarían sin ningún vehículo (quotes_final_requires_vehicle).',
      p_batch_id, v_detail;
  end if;

  -- 3. Encolar storage ANTES de borrar (§4.1, capa 4 reubicada). El encolado y
  --    el DELETE son atómicos: o quedan las dos cosas, o ninguna. Las fotos de
  --    USA (`vehicles.image_url…image_url_5`) son URLs externas de Copart y no
  --    se encolan nunca — no hay bucket que barrer. Los comprobantes tampoco:
  --    una cotización con comprobante no llega hasta acá (invariante 2).
  with encolables as (
    select 'catalog'::text as bucket,
           public.storage_path_from_public_url('catalog', i.url) as path
      from public.catalog_vehicle_images i
     where i.catalog_vehicle_id = any(v_china)
    union all
    select 'office',
           public.storage_path_from_public_url('office', i.url)
      from public.office_vehicle_images i
     where i.office_vehicle_id = any(v_oficina)
    union all
    select 'catalog-files', f.storage_path
      from public.catalog_vehicle_files f
     where f.catalog_vehicle_id = any(v_china)
    union all
    select 'vehicle-files', d.storage_path
      from public.vehicle_documents d
     where d.vehicle_id = any(v_usa)
    union all
    select 'vehicle-files', e.receipt_storage_path
      from public.vehicle_expenses e
     where e.vehicle_id = any(v_usa)
    union all
    select 'quote-files', a.storage_path
      from public.quote_attachments a
     where a.quote_id = any(v_quotes)
  ), encoladas as (
    insert into public.storage_gc_queue (bucket, path, batch_id)
    select distinct bucket, path, p_batch_id
      from encolables
     where path is not null and path <> ''
    on conflict (bucket, path) do nothing
    returning 1
  )
  select count(*) into v_queued from encoladas;

  -- 4. Auditoría (§6.5): una fila por raíz, con la identidad mínima y los
  --    conteos por hija. Sin costos. Va ANTES del DELETE, para poder leer la
  --    fila que está por desaparecer.
  for v_root in
    select id, name as label, platform::text as platform, lot, vin from public.vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'vehicles', v_root.id, jsonb_build_object(
      'origin', 'usa', 'batch_id', p_batch_id, 'name', v_root.label,
      'platform', v_root.platform, 'lot', v_root.lot, 'vin', v_root.vin,
      'counts', jsonb_build_object(
        'quotes',        (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.vehicle_id = v_root.id),
        'payments',      (select count(*) from public.vehicle_payments      where vehicle_id = v_root.id),
        'expenses',      (select count(*) from public.vehicle_expenses      where vehicle_id = v_root.id),
        'documents',     (select count(*) from public.vehicle_documents     where vehicle_id = v_root.id),
        'follow_ups',    (select count(*) from public.vehicle_follow_ups    where vehicle_id = v_root.id),
        'reservations',  (select count(*) from public.vehicle_reservations  where vehicle_id = v_root.id),
        'state_history', (select count(*) from public.vehicle_state_history where vehicle_id = v_root.id),
        'shipments',     (select count(*) from public.shipment_vehicles     where vehicle_id = v_root.id),
        'customs',       (select count(*) from public.customs_declaration_vehicles where vehicle_id = v_root.id),
        -- notes: todas las notas del bloc, también las borradas suavemente (el CASCADE se lleva todas).
        'notes',         (select count(*) from public.vehicle_notes         where vehicle_id = v_root.id),
        'bodywork',      (select count(*) from public.vehicle_bodywork      where vehicle_id = v_root.id),
        'interests',     (select count(*) from public.vehicle_interests     where vehicle_id = v_root.id))));
  end loop;

  for v_root in
    select id, description as label, brand from public.catalog_vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'catalog_vehicles', v_root.id, jsonb_build_object(
      'origin', 'china', 'batch_id', p_batch_id, 'description', v_root.label, 'brand', v_root.brand,
      'counts', jsonb_build_object(
        'quotes', (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.catalog_vehicle_id = v_root.id),
        'images', (select count(*) from public.catalog_vehicle_images where catalog_vehicle_id = v_root.id),
        'files',  (select count(*) from public.catalog_vehicle_files  where catalog_vehicle_id = v_root.id))));
  end loop;

  for v_root in
    select id, title as label, plate, vin from public.office_vehicles where trash_batch_id = p_batch_id
  loop
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('vehicle_purged', p_actor, 'office_vehicles', v_root.id, jsonb_build_object(
      'origin', 'oficina', 'batch_id', p_batch_id, 'title', v_root.label,
      'plate', v_root.plate, 'vin', v_root.vin,
      'counts', jsonb_build_object(
        'quotes', (select count(*) from public.quotes q where q.trash_batch_id = p_batch_id and q.office_vehicle_id = v_root.id),
        'images', (select count(*) from public.office_vehicle_images where office_vehicle_id = v_root.id))));
  end loop;

  -- 5. Borrar, en el orden del §6.2. Los hijos se van por el CASCADE de su
  --    padre: la purga nunca selecciona hijos por deleted_at.
  delete from public.quotes           where trash_batch_id = p_batch_id;
  delete from public.vehicles         where trash_batch_id = p_batch_id;
  delete from public.catalog_vehicles where trash_batch_id = p_batch_id;
  delete from public.office_vehicles  where trash_batch_id = p_batch_id;

  update public.trash_batches
     set status = 'purged', purged_at = v_now, purged_by = p_actor, purge_error = null
   where id = p_batch_id;

  v_deleted := jsonb_build_object(
    'usa',     coalesce(array_length(v_usa, 1), 0),
    'china',   coalesce(array_length(v_china, 1), 0),
    'oficina', coalesce(array_length(v_oficina, 1), 0),
    'quotes',  coalesce(array_length(v_quotes, 1), 0));

  return jsonb_build_object('batch_id', p_batch_id, 'purged', true,
                            'deleted', v_deleted, 'queued_objects', v_queued);
end;
$$;

ALTER FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) OWNER TO postgres;

COMMENT ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) IS 'Purga UN lote en el orden del docs/papelera-vehiculos.md §6.2: toma el lote con `for update skip locked`, verifica los invariantes del §6.4, encola en storage_gc_queue todo objeto que referencian sus filas, escribe la auditoría (vehicle_purged, una por raíz) y recién entonces borra — cotizaciones PRIMERO (quotes.vehicle_id es NO ACTION y el SET NULL de las otras dos anclas reventaría el CHECK de final). Los conteos de la auditoría de un vehículo USA incluyen, desde 20261008210000, notes (todas las notas del bloc, también las borradas) y bodywork (la chapería, 0 o 1). p_actor NULL = el job, y entonces respeta purge_after; no nulo = el dueño vaciando antes de tiempo (§10). No borra ningún objeto de storage: eso es la fase B (trash-storage-gc). Interna: sin GRANT: se llega por trash_purge_due (job) o trash_purge_batch (dueño).';

REVOKE ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) FROM anon;
GRANT ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) TO authenticated;
GRANT ALL ON FUNCTION public._trash_purge_one(p_batch_id uuid, p_actor uuid) TO service_role;

COMMIT;
