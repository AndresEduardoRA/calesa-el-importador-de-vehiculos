-- =============================================================================
-- 20261005210000 — H19: el portal y el Dashboard dejan de leer el embarque congelado
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md H19; docs/DECISIONES.md, 2026-10-05, «H19 — El bloque Embarque del
-- portal sale del transporte y de una fase». `shipments` y `shipment_vehicles` están congeladas desde
-- 20261005140000 y dos lectores fuera de /logistica las seguían leyendo: `web.portal_snapshot` (el
-- cliente veía para siempre las fechas del momento del congelamiento, o no veía el bloque si su
-- vehículo entró a un embarque después) y `logistics_admin_operations_facts` (el Dashboard, por
-- `logistics_vehicles.active_shipment_id`).
--
--   1. LA REGLA «Para el cliente, el vehículo llegó al entrar a: [fase]» (decisión del dueño, C del
--      plan): `flow_settings.client_arrival_state_id`, sólo en USA (CHECK). Una sola fase por flujo y
--      una regla lo dice, sin tener que impedir dos marcas. Se escribe sólo por
--      `set_flow_client_arrival` (gate `logistics.state_config.write`, PT409, idempotente, audita
--      `flow_settings_updated` con la fase por NOMBRE). Si la fase se borra, la FK la vacía (SET NULL);
--      si se jubila, la vacía `trg_vehicle_states_client_arrival_retired` (y audita). Vacía, el portal
--      se comporta como sin marca: nunca dice «Llegó».
--   2. `web.portal_snapshot`: el bloque `embarque` sale de `vehicle_transport` y de esa fase. El
--      contrato que lee elimportador-web (`estado`, `zarpe`, `eta`, `arribo`) no cambia:
--        · hay bloque si el vehículo tiene referencia de embarque (`booking_reference` no vacía): es
--          «estar en un embarque», como antes era `shipment_vehicles.removed_at IS NULL`;
--        · zarpe = `departed_at`, eta = `eta` (fechas, ya no timestamptz: el sitio formatea en UTC y
--          el texto no cambia);
--        · arribo = la PRIMERA entrada a la fase de llegada, en el día de Bolivia
--          (`_vehicle_reached_state`, la regla única de flujos-por-origen §3.3), sólo si da `arrived`;
--        · estado = `arrived` con arribo; si no, `in_transit` con zarpe ≤ hoy (Bolivia); si no,
--          `planned`. `closed` deja de emitirse (el sitio no lee `estado`);
--        · `passed` y `ended` (pasó la fase sin entrada en el historial, o terminó en una final sin
--          pisarla): `embarque = null`. El contrato no puede decir «llegó» sin fecha, y dejar sólo la
--          eta volvía a mostrar «Llegada estimada» vieja: la fase y la línea de tiempo lo cuentan.
--      El resto del cuerpo es idéntico al de 20260912190000.
--   3. `logistics_vehicles` y `logistics_vehicles_scoped` pierden `active_shipment_id` (H12, «resto
--      sin lector»): DROP + CREATE porque una vista no pierde columnas con CREATE OR REPLACE. Quedan
--      en 17 columnas, las mismas en las dos. Sin `anon` (antes heredaban `Dxtm`).
--   4. `logistics_admin_operations_facts` pierde las seis columnas `shipment_*` (leían la tabla
--      congelada) y las cuatro `declaration_*` (sin lector: `getAdminOperations` nunca las proyectó).
--      DROP + CREATE porque cambia el tipo de retorno; la firma de entrada no cambia.
--
-- DATOS: ninguno. Sin fase de llegada elegida (la seed no elige ninguna), ningún vehículo dice
-- «Llegó»: el cliente ve zarpe y eta de su transporte.
-- REVERSIÓN: volver a aplicar los cuerpos de 20260912190000 (portal), 20261005190000 (vistas) y
-- 20260908130000 (facts); `alter table flow_settings drop column client_arrival_state_id`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La regla: la fase de llegada para el cliente
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."flow_settings"
  ADD COLUMN "client_arrival_state_id" "uuid",
  ADD CONSTRAINT "flow_settings_client_arrival_state_fkey"
    FOREIGN KEY ("client_arrival_state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE SET NULL,
  ADD CONSTRAINT "flow_settings_client_arrival_usa_chk"
    CHECK ("client_arrival_state_id" IS NULL OR "flow_key" = 'usa');

COMMENT ON COLUMN "public"."flow_settings"."client_arrival_state_id" IS
  'La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» (H19). Sólo USA: el portal del cliente (web.portal_snapshot) lee sólo vehículos de USA. NULL = sin regla: el portal nunca dice «Llegó». Se vacía sola si la fase se borra (FK SET NULL) o se jubila (trg_vehicle_states_client_arrival_retired). Sólo se escribe por set_flow_client_arrival().';

CREATE OR REPLACE FUNCTION "public"."set_flow_client_arrival"(
  "p_flow" "text",
  "p_state_id" "uuid",
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_flow_label text;
  v_state      public.vehicle_states;
  v_row        public.flow_settings;
  v_found      boolean;
  v_old_id     uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;

  if p_flow <> 'usa' then
    raise exception 'Todavía no se puede elegir la llegada para el cliente en el flujo de %: el portal del cliente lee sólo vehículos de USA.', v_flow_label
      using errcode = '22023';
  end if;

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar el flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  if p_state_id is not null then
    -- FOR SHARE: quien jubila la fase espera a que esto cierre, y su trigger ve la regla ya escrita.
    select * into v_state from public.vehicle_states where id = p_state_id for share;
    if not found or not v_state.is_active then
      raise exception 'Esa fase ya no existe o está jubilada. Recargá la pantalla para ver cómo quedó.'
        using errcode = '22023';
    end if;
  end if;

  select * into v_row from public.flow_settings where flow_key = p_flow for update;
  v_found := found;

  if p_expected_updated_at is not null
     and (not v_found or v_row.updated_at is distinct from p_expected_updated_at) then
    raise exception 'Las reglas del flujo de % cambiaron en otra pestaña o por otra persona mientras las mirabas. Recargá la pantalla para ver cómo quedaron.', v_flow_label
      using errcode = 'PT409';
  end if;

  v_old_id := case when v_found then v_row.client_arrival_state_id else null end;
  if v_old_id is not distinct from p_state_id then
    return;  -- idempotente: nada cambia, nada se escribe ni se audita
  end if;

  -- La primera fila del flujo nace con los valores vigentes de sus reglas, como en set_flow_rule.
  insert into public.flow_settings
    (flow_key, logistics, stale_alert, public_showcase, client_portal,
     client_arrival_state_id, updated_by, updated_at)
  values
    (p_flow,
     public._flow_rule_default(p_flow, 'logistics'),
     public._flow_rule_default(p_flow, 'stale_alert'),
     public._flow_rule_default(p_flow, 'public_showcase'),
     public._flow_rule_default(p_flow, 'client_portal'),
     p_state_id, auth.uid(), now())
  on conflict (flow_key) do update
     set client_arrival_state_id = excluded.client_arrival_state_id,
         updated_by              = excluded.updated_by,
         updated_at              = now();

  -- Por NOMBRE: se lee años después y un nombre dice más que un uuid.
  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('flow_settings_updated', auth.uid(), 'flow_settings', null,
          jsonb_build_object('flow', p_flow,
            'client_arrival', (select s.name from public.vehicle_states s where s.id = v_old_id)),
          jsonb_build_object('flow', p_flow, 'client_arrival', v_state.name));
end;
$$;

ALTER FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) IS
  'Elige (o vacía, con null) la fase con la que el portal del cliente dice «Llegó a destino el…» (H19). Sólo usa (22023 en los otros). Gate logistics.state_config.write (42501). Fase inexistente o jubilada 22023; p_expected_updated_at distinto del actual PT409 (null = sin control). Idempotente: sin cambio no escribe ni audita; con cambio audita flow_settings_updated con la fase de antes y la de después por nombre (client_arrival). Crea la fila del flujo la primera vez, con las reglas en su valor por defecto.';

REVOKE ALL ON FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_flow_client_arrival"("p_flow" "text", "p_state_id" "uuid", "p_expected_updated_at" timestamp with time zone) TO "service_role";

-- Jubilar la fase vacía la regla: a una fase jubilada no entra nadie nuevo, así que dejarla elegida
-- es una regla que en silencio ya no dice «Llegó» para ningún vehículo nuevo.
CREATE OR REPLACE FUNCTION "public"."clear_client_arrival_on_retire"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if old.is_active and not new.is_active then
    with cleared as (
      update public.flow_settings
         set client_arrival_state_id = null,
             updated_by = auth.uid()
       where client_arrival_state_id = new.id
      returning flow_key
    )
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    select 'flow_settings_updated', auth.uid(), 'flow_settings', null,
           jsonb_build_object('flow', c.flow_key, 'client_arrival', new.name),
           jsonb_build_object('flow', c.flow_key, 'client_arrival', null)
      from cleared c;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."clear_client_arrival_on_retire"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."clear_client_arrival_on_retire"() IS
  'Trigger de vehicle_states: al jubilar una fase (is_active verdadero → falso) vacía flow_settings.client_arrival_state_id si era esa, y audita flow_settings_updated. Con la regla vacía el portal se comporta como sin marca (H19).';

REVOKE ALL ON FUNCTION "public"."clear_client_arrival_on_retire"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."clear_client_arrival_on_retire"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."clear_client_arrival_on_retire"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."clear_client_arrival_on_retire"() TO "service_role";

CREATE TRIGGER "trg_vehicle_states_client_arrival_retired"
  AFTER UPDATE OF "is_active" ON "public"."vehicle_states"
  FOR EACH ROW EXECUTE FUNCTION "public"."clear_client_arrival_on_retire"();

-- -----------------------------------------------------------------------------
-- 2. El portal: el bloque `embarque` sale del transporte y de la fase de llegada
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with mis_vehiculos as (
    select distinct v.id
      from public.vehicles v
     where v.deleted_at is null
       and (v.current_lead_id = p_lead_id
            or exists (select 1 from public.vehicle_leads vl
                        where vl.vehicle_id = v.id and vl.lead_id = p_lead_id
                          and vl.is_active and vl.unlinked_at is null))
  ),
  -- La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» del flujo USA. Sin regla (o con
  -- la fase jubilada, que el trigger ya vacía) no hay fila: nadie «llegó».
  llegada as (
    select s.id
      from public.flow_settings fs
      join public.vehicle_states s on s.id = fs.client_arrival_state_id and s.is_active
     where fs.flow_key = 'usa'
  )
  select jsonb_build_object(
    'cliente', (
      select jsonb_build_object('nombre', l.full_name, 'ciudad', l.city, 'desde', l.created_at)
        from public.leads l where l.id = p_lead_id and l.deleted_at is null
    ),
    'asesor', (
      select jsonb_build_object(
               'nombre', p.full_name, 'avatar', p.avatar_url, 'cargo', p.public_title,
               'whatsapp', p.public_whatsapp, 'handle', p.handle)
        from public.lead_advisors la
        join public.profiles p on p.id = la.advisor_id
       where la.lead_id = p_lead_id and la.revoked_at is null
       order by (la.access_type = 'owner') desc, la.acquired_at
       limit 1
    ),
    'vehiculos', coalesce((
      select jsonb_agg(x order by x->>'titulo')
        from (
          select jsonb_build_object(
            'id',           v.id,
            'titulo',       v.name,
            'anio',         v.year,
            'lote',         v.lot,
            'color',        v.color,
            'vin_parcial',  case when v.vin is null or length(v.vin) < 8 then null
                                 else left(v.vin, 3) || '·····' || right(v.vin, 4) end,
            'imagenes',     array_remove(array[v.image_url, v.image_url_2, v.image_url_3, v.image_url_4, v.image_url_5], null),
            'ubicacion',    v.location,

            -- Fase actual, con el nombre que el cliente entiende. Sin
            -- client_label cargado no hay fila: nunca cae al nombre interno.
            'fase', (
              select jsonb_build_object(
                       'nombre',      s.client_label,
                       'descripcion', s.client_description,
                       'color',       s.color,
                       'orden',       s.sort_order,
                       'final',       s.is_final)
                from public.vehicle_states s
               where s.id = v.current_state_id and s.is_client_visible and s.client_label is not null
            ),

            -- Línea de tiempo: solo las fases visibles Y con etiqueta cargada.
            'linea_tiempo', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'fase',        s2.client_label,
                       'descripcion', s2.client_description,
                       'color',       s2.color,
                       'fecha',       h.changed_at) order by h.changed_at)
                from public.vehicle_state_history h
                join public.vehicle_states s2 on s2.id = h.to_state_id
               where h.vehicle_id = v.id and s2.is_client_visible and s2.client_label is not null
            ), '[]'::jsonb),

            -- Embarque (H19): del transporte del vehículo y de la fase de llegada, no del embarque
            -- congelado. Hay bloque si el vehículo está en un embarque (tiene referencia). Sin
            -- referencia, contenedor, naviera ni puertos: son datos de proveedor/logística.
            -- `passed`/`ended` (pasó la fase sin fecha, o terminó sin pisarla) → sin bloque: el
            -- contrato no puede decir «llegó» sin fecha y la eta sola sería vieja.
            'embarque', (
              select case
                       when r.status in ('passed', 'ended') then null
                       else jsonb_build_object(
                              'estado', case
                                          when r.status = 'arrived' then 'arrived'
                                          when vt.departed_at <= (now() at time zone 'America/La_Paz')::date then 'in_transit'
                                          else 'planned'
                                        end,
                              'zarpe',  vt.departed_at,
                              'eta',    vt.eta,
                              'arribo', case when r.status = 'arrived' then r.reached_on end)
                     end
                from public.vehicle_transport vt
                left join lateral public._vehicle_reached_state(v.id, (select ll.id from llegada ll)) r on true
               where vt.vehicle_id = v.id
                 and nullif(btrim(vt.booking_reference), '') is not null
            ),

            -- Aduana. Sin notas internas, despachante, canal de aforo ni
            -- almacén: eso es del CRM/logística, no del cliente.
            'aduana', (
              select jsonb_build_object(
                       'dui', cd.dui_number,
                       'aceptada', cd.accepted_at, 'vence_impuesto', cd.tax_due_date)
                from public.customs_declaration_vehicles cdv
                join public.customs_declarations cd on cd.id = cdv.declaration_id
               where cdv.vehicle_id = v.id and cdv.removed_at is null
               order by cd.created_at desc limit 1
            ),

            -- Documentos: nombre, tipo y fecha. NUNCA url ni storage_path —
            -- los buckets son privados y el archivo se sirve firmado, recién
            -- después de verificar la cookie del cliente en el servidor.
            -- Tampoco un 'rejected': es control de calidad interno, el
            -- cliente no puede hacer nada con eso y solo genera un llamado.
            'documentos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', d.id, 'tipo', dt.name, 'nombre', d.filename,
                       'estado', d.status, 'emitido', d.issued_at, 'recibido', d.received_at)
                     order by dt.sort_order, d.created_at)
                from public.vehicle_documents d
                join public.document_types dt on dt.id = d.document_type_id
               where d.vehicle_id = v.id and d.deleted_at is null and d.is_client_visible
                 and d.status <> 'rejected'
            ), '[]'::jsonb),

            -- Novedades marcadas para el cliente
            'notas', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'resumen', f.summary, 'detalle', f.detail, 'fecha', f.happened_at)
                     order by f.happened_at desc)
                from public.vehicle_follow_ups f
               where f.vehicle_id = v.id and f.deleted_at is null and f.is_client_visible
            ), '[]'::jsonb),

            -- Pagos confirmados. La nota interna del pago no sale.
            'pagos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'concepto', pg.concept, 'usd', pg.amount_usd, 'bob', pg.amount_bob,
                       'fecha', pg.payment_date, 'medio', pg.payment_method,
                       'referencia', pg.reference)
                     order by pg.payment_date)
                from public.vehicle_payments pg
               where pg.vehicle_id = v.id and pg.lead_id = p_lead_id
                 and pg.deleted_at is null and pg.is_confirmed
            ), '[]'::jsonb)
          ) as x
          from public.vehicles v
          join mis_vehiculos mv on mv.id = v.id
        ) t
    ), '[]'::jsonb),
    'generado_en', now()
  );
