/**
 * Sonda de COMPORTAMIENTO de la purga (docs/papelera-vehiculos.md §6, etapa
 * 7). Hermana de `trash-probe.ts` (Red 1, el sitio) y
 * `trash-children-probe.ts` (los hijos), con el mismo mecanismo: corre dentro
 * de un `BEGIN … ROLLBACK` contra la base local desde `pnpm gen:sql-snapshot`,
 * y al snapshot sólo llegan booleanos y conteos, así que `snapshot-freshness`
 * puede regenerarla y compararla byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO Y NO TEXTO. La purga es la única parte de la papelera
 * que borra. Verificar que «el orden está escrito» o que «el refcount se
 * llama» no dice nada sobre lo que pasa cuando un objeto está compartido o
 * cuando un lote llegó a su fecha pero alguien lo restauró antes. Así que se
 * ejercita la purga REAL —`trash_purge_due` (el job) y `trash_purge_batch`
 * (el dueño)— y se mide el resultado.
 *
 * QUÉ FABRICA Y QUÉ MIDE, caso por caso (todos con las RPC reales):
 *
 *   compartido  Dos unidades de Oficina comparten una foto (el dedupe por
 *               hash de `uploadImageByHash`) y la de prueba tiene además una
 *               propia. Se purga la de prueba: la fila de la viva sigue
 *               entera, el refcount de la compartida sigue en 1 —así que la
 *               fase B no la va a borrar— y el de la propia cae a 0.
 *   chat        Un USA con su cotización, los dos posteados como ficha en una
 *               conversación. Se purga: los mensajes SIGUEN ahí, con la
 *               referencia en NULL y la conversación completa (§6.4).
 *   restaurado  Un lote que llegó a `purge_after` pero se restauró antes. El
 *               job no lo toca.
 *   comprobante Una cotización del lote con `quote_invoices` — un estado que
 *               la entrada a la papelera ya impide (§7), fabricado a mano.
 *               La purga se niega y lo dice; el lote queda entero.
 *   permisos    El admin NO puede vaciar antes de tiempo; el dueño sí (§10).
 *   idempotente Correr el job dos veces seguidas: la segunda no purga nada.
 *
 * DETERMINISTA: los ids y los marcadores nacen y mueren en la transacción.
 */

export interface TrashPurgeSharedObject {
  /** La unidad viva quedó con su fila de imagen intacta. */
  liveRowKept: boolean
  /** Refcount del objeto COMPARTIDO después de purgar: > 0 ⇒ la fase B no lo borra. */
  sharedRefcount: number
  /** Refcount del objeto PROPIO después de purgar: 0 ⇒ la fase B sí lo borra. */
  ownRefcount: number
  /** Los dos paths quedaron encolados para la fase B. */
  sharedQueued: boolean
  ownQueued: boolean
  /** La unidad de prueba ya no existe. */
  purgedRowGone: boolean
  /** Una fila `vehicle_purged` por raíz, con el batch_id y sin costos. */
  auditRows: number
  auditHasBatchId: boolean
  /** El lote sobrevive como constancia. */
  batchStatus: string
}

export interface TrashPurgeChat {
  /** Los mensajes de ficha siguen existiendo después de la purga. */
  vehicleMessageKept: boolean
  quoteMessageKept: boolean
  /** …con la referencia en NULL (SET NULL) y el kind intacto. */
  vehicleRefNull: boolean
  quoteRefNull: boolean
  vehicleKind: string
  quoteKind: string
  /** La conversación no perdió ningún mensaje (incluido el de texto vecino). */
  messagesInConversation: number
  /** Insertar una ficha NUEVA sin referencia sigue prohibido. */
  insertWithoutRefRejected: boolean
  /** El documento del vehículo se encoló para la fase B. */
  documentQueued: boolean
}

