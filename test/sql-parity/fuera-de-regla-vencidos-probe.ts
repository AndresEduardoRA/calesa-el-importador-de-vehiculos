/**
 * Sonda de COMPORTAMIENTO de `vehicle_out_of_rule_expired_docs` (20261008170000; docs/DECISIONES.md,
 * 2026-10-08): el aviso «Fuera de regla» de la ficha USA distingue el documento que VENCIÓ del que
 * FALTA. Hermana de `documentos-vencidos-probe.ts` (paso 4): corre dentro de un `BEGIN … ROLLBACK`
 * desde `pnpm gen:sql-snapshot`, llamando como cada actor con `set local role` (lo que hace PostgREST).
 *
 * Cada caso es un vehículo parado en SU fase (una por caso, con sus requisitos) y se lee, como el dueño,
 * lo que dice `vehicle_out_of_rule` (`missing_docs`, que no cambia) y lo que dice la función nueva: qué
 * etiquetas de esas son «venció» y desde cuándo. Al snapshot llegan etiquetas, nombres fijos, conteos,
 * SQLSTATE y las fechas como DÍAS RELATIVOS a hoy en La Paz (`-1` = ayer): nunca uuids ni `now()`.
 *
 * Los documentos se cargan con los tipos todavía sin `expiry_mode` y DESPUÉS se marcan «vence»: así un
 * aprobado sin fecha de un tipo que vence es el «de antes» (la fecha obligatoria al aprobar, C5, sólo
 * mira aprobaciones nuevas).
 */

export interface FrvOutcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface FrvExpired {
  missingDoc: string
  docName: string
  /** Días desde hoy en La Paz (`-1` = venció ayer). */
  expiredOn: number
}

export interface FrvCase {
  /** `vehicle_out_of_rule(...).missing_docs` como el dueño; `null` = el vehículo no figura (cumple). */
  missingDocs: string[] | null
  /** La función nueva, como el dueño. */
  expired: FrvExpired[]
  /** Cada `missingDoc` de la función nueva está en `missingDocs`: la pantalla las cruza por etiqueta. */
  crossable: boolean
}

export interface FueraDeReglaVencidosProbeSnapshot {
  acl: {
    anon: boolean
    authenticated: boolean
    serviceRole: boolean
    definer: boolean
  }
  cases: Record<string, FrvCase>
  gates: {
    /** Control: el dueño ve el vencido del caso `vencido`. */
    owner: number
    /** Un asesor sin la logística del vehículo: ni la función nueva ni `vehicle_out_of_rule` lo nombran. */
    sinAcceso: { expired: number; outOfRule: number }
    bloqueado: FrvOutcome
    anon: FrvOutcome
    /** El mismo vehículo, ya en la papelera. */
    papelera: number
    sinFase: number
    /** Una fase final con el mismo requisito y el mismo vencido. */
    faseFinal: number
    inexistente: number
  }
}

/** Un requisito de documento de la fase del caso. `type`: `uno` y `dos` vencen, `nv` no vence. */
interface ReqDef {
  type: 'uno' | 'dos' | 'nv'
  min: number
  max?: number
  mimes?: string[]
  blocking?: boolean
}

/** Un documento del vehículo del caso. `exp`: días desde hoy en La Paz; sin `exp`, sin fecha. */
interface DocDef {
  type: 'uno' | 'dos' | 'nv'
  status: 'approved' | 'uploaded' | 'rejected'
  exp?: number
  mime?: string
  deleted?: boolean
}

