/**
 * Sonda de COMPORTAMIENTO del aviso «repuestos en curso» en la papelera (B11 de
 * `docs/DECISIONES.md` › «Repuestos»; `docs/DECISIONES.md` › «Vehículos, catálogo y papelera»). Hermana de
 * `trash-children-probe.ts`: corre dentro de un `BEGIN … ROLLBACK` desde
 * `pnpm gen:sql-snapshot` y al snapshot sólo llegan códigos, SQLSTATE, mensajes,
 * nombres y cuentas (fixtures de nombre fijo; nunca uuids ni `now()`).
 *
 * POR QUÉ COMPORTAMIENTO. «Con ítems no finales hay aviso y con todos finales no», «el
 * asesor recibe un mensaje que nombra los repuestos» o «el lote lo excluye y lo dice»
 * no las prueba un regex sobre un cuerpo: se ejercitan con los actores reales
 * (`authenticated` con los claims de un usuario del seed) y se mide lo que devuelven
 * `trash_preview`, `trash_vehicles` y `trash_bulk_candidates`.
 *
 * DOS COSAS A LA VEZ, A PROPÓSITO.
 *   1. LO NUEVO (`parts`, `advisor.parts…`, `bulk.excluded…`): cuándo hay aviso, qué
 *      nombra, a quién bloquea y qué dice el lote.
 *   2. LO QUE NO TIENE QUE CAMBIAR (`unchanged`): `_trash_preview` y `trash_vehicles`
 *      se reemplazaron enteros (CREATE OR REPLACE), y hasta B11 NINGUNA prueba miraba
 *      las advertencias viejas. Acá se fija cada una —pagos, reserva, embarque, DUI,
 *      venta, final activa, comprobante, vínculo con un lead, inexistente, ya en la
 *      papelera— con su texto exacto, el mensaje del asesor para los demás motivos, el
 *      del admin sin confirmar, el control por huella, el lote que excluye en silencio
 *      y el mensaje de «ningún vehículo cumplía». Los valores esperados del test se
 *      capturaron corriendo esta misma sonda contra los cuerpos de 20260918140000,
 *      ANTES de aplicar la migración de B11.
 *
 * ACTORES. El owner, el admin y dos asesores del seed. Nadie recibe un rol aditivo: lo
 * que se mide es precisamente que el asesor, sin `parts.project.read`, igual ve los
 * nombres en el mensaje (es lo que pidió el dueño; ver la cabecera de la migración).
 */

export interface Outcome {
  /** `null` = la llamada terminó sin error. */
  sqlstate: string | null
  message: string | null
}

export interface TrashOutcome extends Outcome {
  /** Los vehículos que quedaron en el lote, por nombre (sin el prefijo de la sonda). */
  roots: string[]
  /** `excluded` de la respuesta: quién quedó afuera y por qué. */
  excluded: { label: string; code: string; message: string }[]
  /** La respuesta trae la clave `excluded`. */
  hasExcludedKey: boolean
  /** `kind` de la respuesta (`null` si la llamada falló). */
  kind: string | null
}

export interface PreviewRow {
  allowed: boolean
  exists: boolean
  blockers: { code: string; message: string }[]
  warnings: Record<string, unknown>[]
  links: string[]
  quotes: { kind: string; status: string; has_invoice: boolean }[]
}

export interface TrashPartsProbeSnapshot {
  /** La vista previa del owner, por vehículo de la sonda. */
  preview: Record<string, PreviewRow>
  /**
   * Los códigos de advertencia de tres vehículos que separan la condición de «en un embarque»
   * (20261005190000): `emb_final` (referencia, fase final), `emb_frozen` (shipment_vehicles
   * activo, sin referencia) y `emb_blank` (referencia en blanco). Fuera de `preview` para no
   * mover el golden `trash-parts.pre-b11.json`.
   */
  embarque: Record<string, string[]>
  /** Los motivos de siempre, sin repuestos: lo que NO tiene que cambiar. */
  unchanged: {
    /** El asesor, con los demás motivos y con un vehículo limpio. */
    advisor: Record<string, TrashOutcome>
    /** El admin: sin confirmar, confirmando y ante un bloqueo. */
    admin: Record<string, TrashOutcome>
    /** Control optimista por huella. */
    fingerprint: { matching: TrashOutcome; stale: TrashOutcome }
    /** Lotes de motivos que no son repuestos: excluyen en silencio. */
    bulk: Record<string, TrashOutcome>
    /** Inexistente / ya en la papelera / otro origen. */
    roots: Record<string, PreviewRow>
  }
  parts: {
    /** Cuenta, resumen y mensaje del aviso por vehículo (`null` = sin aviso). */
    warning: Record<
      string,
      { count: number; summary: string; message: string } | null
    >
    /** El mismo repuesto, derivado: cambia de fase y el aviso sigue. */
    flip: { step: string; count: number | null; summary: string | null }[]
    /** El asesor, vehículo por vehículo. */
    advisor: Record<string, TrashOutcome>
    /**
     * La vista previa del ASESOR (20261003110000), por vehículo de la sonda: el bloqueo de su
     * rol llega en `blockers`, con el mismo mensaje con que `trash_vehicles` lo rechaza.
     * `oficina` es una raíz que no es de USA; `oficinaOwner`, la misma vista del owner.
     */
    advisorPreview: Record<string, PreviewRow>
    /** La vista previa de admin es idéntica a la del owner (el cambio sólo toca al asesor). */
    adminSameAsOwner: Record<string, boolean>
    /** Owner/admin: el aviso se confirma y el proyecto sigue donde estaba. */
    admin: {
      unconfirmed: TrashOutcome
      confirmed: TrashOutcome
      projectKept: { vehicleStillLinked: boolean; itemsKept: number }
    }
    bulk: Record<string, TrashOutcome>
    /** Qué vehículos quedaron vivos y cuáles en la papelera tras el lote mixto. */
    afterMixedBulk: Record<string, boolean>
    /** `trash_bulk_candidates('usa')` con un candidato por caso. */
    candidates: string[]
  }
  structure: {
    previewAnonExecute: boolean
    trashAnonExecute: boolean
    previewAuthenticatedExecute: boolean
    trashAuthenticatedExecute: boolean
    previewSecurityDefiner: boolean
    trashSecurityDefiner: boolean
    previewVolatility: string
    trashVolatility: string
  }
}