export interface TrashPurgeRestored {
  /** El job no purgó nada aunque `purge_after` ya pasó. */
  purgedByJob: number
  /** El vehículo restaurado sigue vivo y visible. */
  rowAlive: boolean
  batchStatus: string
  /** Nada se encoló para storage. */
  queuedObjects: number
}

export interface TrashPurgeBlocked {
  /** La purga levantó excepción en vez de borrar. */
  raised: boolean
  /** El mensaje nombra el motivo. */
  mentionsComprobante: boolean
  /** El lote quedó entero: ni filas borradas ni entradas encoladas. */
  batchStatus: string
  rowsKept: number
  queuedObjects: number
  /** El job, en cambio, no se cae: anota el error y sigue. */
  jobFailed: number
  jobAttempts: number
  jobErrorStored: boolean
  /** §6.3: al TERCER intento fallido, el dueño se entera. */
  ownerNotifiedAtThird: number
}

export interface TrashPurgePermissions {
  /** §10: el admin manda a la papelera y restaura, pero no vacía. */
  adminRejected: boolean
  adminMessageMentionsDueno: boolean
  /** El dueño sí, y sin esperar los 30 días. */
  ownerPurged: boolean
}

export interface TrashPurgeIdempotence {
  /** Primera corrida del job: cuántos lotes purgó. */
  firstRunPurged: number
  /**
   * Segunda corrida seguida: no purga nada. El `failed` no es cero a
   * propósito — el lote con comprobante del caso «blocked» sigue en la cola y
   * vuelve a negarse, que es exactamente lo que tiene que hacer.
   */
  secondRunPurged: number
  secondRunFailed: number
}

