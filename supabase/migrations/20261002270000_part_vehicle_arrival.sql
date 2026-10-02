-- =============================================================================
-- 20261002270000 — Repuestos B5: la llegada del vehículo
-- -----------------------------------------------------------------------------
-- B5 de docs/repuestos-y-flujos.md (§2.3, §7, §8, §12). Una fase del flujo de
-- VEHÍCULOS se marca como «llegada del vehículo para repuestos»; de ahí sale la
-- fecha que ve el proyecto de repuestos y el dato `project.vehicle_arrived` que
-- un requisito del flujo de repuestos puede pedir.
--
-- QUÉ ENTRA
--   1. vehicle_states.counts_as_parts_arrival + índice único parcial (a lo sumo
--      una fase marcada).
--   2. update_vehicle_state(): la clave nueva en el patch. UNA SOLA clave y sus
--      dos conjuntos de auditoría; el resto del cuerpo es el vigente (el de
--      20261002220000, ya con PT409), línea por línea. Está en producción.
--   3. part_projects_vehicle_status(uuid[]): la regla de la llegada, por proyecto.
--   4. project.vehicle_arrived en el catálogo de datos de repuestos
--      (_part_state_requirement_fields) y su rama en _part_item_field_is_set.
--   5. Una política ADITIVA de lectura de vehicle_transport para quien trabaja
--      repuestos.
--
-- LA REGLA (§8) — UNA SOLA, en part_projects_vehicle_status():
--   · Proyecto con vehículo vinculado y LEGIBLE (existe y no está en la
--     papelera): la fecha es la PRIMERA entrada de vehicle_state_history a ESA
--     fase exacta (to_state_id = la marcada), en el día de Bolivia. Nunca «esa
--     o una posterior por sort_order»: reordenar fases movería fechas pasadas.
--       - sin esa entrada pero el vehículo ya está en la fase o más adelante
--         (sort_order mayor) ............ status = 'passed' («pasó, sin fecha»)
--       - sin esa entrada y todavía no llegó ..... status = 'pending'
--       - ninguna fase marcada ................... status = 'unconfigured'
--   · Vehículo externo, purgado o ILEGIBLE (papelera): la fecha manual
--     part_projects.vehicle_arrived_on ('arrived') o nada ('pending').
--   · La estimada es vehicle_transport.eta, sólo de un vehículo legible.
--   El requisito project.vehicle_arrived se cumple con 'arrived' o 'passed'.
--
-- «MÁS ADELANTE» ES sort_order, y es lo único que puede ser. Una fase final que
-- no es una entrega (Subasta perdida, Cancelado) tiene sort_order mayor que la
-- marcada: un vehículo que terminó ahí sin pasar por la fase marcada se lee
-- «pasó, sin fecha». Es la regla del diseño; la fecha, en cambio, nunca sale del
-- orden.
--
-- DECISIÓN — LA FASE DESMARCADA TAMBIÉN SE AUDITA. Un índice único parcial no se
-- puede diferir, así que marcar una fase desmarca antes la que lo estaba, en la
-- misma transacción. Esa otra fase cambió (y su updated_at), así que recibe su
-- propia fila `state_updated` con el juego completo de claves en old_data y
-- new_data: sin ella el «Historial de cambios» diría que una fase dejó de contar
-- como llegada sin que nadie lo hiciera.
--
-- DECISIÓN — SIN EXENCIÓN EN LA PAPELERA, POR EL CUERPO Y NO POR LA RLS. La
-- regla corre en dos contextos: como quien mira (la hoja, SECURITY INVOKER) y
-- DENTRO de change_part_item_state (SECURITY DEFINER, que corre como postgres y
-- no pasa por la RLS). Para que los dos den lo mismo, el filtro de la papelera
-- está escrito en el cuerpo (`deleted_at IS NULL`) y no se delega en la RLS de
-- vehicles. Por eso part_projects_vehicle_status es INVOKER y no entra en
-- trash-readers.ts (esa red sólo mira las DEFINER).
--
-- LA POLÍTICA ADITIVA (§8). Leer vehicle_transport es de logistics.read.all o de
-- can_access_vehicle_logistics. Quien trabaja repuestos no tiene ninguna de las
-- dos y necesita la llegada estimada: la política nueva le deja leer la fila de
-- un vehículo SÓLO si tiene parts.project.read Y un proyecto vincula ese
-- vehículo. Es PERMISIVA y suma a las de hoy; la RESTRICTIVE de la papelera
-- ("vehículo fuera de la papelera") se sigue combinando con AND, así que un
-- vehículo escondido no se lee por esta puerta. No toca la escritura.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): la función nueva y el CREATE OR
-- REPLACE llevan su REVOKE ESTÁTICO a anon con firma completa. La función nueva
-- es INVOKER: sólo muestra lo que la RLS de quien llama deja ver, así que
-- authenticated la ejecuta; el evaluador (sin EXECUTE para authenticated) la
-- llama como postgres.
--
-- DATOS: ninguno. La columna nace en false para todas las fases (DEFAULT
-- constante, sin UPDATE); qué fase cuenta se marca desde /configuracion/flujos.
--
-- REVERSIÓN: DROP de la política y de part_projects_vehicle_status; el catálogo
-- y el evaluador vuelven a los cuerpos de 20261002210000 (sin la rama);
-- update_vehicle_state vuelve al cuerpo de 20261002220000; DROP del índice y de
-- la columna (los requisitos que pidan project.vehicle_arrived se borran antes).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La marca y su índice único parcial
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."vehicle_states"
    ADD COLUMN "counts_as_parts_arrival" boolean DEFAULT false NOT NULL;