export function trashPartsProbeSql(): string {
  return `
begin;

create temp table _sonda_b11 (payload jsonb) on commit drop;

-- id -> nombre de cada vehículo de la sonda, sin el prefijo.
create function pg_temp.names_map() returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(v.id::text, substr(v.name, 11)), '{}'::jsonb)
    from public.vehicles v where v.name like 'Sonda B11 %'
$f$;

-- Las raíces de USA de una lista de nombres (sin el prefijo).
create function pg_temp.roots_of(p_names text[]) returns jsonb language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object('origin', 'usa', 'id', v.id) order by n.ord), '[]'::jsonb)
    from unnest(p_names) with ordinality n(name, ord)
    join public.vehicles v on v.name = 'Sonda B11 ' || n.name
$f$;

-- trash_vehicles como p_uid. Mide y deshace (RB000). Devuelve el resultado ya
-- traducido a nombres: sin uuids.
create function pg_temp.tv_as(
  p_uid uuid, p_names text[], p_kind text, p_confirm boolean, p_fingerprint text
) returns jsonb
language plpgsql as $f$
declare
  v_map   jsonb := pg_temp.names_map();
  v_sql   text;
  v_val   jsonb;
  v_state text;
  v_msg   text;
begin
  v_sql := format('select public.trash_vehicles(%L::jsonb, %L, null, %L, %L)',
    pg_temp.roots_of(p_names), p_kind, p_confirm, p_fingerprint);
  begin
    perform set_config('request.jwt.claims',
      jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    execute v_sql into v_val;
    raise exception 'sonda rollback' using errcode = 'RB000';
  exception
    when sqlstate 'RB000' then null;
    when others then
      v_state := sqlstate;
      v_msg   := sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return jsonb_build_object(
    'sqlstate', v_state,
    'message', v_msg,
    'roots', coalesce((select jsonb_agg(v_map ->> (r ->> 'id') order by v_map ->> (r ->> 'id'))
                         from jsonb_array_elements(v_val -> 'roots') r), '[]'::jsonb),
    'excluded', coalesce((select jsonb_agg(jsonb_build_object(
                            'label', e ->> 'label', 'code', e ->> 'code', 'message', e ->> 'message')
                            order by e ->> 'label')
                         from jsonb_array_elements(v_val -> 'excluded') e), '[]'::jsonb),
    'hasExcludedKey', coalesce(v_val ? 'excluded', false),
    'kind', v_val ->> 'kind');
end
$f$;

-- trash_preview como p_uid, de una lista de nombres. Devuelve el jsonb entero.
create function pg_temp.pv_as(p_uid uuid, p_roots jsonb) returns jsonb
language plpgsql as $f$
declare
  v_val jsonb;
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_val := public.trash_preview(p_roots);
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return v_val;
end
$f$;

-- La fila de la vista previa de UN vehículo de la sonda, normalizada.
create function pg_temp.pv_row(p_uid uuid, p_name text) returns jsonb
language sql as $f$
  select jsonb_build_object(
           'allowed', (r ->> 'allowed')::boolean,
           'exists', (r ->> 'exists')::boolean,
           'blockers', r -> 'blockers',
           'warnings', r -> 'warnings',
           'links', coalesce((select jsonb_agg(l ->> 'kind' order by l ->> 'kind') from jsonb_array_elements(r -> 'links') l), '[]'::jsonb),
           'quotes', coalesce((select jsonb_agg(jsonb_build_object('kind', q ->> 'kind', 'status', q ->> 'status', 'has_invoice', q -> 'has_invoice') order by q ->> 'kind') from jsonb_array_elements(r -> 'quotes') q), '[]'::jsonb))
    from (select (pg_temp.pv_as(p_uid, pg_temp.roots_of(array[p_name])) -> 'roots') -> 0 as r) t
$f$;

-- El aviso de repuestos de un vehículo, o null.
create function pg_temp.parts_warning(p_uid uuid, p_name text) returns jsonb
language sql as $f$
  select (select jsonb_build_object('count', (w ->> 'count')::int, 'summary', w ->> 'summary', 'message', w ->> 'message')
            from jsonb_array_elements(pg_temp.pv_row(p_uid, p_name) -> 'warnings') w
           where w ->> 'code' = 'repuestos_en_curso' limit 1)
$f$;

-- Un repuesto con su created_at a mano (el resumen nombra los primeros por
-- (created_at, id) y un now() de la transacción los empataría).
create function pg_temp.mk_item(p_proj uuid, p_desc text, p_state uuid, p_n int, p_surplus boolean)
returns uuid language plpgsql as $fn$
declare v_new uuid;
begin
  insert into public.part_items
    (project_id, description, current_state_id, created_by, created_at, surplus_at, surplus_note)
  values
    (p_proj, p_desc, p_state, (select id from public.profiles where role = 'owner' order by email limit 1),
     now() - interval '10 days' + make_interval(mins => p_n),
     case when p_surplus then now() else null end,
     case when p_surplus then 'sobrante de la sonda' else null end)
  returning id into v_new;
  return v_new;
end
$fn$;

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 8);
  v_owner     uuid;
  v_admin     uuid;
  v_adv       uuid;
  v_adv2      uuid;
  v_state     uuid;
  v_final_state uuid;
  v_pre_state uuid;
  v_lead      uuid;
  v_ps_init   uuid;
  v_ps_mid    uuid;
  v_ps_final  uuid;
  v_ship      uuid;
  v_decl      uuid;
  v_veh       jsonb := '{}'::jsonb;
  v_id        uuid;
  v_proj      uuid;
  v_quote     uuid;
  v_key       text;
  v_i         int;
  v_item      uuid;
  v_fp        text;
  v_pv        jsonb := '{}'::jsonb;
  v_un_adv    jsonb := '{}'::jsonb;
  v_un_adm    jsonb := '{}'::jsonb;
  v_un_bulk   jsonb := '{}'::jsonb;
  v_un_roots  jsonb := '{}'::jsonb;
  v_warn      jsonb := '{}'::jsonb;
  v_flip      jsonb := '[]'::jsonb;
  v_padv      jsonb := '{}'::jsonb;
  v_adv_pv    jsonb := '{}'::jsonb;
  v_adm_same  jsonb := '{}'::jsonb;
  v_pbulk     jsonb := '{}'::jsonb;
  v_after     jsonb := '{}'::jsonb;
  v_res       jsonb;
  v_cands     jsonb;
  v_kept      jsonb;
  v_unconf    jsonb;
  v_conf      jsonb;
  v_fp_ok     jsonb;
  v_fp_stale  jsonb;
  v_out       jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_adv2 from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1 offset 1;
  if v_owner is null or v_admin is null or v_adv is null or v_adv2 is null then
    raise exception 'La sonda B11 necesita un owner, un admin y dos asesores activos en el seed.';
  end if;

  select id into v_state from public.vehicle_states where is_initial limit 1;
  select id into v_final_state from public.vehicle_states where is_final and is_active order by sort_order limit 1;
  select id into v_pre_state from public.vehicle_states
   where not is_logistics_phase order by sort_order asc limit 1;
  -- Los vehículos «w_ship» y «w_dui» nacen en estas fases CON referencia de embarque y en una DUI. Con la config de
  -- producción esas fases no dejan asignar contenedor ni armar la DUI (vehicle_container_window): se les abre
  -- la ventana acá, dentro del ROLLBACK de la sonda.
  update public.vehicle_states
     set allows_container_assignment = true, allows_customs_declaration = true
   where id in (v_state, v_pre_state);
  if v_state is null or v_pre_state is null then
    raise exception 'La sonda B11 necesita vehicle_states en el seed.';
  end if;

  insert into public.leads (full_name, primary_phone, created_by)
  values ('SondaB11Lead' || v_tag, '+59170000000', v_owner) returning id into v_lead;

  -- Tres fases de repuestos: una inicial, una intermedia (no final) y una final.
  insert into public.part_states (name, sort_order, is_initial, created_by)
  values ('Sonda B11 Pedido', 9900, true, v_owner) returning id into v_ps_init;
  insert into public.part_states (name, sort_order, created_by)
  values ('Sonda B11 En tránsito', 9901, v_owner) returning id into v_ps_mid;
  insert into public.part_states (name, sort_order, is_final, created_by)
  values ('Sonda B11 Entregado', 9902, true, v_owner) returning id into v_ps_final;

  -- ═══ Los vehículos de USA ════════════════════════════════════════════════
  -- Del asesor 1: los que el asesor puede intentar mandar.
  foreach v_key in array array[
    'clean', 'five', 'one', 'two', 'final_only', 'stock_only', 'closed', 'flip', 'both',
    'pay_only', 'w_pay', 'w_res', 'w_ship', 'w_dui', 'w_final', 'w_invoice', 'w_sale', 'w_link'
  ] loop
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAB11' || v_tag || v_key, 'Sonda B11 ' || v_key, 'Sonda', 'B11', v_adv, v_adv, v_state)
    returning id into v_id;
    v_veh := v_veh || jsonb_build_object(v_key, v_id);
  end loop;
  -- De OTRO asesor: el asesor 1 no puede mandarlo (no lo cargó él).
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  values ('SONDAB11' || v_tag || 'foreign', 'Sonda B11 foreign', 'Sonda', 'B11', v_adv2, v_adv2, v_state)
  returning id into v_id;
  v_veh := v_veh || jsonb_build_object('foreign', v_id);

  -- ═══ Los proyectos y los repuestos ═══════════════════════════════════════
  -- Cada repuesto lleva su created_at a mano: el resumen nombra los primeros por
  -- (created_at, id) y un now() de la transacción los empataría.
  --   five       5 en curso (3 en tránsito/pedido + 2) + 1 final + 1 en stock → «y 2 más»
  --   one        1 en curso
  --   two        2 en curso → «A y B»
  --   final_only sólo ítems en la fase final
  --   stock_only ítems en una fase NO final, pero todos en stock (surplus_at)
  --   closed     proyecto cerrado con un ítem en una fase no final
  --   flip       2 en curso; el test los va sacando de a uno
  --   both       1 en curso + un pago (el asesor tiene dos motivos)
  foreach v_key in array array['five', 'one', 'two', 'final_only', 'stock_only', 'closed', 'flip', 'both']
  loop
    insert into public.part_projects (vehicle_id, vehicle_label, client_name, closed_at, created_by)
    values ((v_veh ->> v_key)::uuid, 'Sonda B11 ' || v_key, 'Cliente B11',
            case when v_key = 'closed' then now() else null end, v_owner)
    returning id into v_proj;
    v_veh := v_veh || jsonb_build_object('p_' || v_key, v_proj);
  end loop;

  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Parachoque delantero', v_ps_mid, 1, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Faro izquierdo', v_ps_mid, 2, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Capó', v_ps_init, 3, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Espejo derecho', v_ps_init, 4, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Paragolpes trasero', v_ps_mid, 5, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Puerta entregada', v_ps_final, 6, false);
  perform pg_temp.mk_item((v_veh ->> 'p_five')::uuid, 'Radiador en stock', v_ps_mid, 7, true);

  perform pg_temp.mk_item((v_veh ->> 'p_one')::uuid, 'Tapa de baúl', v_ps_mid, 1, false);

  perform pg_temp.mk_item((v_veh ->> 'p_two')::uuid, 'Luneta', v_ps_init, 1, false);
  perform pg_temp.mk_item((v_veh ->> 'p_two')::uuid, 'Guardabarros', v_ps_mid, 2, false);

  perform pg_temp.mk_item((v_veh ->> 'p_final_only')::uuid, 'Alternador', v_ps_final, 1, false);
  perform pg_temp.mk_item((v_veh ->> 'p_final_only')::uuid, 'Batería', v_ps_final, 2, false);

  perform pg_temp.mk_item((v_veh ->> 'p_stock_only')::uuid, 'Sobrante uno', v_ps_mid, 1, true);
  perform pg_temp.mk_item((v_veh ->> 'p_stock_only')::uuid, 'Sobrante dos', v_ps_init, 2, true);

  perform pg_temp.mk_item((v_veh ->> 'p_closed')::uuid, 'Faro de un proyecto cerrado', v_ps_init, 1, false);

  v_veh := v_veh || jsonb_build_object(
    'i_flip_a', pg_temp.mk_item((v_veh ->> 'p_flip')::uuid, 'Espejo A', v_ps_mid, 1, false),
    'i_flip_b', pg_temp.mk_item((v_veh ->> 'p_flip')::uuid, 'Espejo B', v_ps_mid, 2, false));

  -- Un ítem cuya descripción pasa de 60 caracteres: se corta con «…».
  perform pg_temp.mk_item((v_veh ->> 'p_both')::uuid,
    'Una descripción larguísima que supera los sesenta caracteres de tope del aviso', v_ps_mid, 1, false);

  -- ═══ Las fuentes de las advertencias de siempre ═══════════════════════════
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd)
  values ((v_veh ->> 'pay_only')::uuid, v_lead, 'Sonda B11', v_owner, 1);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd)
  values ((v_veh ->> 'both')::uuid, v_lead, 'Sonda B11', v_owner, 1);
  insert into public.vehicle_payments (vehicle_id, lead_id, concept, created_by, amount_usd)
  values ((v_veh ->> 'w_pay')::uuid, v_lead, 'Sonda B11', v_owner, 1),
         ((v_veh ->> 'w_pay')::uuid, v_lead, 'Sonda B11 otro', v_owner, 2);

  insert into public.vehicle_reservations (vehicle_id, lead_id, advisor_id, status, created_by)
  values ((v_veh ->> 'w_res')::uuid, v_lead, v_owner, 'confirmed', v_owner);

  -- «En un embarque» (desde 20261005190000): referencia de embarque en vehicle_transport y
  -- vehículo en curso. Hasta entonces era una fila de shipment_vehicles, congelada en el paso de
  -- Embarques; el código y el texto de la advertencia (embarque_activo) no cambiaron.
  insert into public.vehicle_transport (vehicle_id, booking_reference)
  values ((v_veh ->> 'w_ship')::uuid, 'SONDAB11' || v_tag);

  -- Los tres casos que la condición nueva separa, FUERA de preview (el golden no se regenera):
  --   emb_final   referencia, pero el vehículo está en una fase final → no está «en curso»
  --   emb_frozen  una fila de shipment_vehicles activa y SIN referencia → ya no cuenta (el caso del
  --               aviso «para siempre» de un vehículo que estaba en un embarque al congelarse)
  --   emb_blank   referencia en blanco → no es una referencia
  insert into public.shipments (reference, status, eta)
  values ('SONDAB11F' || v_tag, 'planned', now() + interval '1 day') returning id into v_ship;
  foreach v_key in array array['emb_final', 'emb_frozen', 'emb_blank'] loop
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    values ('SONDAB11' || v_tag || v_key, 'Sonda B11 ' || v_key, 'Sonda', 'B11', v_adv, v_adv,
            case when v_key = 'emb_final' then v_final_state else v_state end);
  end loop;
  insert into public.vehicle_transport (vehicle_id, booking_reference)
  select v.id, 'SONDAB11E' || v_tag from public.vehicles v where v.name = 'Sonda B11 emb_final';
  insert into public.vehicle_transport (vehicle_id, booking_reference)
  select v.id, '   ' from public.vehicles v where v.name = 'Sonda B11 emb_blank';
  insert into public.shipment_vehicles (shipment_id, vehicle_id)
  select v_ship, v.id from public.vehicles v where v.name = 'Sonda B11 emb_frozen';

  insert into public.customs_declarations (dui_number, tax_due_date)
  values ('SONDAB11' || v_tag, current_date) returning id into v_decl;
  insert into public.customs_declaration_vehicles (declaration_id, vehicle_id)
  values (v_decl, (v_veh ->> 'w_dui')::uuid);

  insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
  values (v_owner, 'usa', 'final', 'active', (v_veh ->> 'w_final')::uuid, 'SondaB11Final' || v_tag);

  insert into public.quotes (created_by, import_source, kind, status, vehicle_id, title)
  values (v_owner, 'usa', 'final', 'active', (v_veh ->> 'w_invoice')::uuid, 'SondaB11Factura' || v_tag)
  returning id into v_quote;
  insert into public.quote_invoices (quote_id, series, number, customer_name, amount_usd, created_by)
  values (v_quote, 'S', 9000 + (random() * 900)::int, 'Sonda', 1, v_owner);

  insert into public.sales (lead_id, vehicle_id, advisor_id, created_by)
  values (v_lead, (v_veh ->> 'w_sale')::uuid, v_owner, v_owner);

  insert into public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by)
  values ((v_veh ->> 'w_link')::uuid, v_lead, true, v_owner);

  -- ═══ LA VISTA PREVIA DEL OWNER, vehículo por vehículo ═════════════════════
  foreach v_key in array array[
    'clean', 'five', 'one', 'two', 'final_only', 'stock_only', 'closed', 'flip', 'both',
    'pay_only', 'w_pay', 'w_res', 'w_ship', 'w_dui', 'w_final', 'w_invoice', 'w_sale', 'w_link', 'foreign'
  ] loop
    v_pv := v_pv || jsonb_build_object(v_key, pg_temp.pv_row(v_owner, v_key));
  end loop;

  -- ═══ LO NUEVO: cuenta, resumen y mensaje del aviso ════════════════════════
  foreach v_key in array array[
    'clean', 'five', 'one', 'two', 'final_only', 'stock_only', 'closed', 'both', 'pay_only'
  ] loop
    v_warn := v_warn || jsonb_build_object(v_key, pg_temp.parts_warning(v_owner, v_key));
  end loop;

  -- Es derivado: sacar los ítems de «en curso» de a uno, y volver.
  v_item := (v_veh ->> 'i_flip_a')::uuid;
  v_flip := v_flip || jsonb_build_array(jsonb_build_object('step', 'dos en curso')
              || coalesce(pg_temp.parts_warning(v_owner, 'flip') - 'message', jsonb_build_object('count', null, 'summary', null)));
  update public.part_items set current_state_id = v_ps_final where id = v_item;
  v_flip := v_flip || jsonb_build_array(jsonb_build_object('step', 'A a la fase final')
              || coalesce(pg_temp.parts_warning(v_owner, 'flip') - 'message', jsonb_build_object('count', null, 'summary', null)));
  update public.part_items set surplus_at = now(), surplus_note = 'sobrante de la sonda'
   where id = (v_veh ->> 'i_flip_b')::uuid;
  v_flip := v_flip || jsonb_build_array(jsonb_build_object('step', 'B a stock')
              || coalesce(pg_temp.parts_warning(v_owner, 'flip') - 'message', jsonb_build_object('count', null, 'summary', null)));
  update public.part_items set surplus_at = null, surplus_note = null
   where id = (v_veh ->> 'i_flip_b')::uuid;
  v_flip := v_flip || jsonb_build_array(jsonb_build_object('step', 'B sale del stock')
              || coalesce(pg_temp.parts_warning(v_owner, 'flip') - 'message', jsonb_build_object('count', null, 'summary', null)));
  update public.part_items set current_state_id = v_ps_mid where id = v_item;
  v_flip := v_flip || jsonb_build_array(jsonb_build_object('step', 'A vuelve a una fase no final')
              || coalesce(pg_temp.parts_warning(v_owner, 'flip') - 'message', jsonb_build_object('count', null, 'summary', null)));
  -- Se deja 'flip' con UN ítem en curso para el resto de la sonda.
  update public.part_items set current_state_id = v_ps_final where id = v_item;

  -- ═══ EL ASESOR 1, vehículo por vehículo (cada intento se deshace) ═════════
  -- Lo nuevo: los repuestos en curso. Lo de siempre: limpio, otros motivos, ajeno.
  foreach v_key in array array['five', 'one', 'two', 'both', 'closed', 'flip'] loop
    v_padv := v_padv || jsonb_build_object(v_key, pg_temp.tv_as(v_adv, array[v_key], 'single', false, null));
  end loop;
  -- Con repuestos que ya no cuentan, el asesor puede (final_only, stock_only).
  v_padv := v_padv || jsonb_build_object(
    'final_only', pg_temp.tv_as(v_adv, array['final_only'], 'single', false, null),
    'stock_only', pg_temp.tv_as(v_adv, array['stock_only'], 'single', false, null),
    -- Aunque confirme: confirmar no es cosa del asesor.
    'five_confirmed', pg_temp.tv_as(v_adv, array['five'], 'single', true, null));

  -- ═══ LA VISTA PREVIA DEL ASESOR (20261003110000) ══════════════════════════
  -- Antes de que 'five' vaya a la papelera: el bloqueo de su rol llega en la propia vista
  -- previa. Y la de admin es igual a la del owner (sólo se tocó al asesor).
  foreach v_key in array array[
    'clean', 'five', 'one', 'two', 'both', 'closed', 'final_only', 'stock_only', 'pay_only', 'w_final', 'w_invoice', 'foreign'
  ] loop
    v_adv_pv := v_adv_pv || jsonb_build_object(v_key, pg_temp.pv_row(v_adv, v_key));
  end loop;
  foreach v_key in array array['five', 'pay_only', 'w_pay', 'w_invoice', 'clean'] loop
    v_adm_same := v_adm_same || jsonb_build_object(v_key,
      pg_temp.pv_row(v_admin, v_key) = pg_temp.pv_row(v_owner, v_key));
  end loop;
  insert into public.office_vehicles (brand, title, model, created_by, is_active, status)
  values ('Sonda B11', 'Sonda B11 oficina', 'Y', v_owner, true, 'available') returning id into v_id;
  v_adv_pv := v_adv_pv || jsonb_build_object(
    'oficina', (select (r -> 'roots' -> 0) - 'id' from (select pg_temp.pv_as(v_adv,
        jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_id))) r) t),
    'oficinaOwner', (select (r -> 'roots' -> 0) - 'id' from (select pg_temp.pv_as(v_owner,
        jsonb_build_array(jsonb_build_object('origin', 'oficina', 'id', v_id))) r) t));

  v_un_adv := jsonb_build_object(
    'clean', pg_temp.tv_as(v_adv, array['clean'], 'single', false, null),
    'pay_only', pg_temp.tv_as(v_adv, array['pay_only'], 'single', false, null),
    'foreign', pg_temp.tv_as(v_adv, array['foreign'], 'single', false, null),
    'w_final', pg_temp.tv_as(v_adv, array['w_final'], 'single', false, null),
    'bulk', pg_temp.tv_as(v_adv, array['clean', 'five'], 'bulk', false, null));

  -- ═══ OWNER / ADMIN, un vehículo ═══════════════════════════════════════════
  -- Lo de siempre.
  v_un_adm := jsonb_build_object(
    'clean', pg_temp.tv_as(v_admin, array['clean'], 'single', false, null),
    'pay_only_unconfirmed', pg_temp.tv_as(v_admin, array['pay_only'], 'single', false, null),
    'pay_only_confirmed', pg_temp.tv_as(v_admin, array['pay_only'], 'single', true, null),
    'w_pay_unconfirmed', pg_temp.tv_as(v_admin, array['w_pay'], 'single', false, null),
    'w_invoice_blocked', pg_temp.tv_as(v_admin, array['w_invoice'], 'single', true, null),
    'w_link_confirmed', pg_temp.tv_as(v_admin, array['w_link'], 'single', true, null),
    'two_roots_single', pg_temp.tv_as(v_admin, array['clean', 'pay_only'], 'single', true, null),
    'none', pg_temp.tv_as(v_admin, array[]::text[], 'single', true, null));

  -- Control optimista por huella: la de hoy pasa, una vieja no (antes de cualquier efecto).
  select (pg_temp.pv_as(v_admin, pg_temp.roots_of(array['clean'])) ->> 'fingerprint') into v_fp;
  v_fp_ok := pg_temp.tv_as(v_admin, array['clean'], 'single', false, v_fp);
  v_fp_stale := pg_temp.tv_as(v_admin, array['clean'], 'single', false, 'huella-vieja');

  v_un_roots := jsonb_build_object(
    'unknown_usa', (select (r -> 'roots' -> 0) - 'id' from (select pg_temp.pv_as(v_owner,
        jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', '00000000-0000-0000-0000-00000000b11f'))) r) t),
    'unknown_china', (select (r -> 'roots' -> 0) - 'id' from (select pg_temp.pv_as(v_owner,
        jsonb_build_array(jsonb_build_object('origin', 'china', 'id', '00000000-0000-0000-0000-00000000b11f'))) r) t));

  -- ═══ LO NUEVO: owner/admin confirman el aviso; el proyecto no se mueve ═════
  select (pg_temp.pv_as(v_admin, pg_temp.roots_of(array['five'])) ->> 'fingerprint') into v_fp;
  v_unconf := pg_temp.tv_as(v_admin, array['five'], 'single', false, null);
  v_conf := pg_temp.tv_as(v_admin, array['five'], 'single', true, v_fp);

  -- Se manda de verdad (con efectos) para medir que el proyecto sigue vinculado y
  -- sus ítems intactos, y para tener un «ya en la papelera» real.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(pg_temp.roots_of(array['five']), 'single', 'sonda B11', true, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  v_kept := jsonb_build_object(
    'vehicleStillLinked', (select vehicle_id = (v_veh ->> 'five')::uuid
                             from public.part_projects where id = (v_veh ->> 'p_five')::uuid),
    'itemsKept', (select count(*) from public.part_items where project_id = (v_veh ->> 'p_five')::uuid));
  -- ya en la papelera (lo de siempre): el aviso de repuestos no tapa el bloqueo
  v_un_roots := v_un_roots || jsonb_build_object('already_trashed', (select (r -> 'roots' -> 0) - 'id'
    from (select pg_temp.pv_as(v_owner, pg_temp.roots_of(array['five'])) r) t));

  -- ═══ EL LOTE (admin) ══════════════════════════════════════════════════════
  -- 'five' ya está en la papelera: se usa 'one', 'two', 'both' y 'closed' para los
  -- lotes de repuestos.
  v_pbulk := jsonb_build_object(
    'mixed', pg_temp.tv_as(v_admin, array['clean', 'one', 'final_only', 'w_pay', 'w_invoice', 'stock_only', 'two'], 'bulk', false, null),
    'allExcluded', pg_temp.tv_as(v_admin, array['one', 'two'], 'bulk', false, null),
    'oneExcludedByParts', pg_temp.tv_as(v_admin, array['closed'], 'bulk', false, null),
    'confirmFlagIgnored', pg_temp.tv_as(v_admin, array['one', 'clean'], 'bulk', true, null),
    'singleHasKey', pg_temp.tv_as(v_admin, array['clean'], 'single', false, null));
  v_un_bulk := jsonb_build_object(
    'silent', pg_temp.tv_as(v_admin, array['clean', 'w_pay', 'w_invoice', 'w_link', 'foreign'], 'bulk', false, null),
    'allSilent', pg_temp.tv_as(v_admin, array['w_pay', 'w_invoice'], 'bulk', false, null));

  -- Un lote de verdad (con efectos): quién queda vivo y quién en la papelera.
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_res := public.trash_vehicles(
    pg_temp.roots_of(array['clean', 'one', 'final_only', 'stock_only', 'two']), 'bulk', 'sonda B11', false, null);
  reset role;
  perform set_config('request.jwt.claims', '', true);
  foreach v_key in array array['clean', 'one', 'final_only', 'stock_only', 'two'] loop
    v_after := v_after || jsonb_build_object(v_key,
      (select deleted_at is null from public.vehicles where id = (v_veh ->> v_key)::uuid));
  end loop;

  -- ═══ LOS CANDIDATOS DEL LOTE AUTOMÁTICO ═══════════════════════════════════
  -- Tres vehículos que cumplen U1..U8 (como el baseline de la sonda de candidatos):
  -- uno sin repuestos, uno con repuestos en curso y uno con todos entregados.
  foreach v_key in array array['cand_free', 'cand_parts', 'cand_final'] loop
    insert into public.vehicles
      (lot, name, brand, model, created_by, updated_by, current_state_id, auction_end_at, created_at, last_scraped_at)
    values
      ('SONDAB11' || v_tag || v_key, 'Sonda B11 ' || v_key, 'X', 'Y', v_owner, v_owner, v_pre_state,
       now() - interval '60 days', now() - interval '90 days', now() - interval '40 days')
    returning id into v_id;
    if v_key <> 'cand_free' then
      insert into public.part_projects (vehicle_id, vehicle_label, client_name, created_by)
      values (v_id, 'Sonda B11 ' || v_key, 'Cliente B11', v_owner) returning id into v_proj;
      perform pg_temp.mk_item(v_proj, 'Repuesto de ' || v_key,
        case when v_key = 'cand_parts' then v_ps_mid else v_ps_final end, 1, false);
    end if;
  end loop;
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_cands := public.trash_bulk_candidates('usa');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  v_out := jsonb_build_object(
    'preview', v_pv,
    'embarque', (select coalesce(jsonb_object_agg(k, (
                    select coalesce(jsonb_agg(w ->> 'code' order by w ->> 'code'), '[]'::jsonb)
                      from jsonb_array_elements(pg_temp.pv_row(v_owner, k) -> 'warnings') w)), '{}'::jsonb)
                   from unnest(array['emb_final', 'emb_frozen', 'emb_blank']) k),
    'unchanged', jsonb_build_object(
      'advisor', v_un_adv,
      'admin', v_un_adm,
      'fingerprint', jsonb_build_object('matching', v_fp_ok, 'stale', v_fp_stale),
      'bulk', v_un_bulk,
      'roots', v_un_roots),
    'parts', jsonb_build_object(
      'warning', v_warn,
      'flip', v_flip,
      'advisor', v_padv,
      'advisorPreview', v_adv_pv,
      'adminSameAsOwner', v_adm_same,
      'admin', jsonb_build_object(
        'unconfirmed', v_unconf,
        'confirmed', v_conf,
        'projectKept', v_kept),
      'bulk', v_pbulk,
      'afterMixedBulk', v_after,
      'candidates', coalesce((select jsonb_agg(substr(c ->> 'label', 11) order by c ->> 'label')
                                from jsonb_array_elements(v_cands -> 'candidates') c), '[]'::jsonb)),
    'structure', jsonb_build_object(
      'previewAnonExecute', has_function_privilege('anon', 'public._trash_preview(jsonb)', 'execute'),
      'trashAnonExecute', has_function_privilege('anon', 'public.trash_vehicles(jsonb, text, text, boolean, text)', 'execute'),
      'previewAuthenticatedExecute', has_function_privilege('authenticated', 'public._trash_preview(jsonb)', 'execute'),
      'trashAuthenticatedExecute', has_function_privilege('authenticated', 'public.trash_vehicles(jsonb, text, text, boolean, text)', 'execute'),
      'previewSecurityDefiner', (select prosecdef from pg_proc where oid = 'public._trash_preview(jsonb)'::regprocedure),
      'trashSecurityDefiner', (select prosecdef from pg_proc where oid = 'public.trash_vehicles(jsonb, text, text, boolean, text)'::regprocedure),
      'previewVolatility', (select provolatile::text from pg_proc where oid = 'public._trash_preview(jsonb)'::regprocedure),
      'trashVolatility', (select provolatile::text from pg_proc where oid = 'public.trash_vehicles(jsonb, text, text, boolean, text)'::regprocedure)));

  insert into _sonda_b11 (payload) values (v_out);
end
$sonda$;

select payload::text from _sonda_b11;

rollback;
`
}

export function parseTrashPartsProbe(raw: string): TrashPartsProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del aviso de repuestos en la papelera (B11) no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as TrashPartsProbeSnapshot
}
