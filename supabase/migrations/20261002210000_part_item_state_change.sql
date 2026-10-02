-- =============================================================================
-- 20261002210000 — Repuestos B3b: el cambio de fase de un ítem
-- -----------------------------------------------------------------------------
-- B3 de docs/repuestos-y-flujos.md (§2.2, §2.3, §4.3, §6.8, §12), la parte de
-- CAMBIO DE FASE. B3a (20261002190000) dejó las cuatro tablas y los candados:
-- part_items.current_state_id no se puede escribir directo y el historial no
-- tiene puerta de escritura. Acá nace esa única puerta.
--
-- QUÉ ENTRA
--   1. El catálogo de campos evaluables de repuestos deja de estar vacío: las
--      14 claves `item.*` de §2.3 (_part_state_requirement_fields, reemplazada).
--   2. _part_item_field_is_set(): el evaluador de cada una.
--   3. change_part_item_state(): mueve UN ítem. Misma secuencia que
--      change_vehicle_state (§2.2), con la clave, el candado de fila y el chequeo
--      optimista de §6.8.
--   4. change_part_items_state(): por lote; evalúa cada ítem por separado y
--      devuelve ok o el motivo POR ÍTEM.
--   5. parts.item.advance pasa a enforced_at real.
--
-- LA SECUENCIA (§2.2) Y SUS CÓDIGOS
--     autenticado y no bloqueado ........................ (los de siempre)
--     parts.item.advance ................................ 42501
--     el ítem existe (FOR UPDATE) ....................... P0001  'Repuesto no encontrado'
--     p_expected_state_id vs. la fase actual ............ 40001
--     la fase destino existe ............................ P0001  'Estado destino no encontrado'
--     la fase destino está activa ....................... P0001  'El estado "X" está inactivo…'
--     existe la transición actual → destino ............. P0001  'Transición no permitida…'
--     roles de la fase destino .......................... 42501
--     requisitos bloqueantes del destino ................ P0001  'Faltan documentos/datos…'
--     UPDATE + historial + auditoría .................... (una transacción)
--   Las tres filas de P0001 (destino inexistente, inactivo y transición) y los
--   tres mensajes de requisitos son LOS DE change_vehicle_state, con las mismas
--   palabras y en el mismo orden: un test de paridad
--   (repuestos/lib/part-item-state-parity.sql-parity.test.ts) corre los dos
--   flujos con los mismos casos y compara código y mensaje.
--
-- DECISIÓN — LOS ROLES DE LA FASE SON 42501, NO P0001. change_vehicle_state da
-- P0001 'Tu rol no tiene permiso para esta transición' (un `raise exception`
-- sin código). Acá es una falta de PERMISO, como la de parts.item.advance, y el
-- resto de las RPC de repuestos (B2a, B3a) devuelven 42501 para eso: quien
-- consume el error distingue «no tenés permiso» de «no cumple una regla del
-- flujo» por el código, no leyendo el mensaje. El mensaje nombra la fase.
--
-- DECISIÓN — SIN EXENCIÓN POR DUEÑO/ADMIN (§4.3). change_vehicle_state exime a
-- owner y admin por get_my_role(). Repuestos se hace cumplir por clave: si la
-- fase destino tiene filas en part_state_allowed_roles, hace falta ser de uno de
-- esos roles AUNQUE se sea dueño. Los roles que se miran son los REALES de
-- auth.uid() (user_roles, que incluye el de sistema): la perspectiva simulada de
-- la UI no llega a la base. Sin filas = cualquiera con parts.item.advance.
--
-- DECISIÓN — EL CANDADO ES FOR UPDATE, ANTES DE MIRAR NADA (§2.2, §13). Dos
-- movimientos simultáneos del mismo ítem se serializan en la fila: el segundo
-- espera, relee el ítem YA movido y, si traía p_expected_state_id, da 40001 en
-- vez de escribir un segundo historial. Sin p_expected_state_id (NULL) no hay
-- chequeo optimista: el candado igual serializa, y el segundo movimiento se
-- evalúa contra la fase nueva (casi siempre «Transición no permitida»). La
-- redacción del 40001 dice «cambió en otra pestaña» a propósito: la pantalla
-- levanta el botón «Recargar» con /cambió en otra pestaña/i, como en B2a.
--
-- DECISIÓN — EL LOTE: UN p_expected_state_ids PARALELO, NO UNO SOLO. Los ítems
-- de un lote pueden estar en fases distintas, así que un único «fase esperada»
-- no tiene sentido; el chequeo optimista es por ítem. p_expected_state_ids,
-- si se pasa, tiene un elemento por ítem y en el mismo orden (un elemento NULL
-- = sin chequeo para ese ítem); con otra longitud, 22023 para todo el lote.
--   · Los fallos de LLAMADA (sin sesión, bloqueado, sin parts.item.advance, lista
--     de esperadas de otra longitud) son una excepción: no se evaluó nada.
--   · Los fallos de ÍTEM no frenan a los demás: cada ítem corre en su propio
--     sub-bloque (savepoint), así que es atómico por sí mismo —si falla, no deja
--     ni UPDATE, ni historial, ni auditoría—, y el lote devuelve una fila por
--     ítem, EN EL ORDEN DE ENTRADA: (item_id, ok, error_code, reason). error_code
--     es el SQLSTATE; reason, el mensaje que daría change_part_item_state solo.
--     Un destino inexistente o inactivo se informa en cada ítem (es el mismo
--     mensaje N veces, pero así el lote no tiene dos formas de fallar).
--   · Los ítems se bloquean ANTES, todos, en orden de id: dos lotes con ítems en
--     común y distinto orden de entrada no se pueden trabar entre sí (40P01).
--   · Un id repetido se evalúa dos veces, por separado: la segunda ve la fase
--     nueva. Una lista vacía devuelve cero filas.
--
-- DECISIÓN — HOY UN REQUISITO DE DOCUMENTO NO SE CUMPLE NUNCA. part_item_documents
-- nace en B6, así que no hay dónde contar archivos. Un requisito bloqueante de
-- documento falta SIEMPRE y el mensaje lo dice con la cuenta: `Faltan documentos
-- obligatorios para "X": Factura (0 de 1)`. Es una diferencia deliberada con
-- vehículos, que sólo agrega «(n de m)» cuando m > 1: acá el «0 de m» es el
-- único modo de decir que no hay dónde subirlo todavía. B6 REEMPLAZA esa rama
-- (la CTE de documentos de abajo) por la cuenta real de aprobados, vivos y de
-- formato admitido, igual que A5b en change_vehicle_state.
--
-- DECISIÓN — project.vehicle_arrived ESPERA A B5, y project.client_paid a B7.
-- No entran al catálogo. Para un proyecto vinculado, §8 define la fecha desde el
-- historial de logística, que es B5; entrar ahora con sólo la rama del vehículo
-- externo (part_projects.vehicle_arrived_on) dejaría una clave que NUNCA se
-- cumple para los vinculados, justo la que el dueño ofrecería en la pantalla, y
-- B5 tendría que cambiarle el significado a filas ya cargadas. Además leería
-- vehículos y habría que clasificar el evaluador en trash-readers dos veces.
-- Hoy ningún cuerpo de este archivo lee la papelera ni el inventario de
-- vehículos: el evaluador sólo mira part_items.
--
-- LO QUE NO SE HACE. No hay notificación al equipo (§13: fuera de alcance) ni
-- bandeja: change_vehicle_state notifica, repuestos no.
--
-- LAS FUNCIONES NUEVAS (CLAUDE.md, «anon siempre cerrado»): cada una lleva su
-- REVOKE ESTÁTICO a anon con firma completa. El evaluador y el catálogo,
-- además, sin EXECUTE para authenticated: sólo los llaman las RPC, que son
-- SECURITY DEFINER.
--
-- Ningún cuerpo de este archivo nombra una raíz de la papelera, y el texto de
-- contexto va en esta cabecera, que no es parte de ningún cuerpo (la Red 2 de
-- test/sql-parity/trash-readers.ts trataría cualquier mención como lectora).
--
-- REVERSIÓN: DROP de las tres funciones nuevas; _part_state_requirement_fields
-- vuelve a su cuerpo vacío de 20261002140000; el enforced_at de parts.item.advance
-- vuelve al de 20261002190000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. El catálogo de campos: las claves item.* de §2.3
-- -----------------------------------------------------------------------------
-- Misma forma que _vehicle_state_requirement_fields(): (field_key, label) en un
-- VALUES. Cada clave tiene su rama en _part_item_field_is_set(); el test de
-- paridad (configuracion/lib/part-flow-config.sql-parity.test.ts) compara esta
-- lista, por pares, con PART_FLOW_FIELDS de configuracion/lib/flow-fields.ts, y
-- exige que cada clave tenga su rama del evaluador.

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
    ('item.price',                'Precio al cliente')
