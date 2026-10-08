/**
 * Sonda de COMPORTAMIENTO del paso 5 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-
 * llegadas-vencimientos.md §4.3, §4.4 y §14; docs/DECISIONES.md, 2026-10-08): qué documentos vencen
 * (`set_document_type_expiry`), la fecha obligatoria al aprobar (`trg_vehicle_documents_expiry_required`),
 * los avisos (`notify_document_expiry` y su job) y «Pedir la renovación»
 * (`request_vehicle_document_renewal` y `vehicle_document_renewal_recipients`). Hermana de
 * `customs-tax-notice-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`,
 * llamando como cada actor con `set local role` (lo que hace PostgREST) y al aviso como `postgres` sin
 * sesión (así corre pg_cron). Al snapshot llegan SQLSTATE, mensajes, títulos, nombres del seed, conteos
 * y booleanos: nunca uuids ni `now()`. Las fechas se cargan RELATIVAS a «hoy en La Paz» y los textos que
 * las nombran se normalizan a `{hoy+N}`.
 *
 * EL PASO DEL TIEMPO. El aviso depende del día. Avanzar el reloj N días es lo mismo que correr N días
 * hacia atrás los vencimientos de la sonda y la fecha de las notificaciones que ya se mandaron
 * (`pg_temp.advance`): así se recorre la vida de un vencimiento —entra en la ventana, vence, el día
 * siguiente, después— dentro de una sola transacción.
 *
 * LOS ACTORES. El dueño y los admins (con las tres claves: documentos, sección y `read.all`); cuatro
 * asesores del seed: `advKeys` (rol adicional con `logistics.document.write` y `logistics.section.read`),
 * `advNoSec` (sólo `document.write`), `advCreator` (sin claves: registró vehículos) y `advOther` (sin
 * nada que ver).
 */

export interface DrnOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

/** Quién recibió avisos `document_expiring` de un vehículo de la sonda. */
export interface DrnRecipients {
  owner: number
  admins: number
  advKeys: number
  advNoSec: number
  advCreator: number
  advOther: number
}

export interface DocumentosRenovacionProbeSnapshot {
  /** Antes de tocar nada: ningún tipo del seed vence y el aviso no inserta nada. */
  seed: {
    documentTypes: number
    typesThatExpire: number
    notificationsFromSeed: number
  }
  cron: { scheduled: boolean; schedule: string | null; command: string | null }
  acl: Record<
    string,
    { anon: boolean; authenticated: boolean; serviceRole: boolean }
  >
  config: {
    first: DrnOutcome
    row: {
      expiry_mode: string | null
      default_validity_days: number | null
      expiry_warn_days: number | null
    }
    audit: { count: number; old: unknown; new: unknown }
    noChange: { outcome: DrnOutcome; auditCount: number }
    stale: DrnOutcome
    withoutKey: DrnOutcome
    anon: DrnOutcome
    badMode: DrnOutcome
    daysWithoutMode: DrnOutcome
    zeroValidity: DrnOutcome
    negativeWarn: DrnOutcome
    notFound: DrnOutcome
    cleared: {
      outcome: DrnOutcome
      row: {
        expiry_mode: string | null
        default_validity_days: number | null
        expiry_warn_days: number | null
      }
    }
    /** La tabla misma: los CHECK, sin pasar por la RPC. */
    checkBadMode: string | null
    checkDaysWithoutMode: string | null
  }
  trigger: {
    approveWithoutDate: DrnOutcome
    approveWithDate: DrnOutcome
    insertApprovedWithoutDate: DrnOutcome
    rejectedToApprovedWithoutDate: DrnOutcome
    plainTypeWithoutDate: DrnOutcome
    legacyStillApproved: boolean
    legacyStillCounts: number
    legacyEditNotes: DrnOutcome
  }
  notify: {
    /** Oráculo con joins: activas, no bloqueadas y con las tres claves (dueño y admins en el seed). */
    staffWithReadAll: number
    /** La vida de un vencimiento en un vehículo del dueño (tipo 'renew', aviso 30, vence en 20 días):
     *  avisos acumulados al dueño después de cada paso. */
    lifecycle: Record<string, number>
    lifecycleTitles: string[]
    lifecycleBodies: string[]
    /** Avisos por vehículo de la sonda, tras la primera corrida (día 0). */
    perVehicle: Record<string, number>
    /** Quién recibió, por vehículo. */
    recipients: Record<string, DrnRecipients>
    /** Un vehículo con dos tipos que vencen: una notificación por persona con la lista. */
    twoTypes: {
      ownerCount: number
      ownerBody: string | null
      creatorCount: number
      creatorBody: string | null
    }
    /** Sin días de aviso: calla en la ventana y avisa el día que vence. */
    noWarn: { beforeDue: number; onDue: number }
    /** Renovado después del primer aviso: el día que vencía el viejo ya no avisa. */
    renewedAfterNotice: { afterFirstRun: number; onOldDueDate: number }
    refTables: string[]
    types: string[]
  }
  request: {
    recipients: { name: string; isCreator: boolean }[]
    /** Perfiles activos para los que la lista y la RPC no coinciden (sin contar a quien pregunta). */
    recipientsMismatch: number
    recipientsWithoutKey: DrnOutcome
    ok: { outcome: DrnOutcome; notified: boolean | null; hasNoteId: boolean }
    notification: {
      count: number
      title: string | null
      body: string | null
      refTable: string | null
      seenByRecipient: number
    }
    note: {
      count: number
      body: string | null
      authorIsRequester: boolean
      isLoose: boolean
      seenByRecipient: number
    }
    repeat: {
      outcome: DrnOutcome
      notified: boolean | null
      notifications: number
      notes: number
    }
    withoutNote: { outcome: DrnOutcome; notificationBody: string | null }
    recipientCannotSee: DrnOutcome
    typeNotRequest: DrnOutcome
    callerWithoutKey: DrnOutcome
    callerOutOfScope: DrnOutcome
    tooLong: DrnOutcome
    trashed: DrnOutcome
    anon: DrnOutcome
  }
  /** «Hacer que bloquee»: el «cuántos quedarían» sigue con la regla del paso 4. */
  impact: { checked: number; unmet: number }
}