$$;

COMMENT ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") IS 'Todo el expediente del cliente en un jsonb, ya filtrado por los flags is_client_visible, por client_label cargado y sin documentos rechazados. El bloque embarque sale de vehicle_transport (hay bloque si el vehículo tiene referencia de embarque) y de la fase de llegada para el cliente (flow_settings.client_arrival_state_id, H19), nunca de shipments, que está congelada. NO se otorga a anon: recibe el lead_id por parámetro, así que quien pueda llamarla con un uuid ajeno lee el expediente ajeno. La ata a una persona la cookie firmada que verifica el servidor de Next antes de llamarla.';

REVOKE ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3 y 4. Las vistas sin `active_shipment_id`, y el Dashboard sin embarque ni declaración
-- -----------------------------------------------------------------------------
-- Orden: la función lee la vista, así que se borra antes y se crea después.

DROP FUNCTION "public"."logistics_admin_operations_facts"(integer);
DROP VIEW "public"."logistics_vehicles_scoped";
DROP VIEW "public"."logistics_vehicles";

CREATE VIEW public.logistics_vehicles WITH (security_invoker = 'on') AS
 SELECT v.id,
    v.lot,
    v.name,
    v.vin,
    v.year,
    v.current_state_id,
    v.current_lead_id,
    v.created_by,
    v.created_at,
    v.deleted_at,
    COALESCE(h.changed_at, v.created_at) AS state_entered_at,
    cv.declaration_id AS active_declaration_id,
    cd.aforo_channel AS active_declaration_aforo,
    COALESCE(pd.pending_docs_count, 0::bigint) AS pending_docs_count,
    vs.sort_order AS state_sort_order,
    vs.is_active AS state_is_active,
    NULLIF(btrim(vt.booking_reference), ''::text) AS shipment_reference
   FROM public.vehicles v
     LEFT JOIN LATERAL ( SELECT hh.changed_at
           FROM public.vehicle_state_history hh
          WHERE hh.vehicle_id = v.id AND hh.to_state_id = v.current_state_id
          ORDER BY hh.changed_at DESC
         LIMIT 1) h ON true
     LEFT JOIN LATERAL ( SELECT ccv.declaration_id
           FROM public.customs_declaration_vehicles ccv
          WHERE ccv.vehicle_id = v.id AND ccv.removed_at IS NULL
         LIMIT 1) cv ON true
     LEFT JOIN public.customs_declarations cd ON cd.id = cv.declaration_id
     LEFT JOIN LATERAL ( SELECT count(*) AS pending_docs_count
           FROM public.vehicle_documents vd
          WHERE vd.vehicle_id = v.id AND vd.status = 'uploaded'::text AND vd.deleted_at IS NULL) pd ON true
     LEFT JOIN public.vehicle_states vs ON vs.id = v.current_state_id
     LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id;

