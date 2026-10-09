/**
 * Sonda de COMPORTAMIENTO de 20261008200000 (docs/DECISIONES.md, 2026-10-08): el aviso de vencimiento
 * (`notify_document_expiry`) no se dispara si un aprobado vivo SIN fecha cubre el tipo. Hermana de
 * `documentos-renovacion-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`,
 * y llama al aviso como `postgres` sin sesión (así corre pg_cron). Al snapshot llegan conteos y textos
 * normalizados (`{hoy+N}`): nunca uuids ni `now()`.
 *
 * EL PASO DEL TIEMPO es el de la sonda del paso 5: avanzar el reloj N días es correr N días hacia atrás
 * los vencimientos y la fecha de las notificaciones ya mandadas (`pg_temp.advance`).
 *
 * EL ORDEN DE LOS DATOS importa: aprobar un documento de un tipo que vence exige la fecha
 * (`trg_vehicle_documents_expiry_required`), así que los aprobados SIN fecha —«los de antes», con
 * «Vencimiento sin cargar»— se siembran ANTES de marcar los tipos como «vencen», igual que en la sonda
 * del paso 5.
 *
 * Todos los vehículos son del dueño (recibe el aviso por su alcance): se cuenta lo que le llega a él.
 */

export interface AvisoSinFechaProbeSnapshot {
  /** Avisos `document_expiring` al dueño por caso, tras la primera corrida (día 0). */
  perCase: Record<string, number>
  /** Lo mismo tras una segunda corrida el mismo día: no duplica. */
  secondRun: Record<string, number>
  /** El texto del aviso de los casos que avisan (fechas como `{hoy+N}`). */
  bodies: Record<string, string | null>
  /** Cubierto por un sin fecha, con el paso del tiempo: ninguna etapa avisa. */
  coveredOverTime: {
    dia0: number
    diaQueVence: number
    diaSiguiente: number
    dosDiasDespues: number
  }
  /** Aprobar después un documento con fecha propia al lado de uno sin fecha: cubierto, no avisa. */
  approveLater: {
    soloElSinFecha: number
    conAprobadoConFecha: number
    conSubidoYAprobado: number
  }
  /** El sin fecha deja de cubrir cuando se archiva: pasa de callar a avisar. */
  archiveLater: { cubierto: number; archivado: number }
  /** Aprobados sin fecha de un tipo que NO vence: nada, como antes. */
  typeThatDoesNotExpire: { conFecha: number; conSinFecha: number }
}