export interface TrashPurgeProbeSnapshot {
  sharedObject: TrashPurgeSharedObject
  chat: TrashPurgeChat
  restored: TrashPurgeRestored
  blocked: TrashPurgeBlocked
  permissions: TrashPurgePermissions
  idempotence: TrashPurgeIdempotence
  /** Los dos jobs de pg_cron: nombre → activo. Etapa 7: los dos en false. */
  cronJobs: Record<string, boolean>
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error aborta la transacción.
 */
export function trashPurgeProbeSql(): string {
  return `
begin;

create temp table _sonda_purga (payload jsonb) on commit drop;

do $sonda$
declare
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 12);
  v_base       constant text := 'http://sonda.invalid/storage/v1/object/public/office/';
  v_owner      uuid;
  v_admin      uuid;
  v_state      uuid;
  v_conv       uuid;
  v_live_off   uuid;   -- la unidad de Oficina que sigue viva
  v_dead_off   uuid;   -- la que se purga
  v_usa        uuid;
  v_usa_quote  uuid;
  v_restored   uuid;
  v_blocked    uuid;
  v_blocked_q  uuid;
  v_early      uuid;
  v_batch      uuid;
  v_batch_chat uuid;
  v_batch_rest uuid;
  v_batch_blk  uuid;
  v_batch_erl  uuid;
  v_doctype    uuid;
  v_msg_veh    uuid;
  v_msg_quo    uuid;
  v_shared     constant text := 'sonda-compartida-';
  v_own        constant text := 'sonda-propia-';
  v_docpath    text;
  v_res        jsonb;
  v_out        jsonb := '{}'::jsonb;
  v_err        text;
  v_raised     boolean;
  v_n          integer;
  v_status     text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by created_at limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by created_at limit 1;
  if v_owner is null or v_admin is null then
    raise exception 'La sonda de la purga necesita un owner y un admin activos en la base local (supabase/seed).';
  end if;
  select id into v_state from public.vehicle_states order by is_initial desc, sort_order limit 1;
  select id into v_doctype from public.document_types order by sort_order, name limit 1;
  if v_doctype is null then
    raise exception 'La sonda de la purga necesita al menos un document_types en el seed.';
  end if;

  -- =====================================================================
  -- CASO «compartido»: dos unidades de Oficina que comparten una foto
  -- =====================================================================
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPurga' || v_tag, 'SondaPurgaViva' || v_tag, 'X', v_owner, 'available')
  returning id into v_live_off;
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPurga' || v_tag, 'SondaPurgaMuerta' || v_tag, 'X', v_owner, 'available')
  returning id into v_dead_off;

  -- El dedupe por hash: las dos filas apuntan al MISMO objeto.
  insert into public.office_vehicle_images (office_vehicle_id, url, sort_order) values
    (v_live_off, v_base || v_shared || v_tag || '.webp', 0),
    (v_dead_off, v_base || v_shared || v_tag || '.webp', 0),
    (v_dead_off, v_base || v_own    || v_tag || '.webp', 1);

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_dead_off)),
    'single', 'sonda de test/sql-parity/trash-purge-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch := (v_res->>'batch_id')::uuid;

  -- Vencido: el job puede tomarlo.
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch;

  -- =====================================================================
  -- CASO «chat»: un USA con cotización, los dos posteados como ficha
  -- =====================================================================
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAPURGA' || v_tag, 'SondaPurgaUsa' || v_tag, 'X', 'Y', v_owner, v_owner, v_state)
  returning id into v_usa;
  insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
  values (v_owner, 'usa', 'preliminary', 'active', v_usa, 'SondaPurgaCot' || v_tag)
  returning id into v_usa_quote;

  v_docpath := 'sonda-purga/' || v_tag || '-titulo.pdf';
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, storage_path, filename, uploaded_by)
  values (v_usa, v_doctype, 'uploaded', v_docpath, 'titulo.pdf', v_owner);

  insert into public.chat_conversations (kind, name, created_by)
  values ('group', 'SondaPurga' || v_tag, v_owner)
  returning id into v_conv;
  insert into public.chat_conversation_members (conversation_id, member_id) values
    (v_conv, v_owner), (v_conv, v_admin);
  insert into public.chat_messages (conversation_id, sender_id, kind, body)
  values (v_conv, v_owner, 'text', 'Miren este vehículo');
  insert into public.chat_messages (conversation_id, sender_id, kind, vehicle_id)
  values (v_conv, v_owner, 'vehicle', v_usa) returning id into v_msg_veh;
  insert into public.chat_messages (conversation_id, sender_id, kind, quote_id)
  values (v_conv, v_owner, 'quote', v_usa_quote) returning id into v_msg_quo;

  -- Una ficha NUEVA sin referencia sigue prohibida (el CHECK ya no puede
  -- expresarlo; lo hace trg_chat_messages_require_ficha_ref).
  begin
    insert into public.chat_messages (conversation_id, sender_id, kind, vehicle_id)
    values (v_conv, v_owner, 'vehicle', null);
    v_raised := false;
  exception when others then
    v_raised := true;
  end;
  v_out := v_out || jsonb_build_object('chat_insert_rejected', v_raised);

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', v_usa)),
    'single', 'sonda de test/sql-parity/trash-purge-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch_chat := (v_res->>'batch_id')::uuid;
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch_chat;

  -- =====================================================================
  -- CASO «restaurado»: vencido, pero rescatado antes de que corra el job
  -- =====================================================================
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPurga' || v_tag, 'SondaPurgaRestaurada' || v_tag, 'X', v_owner, 'available')
  returning id into v_restored;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_restored)),
    'single', 'sonda de test/sql-parity/trash-purge-probe.ts', true, null);
  v_batch_rest := (v_res->>'batch_id')::uuid;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch_rest;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.trash_restore(v_batch_rest);
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- =====================================================================
  -- CASO «comprobante»: el estado que la entrada impide, fabricado a mano
  -- =====================================================================
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPurga' || v_tag, 'SondaPurgaBloqueada' || v_tag, 'X', v_owner, 'available')
  returning id into v_blocked;
  insert into public.quotes (created_by, import_source, kind, status, office_vehicle_id, title)
  values (v_owner, 'office', 'preliminary', 'active', v_blocked, 'SondaPurgaBloq' || v_tag)
  returning id into v_blocked_q;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_blocked)),
    'single', 'sonda de test/sql-parity/trash-purge-probe.ts', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_batch_blk := (v_res->>'batch_id')::uuid;
  update public.trash_batches set purge_after = now() - interval '1 day' where id = v_batch_blk;

  -- El comprobante llega DESPUÉS de que la cotización entró al lote: por eso
  -- el gate de la entrada (§7) no lo vio. Es el escenario imposible que el
  -- cinturón del §6.4 tiene que atajar igual.
  insert into public.quote_invoices (quote_id, series, number, customer_name, amount_usd, created_by)
  values (v_blocked_q, 'S', 9000 + (random() * 900)::int, 'Sonda', 1, v_owner);

  begin
    perform public._trash_purge_one(v_batch_blk, v_owner);
    v_raised := false; v_err := '';
  exception when others then
    v_raised := true; v_err := sqlerrm;
  end;
  select status into v_status from public.trash_batches where id = v_batch_blk;
  select count(*) into v_n from public.office_vehicles where trash_batch_id = v_batch_blk;
  v_out := v_out || jsonb_build_object('blocked', jsonb_build_object(
    'raised', v_raised,
    'mentionsComprobante', position('comprobante emitido' in coalesce(v_err, '')) > 0,
    'batchStatus', v_status,
    'rowsKept', v_n,
    'queuedObjects', (select count(*) from public.storage_gc_queue where batch_id = v_batch_blk)));

  -- =====================================================================
  -- CASO «permisos» (§10): un lote SIN vencer, para vaciarlo antes de tiempo
  -- =====================================================================
  insert into public.office_vehicles (brand, title, model, created_by, status)
  values ('SondaPurga' || v_tag, 'SondaPurgaTemprana' || v_tag, 'X', v_owner, 'available')
  returning id into v_early;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_early)),
    'single', 'sonda de test/sql-parity/trash-purge-probe.ts', true, null);
  v_batch_erl := (v_res->>'batch_id')::uuid;

  -- El admin, que acaba de mandarlo, NO puede vaciarlo.
  begin
    perform public.trash_purge_batch(v_batch_erl);
    v_raised := false; v_err := '';
  exception when others then
    v_raised := true; v_err := sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_out := v_out || jsonb_build_object('perm_admin', jsonb_build_object(
    'rejected', v_raised,
    'mentionsDueno', position('sólo del dueño' in coalesce(v_err, '')) > 0));

  -- El dueño sí, y purge_after sigue en el futuro.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_purge_batch(v_batch_erl);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_out := v_out || jsonb_build_object('perm_owner', coalesce((v_res->>'purged')::boolean, false));

  -- =====================================================================
  -- EL JOB: dos corridas seguidas
  -- =====================================================================
  v_res := public.trash_purge_due(50);
  v_out := v_out || jsonb_build_object('job1', v_res);
  v_res := public.trash_purge_due(50);
  v_out := v_out || jsonb_build_object('job2', v_res);
  -- Tercera: el lote con comprobante llega a purge_attempts = 3 y el dueño se
  -- entera (§6.3). Se mide la notificación, no el texto.
  v_res := public.trash_purge_due(50);
  v_out := v_out || jsonb_build_object('job3', v_res);

  -- ── Mediciones ────────────────────────────────────────────────────────
  insert into _sonda_purga (payload)
  select jsonb_build_object(
    'sharedObject', jsonb_build_object(
      'liveRowKept', exists (select 1 from public.office_vehicle_images
                              where office_vehicle_id = v_live_off
                                and url = v_base || v_shared || v_tag || '.webp'),
      'sharedRefcount', public.storage_object_refcount('office', v_shared || v_tag || '.webp'),
      'ownRefcount',    public.storage_object_refcount('office', v_own    || v_tag || '.webp'),
      'sharedQueued', exists (select 1 from public.storage_gc_queue
                               where bucket = 'office' and path = v_shared || v_tag || '.webp'),
      'ownQueued',    exists (select 1 from public.storage_gc_queue
                               where bucket = 'office' and path = v_own    || v_tag || '.webp'),
      'purgedRowGone', not exists (select 1 from public.office_vehicles where id = v_dead_off),
      'auditRows', (select count(*) from public.audit_logs
                     where action = 'vehicle_purged' and target_id = v_dead_off),
      'auditHasBatchId', exists (select 1 from public.audit_logs
                                  where action = 'vehicle_purged' and target_id = v_dead_off
                                    and (old_data->>'batch_id')::uuid = v_batch),
      'batchStatus', (select status from public.trash_batches where id = v_batch)),

    'chat', jsonb_build_object(
      'vehicleMessageKept', exists (select 1 from public.chat_messages where id = v_msg_veh),
      'quoteMessageKept',   exists (select 1 from public.chat_messages where id = v_msg_quo),
      'vehicleRefNull', (select vehicle_id is null from public.chat_messages where id = v_msg_veh),
      'quoteRefNull',   (select quote_id   is null from public.chat_messages where id = v_msg_quo),
      'vehicleKind', (select kind from public.chat_messages where id = v_msg_veh),
      'quoteKind',   (select kind from public.chat_messages where id = v_msg_quo),
      'messagesInConversation', (select count(*) from public.chat_messages
                                  where conversation_id = v_conv and deleted_at is null),
      'insertWithoutRefRejected', v_out->'chat_insert_rejected',
      'documentQueued', exists (select 1 from public.storage_gc_queue
                                 where bucket = 'vehicle-files' and path = v_docpath)),

    'restored', jsonb_build_object(
      'purgedByJob', (select count(*) from jsonb_array_elements(v_out->'job1'->'batches') b
                       where (b->>'batch_id')::uuid = v_batch_rest and (b->>'purged')::boolean),
      'rowAlive', exists (select 1 from public.office_vehicles
                           where id = v_restored and deleted_at is null),
      'batchStatus', (select status from public.trash_batches where id = v_batch_rest),
      'queuedObjects', (select count(*) from public.storage_gc_queue where batch_id = v_batch_rest)),

    'blocked', (v_out->'blocked')
      || jsonb_build_object(
           'jobFailed', (select count(*) from jsonb_array_elements(v_out->'job1'->'batches') b
                          where (b->>'batch_id')::uuid = v_batch_blk and b->>'reason' = 'error'),
           'jobAttempts', (select purge_attempts from public.trash_batches where id = v_batch_blk),
           'jobErrorStored', (select purge_error is not null from public.trash_batches where id = v_batch_blk),
           'ownerNotifiedAtThird', (select count(*) from public.notifications n
                                     join public.profiles p on p.id = n.recipient_id
                                    where n.ref_table = 'trash_batches' and n.ref_id = v_batch_blk
                                      and p.role = 'owner')),

    'permissions', jsonb_build_object(
      'adminRejected', v_out->'perm_admin'->'rejected',
      'adminMessageMentionsDueno', v_out->'perm_admin'->'mentionsDueno',
      'ownerPurged', v_out->'perm_owner'),

    'idempotence', jsonb_build_object(
      'firstRunPurged', v_out->'job1'->'purged',
      'secondRunPurged', v_out->'job2'->'purged',
      'secondRunFailed', v_out->'job2'->'failed'),

    'cronJobs', (select coalesce(jsonb_object_agg(jobname, active), '{}'::jsonb)
                   from cron.job where jobname like 'papelera-%')
  );
end
$sonda$;

select payload::text from _sonda_purga;

rollback;
`
}

export function parseTrashPurgeProbe(raw: string): TrashPurgeProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la purga no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as TrashPurgeProbeSnapshot
}