-- A lo sumo una fase marcada: un índice sobre una constante, parcial. No se
-- puede diferir, y por eso update_vehicle_state desmarca antes de marcar.
CREATE UNIQUE INDEX "vehicle_states_parts_arrival_uq" ON "public"."vehicle_states" USING "btree" ((true)) WHERE ("counts_as_parts_arrival");

COMMENT ON COLUMN "public"."vehicle_states"."counts_as_parts_arrival" IS 'true = llegar a esta fase cuenta como «llegó el vehículo» para el módulo de repuestos (§8 de docs/repuestos-y-flujos.md). A lo sumo UNA fase (índice único parcial). La fecha de llegada de un proyecto es la primera entrada de vehicle_state_history a ESTA fase exacta, nunca «esta o una posterior»; la estimada, vehicle_transport.eta. Se marca con update_vehicle_state (que desmarca la anterior en la misma transacción) desde el inspector de /configuracion/flujos. Lo lee part_projects_vehicle_status().';

-- -----------------------------------------------------------------------------
-- 2. update_vehicle_state(): el patch gana counts_as_parts_arrival
-- -----------------------------------------------------------------------------
-- El cuerpo es el de 20261002220000 con INSERCIONES y nada más: ninguna línea
-- vigente se quitó ni se cambió (lo fija
-- configuracion/lib/vehicle-state-arrival.test.ts, que compara este archivo con
-- aquél línea por línea). Lo que se suma: la clave en la allowlist, su variable,
-- su lectura del patch, su término en la comparación de «sin cambios», su
-- columna en el UPDATE, la desmarca de la fase anterior (con su auditoría) y la
-- clave en los dos conjuntos de auditoría.