ALTER VIEW public.logistics_vehicles OWNER TO postgres;

COMMENT ON VIEW public.logistics_vehicles IS 'Proyección de vehículos para la lista paginada y el tablero de /logistica: columnas del vehículo mas state_entered_at (última entrada al estado actual, con fallback a created_at), declaración activa y su canal de aforo, conteo de documentos por revisar, state_sort_order + state_is_active (sort_order e is_active de la fase actual) y shipment_reference (la referencia de embarque de vehicle_transport.booking_reference, recortada; NULL si está en blanco: la clave del grupo de /logistica/embarques). Desde 20261005210000 (H19) ya no tiene active_shipment_id: salía de shipment_vehicles, congelada, y no la leía nadie. Sin filtros: eso lo hace la query layer. security_invoker: respeta la RLS del usuario.';

REVOKE ALL ON TABLE public.logistics_vehicles FROM PUBLIC;
REVOKE ALL ON TABLE public.logistics_vehicles FROM anon;
GRANT ALL ON TABLE public.logistics_vehicles TO authenticated;
GRANT ALL ON TABLE public.logistics_vehicles TO service_role;

CREATE VIEW public.logistics_vehicles_scoped WITH (security_invoker = 'on') AS
 SELECT lv.id,
    lv.lot,
    lv.name,
    lv.vin,
    lv.year,
    lv.current_state_id,
    lv.current_lead_id,
    lv.created_by,
    lv.created_at,
    lv.deleted_at,
    lv.state_entered_at,
    lv.active_declaration_id,
    lv.active_declaration_aforo,
    lv.pending_docs_count,
    lv.state_sort_order,
    lv.state_is_active,
    lv.shipment_reference
   FROM public.logistics_vehicles lv
  WHERE lv.created_by = auth.uid()
     OR (lv.current_lead_id IN ( SELECT leads.id FROM public.leads))
     OR (EXISTS ( SELECT 1
           FROM public.vehicle_leads vl
          WHERE vl.vehicle_id = lv.id AND vl.is_active AND (vl.lead_id IN ( SELECT leads.id FROM public.leads))));