$$;

ALTER FUNCTION "public"."_part_state_requirement_fields"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_state_requirement_fields"() IS 'Catálogo de field_key válidos para un requisito kind = field del flujo de repuestos, con su etiqueta: las 14 claves item.* de §2.3 (docs/repuestos-y-flujos.md). Misma forma que _vehicle_state_requirement_fields() y espejo TS en PART_FLOW_FIELDS (configuracion/lib/flow-fields.ts). Cada clave tiene su rama en _part_item_field_is_set(). Nació vacío en B2a y se llenó en B3b junto con el evaluador. project.vehicle_arrived entra con B5 y project.client_paid con B7. Fijo por código: agregar una clave es una migración, no una fila. Interna: sólo la llaman el trigger de forma y las RPC, todas SECURITY DEFINER.';

REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_state_requirement_fields"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_state_requirement_fields"() TO "service_role";

-- Los textos de B2a que decían «hoy vacío». Sólo metadatos: ningún cuerpo cambia.
COMMENT ON FUNCTION "public"."add_part_state_requirement"("p_state_id" "uuid", "p_kind" "text", "p_document_type_id" "uuid", "p_field_key" "text", "p_is_blocking" boolean, "p_notes" "text", "p_min_files" integer, "p_max_files" integer, "p_allowed_mime_types" "text"[]) IS 'Agrega un part_state_requirements de documento (contra part_document_types) o de dato (contra _part_state_requirement_fields(): las claves item.* desde B3b; una clave fuera del catálogo da 23514) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. Gemela de add_state_requirement. Gate: flows.parts.write.';