export function avisoVencimientosSinFechaProbeSql(): string {
  return `
begin;

create temp table _sonda_avf (payload jsonb) on commit drop;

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
  v_today   constant date := (now() at time zone 'America/La_Paz')::date;
  v_tag     constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner   uuid;
  v_state   uuid;
  t_a       uuid;
  t_b       uuid;
  t_plain   uuid;
  v_veh     jsonb := '{}'::jsonb;
  v_key     text;
  v_id      uuid;
  v_doc     uuid;
  v_undated uuid;
  v_out     jsonb := '{}'::jsonb;
  v_per     jsonb;
  v_second  jsonb;
  v_bodies  jsonb;
  v_cov     jsonb := '{}'::jsonb;
  v_later   jsonb := '{}'::jsonb;
  v_arch    jsonb := '{}'::jsonb;
  v_plainj  jsonb := '{}'::jsonb;
  v_cases   constant text[] := array['onlyDated', 'covered', 'otherType', 'deletedUndated',
    'uploadedUndated', 'rejectedUndated', 'pendingUndated', 'plainType', 'plainDatedOnly',
    'laterApprove', 'archiveLater'];
begin
  select id into v_owner from public.profiles where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_state from public.vehicle_states where not is_final and is_active order by sort_order limit 1;
  if v_owner is null or v_state is null then
    raise exception 'La sonda de avisos sin fecha necesita un owner y una fase no final en el seed.';
  end if;

  insert into public.document_types (name) values ('SondaSfd Seguro') returning id into t_a;
  insert into public.document_types (name) values ('SondaSfd Poliza') returning id into t_b;
  insert into public.document_types (name) values ('SondaSfd Factura') returning id into t_plain;

  foreach v_key in array v_cases loop
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDASFD' || v_tag || v_key, 'SondaSfd ' || v_key, 'Sonda', 'Sfd', v_owner, v_owner, v_state)
    returning id into v_id;
    v_veh := v_veh || jsonb_build_object(v_key, v_id);
  end loop;

  -- ── Los documentos «de antes», sin fecha, ANTES de que los tipos pasen a vencer ──────────────
  -- Aprobados, vivos: cubren el tipo.
  insert into public.vehicle_documents (vehicle_id, document_type_id, status) values
    ((v_veh->>'covered')::uuid,        t_a,     'approved'),
    ((v_veh->>'otherType')::uuid,      t_a,     'approved'),
    ((v_veh->>'plainType')::uuid,      t_plain, 'approved'),
    ((v_veh->>'laterApprove')::uuid,   t_a,     'approved'),
    ((v_veh->>'archiveLater')::uuid,   t_a,     'approved');
  -- Los que NO cubren: archivado (deleted_at) y los no aprobados.
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, deleted_at)
  values ((v_veh->>'deletedUndated')::uuid, t_a, 'approved', now());
  insert into public.vehicle_documents (vehicle_id, document_type_id, status) values
    ((v_veh->>'uploadedUndated')::uuid, t_a, 'uploaded'),
    ((v_veh->>'rejectedUndated')::uuid, t_a, 'rejected'),
    ((v_veh->>'pendingUndated')::uuid,  t_a, 'pending');

  -- Ahora sí: los dos tipos vencen (renovar, aviso 30 días antes). t_plain, no.
  update public.document_types set expiry_mode = 'renew', default_validity_days = 365, expiry_warn_days = 30
   where id in (t_a, t_b);

  -- ── Los aprobados CON fecha, uno por vencer por caso ─────────────────────────────────────────
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on) values
    ((v_veh->>'onlyDated')::uuid,       t_a,     'approved', v_today + 10),
    ((v_veh->>'onlyDated')::uuid,       t_a,     'approved', v_today + 5),
    ((v_veh->>'covered')::uuid,         t_a,     'approved', v_today + 10),
    ((v_veh->>'otherType')::uuid,       t_a,     'approved', v_today + 10),
    ((v_veh->>'otherType')::uuid,       t_b,     'approved', v_today + 10),
    ((v_veh->>'deletedUndated')::uuid,  t_a,     'approved', v_today + 10),
    ((v_veh->>'uploadedUndated')::uuid, t_a,     'approved', v_today + 10),
    ((v_veh->>'rejectedUndated')::uuid, t_a,     'approved', v_today + 10),
    ((v_veh->>'pendingUndated')::uuid,  t_a,     'approved', v_today + 10),
    ((v_veh->>'plainType')::uuid,       t_plain, 'approved', v_today + 10),
    ((v_veh->>'plainDatedOnly')::uuid,  t_plain, 'approved', v_today + 10),
    ((v_veh->>'archiveLater')::uuid,    t_a,     'approved', v_today + 10);

  -- ── Día 0, y la segunda corrida del mismo día ────────────────────────────────────────────────
  perform pg_temp.run_notify();
  select jsonb_object_agg(k, (select count(*) from public.notifications n
                               where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid
                                 and n.recipient_id = v_owner))
    into v_per from unnest(v_cases) k;
  perform pg_temp.run_notify();
  select jsonb_object_agg(k, (select count(*) from public.notifications n
                               where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid
                                 and n.recipient_id = v_owner))
    into v_second from unnest(v_cases) k;
  select jsonb_object_agg(k, (select pg_temp.norm(replace(n.body, v_tag, 'TAG'))
                                from public.notifications n
                               where n.type = 'document_expiring' and n.ref_id = (v_veh->>k)::uuid
                                 and n.recipient_id = v_owner limit 1))
    into v_bodies from unnest(array['onlyDated', 'otherType', 'deletedUndated']) k;
  v_out := v_out || jsonb_build_object('perCase', v_per, 'secondRun', v_second, 'bodies', v_bodies);

  -- ── Cubierto por un sin fecha, con el paso del tiempo: ninguna etapa avisa ───────────────────
  v_cov := v_cov || jsonb_build_object('dia0', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'covered')::uuid and n.recipient_id = v_owner));
  perform pg_temp.advance(array[(v_veh->>'covered')::uuid], 10);
  perform pg_temp.run_notify();
  v_cov := v_cov || jsonb_build_object('diaQueVence', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'covered')::uuid and n.recipient_id = v_owner));
  perform pg_temp.advance(array[(v_veh->>'covered')::uuid], 1);
  perform pg_temp.run_notify();
  v_cov := v_cov || jsonb_build_object('diaSiguiente', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'covered')::uuid and n.recipient_id = v_owner));
  perform pg_temp.advance(array[(v_veh->>'covered')::uuid], 1);
  perform pg_temp.run_notify();
  v_cov := v_cov || jsonb_build_object('dosDiasDespues', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'covered')::uuid and n.recipient_id = v_owner));
  v_out := v_out || jsonb_build_object('coveredOverTime', v_cov);

  -- ── Aprobar DESPUÉS un documento con fecha propia al lado del sin fecha ──────────────────────
  v_later := v_later || jsonb_build_object('soloElSinFecha', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'laterApprove')::uuid and n.recipient_id = v_owner));
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values ((v_veh->>'laterApprove')::uuid, t_a, 'approved', v_today + 10);
  perform pg_temp.run_notify();
  v_later := v_later || jsonb_build_object('conAprobadoConFecha', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'laterApprove')::uuid and n.recipient_id = v_owner));
  -- Otro, subido con fecha y aprobado después (el camino de la pantalla: UPDATE de status).
  insert into public.vehicle_documents (vehicle_id, document_type_id, status, expires_on)
  values ((v_veh->>'laterApprove')::uuid, t_a, 'uploaded', v_today + 5) returning id into v_doc;
  update public.vehicle_documents set status = 'approved' where id = v_doc;
  perform pg_temp.run_notify();
  v_later := v_later || jsonb_build_object('conSubidoYAprobado', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'laterApprove')::uuid and n.recipient_id = v_owner));
  v_out := v_out || jsonb_build_object('approveLater', v_later);

  -- ── El sin fecha se archiva: deja de cubrir y el aviso llega ─────────────────────────────────
  v_arch := v_arch || jsonb_build_object('cubierto', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'archiveLater')::uuid and n.recipient_id = v_owner));
  select id into v_undated from public.vehicle_documents
   where vehicle_id = (v_veh->>'archiveLater')::uuid and expires_on is null;
  update public.vehicle_documents set deleted_at = now() where id = v_undated;
  perform pg_temp.run_notify();
  v_arch := v_arch || jsonb_build_object('archivado', (select count(*) from public.notifications n
    where n.type = 'document_expiring' and n.ref_id = (v_veh->>'archiveLater')::uuid and n.recipient_id = v_owner));
  v_out := v_out || jsonb_build_object('archiveLater', v_arch);

  -- ── Un tipo que no vence: jamás avisa, con o sin aprobado sin fecha ──────────────────────────
  v_plainj := jsonb_build_object(
    'conFecha', (select count(*) from public.notifications n
                  where n.type = 'document_expiring' and n.ref_id = (v_veh->>'plainDatedOnly')::uuid and n.recipient_id = v_owner),
    'conSinFecha', (select count(*) from public.notifications n
                     where n.type = 'document_expiring' and n.ref_id = (v_veh->>'plainType')::uuid and n.recipient_id = v_owner));
  v_out := v_out || jsonb_build_object('typeThatDoesNotExpire', v_plainj);

  insert into _sonda_avf (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_avf;

rollback;
`
}

export function parseAvisoVencimientosSinFechaProbe(
  raw: string,
): AvisoSinFechaProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de avisos sin fecha (20261008200000) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as AvisoSinFechaProbeSnapshot
}