const CASES: Record<string, { reqs: ReqDef[]; docs: DocDef[] }> = {
  // Lo de siempre: no hay ninguno.
  faltante: { reqs: [{ type: 'uno', min: 1 }], docs: [] },
  // El aprobado venció ayer: D+1.
  vencido: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: -1 }],
  },
  // Vence hoy: D, vale todo el día.
  venceHoy: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: 0 }],
  },
  // Dos vencidos: la fecha es la más reciente.
  dosVencidos: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [
      { type: 'uno', status: 'approved', exp: -5 },
      { type: 'uno', status: 'approved', exp: -2 },
    ],
  },
  // Pide dos: uno vigente y uno vencido. Con el vencido alcanzaría: «venció».
  vencidoMasVigenteBajoElMinimo: {
    reqs: [{ type: 'uno', min: 2 }],
    docs: [
      { type: 'uno', status: 'approved', exp: 10 },
      { type: 'uno', status: 'approved', exp: -3 },
    ],
  },
  // Pide tres: ni con el vencido alcanza. Manda el detalle de la base («1 de 3»).
  vencidoMinimoInalcanzable: {
    reqs: [{ type: 'uno', min: 3 }],
    docs: [
      { type: 'uno', status: 'approved', exp: 10 },
      { type: 'uno', status: 'approved', exp: -3 },
    ],
  },
  // Tope de uno: dos vigentes y uno vencido. Manda «hay 2, máx. 1».
  vencidoYSobrantes: {
    reqs: [{ type: 'uno', min: 1, max: 1 }],
    docs: [
      { type: 'uno', status: 'approved', exp: 10 },
      { type: 'uno', status: 'approved', exp: 20 },
      { type: 'uno', status: 'approved', exp: -1 },
    ],
  },
  // Un aprobado sin fecha de un tipo que vence (de antes de marcarlo): sigue contando.
  sinFechaTipoQueVence: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [{ type: 'uno', status: 'approved' }],
  },
  // Un tipo que no vence, con su aprobado sin fecha: cumple, y nunca dice «venció».
  tipoQueNoVence: {
    reqs: [{ type: 'nv', min: 1 }],
    docs: [{ type: 'nv', status: 'approved' }],
  },
  // Un tipo que no vence que igual faltaba: «falta», nunca «venció».
  tipoQueNoVenceFaltante: { reqs: [{ type: 'nv', min: 1 }], docs: [] },
  // La fecha es opcional en cualquier documento desde el paso 4: si un tipo que no vence tiene un
  // aprobado con fecha pasada, la regla del paso 4 ya no lo cuenta. Decirlo «falta» sería el error que
  // esto corrige; se dice lo que pasó.
  tipoQueNoVenceConFechaPasada: {
    reqs: [{ type: 'nv', min: 1 }],
    docs: [{ type: 'nv', status: 'approved', exp: -1 }],
  },
  // Archivado (borrado suave): no es un aprobado vivo. Es «falta».
  vencidoArchivado: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [{ type: 'uno', status: 'approved', exp: -1, deleted: true }],
  },
  // Por revisar o rechazado con fecha pasada: no son aprobados. Es «falta».
  porRevisarVencido: {
    reqs: [{ type: 'uno', min: 1 }],
    docs: [
      { type: 'uno', status: 'uploaded', exp: -1 },
      { type: 'uno', status: 'rejected', exp: -1 },
    ],
  },
  // Vencido de un formato que la fase no acepta: tampoco contaría vigente. Es «falta».
  vencidoEnOtroFormato: {
    reqs: [{ type: 'uno', min: 1, mimes: ['application/pdf'] }],
    docs: [{ type: 'uno', status: 'approved', exp: -1, mime: 'image/png' }],
  },
  // Dos requisitos: uno venció, el otro falta. Cada etiqueta con lo suyo.
  unoVencidoOtroFaltante: {
    reqs: [
      { type: 'uno', min: 1 },
      { type: 'dos', min: 1 },
    ],
    docs: [{ type: 'uno', status: 'approved', exp: -4 }],
  },
  // El tipo «Pedir la renovación» vence igual: «venció».
  vencidoDePedir: {
    reqs: [{ type: 'dos', min: 1 }],
    docs: [{ type: 'dos', status: 'approved', exp: -1 }],
  },
  // Requisito que sólo avisa: no es «fuera de regla» y la función no lo nombra.
  vencidoNoBloqueante: {
    reqs: [{ type: 'uno', min: 1, blocking: false }],
    docs: [{ type: 'uno', status: 'approved', exp: -1 }],
  },
}