CREATE OR REPLACE FUNCTION "public"."update_vehicle_state"(
  "p_id" "uuid",
  "p_patch" "jsonb",
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL::timestamp with time zone
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_unknown            text[];
  v_name               text;
  v_description        text;
  v_color              text;
  v_icon               text;
  v_is_initial         boolean;
  v_is_final           boolean;
  v_allowed_roles      public.user_role[];
  v_sort_order         integer;
  v_is_active          boolean;
  v_is_logistics_phase boolean;
  v_stale_after_days   integer;
  v_is_public_listing  boolean;
  v_is_client_visible  boolean;
  v_client_label       text;
  v_client_description text;
  v_counts_as_parts_arrival boolean;
  v_prev               record;
  v_prev_set           jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los estados de vehículo.'
      using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Los cambios de la fase deben ser un objeto.'
      using errcode = '22023';
  end if;

  select array_agg(k order by k) into v_unknown
    from jsonb_object_keys(p_patch) as k
   where k <> all(array[
     'counts_as_parts_arrival',
     'name', 'description', 'color', 'icon', 'is_initial', 'is_final',
     'allowed_roles', 'sort_order', 'is_active', 'is_logistics_phase',
     'stale_after_days', 'is_public_listing', 'is_client_visible',
     'client_label', 'client_description'
   ]::text[]);

  if v_unknown is not null then
    raise exception 'Campos no editables en la fase: %.', array_to_string(v_unknown, ', ')
      using errcode = '22023';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie puede cambiar la fila
  -- entre comparar updated_at y escribir el patch.
  select * into v_old
    from public.vehicle_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = 'PT409';
  end if;

  v_name := case when p_patch ? 'name'
    then nullif(btrim(coalesce(p_patch ->> 'name', '')), '')
    else v_old.name end;
  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  v_description := case when p_patch ? 'description'
    then nullif(btrim(coalesce(p_patch ->> 'description', '')), '')
    else v_old.description end;
  v_color := case when p_patch ? 'color'
    then nullif(btrim(coalesce(p_patch ->> 'color', '')), '')
    else v_old.color end;
  if v_color is null then
    raise exception 'El color de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;
  v_icon := case when p_patch ? 'icon'
    then nullif(btrim(coalesce(p_patch ->> 'icon', '')), '')
    else v_old.icon end;

  v_is_initial := case when p_patch ? 'is_initial'
    then (p_patch ->> 'is_initial')::boolean else v_old.is_initial end;
  v_is_final := case when p_patch ? 'is_final'
    then (p_patch ->> 'is_final')::boolean else v_old.is_final end;

  if p_patch ? 'allowed_roles' then
    if jsonb_typeof(p_patch -> 'allowed_roles') <> 'array' then
      raise exception 'allowed_roles debe ser una lista de roles.'
        using errcode = '22023';
    end if;
    select coalesce(array_agg(x.value::public.user_role order by x.ord), array[]::public.user_role[])
      into v_allowed_roles
      from jsonb_array_elements_text(p_patch -> 'allowed_roles')
           with ordinality as x(value, ord);
  else
    v_allowed_roles := v_old.allowed_roles;
  end if;

  v_sort_order := case when p_patch ? 'sort_order'
    then (p_patch ->> 'sort_order')::integer else v_old.sort_order end;
  v_is_active := case when p_patch ? 'is_active'
    then (p_patch ->> 'is_active')::boolean else v_old.is_active end;
  v_is_logistics_phase := case when p_patch ? 'is_logistics_phase'
    then (p_patch ->> 'is_logistics_phase')::boolean
    else v_old.is_logistics_phase end;
  v_stale_after_days := case when p_patch ? 'stale_after_days'
    then (p_patch ->> 'stale_after_days')::integer
    else v_old.stale_after_days end;
  v_is_public_listing := case when p_patch ? 'is_public_listing'
    then (p_patch ->> 'is_public_listing')::boolean
    else v_old.is_public_listing end;
  v_is_client_visible := case when p_patch ? 'is_client_visible'
    then (p_patch ->> 'is_client_visible')::boolean
    else v_old.is_client_visible end;
  v_client_label := case when p_patch ? 'client_label'
    then nullif(btrim(coalesce(p_patch ->> 'client_label', '')), '')
    else v_old.client_label end;
  v_client_description := case when p_patch ? 'client_description'
    then nullif(btrim(coalesce(p_patch ->> 'client_description', '')), '')
    else v_old.client_description end;
  v_counts_as_parts_arrival := case when p_patch ? 'counts_as_parts_arrival'
    then (p_patch ->> 'counts_as_parts_arrival')::boolean
    else v_old.counts_as_parts_arrival end;

  if v_name = v_old.name
     and v_counts_as_parts_arrival = v_old.counts_as_parts_arrival
     and v_description is not distinct from v_old.description
     and v_color = v_old.color
     and v_icon is not distinct from v_old.icon
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_allowed_roles = v_old.allowed_roles
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active
     and v_is_logistics_phase = v_old.is_logistics_phase
     and v_stale_after_days is not distinct from v_old.stale_after_days
     and v_is_public_listing = v_old.is_public_listing
     and v_is_client_visible = v_old.is_client_visible
     and v_client_label is not distinct from v_old.client_label
     and v_client_description is not distinct from v_old.client_description then
    return;
  end if;

  -- B5: a lo sumo una fase cuenta como llegada, y el índice único parcial no se
  -- puede diferir: la que lo estaba se desmarca ANTES de marcar ésta, en la misma
  -- transacción, y se audita (su updated_at también cambia).
  if v_counts_as_parts_arrival and not v_old.counts_as_parts_arrival then
    for v_prev in
      update public.vehicle_states
         set counts_as_parts_arrival = false,
             updated_by              = auth.uid()
       where counts_as_parts_arrival and id <> p_id
      returning *
    loop
      v_prev_set := jsonb_build_object(
        'name', v_prev.name, 'description', v_prev.description,
        'color', v_prev.color, 'icon', v_prev.icon,
        'is_initial', v_prev.is_initial, 'is_final', v_prev.is_final,
        'allowed_roles', v_prev.allowed_roles, 'sort_order', v_prev.sort_order,
        'is_active', v_prev.is_active,
        'is_logistics_phase', v_prev.is_logistics_phase,
        'stale_after_days', v_prev.stale_after_days,
        'is_public_listing', v_prev.is_public_listing,
        'is_client_visible', v_prev.is_client_visible,
        'client_label', v_prev.client_label,
        'client_description', v_prev.client_description,
        'counts_as_parts_arrival', v_prev.counts_as_parts_arrival);
      insert into public.audit_logs
        (action, actor_id, target_table, target_id, old_data, new_data)
      values
        ('state_updated', auth.uid(), 'vehicle_states', v_prev.id,
         v_prev_set || jsonb_build_object('counts_as_parts_arrival', true),
         v_prev_set);
    end loop;
  end if;

  update public.vehicle_states
     set name               = v_name,
         counts_as_parts_arrival = v_counts_as_parts_arrival,
         description        = v_description,
         color              = v_color,
         icon               = v_icon,
         is_initial         = v_is_initial,
         is_final           = v_is_final,
         allowed_roles      = v_allowed_roles,
         sort_order         = v_sort_order,
         is_active          = v_is_active,
         is_logistics_phase = v_is_logistics_phase,
         stale_after_days   = v_stale_after_days,
         is_public_listing  = v_is_public_listing,
         is_client_visible  = v_is_client_visible,
         client_label       = v_client_label,
         client_description = v_client_description,
         updated_by         = auth.uid()
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'vehicle_states', p_id,
     jsonb_build_object(
       'counts_as_parts_arrival', v_old.counts_as_parts_arrival,
       'name', v_old.name, 'description', v_old.description,
       'color', v_old.color, 'icon', v_old.icon,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'allowed_roles', v_old.allowed_roles, 'sort_order', v_old.sort_order,
       'is_active', v_old.is_active,
       'is_logistics_phase', v_old.is_logistics_phase,
       'stale_after_days', v_old.stale_after_days,
       'is_public_listing', v_old.is_public_listing,
       'is_client_visible', v_old.is_client_visible,
       'client_label', v_old.client_label,
       'client_description', v_old.client_description),
     jsonb_build_object(
       'counts_as_parts_arrival', v_counts_as_parts_arrival,
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'allowed_roles', v_allowed_roles, 'sort_order', v_sort_order,
       'is_active', v_is_active,
       'is_logistics_phase', v_is_logistics_phase,
       'stale_after_days', v_stale_after_days,
       'is_public_listing', v_is_public_listing,
       'is_client_visible', v_is_client_visible,
       'client_label', v_client_label,
       'client_description', v_client_description));