COMMENT ON COLUMN "public"."part_state_requirements"."kind" IS 'document: document_type_id manda. field: field_key manda (catálogo: _part_state_requirement_fields(), las claves item.* desde B3b).';

-- -----------------------------------------------------------------------------
-- 2. _part_item_field_is_set(): el evaluador de cada clave
-- -----------------------------------------------------------------------------
-- Verdadero si la fuente no es nula y, si es texto, no está en blanco. Una FK
-- cuya fila apuntada se borró (ON DELETE SET NULL: empresas y puertos) deja el
-- dato sin cargar sola. Una clave que no existe da false.
--
-- SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman las dos RPC,
-- que son DEFINER (corren como su dueño, que no tiene RLS de por medio) — mismo
-- cierre que _vehicle_field_is_set (20261001170000), llevado un paso más allá:
-- ahí authenticated necesitaba EXECUTE porque la llamaban dos lectores INVOKER,
-- acá no hay ninguno, así que la superficie es cero y no hace falta el chequeo de
-- alcance que, de otro modo, tendría que reimplementar la RLS de part_items.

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
      ELSE false
    END
    FROM public.part_items i
    WHERE i.id = p_item_id
  ), false)
$$;

ALTER FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de un repuesto (part_items) está cargado — no nulo y, si es texto, no en blanco — para un requisito kind = field del flujo de repuestos. Catálogo de claves en _part_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_part_item_state y change_part_items_state (DEFINER), así que no es un oráculo de datos de ítems ajenos. docs/repuestos-y-flujos.md §2.2, §2.3.';

REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. change_part_item_state(): mueve UN ítem
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(
  "p_item_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item           public.part_items;
  v_dest           public.part_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_docs   text;
  v_missing_fields text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos del mismo ítem
  -- se serializan acá, y el segundo relee el ítem ya movido.
  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'Repuesto no encontrado';
  end if;

  -- 40001 = serialization_failure: otro movimiento (u otra pestaña) ganó. La
  -- redacción importa: la pantalla levanta «Recargar» con /cambió en otra pestaña/i.
  if p_expected_state_id is not null
     and v_item.current_state_id is distinct from p_expected_state_id then
    raise exception
      'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = '40001';
  end if;

  select * into v_dest from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.part_state_transitions t
     where t.from_state_id = v_item.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§4.3). Sin filas = cualquiera con la clave; con
  -- filas = además uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.part_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.part_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover repuestos hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DOCUMENTOS — part_item_documents nace en B6, así que todavía no hay dónde
  -- contar archivos: un requisito bloqueante de documento FALTA SIEMPRE, con la
  -- cuenta a la vista («0 de m»). B6 reemplaza ESTA consulta por la cuenta real
  -- de archivos aprobados, vivos y de formato admitido (como change_vehicle_state).
  select string_agg(dt.name || format(' (0 de %s)', req.min_files), ', ' order by dt.name)
    into v_missing_docs
    from public.part_state_requirements req
    join public.part_document_types dt on dt.id = req.document_type_id
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'document';

  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no
  -- bloquea (no hay etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._part_item_field_is_set(p_item_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  select name into v_from_name from public.part_states where id = v_item.current_state_id;

  update public.part_items
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_state_changed', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('state_id', v_item.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'project_id', v_item.project_id)
  );
end;
$$;

ALTER FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UN repuesto a otra fase del flujo de repuestos. Secuencia de §2.2 con los códigos de change_vehicle_state (destino inexistente, inactivo, transición inexistente y requisitos: los mismos mensajes, P0001): sesión y bloqueo; parts.item.advance (42501); el ítem FOR UPDATE; p_expected_state_id distinto de la fase actual (40001, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino (documentos: hoy nunca se cumplen, B6 los reemplaza; datos: _part_item_field_is_set). Después, en la misma transacción: UPDATE de current_state_id, part_item_state_history con la nota y auditoría part_item_state_changed. Sin notificación (§13). Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: parts.item.advance. docs/repuestos-y-flujos.md §2.2, §4.3, §6.8.';

REVOKE ALL ON FUNCTION "public"."change_part_item_state"("uuid", "uuid", "text", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_item_state"("uuid", "uuid", "text", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("uuid", "uuid", "text", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("uuid", "uuid", "text", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. change_part_items_state(): por lote, un resultado POR ÍTEM
-- -----------------------------------------------------------------------------
-- Llama a change_part_item_state() por cada ítem: una sola implementación de la
-- secuencia, así que el lote y el ítem solo no pueden divergir. Cada llamada va
-- en su propio sub-bloque (savepoint): lo que falla se deshace entero y no frena
-- a los demás.

CREATE OR REPLACE FUNCTION "public"."change_part_items_state"(
  "p_item_ids" "uuid"[],
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_ids" "uuid"[] DEFAULT NULL::"uuid"[]
) RETURNS TABLE ("item_id" "uuid", "ok" boolean, "error_code" "text", "reason" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count integer := coalesce(cardinality(p_item_ids), 0);
  v_i     integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  if v_count = 0 then
    return;
  end if;

  if p_expected_state_ids is not null
     and cardinality(p_expected_state_ids) is distinct from v_count then
    raise exception 'La lista de fases esperadas tiene que tener un elemento por cada repuesto, en el mismo orden (o ir vacía).'
      using errcode = '22023';
  end if;

  -- Todos los candados de fila de una vez y en orden de id: dos lotes con ítems
  -- en común y distinto orden de entrada no se pueden trabar entre sí.
  perform 1
     from public.part_items i
    where i.id = any (p_item_ids)
    order by i.id
      for update;

  for v_i in 1 .. v_count loop
    item_id := p_item_ids[v_i];
    begin
      perform public.change_part_item_state(
        p_item_ids[v_i],
        p_to_state_id,
        p_note,
        case when p_expected_state_ids is null then null else p_expected_state_ids[v_i] end);
      ok := true;
      error_code := null;
      reason := null;
    exception when others then
      ok := false;
      error_code := sqlstate;
      reason := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

ALTER FUNCTION "public"."change_part_items_state"("p_item_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_part_items_state"("p_item_ids" "uuid"[], "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_ids" "uuid"[]) IS 'Mueve varios repuestos a una misma fase, evaluando CADA ítem por separado con change_part_item_state (la misma secuencia y los mismos mensajes) y devolviendo una fila por ítem, en el orden de entrada: (item_id, ok, error_code, reason), con error_code = SQLSTATE y reason = el mensaje. Los que fallan no frenan a los demás: cada ítem corre en su propio sub-bloque, así que es atómico por sí mismo (si falla no deja UPDATE, historial ni auditoría). p_expected_state_ids, si se pasa, es PARALELO a p_item_ids (la fase esperada de cada ítem; un elemento NULL = sin chequeo); otra longitud da 22023. Bloquea todos los ítems antes, en orden de id (sin interbloqueo entre lotes). Los fallos de llamada (sesión, bloqueo, parts.item.advance 42501, longitud 22023) son una excepción; una lista vacía devuelve cero filas. Gate: parts.item.advance. docs/repuestos-y-flujos.md §6.8.';

REVOKE ALL ON FUNCTION "public"."change_part_items_state"("uuid"[], "uuid", "text", "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_items_state"("uuid"[], "uuid", "text", "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."change_part_items_state"("uuid"[], "uuid", "text", "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_part_items_state"("uuid"[], "uuid", "text", "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. parts.item.advance: enforced_at real
-- -----------------------------------------------------------------------------
-- B3a la dejó con «pendiente: … llega con B3b». Ahora su punto de enforcement
-- existe. Metadatos del catálogo (precedente: 20260912110000), idempotente: fija
-- una constante. La descripción suma la regla que más sorprende: dueño y admin no
-- están eximidos de los roles de la fase.
UPDATE "public"."permissions"
   SET "description" = 'Mover un repuesto de una fase a otra del flujo de repuestos, solo o por lote, con las reglas de la fase: los roles que pueden moverlo hasta ahí —sin exención por dueño ni admin: si la fase restringe roles, hace falta uno de ellos— y los requisitos para entrar.',
       "enforced_at" = 'fn:change_part_item_state, fn:change_part_items_state'
 WHERE "key" = 'parts.item.advance';

COMMIT;
