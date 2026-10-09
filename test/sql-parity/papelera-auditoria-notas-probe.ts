/**
 * Sonda de COMPORTAMIENTO de 20261008210000 (docs/DECISIONES.md, 2026-10-09): la auditoría de la purga
 * (`vehicle_purged`, docs/papelera-vehiculos.md §6.5) cuenta también las notas del bloc
 * (`vehicle_notes`, TODAS: vivas y borradas) y la chapería (`vehicle_bodywork`, 0 o 1) de cada vehículo
 * USA. Hermana de `trash-purge-probe.ts`, con el mismo mecanismo: corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`, ejercita la purga REAL —`trash_purge_batch` (el dueño) y
 * `trash_purge_due` (el job, `p_actor` NULL)— y al snapshot sólo llegan conteos y booleanos: nunca uuids
 * ni fechas.
 *
 * QUÉ FABRICA Y QUÉ MIDE:
 *
 *   conTodo   Un USA con tres notas —una borrada suavemente, una de fase (`history_id`) y una con un
 *             documento adjunto (`vehicle_note_documents`)— y la chapería cargada. Lo purga el DUEÑO
 *             antes de tiempo. Mide los `counts` de su fila de auditoría contra los conteos de cada
 *             hija tomados ANTES de mandarlo a la papelera (el «resto igual que antes»), que el archivo
 *             del documento adjunto a la nota se encola como el de cualquier documento, y que notas,
 *             vínculos y chapería desaparecen por el CASCADE.
 *   vacio     Un USA sin notas ni chapería: los dos conteos en 0. Lo purga el JOB.
 *   china     Un modelo China con una foto y un archivo, y
 *   oficina   una unidad de Oficina con una foto: los purga el JOB en la misma corrida. Sus `counts`
 *             no cambian de claves (no tienen notas ni chapería).
 */

export interface PapeleraAuditoriaNotasProbeSnapshot {
  conTodo: {
    /** Lo que se sembró, contado directo en las tablas. */
    seeded: {
      notes: number
      notesDeleted: number
      notesPhase: number
      notesWithDocument: number
      noteDocumentLinks: number
      bodywork: number
    }
    /** Las diez claves de siempre, contadas directo en cada hija ANTES de la papelera. */
    preCounts: Record<string, number>
    /** `old_data->'counts'` de su fila `vehicle_purged`. */
    counts: Record<string, number>
    auditRows: number
    origin: string
    actorIsOwner: boolean
    /** Lo que devuelve `trash_purge_batch` (= `_trash_purge_one`), sin el batch_id. */
    purgeResultKeys: string[]
    purged: boolean
    deleted: Record<string, number>
    queuedObjects: number
    /** El archivo del documento adjunto a la nota quedó en storage_gc_queue con su lote. */
    noteDocumentQueued: boolean
    /** Después del DELETE: lo que queda de cada cosa sembrada (todo en 0). */
    after: {
      vehicle: number
      notes: number
      noteDocumentLinks: number
      bodywork: number
      documents: number
      stateHistory: number
    }
    batchStatus: string
  }
  vacio: {
    counts: Record<string, number>
    auditRows: number
    actorIsNull: boolean
    vehicleGone: boolean
  }
  china: {
    origin: string
    counts: Record<string, number>
    auditRows: number
    actorIsNull: boolean
    gone: boolean
  }
  oficina: {
    origin: string
    counts: Record<string, number>
    auditRows: number
    actorIsNull: boolean
    gone: boolean
  }
  /** La corrida del job: purgó los tres lotes vencidos de la sonda y ninguno falló. */
  cron: { purged: number; failed: number }
}