end;
$$;

REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";

COMMENT ON FUNCTION "public"."update_vehicle_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted todos los campos de negocio de vehicle_states (incluida counts_as_parts_arrival, B5: la fase que cuenta como llegada del vehículo para repuestos; marcarla desmarca la anterior en la misma transacción y la audita); ausencia = no tocar y null explícito limpia los campos anulables. Audita state_updated con juegos completos e iguales de old_data/new_data. Bloquea la fila antes del chequeo optimista de updated_at (PT409). Gate: logistics.state_config.write.';

-- -----------------------------------------------------------------------------
-- 3. part_projects_vehicle_status(): la regla de la llegada, por proyecto
-- -----------------------------------------------------------------------------
-- Una fila por proyecto que quien llama pueda leer (la RLS de part_projects
-- manda). status:
--   arrived       hay fecha: la primera entrada del historial a la fase marcada
--                 (basis = 'history'), o la fecha manual de un vehículo externo
--                 o ilegible (basis = 'manual').
--   passed        el vehículo está en la fase marcada o más adelante sin
--                 haberla pisado nunca: llegó, pero no hay fecha registrada.
--   pending       todavía no llegó (o, con basis = 'manual', no se cargó fecha).
--   unconfigured  vehículo legible pero ninguna fase está marcada.
-- La fecha es el día de Bolivia. eta sale de vehicle_transport y sólo de un
-- vehículo legible.
--
-- Acotada por quien llama a los ids de su página (CLAUDE.md, «Acotar una query
-- de seguimiento…»): no hay versión sin cota.