export function documentosRenovacionProbeSql(): string {
  return `
begin;

create temp table _sonda_drn (payload jsonb) on commit drop;

-- Corre p_sql como p_uid (authenticated; NULL = anon). Con p_keep lo deja hecho. Devuelve
-- {sqlstate, message, result} (result: la primera columna de la primera fila, como texto).
create function pg_temp.as_user(p_uid uuid, p_sql text, p_keep boolean default true) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_res   text;
begin
  begin
    if p_uid is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    else
      perform set_config('request.jwt.claims',
        jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    if p_sql ~* '^\\s*select' then
      execute p_sql into v_res;
    else
      execute p_sql;
    end if;
    if not p_keep then
      raise exception 'sonda rollback' using errcode = 'RB000';
    end if;
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'result', v_res);
end
$f$;

-- {sqlstate, message}, con los uuid del mensaje normalizados a «UUID».
create function pg_temp.outcome(p jsonb) returns jsonb
language sql as $f$
  select jsonb_build_object(
    'sqlstate', p->'sqlstate',
    'message', to_jsonb(regexp_replace(p->>'message',
      '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'UUID', 'g')))
$f$;

-- El aviso como desde pg_cron: rol postgres, sin jwt.
create function pg_temp.run_notify() returns void
language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  perform public.notify_document_expiry();
end
$f$;

-- Avanzar el reloj N días: los vencimientos de la sonda y las notificaciones ya mandadas, N días atrás.
create function pg_temp.advance(p_vehicles uuid[], p_days int) returns void
language plpgsql as $f$
begin
  update public.vehicle_documents set expires_on = expires_on - p_days
   where vehicle_id = any(p_vehicles) and expires_on is not null;
  update public.notifications set created_at = created_at - make_interval(days => p_days)
   where ref_id = any(p_vehicles);
end
$f$;

-- Mandar un vehículo a la papelera (UPDATE directo con su lote, como las sondas de la papelera).
create function pg_temp.trash(p_vehicle uuid, p_owner uuid) returns void
language plpgsql as $f$
declare
  v_batch uuid;
begin
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/documentos-renovacion-probe.ts', p_owner, now() + interval '30 days')
  returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = p_owner, trash_batch_id = v_batch
   where id = p_vehicle;
end
$f$;

-- Las fechas DD/MM/YYYY de un texto, como diferencia con hoy en La Paz: «{hoy+20}».
create function pg_temp.norm(p text) returns text
language plpgsql as $f$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  m       text[];
  r       text := p;
  d       date;
begin
  if p is null then
    return null;
  end if;
  for m in select regexp_matches(p, '(\\d{2}/\\d{2}/\\d{4})', 'g') loop
    d := to_date(m[1], 'DD/MM/YYYY');
    r := replace(r, m[1], '{hoy' || case when d >= v_today then '+' else '' end || (d - v_today) || '}');
  end loop;
  return r;
end
$f$;

do $sonda$
declare
  v_today      constant date := (now() at time zone 'America/La_Paz')::date;
  v_tag        constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner      uuid;
  v_admins     uuid[];
  v_adv_keys   uuid;
  v_adv_nosec  uuid;
  v_adv_creat  uuid;
  v_adv_other  uuid;
  v_role_keys  uuid;
  v_role_nosec uuid;
  v_state      uuid;
  v_state2     uuid;
  v_final      uuid;
  t_renew      uuid;
  t_req        uuid;
  t_nowarn     uuid;
  t_plain      uuid;
  v_veh        jsonb := '{}'::jsonb;
  v_key        text;
  v_id         uuid;
  v_doc        uuid;
  v_r          jsonb;
  v_upd        timestamptz;
  v_out        jsonb := '{}'::jsonb;
  v_config     jsonb := '{}'::jsonb;
  v_trigger    jsonb := '{}'::jsonb;
  v_notify     jsonb := '{}'::jsonb;
  v_request    jsonb := '{}'::jsonb;
  v_life       jsonb := '{}'::jsonb;
  v_per        jsonb := '{}'::jsonb;
  v_rcpt       jsonb := '{}'::jsonb;
  v_all        uuid[];
  v_life_veh   uuid[];
  v_note_id    uuid;
  v_long       text := repeat('x', 1990);
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_admins from public.profiles where role = 'admin' and is_active and not is_blocked;
  select id into v_adv_keys  from public.profiles where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_adv_nosec from public.profiles where role = 'advisor' and is_active and not is_blocked order by email offset 1 limit 1;
  select id into v_adv_creat from public.profiles where role = 'advisor' and is_active and not is_blocked order by email offset 2 limit 1;
  select id into v_adv_other from public.profiles where role = 'advisor' and is_active and not is_blocked order by email offset 3 limit 1;
  select id into v_state  from public.vehicle_states where not is_final and is_active order by sort_order limit 1;
  select id into v_state2 from public.vehicle_states where not is_final and is_active order by sort_order desc limit 1;
  select id into v_final  from public.vehicle_states where is_final order by sort_order limit 1;
  if v_owner is null or coalesce(array_length(v_admins, 1), 0) = 0 or v_adv_other is null
     or v_state is null or v_state2 is null or v_state = v_state2 or v_final is null then
    raise exception 'La sonda del paso 5 necesita un owner, un admin, cuatro asesores activos, dos fases no finales y una final en el seed.';
  end if;

  -- ── El seed, antes de tocar nada ─────────────────────────────────────────────────────────
  perform pg_temp.run_notify();
  v_out := v_out || jsonb_build_object('seed', jsonb_build_object(
    'documentTypes', (select count(*) from public.document_types),
    'typesThatExpire', (select count(*) from public.document_types where expiry_mode is not null),
    'notificationsFromSeed', (select count(*) from public.notifications where type = 'document_expiring')));

  v_out := v_out || jsonb_build_object('cron', jsonb_build_object(
    'scheduled', exists (select 1 from cron.job where jobname = 'logistics-document-expiry'),
    'schedule', (select schedule from cron.job where jobname = 'logistics-document-expiry'),
    'command', (select command from cron.job where jobname = 'logistics-document-expiry')));

  v_out := v_out || jsonb_build_object('acl', (
    select jsonb_object_agg(f, jsonb_build_object(
             'anon', has_function_privilege('anon', f, 'execute'),
             'authenticated', has_function_privilege('authenticated', f, 'execute'),
             'serviceRole', has_function_privilege('service_role', f, 'execute')))
      from unnest(array[
        'public.set_document_type_expiry(uuid,text,integer,integer,timestamp with time zone)',
        'public.notify_document_expiry()',
        'public._document_renewal_recipient_ok(uuid,uuid)',
        'public.vehicle_document_renewal_recipients(uuid)',
        'public.request_vehicle_document_renewal(uuid,uuid,uuid,text)',
        'public.enforce_vehicle_document_expiry_on_approve()']) f));

  -- ── Los actores: dos roles adicionales, como los crearía el dueño ───────────────────────────
  insert into public.roles (key, name) values ('sonda_drn_keys_' || v_tag, 'Sonda vencimientos con sección')
  returning id into v_role_keys;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_keys, 'logistics.document.write'), (v_role_keys, 'logistics.section.read');
  insert into public.roles (key, name) values ('sonda_drn_nosec_' || v_tag, 'Sonda vencimientos sin sección')
  returning id into v_role_nosec;
  insert into public.role_permissions (role_id, permission_key)
  values (v_role_nosec, 'logistics.document.write');
  insert into public.user_roles (user_id, role_id) values (v_adv_keys, v_role_keys), (v_adv_nosec, v_role_nosec);

  -- ── Los tipos de la sonda (nacen sin vencer) ─────────────────────────────────────────────────
  insert into public.document_types (name) values ('SondaDrn Seguro') returning id into t_renew;
  insert into public.document_types (name) values ('SondaDrn Poliza') returning id into t_req;
  insert into public.document_types (name) values ('SondaDrn Revision') returning id into t_nowarn;
  insert into public.document_types (name) values ('SondaDrn Factura') returning id into t_plain;

  -- Los vehículos. created_by decide el alcance de los asesores (no tienen lead).
  foreach v_key in array array['win', 'two', 'req', 'renewByCreator', 'keys', 'nosec', 'final', 'trash',
                               'renewed', 'far', 'nowarn', 'legacy', 'uploaded', 'renewAfter', 'rpc',
                               'trig', 'impValid', 'impExpired', 'impLegacy'] loop
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDADRN' || v_tag || v_key, 'SondaDrn ' || v_key, 'Sonda', 'Drn',
            case v_key
              when 'two' then v_adv_creat when 'req' then v_adv_creat
              when 'renewByCreator' then v_adv_creat when 'rpc' then v_adv_creat
              when 'keys' then v_adv_keys when 'nosec' then v_adv_nosec
              else v_owner end,
            v_owner,
            case v_key
              when 'final' then v_final
              when 'impValid' then v_state2 when 'impExpired' then v_state2 when 'impLegacy' then v_state2
              else v_state end)
    returning id into v_id;
    v_veh := v_veh || jsonb_build_object(v_key, v_id);
  end loop;

  -- Los aprobados «de antes», sin fecha, ANTES de que su tipo pase a vencer.
  insert into public.vehicle_documents (vehicle_id, document_type_id, status)
  values ((v_veh->>'legacy')::uuid, t_renew, 'approved'),
         ((v_veh->>'impLegacy')::uuid, t_renew, 'approved');

  -- ── 1. set_document_type_expiry ──────────────────────────────────────────────────────────────
  select updated_at into v_upd from public.document_types where id = t_renew;
  v_r := pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, %L)', t_renew, 'renew', v_upd));
  v_config := v_config || jsonb_build_object('first', pg_temp.outcome(v_r));
  v_config := v_config || jsonb_build_object('row', (
    select jsonb_build_object('expiry_mode', expiry_mode, 'default_validity_days', default_validity_days,
                              'expiry_warn_days', expiry_warn_days)
      from public.document_types where id = t_renew));
  v_config := v_config || jsonb_build_object('audit', (
    select jsonb_build_object('count', count(*),
                              'old', (array_agg(old_data))[1], 'new', (array_agg(new_data))[1])
      from public.audit_logs where target_id = t_renew and action = 'document_type_updated'));
  -- La misma configuración otra vez, con el updated_at nuevo: no escribe ni audita.
  select updated_at into v_upd from public.document_types where id = t_renew;
  v_r := pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, %L)', t_renew, 'renew', v_upd));
  v_config := v_config || jsonb_build_object('noChange', jsonb_build_object(
    'outcome', pg_temp.outcome(v_r),
    'auditCount', (select count(*) from public.audit_logs where target_id = t_renew and action = 'document_type_updated')));
  -- Con el updated_at que la otra pestaña leyó antes del cambio: PT409.
  v_config := v_config || jsonb_build_object('stale', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 100, 10, %L)', t_renew, 'renew', v_upd - interval '1 hour'))));
  v_config := v_config || jsonb_build_object('withoutKey', pg_temp.outcome(pg_temp.as_user(v_adv_keys, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, null)', t_renew, 'request'))));
  v_config := v_config || jsonb_build_object('anon', pg_temp.outcome(pg_temp.as_user(null, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, null)', t_renew, 'request'))));
  v_config := v_config || jsonb_build_object('badMode', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, null)', t_renew, 'expire'), false)));
  v_config := v_config || jsonb_build_object('daysWithoutMode', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, null, 365, null, null)', t_renew), false)));
  v_config := v_config || jsonb_build_object('zeroValidity', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 0, 30, null)', t_renew, 'renew'), false)));
  v_config := v_config || jsonb_build_object('negativeWarn', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, -1, null)', t_renew, 'renew'), false)));
  v_config := v_config || jsonb_build_object('notFound', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select 1 from public.set_document_type_expiry(%L, %L, 365, 30, null)', gen_random_uuid(), 'renew'), false)));
  -- Desmarcar: deja de vencer, sin días. Después se vuelve a marcar para el resto de la sonda.
  v_r := pg_temp.as_user(v_owner, format('select 1 from public.set_document_type_expiry(%L, null, null, null, null)', t_renew));
  v_config := v_config || jsonb_build_object('cleared', jsonb_build_object(
    'outcome', pg_temp.outcome(v_r),
    'row', (select jsonb_build_object('expiry_mode', expiry_mode, 'default_validity_days', default_validity_days,
                                      'expiry_warn_days', expiry_warn_days)
              from public.document_types where id = t_renew)));
  perform pg_temp.as_user(v_owner, format('select 1 from public.set_document_type_expiry(%L, %L, 365, 30, null)', t_renew, 'renew'));
  -- La tabla misma, sin la RPC.
  begin
    update public.document_types set expiry_mode = 'expire' where id = t_plain;
    v_config := v_config || jsonb_build_object('checkBadMode', null);
  exception when check_violation then
    v_config := v_config || jsonb_build_object('checkBadMode', sqlerrm);
  end;
  begin
    update public.document_types set expiry_warn_days = 5 where id = t_plain;
    v_config := v_config || jsonb_build_object('checkDaysWithoutMode', null);
  exception when check_violation then
    v_config := v_config || jsonb_build_object('checkDaysWithoutMode', sqlerrm);
  end;
  v_out := v_out || jsonb_build_object('config', v_config);

  -- Los otros tipos de la sonda (como postgres: la RPC ya se midió arriba).
  update public.document_types set expiry_mode = 'request', default_validity_days = 180, expiry_warn_days = 30 where id = t_req;
  update public.document_types set expiry_mode = 'renew' where id = t_nowarn;

  -- ── 2. El trigger de C5 ─────────────────────────────────────────────────────────────────────
  insert into public.vehicle_documents (vehicle_id, document_type_id, status)
  values ((v_veh->>'trig')::uuid, t_renew, 'uploaded') returning id into v_doc;
  v_trigger := v_trigger || jsonb_build_object('approveWithoutDate', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'update public.vehicle_documents set status = %L where id = %L', 'approved', v_doc), false)));
  v_trigger := v_trigger || jsonb_build_object('approveWithDate', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'update public.vehicle_documents set status = %L, expires_on = %L where id = %L', 'approved', v_today + 365, v_doc), false)));
  v_trigger := v_trigger || jsonb_build_object('insertApprovedWithoutDate', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'insert into public.vehicle_documents (vehicle_id, document_type_id, status) values (%L, %L, %L)',
    v_veh->>'trig', t_renew, 'approved'), false)));
  update public.vehicle_documents set status = 'rejected' where id = v_doc;
  v_trigger := v_trigger || jsonb_build_object('rejectedToApprovedWithoutDate', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'update public.vehicle_documents set status = %L where id = %L', 'approved', v_doc), false)));
  insert into public.vehicle_documents (vehicle_id, document_type_id, status)
  values ((v_veh->>'trig')::uuid, t_plain, 'uploaded') returning id into v_doc;
  v_trigger := v_trigger || jsonb_build_object('plainTypeWithoutDate', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'update public.vehicle_documents set status = %L where id = %L', 'approved', v_doc), false)));
  -- El aprobado sin fecha de antes: sigue aprobado, sigue contando y se le puede tocar otra cosa.
  v_trigger := v_trigger || jsonb_build_object(
    'legacyStillApproved', (select status = 'approved' from public.vehicle_documents
                             where vehicle_id = (v_veh->>'legacy')::uuid and document_type_id = t_renew),
    'legacyStillCounts', public._vehicle_doc_matching_count((v_veh->>'legacy')::uuid, t_renew, null),
    'legacyEditNotes', pg_temp.outcome(pg_temp.as_user(v_owner, format(
      'update public.vehicle_documents set notes = %L where vehicle_id = %L and document_type_id = %L',
      'revisado', v_veh->>'legacy', t_renew), false)));
  v_out := v_out || jsonb_build_object('trigger', v_trigger);

  -- ── 3. Los avisos ────────────────────────────────────────────────────────────────────────────
  -- Un aprobado con fecha por caso (como postgres; la fecha cumple el trigger).
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on) values
    ((v_veh->>'win')::uuid,            t_renew,  'approved', v_today + 20),
    ((v_veh->>'two')::uuid,            t_renew,  'approved', v_today + 10),
    ((v_veh->>'two')::uuid,            t_req,    'approved', v_today + 15),
    ((v_veh->>'req')::uuid,            t_req,    'approved', v_today + 20),
    ((v_veh->>'renewByCreator')::uuid, t_renew,  'approved', v_today + 20),
    ((v_veh->>'keys')::uuid,           t_renew,  'approved', v_today + 20),
    ((v_veh->>'nosec')::uuid,          t_renew,  'approved', v_today + 20),
    ((v_veh->>'final')::uuid,          t_renew,  'approved', v_today),
    ((v_veh->>'trash')::uuid,          t_renew,  'approved', v_today),
    ((v_veh->>'renewed')::uuid,        t_renew,  'approved', v_today + 5),
    ((v_veh->>'renewed')::uuid,        t_renew,  'approved', v_today + 400),
    ((v_veh->>'far')::uuid,            t_renew,  'approved', v_today + 40),
    ((v_veh->>'nowarn')::uuid,         t_nowarn, 'approved', v_today + 5),
    ((v_veh->>'renewAfter')::uuid,     t_renew,  'approved', v_today + 20);
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on) values
    ((v_veh->>'uploaded')::uuid,       t_renew,  'uploaded', v_today);
  perform pg_temp.trash((v_veh->>'trash')::uuid, v_owner);

  select array_agg((value #>> '{}')::uuid) into v_all from jsonb_each(v_veh);

  v_notify := v_notify || jsonb_build_object('staffWithReadAll', (
    select count(*) from public.profiles p
     where p.is_active and not p.is_blocked
       and (select count(distinct rp.permission_key)
              from public.user_roles ur
              join public.role_permissions rp on rp.role_id = ur.role_id
             where ur.user_id = p.id
               and rp.permission_key in ('logistics.document.write', 'logistics.section.read', 'logistics.read.all')) = 3));

  -- Día 0.
  perform pg_temp.run_notify();
  select coalesce(jsonb_object_agg(k, (select count(*) from public.notifications n
                                        where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid)), '{}'::jsonb)
    into v_per
    from jsonb_object_keys(v_veh) k;
  select coalesce(jsonb_object_agg(k, jsonb_build_object(
           'owner',      (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = v_owner),
           'admins',     (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = any(v_admins)),
           'advKeys',    (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = v_adv_keys),
           'advNoSec',   (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = v_adv_nosec),
           'advCreator', (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = v_adv_creat),
           'advOther',   (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid and n.recipient_id = v_adv_other))), '{}'::jsonb)
    into v_rcpt
    from jsonb_object_keys(v_veh) k
   where k in ('win', 'two', 'req', 'renewByCreator', 'keys', 'nosec');
  v_notify := v_notify || jsonb_build_object('perVehicle', v_per, 'recipients', v_rcpt);

  v_notify := v_notify || jsonb_build_object('twoTypes', jsonb_build_object(
    'ownerCount', (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>'two')::uuid and n.recipient_id = v_owner),
    'ownerBody', (select pg_temp.norm(replace(n.body, v_tag, 'TAG')) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>'two')::uuid and n.recipient_id = v_owner limit 1),
    'creatorCount', (select count(*) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>'two')::uuid and n.recipient_id = v_adv_creat),
    'creatorBody', (select pg_temp.norm(replace(n.body, v_tag, 'TAG')) from public.notifications n where n.type = 'document_expiring' and n.ref_id = (v_veh->>'two')::uuid and n.recipient_id = v_adv_creat limit 1)));

  -- La vida de un vencimiento («win»: 'renew', aviso 30, vence en 20 días), avisos al dueño.
  v_life_veh := array[(v_veh->>'win')::uuid];
  v_life := v_life || jsonb_build_object('dia0', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('dia0SegundaCorrida', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 1);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('dia1', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 18);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('vispera', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 1);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('diaQueVence', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('diaQueVenceSegundaCorrida', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 1);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('diaSiguiente', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 1);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('dosDiasDespues', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  perform pg_temp.advance(v_life_veh, 10);
  perform pg_temp.run_notify();
  v_life := v_life || jsonb_build_object('diezDiasMas', (select count(*) from public.notifications n where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));
  v_notify := v_notify || jsonb_build_object(
    'lifecycle', v_life,
    -- En el orden en que llegaron. Las fechas, relativas al «hoy» simulado de cada aviso (se corrieron
    -- 31 días: {hoy-31} = el vencimiento visto desde hoy).
    'lifecycleTitles', (select jsonb_agg(n.title order by n.created_at) from public.notifications n
                         where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'),
    'lifecycleBodies', (select jsonb_agg(pg_temp.norm(replace(n.body, v_tag, 'TAG')) order by n.created_at) from public.notifications n
                         where n.ref_id = v_life_veh[1] and n.recipient_id = v_owner and n.type = 'document_expiring'));

  -- Sin días de aviso: en la ventana calla; el día que vence avisa.
  v_notify := v_notify || jsonb_build_object('noWarn', jsonb_build_object(
    'beforeDue', (select count(*) from public.notifications n where n.ref_id = (v_veh->>'nowarn')::uuid and n.type = 'document_expiring' and n.recipient_id = v_owner)));
  perform pg_temp.advance(array[(v_veh->>'nowarn')::uuid], 5);
  perform pg_temp.run_notify();
  v_notify := jsonb_set(v_notify, '{noWarn,onDue}', to_jsonb((select count(*) from public.notifications n
    where n.ref_id = (v_veh->>'nowarn')::uuid and n.type = 'document_expiring' and n.recipient_id = v_owner)));

  -- Renovado después del primer aviso: el nuevo aprobado corre la mayor fecha y el día que vencía el
  -- viejo no hay aviso.
  v_notify := v_notify || jsonb_build_object('renewedAfterNotice', jsonb_build_object(
    'afterFirstRun', (select count(*) from public.notifications n where n.ref_id = (v_veh->>'renewAfter')::uuid and n.type = 'document_expiring' and n.recipient_id = v_owner)));
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values ((v_veh->>'renewAfter')::uuid, t_renew, 'approved', v_today + 400);
  perform pg_temp.advance(array[(v_veh->>'renewAfter')::uuid], 20);
  perform pg_temp.run_notify();
  v_notify := jsonb_set(v_notify, '{renewedAfterNotice,onOldDueDate}', to_jsonb((select count(*) from public.notifications n
    where n.ref_id = (v_veh->>'renewAfter')::uuid and n.type = 'document_expiring' and n.recipient_id = v_owner)));

  v_notify := v_notify || jsonb_build_object(
    'refTables', (select coalesce(jsonb_agg(distinct n.ref_table order by n.ref_table), '[]'::jsonb)
                    from public.notifications n where n.ref_id = any(v_all)),
    'types', (select coalesce(jsonb_agg(distinct n.type::text order by n.type::text), '[]'::jsonb)
                from public.notifications n where n.ref_id = any(v_all)));
  v_out := v_out || jsonb_build_object('notify', v_notify);

  -- ── 4. Pedir la renovación ───────────────────────────────────────────────────────────────────
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values ((v_veh->>'rpc')::uuid, t_req, 'approved', v_today + 20);

  v_r := pg_temp.as_user(v_owner, format(
    'select coalesce(jsonb_agg(jsonb_build_object(''name'', full_name, ''isCreator'', is_vehicle_creator)), ''[]''::jsonb)::text
       from public.vehicle_document_renewal_recipients(%L)', v_veh->>'rpc'));
  v_request := v_request || jsonb_build_object('recipients', (v_r->>'result')::jsonb);
  -- La lista y la RPC, la misma gente: para cada perfil activo (menos quien pregunta), figura en la
  -- lista ⇔ la RPC no lo rechaza por alcance.
  v_request := v_request || jsonb_build_object('recipientsMismatch', (
    select count(*) from public.profiles p
     where p.id <> v_owner
       and (exists (select 1 from jsonb_array_elements((v_r->>'result')::jsonb) e where e->>'name' = p.full_name))
           <> public._document_renewal_recipient_ok(p.id, (v_veh->>'rpc')::uuid)));
  v_request := v_request || jsonb_build_object('recipientsWithoutKey', pg_temp.outcome(pg_temp.as_user(v_adv_creat, format(
    'select count(*) from public.vehicle_document_renewal_recipients(%L)', v_veh->>'rpc'), false)));

  v_r := pg_temp.as_user(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, %L)::text',
    v_veh->>'rpc', t_req, v_adv_creat, 'Llamar a la aseguradora'));
  v_note_id := ((v_r->>'result')::jsonb->>'note_id')::uuid;
  v_request := v_request || jsonb_build_object('ok', jsonb_build_object(
    'outcome', pg_temp.outcome(v_r),
    'notified', ((v_r->>'result')::jsonb->'notified'),
    'hasNoteId', v_note_id is not null));
  v_request := v_request || jsonb_build_object('notification', jsonb_build_object(
    'count', (select count(*) from public.notifications n where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid),
    'title', (select n.title from public.notifications n where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid limit 1),
    'body', (select pg_temp.norm(replace(n.body, v_tag, 'TAG')) from public.notifications n where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid limit 1),
    'refTable', (select n.ref_table from public.notifications n where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid limit 1),
    'seenByRecipient', (pg_temp.as_user(v_adv_creat, format(
      'select count(*) from public.notifications where type = %L and ref_id = %L', 'document_renewal_requested', v_veh->>'rpc'))->>'result')::int));
  v_request := v_request || jsonb_build_object('note', jsonb_build_object(
    'count', (select count(*) from public.vehicle_notes where vehicle_id = (v_veh->>'rpc')::uuid),
    'body', (select replace(body, to_char(v_today + 20, 'DD/MM'), '{hoy+20}') from public.vehicle_notes where id = v_note_id),
    'authorIsRequester', coalesce((select created_by = v_owner and updated_by = v_owner from public.vehicle_notes where id = v_note_id), false),
    'isLoose', coalesce((select history_id is null and deleted_at is null from public.vehicle_notes where id = v_note_id), false),
    'seenByRecipient', (pg_temp.as_user(v_adv_creat, format(
      'select count(*) from public.vehicle_notes where id = %L', v_note_id))->>'result')::int));

  -- El mismo pedido otra vez (con otra nota): no duplica nada.
  v_r := pg_temp.as_user(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, %L)::text',
    v_veh->>'rpc', t_req, v_adv_creat, 'De nuevo'));
  v_request := v_request || jsonb_build_object('repeat', jsonb_build_object(
    'outcome', pg_temp.outcome(v_r),
    'notified', ((v_r->>'result')::jsonb->'notified'),
    'notifications', (select count(*) from public.notifications n where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid),
    'notes', (select count(*) from public.vehicle_notes where vehicle_id = (v_veh->>'rpc')::uuid)));

  -- Sin nota, a otra persona (un admin).
  v_r := pg_temp.as_user(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_admins[1]), false);
  v_request := v_request || jsonb_build_object('withoutNote', jsonb_build_object('outcome', pg_temp.outcome(v_r)));
  v_r := pg_temp.as_user(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, %L)::text', v_veh->>'rpc', t_req, v_admins[1], '   '));
  v_request := jsonb_set(v_request, '{withoutNote,notificationBody}', to_jsonb((
    select pg_temp.norm(replace(n.body, v_tag, 'TAG')) from public.notifications n
     where n.type = 'document_renewal_requested' and n.ref_id = (v_veh->>'rpc')::uuid and n.recipient_id = v_admins[1])));

  v_request := v_request || jsonb_build_object(
    'recipientCannotSee', pg_temp.outcome(pg_temp.as_user(v_owner, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_adv_other), false)),
    'typeNotRequest', pg_temp.outcome(pg_temp.as_user(v_owner, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_renew, v_adv_creat), false)),
    'callerWithoutKey', pg_temp.outcome(pg_temp.as_user(v_adv_creat, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_owner), false)),
    'callerOutOfScope', pg_temp.outcome(pg_temp.as_user(v_adv_keys, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_adv_creat), false)),
    'tooLong', pg_temp.outcome(pg_temp.as_user(v_owner, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, %L)::text', v_veh->>'rpc', t_req, v_admins[1], v_long), false)),
    'anon', pg_temp.outcome(pg_temp.as_user(null, format(
      'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_adv_creat), false)));
  perform pg_temp.trash((v_veh->>'rpc')::uuid, v_owner);
  v_request := v_request || jsonb_build_object('trashed', pg_temp.outcome(pg_temp.as_user(v_owner, format(
    'select public.request_vehicle_document_renewal(%L, %L, %L, null)::text', v_veh->>'rpc', t_req, v_admins[1]), false)));
  v_out := v_out || jsonb_build_object('request', v_request);

  -- ── 5. «Hacer que bloquee»: el «cuántos quedarían» con la regla del paso 4 ─────────────────────
  -- Tres vehículos en la misma fase: uno vigente, uno vencido y el «de antes» sin fecha (cuenta).
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on) values
    ((v_veh->>'impValid')::uuid,   t_renew, 'approved', v_today + 100),
    ((v_veh->>'impExpired')::uuid, t_renew, 'approved', v_today + 100);
  perform pg_temp.advance(array[(v_veh->>'impExpired')::uuid], 101);
  v_r := pg_temp.as_user(v_owner, format(
    'select jsonb_build_object(''checked'', checked, ''unmet'', unmet)::text
       from public.vehicle_requirement_impact(%L, %L, null, %L, 1, null, null, null)
      where true', v_state2, 'document', t_renew));
  v_out := v_out || jsonb_build_object('impact', (
    -- Sólo los tres de la sonda: las cuentas del seed en esa fase se restan midiendo antes sin el tipo.
    select jsonb_build_object('checked', ((v_r->>'result')::jsonb->>'checked')::int,
                              'unmet', ((v_r->>'result')::jsonb->>'unmet')::int)));

  insert into _sonda_drn (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_drn;

rollback;
`
}

export function parseDocumentosRenovacionProbe(
  raw: string,
): DocumentosRenovacionProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del paso 5 (vencimientos y renovación) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as DocumentosRenovacionProbeSnapshot
}
