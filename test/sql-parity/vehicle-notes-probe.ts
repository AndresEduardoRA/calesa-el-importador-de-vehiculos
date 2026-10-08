/**
 * Sonda de COMPORTAMIENTO del bloc de notas de un vehículo USA (S1,
 * docs/DECISIONES.md, 2026-10-08): `vehicle_notes`, su vínculo con documentos
 * (`vehicle_note_documents`) y la nota que `change_vehicle_state` deja en la
 * primera. Hermana de `part-item-crud-probe.ts`: corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot llegan
 * SQLSTATE, mensajes, booleanos y conteos (fixtures de nombre fijo, nunca uuids
 * ni marcas de tiempo).
 *
 * POR QUÉ UNA SONDA. «Sólo su autor las edita o las borra, y la base lo exige
 * aunque se llame a la API directo» no se lee en un texto de política: se mide,
 * llamando como cada actor con `set local role authenticated`, que es lo que
 * hace PostgREST.
 *
 * ACTORES. El owner (ve toda la logística); `advisorA`, que registró el vehículo
 * (`vehicles.created_by`, por eso lo ve y puede escribir, y NO tiene
 * `logistics.document.write` hasta que se le suma un rol aditivo temporal); y
 * `advisorB`, que no tiene nada que ver con el vehículo.
 *
 * LOS VEHÍCULOS. `v1` (de A, en el que pasa casi todo), `v2` (del owner, para
 * «el documento es de otro vehículo»), `v3` (con una nota, que va a la
 * papelera) y `v4` (una subasta vencida, para la nota automática).
 */

export interface NotesOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
  /** Filas que tocó la sentencia (`null` si falló). */
  rows: number | null
}

export interface VehicleNotesProbeSnapshot {
  // ── Alta ─────────────────────────────────────────────────────────────────
  ownerInsert: NotesOutcome
  /** El autor y el sello salen de la sesión, no del cliente. */
  ownerNoteAuthor: {
    createdBy: boolean
    updatedBy: boolean
    notDeleted: boolean
  }
  advisorInsert: NotesOutcome
  advisorNoteAuthor: boolean
  forgedAuthor: NotesOutcome
  forgedHistory: NotesOutcome
  emptyBody: NotesOutcome
  blankBody: NotesOutcome
  tooLong: NotesOutcome
  exactly2000: NotesOutcome
  noAccessInsert: NotesOutcome
  trashedVehicleInsert: NotesOutcome

  // ── Lectura ──────────────────────────────────────────────────────────────
  read: {
    owner: number
    advisorA: number
    advisorB: number
    /** Las notas de un vehículo en la papelera: el owner no las ve. */
    ownerTrashedVehicle: number
  }

  // ── Editar y borrar ──────────────────────────────────────────────────────
  editByOther: NotesOutcome
  deleteByOther: NotesOutcome
  editByAuthor: NotesOutcome
  editStamp: { bodyChanged: boolean; updatedByAuthor: boolean }
  deleteByAuthor: NotesOutcome
  deleteStamp: {
    deleted: boolean
    deletedByAuthor: boolean
    rowStillThere: boolean
  }
  editAfterDelete: NotesOutcome
  undelete: NotesOutcome
  reassignVehicle: NotesOutcome
  rewriteAuthor: NotesOutcome
  directDelete: NotesOutcome
  /** Sin acceso al vehículo el UPDATE no encuentra la fila: 0 filas, sin error. */
  noAccessEdit: NotesOutcome
  /** Lo que hace el ON DELETE SET NULL de un perfil: sólo toca created_by. */
  setNullPasses: boolean
  /** Sin sesión (service_role, una migración) la guarda no se aplica. */
  noSession: NotesOutcome