CREATE OR REPLACE FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "status" "text",
  "basis" "text",
  "arrived_on" "date",
  "eta" "date",
  "phase_name" "text"
)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  WITH mark AS (
    SELECT s.id, s.name, s.sort_order
      FROM public.vehicle_states s
     WHERE s.counts_as_parts_arrival
  ),
  base AS (
    SELECT p.id AS project_id,
           p.vehicle_arrived_on,
           v.id AS vehicle_id,
           v.current_state_id
      FROM public.part_projects p
      LEFT JOIN public.vehicles v
             ON v.id = p.vehicle_id AND v.deleted_at IS NULL
     WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
  )
  SELECT b.project_id,
         CASE
           WHEN b.vehicle_id IS NULL THEN
             CASE WHEN b.vehicle_arrived_on IS NOT NULL THEN 'arrived' ELSE 'pending' END
           WHEN m.id IS NULL THEN 'unconfigured'
           WHEN h.first_at IS NOT NULL THEN 'arrived'
           WHEN b.current_state_id = m.id OR cs.sort_order > m.sort_order THEN 'passed'
           ELSE 'pending'
         END,
         CASE WHEN b.vehicle_id IS NULL THEN 'manual' ELSE 'history' END,
         CASE
           WHEN b.vehicle_id IS NULL THEN b.vehicle_arrived_on
           ELSE (h.first_at AT TIME ZONE 'America/La_Paz')::date
         END,
         t.eta,
         m.name
    FROM base b
    LEFT JOIN mark m ON true
    LEFT JOIN public.vehicle_states cs ON cs.id = b.current_state_id
    LEFT JOIN LATERAL (
      SELECT min(hh.changed_at) AS first_at
        FROM public.vehicle_state_history hh
       WHERE hh.vehicle_id = b.vehicle_id AND hh.to_state_id = m.id
    ) h ON true
    LEFT JOIN public.vehicle_transport t ON t.vehicle_id = b.vehicle_id
$$;

ALTER FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) IS 'La llegada del vehículo de cada proyecto de repuestos (§8 de docs/repuestos-y-flujos.md), acotada a los ids que se le pasan. status: arrived (hay fecha), passed (el vehículo ya está en la fase marcada o más adelante sin haberla pisado: llegó sin fecha registrada), pending, unconfigured (ninguna fase marcada). Vehículo vinculado y legible (no en la papelera): la fecha es la PRIMERA entrada de vehicle_state_history a la fase con counts_as_parts_arrival, en el día de Bolivia, nunca «esa o una posterior». Externo, purgado o ilegible: la fecha manual part_projects.vehicle_arrived_on. eta = vehicle_transport.eta de un vehículo legible. SECURITY INVOKER: sólo devuelve lo que la RLS de quien llama deja ver; el filtro de la papelera está escrito en el cuerpo para que dé lo mismo cuando la llama el evaluador de change_part_item_state (que corre como postgres).';

REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. project.vehicle_arrived: el catálogo y su rama del evaluador
-- -----------------------------------------------------------------------------
-- Los cuerpos son los de 20261002210000 con UNA línea más cada uno. El catálogo
-- sigue el orden de §2.3 (las item.* primero, después las project.*); el espejo
-- TS (PART_FLOW_FIELDS) lo compara por pares.