export function papeleraAuditoriaNotasProbeSql(): string {
  return `
begin;

create temp table _sonda_pan (payload jsonb) on commit drop;

-- Mandar UNA raíz a la papelera como el admin (la RPC real), y devolver su lote.
create function pg_temp.trash(p_actor uuid, p_origin text, p_id uuid) returns uuid
language plpgsql as $f$
declare
  v_res jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_actor, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', p_origin, 'id', p_id)),
    'single', 'sonda de test/sql-parity/papelera-auditoria-notas-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return (v_res->>'batch_id')::uuid;
end
$f$;

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 12);
  v_owner     uuid;
  v_admin     uuid;
  v_state     uuid;
  v_doctype   uuid;
  v_cat       uuid;
  v_full      uuid;
  v_empty     uuid;
  v_cv        uuid;
  v_off       uuid;
  v_hist      uuid;
  v_doc       uuid;
  v_n_deleted uuid;
  v_n_phase   uuid;
  v_n_doc     uuid;
  v_docpath   text;
  v_b_full    uuid;
  v_b_empty   uuid;
  v_b_cv      uuid;
  v_b_off     uuid;
  v_seeded    jsonb;
  v_pre       jsonb;
  v_res       jsonb;
  v_job       jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  if v_owner is null or v_admin is null then
    raise exception 'La sonda de la auditoría de la purga necesita un owner y un admin activos en la base local (supabase/seed).';
  end if;
  select id into v_state from public.vehicle_states order by is_initial desc, sort_order limit 1;
  select id into v_doctype from public.document_types order by sort_order, name limit 1;
  if v_doctype is null then
    raise exception 'La sonda de la auditoría de la purga necesita al menos un document_types en el seed.';
  end if;

  -- ═══════════════════════════════════════════════════════════════════════
  -- conTodo: tres notas (borrada, de fase, con documento) y chapería
  -- ═══════════════════════════════════════════════════════════════════════
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAPAN' || v_tag, 'SondaPanConTodo' || v_tag, 'X', 'Y', v_owner, v_owner, v_state)
  returning id into v_full;

  insert into public.vehicle_state_history (vehicle_id, to_state_id)
  values (v_full, v_state) returning id into v_hist;

  v_docpath := 'sonda-pan/' || v_tag || '-adjunto-a-nota.pdf';
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, uploaded_by)
  values (v_full, v_doctype, 'uploaded', v_docpath, 'adjunto-a-nota.pdf', v_owner)
  returning id into v_doc;

  insert into public.vehicle_notes (vehicle_id, body) values (v_full, 'Sonda: nota que se borra')
  returning id into v_n_deleted;
  update public.vehicle_notes set deleted_at = now(), deleted_by = v_owner where id = v_n_deleted;

  insert into public.vehicle_notes (vehicle_id, history_id, body) values (v_full, v_hist, 'Sonda: nota de fase')
  returning id into v_n_phase;

  insert into public.vehicle_notes (vehicle_id, body) values (v_full, 'Sonda: nota con documento')
  returning id into v_n_doc;
  insert into public.vehicle_note_documents (note_id, document_id) values (v_n_doc, v_doc);

  insert into public.vehicle_bodywork (vehicle_id, budget_amount, budget_currency, notes)
  values (v_full, 1500, 'USD', 'Sonda: chapería');

  v_seeded := jsonb_build_object(
    'notes',             (select count(*) from public.vehicle_notes where vehicle_id = v_full),
    'notesDeleted',      (select count(*) from public.vehicle_notes where vehicle_id = v_full and deleted_at is not null),
    'notesPhase',        (select count(*) from public.vehicle_notes where vehicle_id = v_full and history_id is not null),
    'notesWithDocument', (select count(distinct nd.note_id) from public.vehicle_note_documents nd
                            join public.vehicle_notes n on n.id = nd.note_id where n.vehicle_id = v_full),
    'noteDocumentLinks', (select count(*) from public.vehicle_note_documents nd
                            join public.vehicle_notes n on n.id = nd.note_id where n.vehicle_id = v_full),
    'bodywork',          (select count(*) from public.vehicle_bodywork where vehicle_id = v_full));

  -- Las diez claves de siempre, contadas directo: la purga tiene que dar lo mismo.
  v_pre := jsonb_build_object(
    'quotes',        (select count(*) from public.quotes                where vehicle_id = v_full),
    'payments',      (select count(*) from public.vehicle_payments      where vehicle_id = v_full),
    'expenses',      (select count(*) from public.vehicle_expenses      where vehicle_id = v_full),
    'documents',     (select count(*) from public.vehicle_documents     where vehicle_id = v_full),
    'follow_ups',    (select count(*) from public.vehicle_follow_ups    where vehicle_id = v_full),
    'reservations',  (select count(*) from public.vehicle_reservations  where vehicle_id = v_full),
    'state_history', (select count(*) from public.vehicle_state_history where vehicle_id = v_full),
    'shipments',     (select count(*) from public.shipment_vehicles     where vehicle_id = v_full),
    'customs',       (select count(*) from public.customs_declaration_vehicles where vehicle_id = v_full),
    'interests',     (select count(*) from public.vehicle_interests     where vehicle_id = v_full));

  v_b_full := pg_temp.trash(v_admin, 'usa', v_full);

  -- El dueño vacía antes de tiempo (purge_after sigue en el futuro).
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_purge_batch(v_b_full);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- ═══════════════════════════════════════════════════════════════════════
  -- vacio, china y oficina: tres lotes vencidos que purga el job
  -- ═══════════════════════════════════════════════════════════════════════
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAPANV' || v_tag, 'SondaPanVacio' || v_tag, 'X', 'Y', v_owner, v_owner, v_state)
  returning id into v_empty;

  insert into public.catalog_categories (name, created_by, is_active)
  values ('SondaPanCategoria' || v_tag, v_owner, true) returning id into v_cat;
  insert into public.catalog_vehicles (category_id, description, brand, model, year, created_by)
  values (v_cat, 'SondaPan China ' || v_tag, 'Sonda', 'Pan', 2025, v_owner) returning id into v_cv;
  insert into public.catalog_vehicle_images (catalog_vehicle_id, url, sort_order)
  values (v_cv, 'http://sonda.invalid/storage/v1/object/public/catalog/sonda-pan-' || v_tag || '.webp', 0);
  insert into public.catalog_vehicle_files (catalog_vehicle_id, storage_path, filename, mime_type, size_bytes)
  values (v_cv, 'sonda-pan/' || v_tag || '-ficha.pdf', 'ficha.pdf', 'application/pdf', 1);

  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPan' || v_tag, 'SondaPanOficina' || v_tag, 'X', v_owner, 'available')
  returning id into v_off;
  insert into public.office_vehicle_images (office_vehicle_id, url, sort_order)
  values (v_off, 'http://sonda.invalid/storage/v1/object/public/office/sonda-pan-' || v_tag || '.webp', 0);

  v_b_empty := pg_temp.trash(v_admin, 'usa', v_empty);
  v_b_cv    := pg_temp.trash(v_admin, 'china', v_cv);
  v_b_off   := pg_temp.trash(v_admin, 'oficina', v_off);
  update public.trash_batches set purge_after = now() - interval '1 day'
   where id in (v_b_empty, v_b_cv, v_b_off);

  -- El job: rol postgres, sin jwt (así corre pg_cron).
  v_job := public.trash_purge_due(50);

  -- ── Mediciones ────────────────────────────────────────────────────────
  insert into _sonda_pan (payload)
  select jsonb_build_object(
    'conTodo', jsonb_build_object(
      'seeded', v_seeded,
      'preCounts', v_pre,
      'counts', (select old_data->'counts' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_full),
      'auditRows', (select count(*) from public.audit_logs
                     where action = 'vehicle_purged' and target_id = v_full),
      'origin', (select old_data->>'origin' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_full),
      'actorIsOwner', (select actor_id = v_owner from public.audit_logs
                        where action = 'vehicle_purged' and target_id = v_full),
      'purgeResultKeys', (select jsonb_agg(k order by k) from jsonb_object_keys(v_res - 'batch_id') k),
      'purged', v_res->'purged',
      'deleted', v_res->'deleted',
      'queuedObjects', v_res->'queued_objects',
      'noteDocumentQueued', exists (select 1 from public.storage_gc_queue
                                     where bucket = 'vehicle-files' and path = v_docpath
                                       and batch_id = v_b_full),
      'after', jsonb_build_object(
        'vehicle',           (select count(*) from public.vehicles where id = v_full),
        'notes',             (select count(*) from public.vehicle_notes
                               where id in (v_n_deleted, v_n_phase, v_n_doc) or vehicle_id = v_full),
        'noteDocumentLinks', (select count(*) from public.vehicle_note_documents
                               where note_id in (v_n_deleted, v_n_phase, v_n_doc) or document_id = v_doc),
        'bodywork',          (select count(*) from public.vehicle_bodywork where vehicle_id = v_full),
        'documents',         (select count(*) from public.vehicle_documents where vehicle_id = v_full),
        'stateHistory',      (select count(*) from public.vehicle_state_history where vehicle_id = v_full)),
      'batchStatus', (select status from public.trash_batches where id = v_b_full)),

    'vacio', jsonb_build_object(
      'counts', (select old_data->'counts' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_empty),
      'auditRows', (select count(*) from public.audit_logs
                     where action = 'vehicle_purged' and target_id = v_empty),
      'actorIsNull', (select actor_id is null from public.audit_logs
                       where action = 'vehicle_purged' and target_id = v_empty),
      'vehicleGone', not exists (select 1 from public.vehicles where id = v_empty)),

    'china', jsonb_build_object(
      'origin', (select old_data->>'origin' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_cv),
      'counts', (select old_data->'counts' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_cv),
      'auditRows', (select count(*) from public.audit_logs
                     where action = 'vehicle_purged' and target_id = v_cv),
      'actorIsNull', (select actor_id is null from public.audit_logs
                       where action = 'vehicle_purged' and target_id = v_cv),
      'gone', not exists (select 1 from public.catalog_vehicles where id = v_cv)),

    'oficina', jsonb_build_object(
      'origin', (select old_data->>'origin' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_off),
      'counts', (select old_data->'counts' from public.audit_logs
                  where action = 'vehicle_purged' and target_id = v_off),
      'auditRows', (select count(*) from public.audit_logs
                     where action = 'vehicle_purged' and target_id = v_off),
      'actorIsNull', (select actor_id is null from public.audit_logs
                       where action = 'vehicle_purged' and target_id = v_off),
      'gone', not exists (select 1 from public.office_vehicles where id = v_off)),

    'cron', jsonb_build_object(
      'purged', (select count(*) from jsonb_array_elements(v_job->'batches') b
                  where (b->>'batch_id')::uuid in (v_b_empty, v_b_cv, v_b_off)
                    and (b->>'purged')::boolean),
      'failed', (select count(*) from jsonb_array_elements(v_job->'batches') b
                  where (b->>'batch_id')::uuid in (v_b_empty, v_b_cv, v_b_off)
                    and b->>'reason' = 'error'))
  );
end
$sonda$;

select payload::text from _sonda_pan;

rollback;
`
}

export function parsePapeleraAuditoriaNotasProbe(
  raw: string,
): PapeleraAuditoriaNotasProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la auditoría de la purga (20261008210000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PapeleraAuditoriaNotasProbeSnapshot
}