  // ── La nota del cambio de fase ───────────────────────────────────────────
  moveWithNote: NotesOutcome
  moveNote: {
    rows: number
    body: string | null
    linkedToHistory: boolean
    authorIsMover: boolean
    /** vehicle_state_history.note, intacta (con sus espacios). */
    historyNote: string | null
    /** audit_logs.new_data.note, intacta. */
    auditNote: string | null
  }
  moveWithoutNote: NotesOutcome
  moveWithoutNoteRows: number
  moveBlankNote: NotesOutcome
  moveBlankNoteRows: number
  blankHistoryNote: string | null
  moveTooLong: NotesOutcome
  /** Rechazada antes de escribir: el vehículo no se movió ni dejó historial. */
  moveTooLongWroteNothing: boolean
  moveExactly2000: NotesOutcome
  moveExactly2000Length: number | null
  /** Una fila del historial tiene a lo sumo una nota. */
  secondNoteSameHistory: NotesOutcome
  /** El preview (sólo lectura) no escribe notas. */
  previewWritesNothing: boolean
  /** La nota se edita desde vehicle_notes: el historial sigue diciendo lo que se escribió. */
  editMoveNote: NotesOutcome
  editMoveNoteKeepsHistory: boolean
  /** La nota automática de process_ended_auctions no se vuelve editable. */
  auction: { historyRows: number; noteRows: number }

  // ── Documentos de la nota ────────────────────────────────────────────────
  attachWithoutKey: NotesOutcome
  attach: NotesOutcome
  attachTwice: NotesOutcome
  attachOtherVehicleDoc: NotesOutcome
  attachByNonAuthor: NotesOutcome
  attachToDeletedNote: NotesOutcome
  attachForgedAuthor: NotesOutcome
  attachUpdate: NotesOutcome
  attachDelete: NotesOutcome
  linkRead: { advisorA: number; advisorB: number }
  /** Borrar la nota (suave) no borra el documento ni su vínculo. */
  afterNoteDelete: { documentAlive: boolean; linkThere: boolean }
  /** Borrar el documento (delete_vehicle_document) lo saca del vínculo visible. */
  linkedDocumentVisibleAfterDocDelete: number

  // ── Estructura ───────────────────────────────────────────────────────────
  structure: {
    notesTriggers: string[]
    linkTriggers: string[]
    historyIdUniqueIndex: boolean
  }
}