ALTER VIEW public.logistics_vehicles_scoped OWNER TO postgres;

COMMENT ON VIEW public.logistics_vehicles_scoped IS 'Subconjunto de logistics_vehicles accesible al asesor que consulta: los que él registró, los de sus leads, y los vinculados a sus leads. Reemplaza el `.or()` sin cota que armaba features/logistica/lib/vehicle-scope.ts y que daba 414 URI Too Long a partir de 218 uuids. NO decide el rol: admin/owner leen logistics_vehicles directo, y esa decisión vive en TypeScript contra el rol real. ⚠ Recorta solo mientras esta vista Y logistics_vehicles sean security_invoker. ⚠ NO leerla con service_role (BYPASSRLS y auth.uid() NULL: degenera en "todo vehículo con lead vivo"). ⚠ Sus 17 columnas tienen que ser siempre las mismas que logistics_vehicles (eran 18 entre 20261005190000, que agregó shipment_reference, y 20261005210000, que quitó active_shipment_id).';

REVOKE ALL ON TABLE public.logistics_vehicles_scoped FROM PUBLIC;
REVOKE ALL ON TABLE public.logistics_vehicles_scoped FROM anon;
GRANT ALL ON TABLE public.logistics_vehicles_scoped TO authenticated;
GRANT ALL ON TABLE public.logistics_vehicles_scoped TO service_role;