export function fueraDeReglaVencidosProbeSql(): string {
  const cases = JSON.stringify(CASES)
  return `
begin;

create temp table _sonda_frv (payload jsonb) on commit drop;

-- Corre p_sql (un SELECT que devuelve UN valor) como p_uid (authenticated; NULL = anon). Devuelve
-- {sqlstate, message, result}.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns jsonb
language plpgsql as $f$
declare
  v_state text;
  v_msg   text;
  v_res   jsonb;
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
    execute p_sql into v_res;
  exception when others then
    v_state := sqlstate;
    v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object('sqlstate', v_state, 'message', v_msg, 'result', v_res);
end
$f$;

-- Los vencidos que la función nueva le dice a p_uid de un vehículo, con la fecha relativa a hoy.
create function pg_temp.expired_as(p_uid uuid, p_vehicle uuid) returns jsonb
language sql as $f$
  select pg_temp.as_user(p_uid, format(
    'select coalesce(jsonb_agg(jsonb_build_object(
               ''missingDoc'', e.missing_doc, ''docName'', e.doc_name,
               ''expiredOn'', e.expired_on - (now() at time zone ''America/La_Paz'')::date)
             order by e.missing_doc), ''[]''::jsonb)
       from public.vehicle_out_of_rule_expired_docs(%L::uuid) e', p_vehicle))
$f$;

do $sonda$
declare
  v_hoy     constant date := (now() at time zone 'America/La_Paz')::date;
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner   uuid;
  v_adv     uuid;
  v_blocked uuid;
  v_final   uuid;
  v_t       jsonb := '{}'::jsonb;
  v_state   uuid;
  v_veh     uuid;
  v_vehs    jsonb := '{}'::jsonb;
  v_n       int := 0;
  c         record;
  r         record;
  d         record;
  v_missing jsonb;
  v_exp     jsonb;
  v_cases   jsonb := '{}'::jsonb;
  v_gates   jsonb := '{}'::jsonb;
  v_batch   uuid;
  v_out     jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_adv from public.profiles p
   where role = 'advisor' and is_active and not is_blocked
     and not exists (select 1 from public.user_roles ur where ur.user_id = p.id and not ur.is_primary)
   order by email limit 1;
  select id into v_blocked from public.profiles where is_blocked order by email limit 1;
  select id into v_final from public.vehicle_states where is_final order by sort_order limit 1;
  if v_owner is null or v_adv is null or v_blocked is null or v_final is null then
    raise exception 'La sonda de fuera de regla con vencidos necesita un owner, un asesor sin roles adicionales, un usuario bloqueado y una fase final en el seed.';
  end if;

  v_out := v_out || jsonb_build_object('acl', jsonb_build_object(
    'anon', has_function_privilege('anon', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute'),
    'authenticated', has_function_privilege('authenticated', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute'),
    'serviceRole', has_function_privilege('service_role', 'public.vehicle_out_of_rule_expired_docs(uuid)', 'execute'),
    'definer', (select prosecdef from pg_proc where oid = 'public.vehicle_out_of_rule_expired_docs(uuid)'::regprocedure)));

  -- Los tres tipos, todavía sin vencimiento (se marcan después de cargar los documentos).
  insert into public.document_types (name) values ('Sonda FRV seguro') returning id into v_state;
  v_t := v_t || jsonb_build_object('uno', v_state);
  insert into public.document_types (name) values ('Sonda FRV póliza') returning id into v_state;
  v_t := v_t || jsonb_build_object('dos', v_state);
  insert into public.document_types (name) values ('Sonda FRV permiso') returning id into v_state;
  v_t := v_t || jsonb_build_object('nv', v_state);

  -- ── Cada caso: su fase, sus requisitos, su vehículo y sus documentos ──
  for c in select e.key as name, e.value as def from jsonb_each($cases$${cases}$cases$::jsonb) e order by e.key
  loop
    v_n := v_n + 1;
    insert into public.vehicle_states (name, allowed_roles, created_by, sort_order, is_logistics_phase)
    values ('Sonda FRV ' || c.name, '{owner,admin}', v_owner, 9900 + v_n, true)
    returning id into v_state;
    for r in select e.value as def from jsonb_array_elements(c.def -> 'reqs') e
    loop
      insert into public.vehicle_state_requirements
        (state_id, kind, document_type_id, is_blocking, min_files, max_files, allowed_mime_types, created_by)
      values (v_state, 'document', (v_t ->> (r.def ->> 'type'))::uuid,
              coalesce((r.def ->> 'blocking')::boolean, true), (r.def ->> 'min')::int,
              (r.def ->> 'max')::int,
              case when jsonb_typeof(r.def -> 'mimes') = 'array'
                   then array(select jsonb_array_elements_text(r.def -> 'mimes')) end, v_owner);
    end loop;
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values (format('SONDAFRV%s', v_n) || v_tag, 'Sonda FRV ' || c.name, 'X', 'Y', v_owner, v_owner, v_state)
    returning id into v_veh;
    v_vehs := v_vehs || jsonb_build_object(c.name, v_veh);
    for d in select e.value as def from jsonb_array_elements(c.def -> 'docs') e
    loop
      insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on, deleted_at)
      values (v_veh, (v_t ->> (d.def ->> 'type'))::uuid, d.def ->> 'status',
              coalesce(d.def ->> 'mime', 'application/pdf'),
              case when d.def ? 'exp' then v_hoy + (d.def ->> 'exp')::int end,
              case when (d.def ->> 'deleted')::boolean then now() end);
    end loop;
  end loop;

  -- «Renovar» y «Pedir la renovación»; el permiso sigue sin vencer.
  update public.document_types set expiry_mode = 'renew' where id = (v_t ->> 'uno')::uuid;
  update public.document_types set expiry_mode = 'request' where id = (v_t ->> 'dos')::uuid;

  -- ── Lo que dice cada uno, como el dueño ──
  for c in select e.key as name, e.value as vid from jsonb_each_text(v_vehs) e
  loop
    v_missing := (pg_temp.as_user(v_owner, format(
      'select to_jsonb(o.missing_docs) from public.vehicle_out_of_rule(null, array[%L::uuid]) o', c.vid)))->'result';
    v_exp := (pg_temp.expired_as(v_owner, c.vid::uuid))->'result';
    v_cases := v_cases || jsonb_build_object(c.name, jsonb_build_object(
      'missingDocs', coalesce(v_missing, 'null'::jsonb),
      'expired', v_exp,
      'crossable', not exists (
        select 1 from jsonb_array_elements(v_exp) x
         where not coalesce(v_missing, '[]'::jsonb) ? (x.value ->> 'missingDoc'))));
  end loop;
  v_out := v_out || jsonb_build_object('cases', v_cases);

  -- ── El gate: el de vehicle_out_of_rule ──
  v_veh := (v_vehs ->> 'vencido')::uuid;
  v_gates := v_gates || jsonb_build_object(
    'owner', jsonb_array_length((pg_temp.expired_as(v_owner, v_veh))->'result'),
    'sinAcceso', jsonb_build_object(
      'expired', jsonb_array_length((pg_temp.expired_as(v_adv, v_veh))->'result'),
      'outOfRule', ((pg_temp.as_user(v_adv, format(
        'select to_jsonb(count(*)) from public.vehicle_out_of_rule(null, array[%L::uuid])', v_veh)))->>'result')::int),
    'bloqueado', (pg_temp.expired_as(v_blocked, v_veh)) - 'result',
    'anon', (pg_temp.expired_as(null, v_veh)) - 'result',
    'inexistente', jsonb_array_length((pg_temp.expired_as(v_owner, gen_random_uuid()))->'result'));

  -- Sin fase.
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAFRVSF' || v_tag, 'Sonda FRV sin fase', 'X', 'Y', v_owner, v_owner, null)
  returning id into v_veh;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
  values (v_veh, (v_t ->> 'uno')::uuid, 'approved', 'application/pdf', v_hoy - 1);
  v_gates := v_gates || jsonb_build_object('sinFase',
    jsonb_array_length((pg_temp.expired_as(v_owner, v_veh))->'result'));

  -- Una fase final que pidiera el mismo documento.
  insert into public.vehicle_state_requirements (state_id, kind, document_type_id, is_blocking, min_files, created_by)
  values (v_final, 'document', (v_t ->> 'uno')::uuid, true, 1, v_owner);
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAFRVFF' || v_tag, 'Sonda FRV fase final', 'X', 'Y', v_owner, v_owner, v_final)
  returning id into v_veh;
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, mime_type, expires_on)
  values (v_veh, (v_t ->> 'uno')::uuid, 'approved', 'application/pdf', v_hoy - 1);
  v_gates := v_gates || jsonb_build_object('faseFinal',
    jsonb_array_length((pg_temp.expired_as(v_owner, v_veh))->'result'));

  -- La papelera: el vehículo del caso «vencido», con su lote.
  v_veh := (v_vehs ->> 'vencido')::uuid;
  insert into public.trash_batches (kind, note, created_by, purge_after)
  values ('single', 'sonda de test/sql-parity/fuera-de-regla-vencidos-probe.ts', v_owner, now() + interval '30 days')
  returning id into v_batch;
  update public.vehicles set deleted_at = now(), deleted_by = v_owner, trash_batch_id = v_batch where id = v_veh;
  v_gates := v_gates || jsonb_build_object('papelera',
    jsonb_array_length((pg_temp.expired_as(v_owner, v_veh))->'result'));

  v_out := v_out || jsonb_build_object('gates', v_gates);
  insert into _sonda_frv (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_frv;

rollback;
`
}

export function parseFueraDeReglaVencidosProbe(
  raw: string,
): FueraDeReglaVencidosProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de fuera de regla con vencidos no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as FueraDeReglaVencidosProbeSnapshot
}