export function vehicleNotesProbeSql(): string {
  return `
begin;

create temp table _sonda_s1 (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated). Sin p_keep lo deshace. Devuelve {sqlstate, message, rows}.
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_rows  bigint;
begin
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute p_sql;
    get diagnostics v_rows = row_count;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
      v_rows  := null;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'rows', v_rows);
end
$f$;

-- Una fixture que falla aborta la sonda entera.
create function pg_temp.must(p_uid uuid, p_sql text) returns void
language plpgsql as $f$
declare
  v_res jsonb := pg_temp.as_user(p_uid, p_sql, true);
begin
  if v_res->>'sqlstate' is not null then
    raise exception 'Fixture de la sonda S1 falló (%): % — %', p_sql, v_res->>'sqlstate', v_res->>'message';
  end if;
end
$f$;

-- Cuenta lo que devuelve p_sql (un count) leyendo como p_uid.
create function pg_temp.count_as(p_uid uuid, p_sql text) returns bigint
language plpgsql as $f$
declare
  v_n bigint;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v_n;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end
$f$;

do $sonda$
declare
  v_tag      constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner    uuid;
  v_adv_a    uuid;
  v_adv_b    uuid;
  v_role_dw  uuid;
  v_doctype  uuid;
  v_s0       uuid;
  v_s1       uuid;
  v_s2       uuid;
  v_s3       uuid;
  v_s4       uuid;
  v_v1       uuid;
  v_v2       uuid;
  v_v3       uuid;
  v_v4       uuid;
  v_batch    uuid;
  v_d1       uuid;
  v_d1b      uuid;
  v_d2       uuid;
  v_n_owner  uuid;
  v_n_adv    uuid;
  v_n_move   uuid;
  v_n_dead   uuid;
  v_n_attach uuid;
  v_h_move   uuid;
  v_h_blank  uuid;
  v_h_2000   uuid;
  v_hist_cnt bigint;
  v_cnt      bigint;
  v_cnt2     bigint;
  v_out      jsonb := '{}'::jsonb;
  v_res      jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_a from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by id limit 1;
  select id into v_adv_b from public.profiles
   where role = 'advisor' and is_active and not is_blocked and id <> v_adv_a order by id limit 1;
  select id into v_doctype from public.document_types order by id limit 1;
  if v_owner is null or v_adv_a is null or v_adv_b is null or v_doctype is null then
    raise exception 'La sonda S1 necesita un owner, dos asesores activos y un tipo de documento en el seed.';
  end if;

  -- ── Fixture ──────────────────────────────────────────────────────────────
  -- Una cadena de fases s0 → s1 → s2 → s3 → s4, sin requisitos, abierta a todos los roles.
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda S1 f0', '{owner,admin,advisor}', v_owner, 9980) returning id into v_s0;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda S1 f1', '{owner,admin,advisor}', v_owner, 9981) returning id into v_s1;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda S1 f2', '{owner,admin,advisor}', v_owner, 9982) returning id into v_s2;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda S1 f3', '{owner,admin,advisor}', v_owner, 9983) returning id into v_s3;
  insert into public.vehicle_states (name, allowed_roles, created_by, sort_order)
  values ('Sonda S1 f4', '{owner,admin,advisor}', v_owner, 9984) returning id into v_s4;
  insert into public.vehicle_state_transitions (from_state_id, to_state_id, allowed_roles, created_by)
  values (v_s0, v_s1, null, v_owner), (v_s1, v_s2, null, v_owner),
         (v_s2, v_s3, null, v_owner), (v_s3, v_s4, null, v_owner);

  -- v1 lo registró A: lo ve y escribe sin ser owner. v2/v3 son del owner. v4 tiene la subasta vencida.
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAS1A' || v_tag, 'Sonda S1 uno', 'X', 'Y', v_adv_a, v_adv_a, v_s0) returning id into v_v1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAS1B' || v_tag, 'Sonda S1 dos', 'X', 'Y', v_owner, v_owner, v_s0) returning id into v_v2;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAS1C' || v_tag, 'Sonda S1 tres', 'X', 'Y', v_owner, v_owner, v_s0) returning id into v_v3;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id,
                               auction_end_at, auction_auto_state_id)
  values ('SONDAS1D' || v_tag, 'Sonda S1 cuatro', 'X', 'Y', v_owner, v_owner, v_s0,
          now() - interval '1 hour', v_s1) returning id into v_v4;

  insert into public.vehicle_documents (vehicle_id, document_type_id, status, filename)
  values (v_v1, v_doctype, 'uploaded', 'uno.pdf') returning id into v_d1;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, filename)
  values (v_v1, v_doctype, 'uploaded', 'uno-b.pdf') returning id into v_d1b;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, filename)
  values (v_v2, v_doctype, 'uploaded', 'dos.pdf') returning id into v_d2;

  -- Un rol aditivo con la clave de documentos, para la parte de adjuntar (se le suma a A más abajo).
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_s1_dw_' || v_tag, 'Sonda S1 documentos', false, 900) returning id into v_role_dw;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_dw, 'logistics.document.write');

  -- ── Alta ────────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'ownerInsert', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, 'nota del owner'), true));
  select id into v_n_owner from public.vehicle_notes where vehicle_id = v_v1 and body = 'nota del owner';
  v_out := v_out || jsonb_build_object('ownerNoteAuthor', jsonb_build_object(
    'createdBy', (select created_by = v_owner from public.vehicle_notes where id = v_n_owner),
    'updatedBy', (select updated_by = v_owner from public.vehicle_notes where id = v_n_owner),
    'notDeleted', (select deleted_at is null and deleted_by is null from public.vehicle_notes where id = v_n_owner)));

  v_out := v_out || jsonb_build_object(
    'advisorInsert', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, 'nota de A'), true));
  select id into v_n_adv from public.vehicle_notes where vehicle_id = v_v1 and body = 'nota de A';
  v_out := v_out || jsonb_build_object('advisorNoteAuthor',
    (select created_by = v_adv_a from public.vehicle_notes where id = v_n_adv));

  v_out := v_out || jsonb_build_object(
    -- A intenta escribir a nombre del owner / vincular la nota a una fila del historial: sin GRANT de columna.
    'forgedAuthor', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_notes (vehicle_id, body, created_by) values (%L, %L, %L)', v_v1, 'falsa', v_owner)),
    'forgedHistory', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body, history_id) values (%L, %L, %L)', v_v1, 'falsa',
      (select id from public.vehicle_state_history limit 1))),
    'emptyBody', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, '')),
    'blankBody', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, E' \\t\\n ')),
    'tooLong', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, repeat('x', 2001))),
    'exactly2000', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, repeat('x', 2000))),
    'noAccessInsert', pg_temp.as_user(v_adv_b, format(
      'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v1, 'de B')));

  -- v3: una nota viva y después a la papelera.
  insert into public.vehicle_notes (vehicle_id, body, created_by) values (v_v3, 'nota en la papelera', v_owner);
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/vehicle-notes-probe.ts', v_owner, now() + interval '30 days')
  returning id into v_batch;
  update public.vehicles
     set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch
   where id = v_v3;
  v_out := v_out || jsonb_build_object('trashedVehicleInsert', pg_temp.as_user(v_owner, format(
    'insert into public.vehicle_notes (vehicle_id, body) values (%L, %L)', v_v3, 'a la papelera')));

  -- ── Lectura ─────────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('read', jsonb_build_object(
    'owner', pg_temp.count_as(v_owner, format('select count(*) from public.vehicle_notes where vehicle_id = %L', v_v1)),
    'advisorA', pg_temp.count_as(v_adv_a, format('select count(*) from public.vehicle_notes where vehicle_id = %L', v_v1)),
    'advisorB', pg_temp.count_as(v_adv_b, format('select count(*) from public.vehicle_notes where vehicle_id = %L', v_v1)),
    'ownerTrashedVehicle', pg_temp.count_as(v_owner, format('select count(*) from public.vehicle_notes where vehicle_id = %L', v_v3))));

  -- ── Editar y borrar ─────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object(
    'editByOther', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set body = %L where id = %L', 'reescrita', v_n_owner)),
    'deleteByOther', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set deleted_at = now() where id = %L', v_n_owner)),
    'rewriteAuthor', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set created_by = %L where id = %L', v_adv_a, v_n_owner)),
    'reassignVehicle', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set vehicle_id = %L where id = %L', v_v2, v_n_adv)),
    'directDelete', pg_temp.as_user(v_adv_a, format('delete from public.vehicle_notes where id = %L', v_n_adv)),
    'noAccessEdit', pg_temp.as_user(v_adv_b, format(
      'update public.vehicle_notes set body = %L where id = %L', 'de B', v_n_adv)));

  v_out := v_out || jsonb_build_object('editByAuthor', pg_temp.as_user(v_adv_a, format(
    'update public.vehicle_notes set body = %L where id = %L', 'nota de A, editada', v_n_adv), true));
  v_out := v_out || jsonb_build_object('editStamp', jsonb_build_object(
    'bodyChanged', (select body = 'nota de A, editada' from public.vehicle_notes where id = v_n_adv),
    'updatedByAuthor', (select updated_by = v_adv_a from public.vehicle_notes where id = v_n_adv)));

  -- Una nota de A que se borra (suave) y a la que después se le intenta todo.
  insert into public.vehicle_notes (vehicle_id, body, created_by) values (v_v1, 'nota que se borra', v_adv_a)
  returning id into v_n_dead;
  v_out := v_out || jsonb_build_object('deleteByAuthor', pg_temp.as_user(v_adv_a, format(
    'update public.vehicle_notes set deleted_at = now() where id = %L', v_n_dead), true));
  v_out := v_out || jsonb_build_object('deleteStamp', jsonb_build_object(
    'deleted', (select deleted_at is not null from public.vehicle_notes where id = v_n_dead),
    'deletedByAuthor', (select deleted_by = v_adv_a from public.vehicle_notes where id = v_n_dead),
    'rowStillThere', exists (select 1 from public.vehicle_notes where id = v_n_dead)));
  v_out := v_out || jsonb_build_object(
    'editAfterDelete', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set body = %L where id = %L', 'resucitada', v_n_dead)),
    'undelete', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_notes set deleted_at = null where id = %L', v_n_dead)));

  -- Lo que hace el ON DELETE SET NULL de un perfil (sólo created_by): no se frena, aunque haya sesión.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_adv_b, 'role', 'authenticated')::text, true);
  begin
    update public.vehicle_notes set created_by = null where id = v_n_owner;
    v_out := v_out || jsonb_build_object('setNullPasses', true);
    update public.vehicle_notes set created_by = v_owner where id = v_n_owner;
  exception when others then
    v_out := v_out || jsonb_build_object('setNullPasses', false);
  end;
  -- Sin sesión (service_role, una migración): la guarda no se aplica.
  perform set_config('request.jwt.claims', '', true);
  v_res := jsonb_build_object('sqlstate', null, 'message', null, 'rows', null);
  update public.vehicle_notes set body = 'nota del owner' where id = v_n_owner;
  get diagnostics v_cnt = row_count;
  v_out := v_out || jsonb_build_object('noSession', v_res || jsonb_build_object('rows', v_cnt));

  -- ── La nota del cambio de fase ──────────────────────────────────────────
  -- A mueve v1 de f0 a f1 con una nota con espacios alrededor.
  v_out := v_out || jsonb_build_object('moveWithNote', pg_temp.as_user(v_adv_a, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_v1, v_s1, '  Llegó al puerto  '), true));
  select id into v_h_move from public.vehicle_state_history where vehicle_id = v_v1 and to_state_id = v_s1;
  select id into v_n_move from public.vehicle_notes where history_id = v_h_move;
  v_out := v_out || jsonb_build_object('moveNote', jsonb_build_object(
    'rows', (select count(*) from public.vehicle_notes where history_id = v_h_move),
    'body', (select body from public.vehicle_notes where id = v_n_move),
    'linkedToHistory', (select vehicle_id = v_v1 and history_id = v_h_move from public.vehicle_notes where id = v_n_move),
    'authorIsMover', (select created_by = v_adv_a from public.vehicle_notes where id = v_n_move),
    'historyNote', (select note from public.vehicle_state_history where id = v_h_move),
    'auditNote', (select new_data->>'note' from public.audit_logs
                   where action = 'vehicle_state_changed' and target_id = v_v1
                   order by id limit 1)));

  -- Sin nota: no hay fila. Nota en blanco: tampoco (y el historial conserva lo que ya conservaba).
  v_out := v_out || jsonb_build_object('moveWithoutNote', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid)', v_v1, v_s2), true));
  v_out := v_out || jsonb_build_object('moveWithoutNoteRows', (select count(*) from public.vehicle_notes n
    join public.vehicle_state_history h on h.id = n.history_id
   where h.vehicle_id = v_v1 and h.to_state_id = v_s2));
  v_out := v_out || jsonb_build_object('moveBlankNote', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_v1, v_s3, E' \\t\\n '), true));
  select id into v_h_blank from public.vehicle_state_history where vehicle_id = v_v1 and to_state_id = v_s3;
  v_out := v_out || jsonb_build_object(
    'moveBlankNoteRows', (select count(*) from public.vehicle_notes where history_id = v_h_blank),
    'blankHistoryNote', (select note from public.vehicle_state_history where id = v_h_blank));

  -- Una nota de 2001 caracteres: rechazada ANTES de escribir.
  select count(*) into v_hist_cnt from public.vehicle_state_history where vehicle_id = v_v1;
  v_out := v_out || jsonb_build_object('moveTooLong', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_v1, v_s4, repeat('y', 2001)), true));
  v_out := v_out || jsonb_build_object('moveTooLongWroteNothing',
    (select current_state_id = v_s3 from public.vehicles where id = v_v1)
    and (select count(*) = v_hist_cnt from public.vehicle_state_history where vehicle_id = v_v1)
    and not exists (select 1 from public.vehicle_notes where vehicle_id = v_v1 and body like 'yyyy%'));

  -- El preview corre change_vehicle_state en sólo lectura: no deja ninguna nota.
  select count(*) into v_cnt from public.vehicle_notes where vehicle_id = v_v1;
  perform pg_temp.must(v_owner, format(
    'select * from public.preview_vehicle_state_changes(%L::uuid, array[%L::uuid])', v_v1, v_s4));
  select count(*) into v_cnt2 from public.vehicle_notes where vehicle_id = v_v1;
  v_out := v_out || jsonb_build_object('previewWritesNothing', v_cnt = v_cnt2);

  -- Exactamente 2000: pasa.
  v_out := v_out || jsonb_build_object('moveExactly2000', pg_temp.as_user(v_owner, format(
    'select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_v1, v_s4, repeat('z', 2000)), true));
  select id into v_h_2000 from public.vehicle_state_history where vehicle_id = v_v1 and to_state_id = v_s4;
  v_out := v_out || jsonb_build_object('moveExactly2000Length',
    (select char_length(body) from public.vehicle_notes where history_id = v_h_2000));

  -- Una fila del historial tiene a lo sumo una nota.
  begin
    insert into public.vehicle_notes (vehicle_id, history_id, body) values (v_v1, v_h_move, 'segunda');
    v_res := jsonb_build_object('sqlstate', null, 'message', null, 'rows', 1);
  exception when others then
    v_res := jsonb_build_object('sqlstate', sqlstate, 'message', null, 'rows', null);
  end;
  v_out := v_out || jsonb_build_object('secondNoteSameHistory', v_res);

  -- La nota del cambio de fase se edita desde vehicle_notes; el historial queda como estaba.
  v_out := v_out || jsonb_build_object('editMoveNote', pg_temp.as_user(v_adv_a, format(
    'update public.vehicle_notes set body = %L where id = %L', 'Llegó al puerto de Arica', v_n_move), true));
  v_out := v_out || jsonb_build_object('editMoveNoteKeepsHistory',
    (select note = '  Llegó al puerto  ' from public.vehicle_state_history where id = v_h_move)
    and (select new_data->>'note' = '  Llegó al puerto  ' from public.audit_logs
          where action = 'vehicle_state_changed' and target_id = v_v1 order by id limit 1));

  -- La subasta vencida de v4: el cambio automático deja su historial y NINGUNA nota.
  perform public.process_ended_auctions();
  v_out := v_out || jsonb_build_object('auction', jsonb_build_object(
    'historyRows', (select count(*) from public.vehicle_state_history
                     where vehicle_id = v_v4 and note = 'Cambio automático al vencer la subasta'),
    'noteRows', (select count(*) from public.vehicle_notes where vehicle_id = v_v4)));

  -- ── Documentos de la nota ───────────────────────────────────────────────
  insert into public.vehicle_notes (vehicle_id, body, created_by) values (v_v1, 'nota con adjunto', v_adv_a)
  returning id into v_n_attach;

  -- A no tiene logistics.document.write todavía.
  v_out := v_out || jsonb_build_object('attachWithoutKey', pg_temp.as_user(v_adv_a, format(
    'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_attach, v_d1)));

  insert into public.user_roles (user_id, role_id, is_primary) values (v_adv_a, v_role_dw, false);

  v_out := v_out || jsonb_build_object(
    'attachOtherVehicleDoc', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_attach, v_d2)),
    'attachForgedAuthor', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_note_documents (note_id, document_id, created_by) values (%L, %L, %L)',
      v_n_attach, v_d1, v_owner)),
    -- El owner tiene todas las claves, pero la nota no es suya.
    'attachByNonAuthor', pg_temp.as_user(v_owner, format(
      'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_attach, v_d1)),
    'attachToDeletedNote', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_dead, v_d1)));

  v_out := v_out || jsonb_build_object('attach', pg_temp.as_user(v_adv_a, format(
    'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_attach, v_d1), true));
  v_out := v_out || jsonb_build_object(
    'attachTwice', pg_temp.as_user(v_adv_a, format(
      'insert into public.vehicle_note_documents (note_id, document_id) values (%L, %L)', v_n_attach, v_d1)),
    'attachUpdate', pg_temp.as_user(v_adv_a, format(
      'update public.vehicle_note_documents set document_id = %L where note_id = %L', v_d1b, v_n_attach)),
    'attachDelete', pg_temp.as_user(v_adv_a, format(
      'delete from public.vehicle_note_documents where note_id = %L', v_n_attach)),
    'linkRead', jsonb_build_object(
      'advisorA', pg_temp.count_as(v_adv_a, format(
        'select count(*) from public.vehicle_note_documents where note_id = %L', v_n_attach)),
      'advisorB', pg_temp.count_as(v_adv_b, format(
        'select count(*) from public.vehicle_note_documents where note_id = %L', v_n_attach))));

  -- Borrar la nota (suave) no borra el documento ni su vínculo.
  perform pg_temp.must(v_adv_a, format(
    'update public.vehicle_notes set deleted_at = now() where id = %L', v_n_attach));
  v_out := v_out || jsonb_build_object('afterNoteDelete', jsonb_build_object(
    'documentAlive', exists (select 1 from public.vehicle_documents where id = v_d1 and deleted_at is null),
    'linkThere', exists (select 1 from public.vehicle_note_documents where note_id = v_n_attach and document_id = v_d1)));

  -- Borrar el documento (la RPC de siempre) lo saca de lo que se ve a través del vínculo.
  perform pg_temp.must(v_owner, format('select public.delete_vehicle_document(%L)', v_d1));
  v_out := v_out || jsonb_build_object('linkedDocumentVisibleAfterDocDelete', pg_temp.count_as(v_owner, format(
    'select count(*) from public.vehicle_note_documents l join public.vehicle_documents d on d.id = l.document_id where l.note_id = %L',
    v_n_attach)));

  -- ── Estructura ──────────────────────────────────────────────────────────
  v_out := v_out || jsonb_build_object('structure', jsonb_build_object(
    'notesTriggers', (select coalesce(jsonb_agg(t.tgname order by t.tgname), '[]'::jsonb) from pg_trigger t
                       where t.tgrelid = 'public.vehicle_notes'::regclass and not t.tgisinternal),
    'linkTriggers', (select coalesce(jsonb_agg(t.tgname order by t.tgname), '[]'::jsonb) from pg_trigger t
                      where t.tgrelid = 'public.vehicle_note_documents'::regclass and not t.tgisinternal),
    'historyIdUniqueIndex', exists (select 1 from pg_indexes
                                     where schemaname = 'public' and tablename = 'vehicle_notes'
                                       and indexname = 'vehicle_notes_history_id_key'
                                       and indexdef like 'CREATE UNIQUE INDEX%')));

  insert into _sonda_s1 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_s1;

rollback;
`
}

export function parseVehicleNotesProbe(raw: string): VehicleNotesProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del bloc de notas del vehículo (S1) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as VehicleNotesProbeSnapshot
}