CREATE FUNCTION public.logistics_admin_operations_facts(
  p_scan_limit integer default 200
) RETURNS TABLE (
  vehicle_id                uuid,
  lot                       text,
  name                      text,
  current_state_id          uuid,
  created_at                timestamptz,
  state_entered_at          timestamptz,
  pending_docs_count        bigint,
  approved_document_type_ids uuid[],
  total_in_phase            bigint
)
LANGUAGE sql STABLE
AS $$
  with board as (
    -- `is_logistics_phase ∧ is_active ∧ ¬is_final`: las fases de tablero,
    -- espejo textual de isBoardPhaseState() (lib/board-phases.ts) y del mismo
    -- CTE `board` que ya usan logistics_chain_summary(), logistics_inbox_facts()
    -- y logistics_document_task_facts().
    select vs.id
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  total as (
    select count(*)::bigint as n
      from public.logistics_vehicles lv
     where lv.deleted_at is null
       and lv.current_state_id in (select id from board)
  ),
  -- El universo: hasta `p_scan_limit` vehículos en fase de tablero, los más
  -- recientemente actualizados primero, con desempate por id.
  scan as (
    select lv.id, lv.lot, lv.name, lv.current_state_id, lv.created_at,
           lv.state_entered_at, lv.pending_docs_count, v.updated_at
      from public.logistics_vehicles lv
      join public.vehicles v on v.id = lv.id
     where lv.deleted_at is null
       and lv.current_state_id in (select id from board)
     order by v.updated_at desc, lv.id
     limit greatest(p_scan_limit, 0)
  ),
  approved as (
    -- Tipos de documento con ALGÚN documento aprobado y no borrado — mismo
    -- predicado que lib/document-progress.ts. Acotado al universo ya resuelto
    -- por `scan`, no a una lista de ids que viaja desde TypeScript.
    select vd.vehicle_id, array_agg(distinct vd.document_type_id) as document_type_ids
      from public.vehicle_documents vd
      join scan s on s.id = vd.vehicle_id
     where vd.status = 'approved' and vd.deleted_at is null
     group by vd.vehicle_id
  )
  select
    s.id, s.lot, s.name, s.current_state_id, s.created_at,
    s.state_entered_at, s.pending_docs_count,
    coalesce(a.document_type_ids, '{}'),
    t.n
  from scan s
  left join approved a on a.vehicle_id = s.id
  cross join total t
  order by s.updated_at desc, s.id;
$$;

ALTER FUNCTION public.logistics_admin_operations_facts(integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_admin_operations_facts(integer) IS
'Universo escaneado por el panel de operaciones del admin (dashboard/queries/admin-operations.ts#getAdminOperations): hasta p_scan_limit vehiculos en fase de tablero, los mas recientemente actualizados primero, con estado actual, entrada a fase y documentos pendientes/aprobados ya resueltos. total_in_phase va en cada fila y es cuantos vehiculos hay en fase de tablero en TOTAL, no solo los escaneados: es lo que alimenta scanTruncated.

Desde 20261005210000 (H19) no trae embarque ni declaracion: las seis columnas shipment_* leian shipments, congelada, y las cuatro declaration_* no tenian lector. getAdminOperations nunca proyecto ninguna de las diez.

NO decide ninguna senal (blocked/stale) ni corre computeTransitionBlock: esa regla de negocio se queda en TypeScript, con un solo dueno.

REEMPLAZA UN ESCANEO QUE SOBREVIVIA POR POCO (20260908130000): getAdminOperations resolvia el universo en TypeScript y hacia CINCO `.in(vehicle_id, <200 uuids>)`, contra un techo de ~8 KiB de linea de request. Un `.rpc()` viaja por POST con los argumentos en el body, asi que la request es de tamano constante.

SECURITY INVOKER: corre sobre logistics_vehicles (security_invoker), la MISMA definicion que usan La cadena, la Bandeja del dia y Archivos por tareas; vehicles y vehicle_documents se leen directo y su RLS decide sola que ve el llamante.';

REVOKE ALL ON FUNCTION public.logistics_admin_operations_facts(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_admin_operations_facts(integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(integer) TO service_role;

COMMIT;