CREATE OR REPLACE FUNCTION "public"."_part_state_requirement_fields"()
RETURNS TABLE ("field_key" "text", "label" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  VALUES
    ('item.supplier',             'Proveedor'),
    ('item.courier',              'Transportista'),
    ('item.carrier',              'Naviera'),
    ('item.workshop',             'Taller'),
    ('item.us_warehouse',         'Bodega EEUU'),
    ('item.tracking_number',      'Tracking'),
    ('item.container_number',     'Contenedor'),
    ('item.transport_mode',       'Vía'),
    ('item.origin_port',          'Puerto de origen'),
    ('item.destination_port',     'Puerto de destino'),
    ('item.departed_at',          'Fecha de salida'),
    ('item.eta',                  'Llegada estimada'),
    ('item.workshop_arrived_at',  'Llegada a taller'),
    ('item.price',                'Precio al cliente'),
    ('project.vehicle_arrived',   'Llegó el vehículo')
$$;

ALTER FUNCTION "public"."_part_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo de repuestos, con su etiqueta: las 14 claves item.* de §2.3 (docs/repuestos-y-flujos.md) y, desde B5, project.vehicle_arrived (derivada de la llegada del vehículo, §8). Misma forma que _vehicle_state_requirement_fields() y espejo TS en PART_FLOW_FIELDS (configuracion/lib/flow-fields.ts). Cada clave tiene su rama en _part_item_field_is_set(). project.client_paid entra con B7. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_state_requirement_fields"() TO "service_role";

CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'item.supplier'            THEN i.supplier_company_id IS NOT NULL
      WHEN 'item.courier'             THEN i.courier_company_id IS NOT NULL
      WHEN 'item.carrier'             THEN i.carrier_company_id IS NOT NULL
      WHEN 'item.workshop'            THEN i.workshop_company_id IS NOT NULL
      WHEN 'item.us_warehouse'        THEN i.us_warehouse_company_id IS NOT NULL
      WHEN 'item.tracking_number'     THEN NULLIF(BTRIM(i.tracking_number), '') IS NOT NULL
      WHEN 'item.container_number'    THEN NULLIF(BTRIM(i.container_number), '') IS NOT NULL
      WHEN 'item.transport_mode'      THEN i.transport_mode_id IS NOT NULL
      WHEN 'item.origin_port'         THEN i.origin_port_id IS NOT NULL
      WHEN 'item.destination_port'    THEN i.destination_port_id IS NOT NULL
      WHEN 'item.departed_at'         THEN i.departed_at IS NOT NULL
      WHEN 'item.eta'                 THEN i.eta IS NOT NULL
      WHEN 'item.workshop_arrived_at' THEN i.workshop_arrived_at IS NOT NULL
      WHEN 'item.price'               THEN i.price IS NOT NULL
      WHEN 'project.vehicle_arrived'  THEN EXISTS (
        SELECT 1
          FROM public.part_projects_vehicle_status(ARRAY[i.project_id]) s
         WHERE s.status IN ('arrived', 'passed'))
      ELSE false
    END
    FROM public.part_items i
    WHERE i.id = p_item_id
  ), false)
$$;

ALTER FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de un repuesto (part_items) está cargado — no nulo y, si es texto, no en blanco — para un requisito kind = field del flujo de repuestos. Catálogo de claves en _part_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. project.vehicle_arrived (B5) es la regla de la llegada de part_projects_vehicle_status(): se cumple con status arrived o passed (§8). SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_part_item_state y change_part_items_state (DEFINER), así que no es un oráculo de datos de ítems ajenos. docs/repuestos-y-flujos.md §2.2, §2.3, §8.';

REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") TO "service_role";

COMMENT ON FUNCTION "public"."add_part_state_requirement"("p_state_id" "uuid", "p_kind" "text", "p_document_type_id" "uuid", "p_field_key" "text", "p_is_blocking" boolean, "p_notes" "text", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) IS 'Agrega un part_state_requirements de documento (contra part_document_types) o de dato (contra _part_state_requirement_fields(): las claves item.* desde B3b y project.vehicle_arrived desde B5; una clave fuera del catálogo da 23514) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. Gemela de add_state_requirement. Gate: flows.parts.write.';

-- -----------------------------------------------------------------------------
-- 5. La política aditiva de lectura de vehicle_transport (§8)
-- -----------------------------------------------------------------------------

CREATE POLICY "vehicle_transport: leer desde repuestos" ON "public"."vehicle_transport" FOR SELECT TO "authenticated"
  USING (
    ( SELECT "public"."has_permission"('parts.project.read'::"text") )
    AND (EXISTS ( SELECT 1 FROM "public"."part_projects" "p" WHERE ("p"."vehicle_id" = "vehicle_transport"."vehicle_id")))
  );

COMMENT ON POLICY "vehicle_transport: leer desde repuestos" ON "public"."vehicle_transport" IS 'ADITIVA (B5, §8 de docs/repuestos-y-flujos.md): quien tiene parts.project.read lee la fila de transporte de un vehículo SÓLO si un proyecto de repuestos lo vincula (la llegada estimada de la tarjeta del proyecto). Suma a "vehicle_transport: leer"; la RESTRICTIVE de la papelera se sigue combinando con AND. No toca la escritura.';

COMMIT;
