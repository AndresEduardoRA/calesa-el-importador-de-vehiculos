-- =============================================================================
-- 20261001160000 — change_vehicle_state evalúa cantidad, formatos y datos
-- -----------------------------------------------------------------------------
-- A5b de docs/repuestos-y-flujos.md (§2.2, §2.3, §2.5, §12). A5a dejó el
-- schema y los lectores TOLERANTES a una fila `kind = 'field'`, pero nada la
-- evaluaba: el join a document_types de change_vehicle_state la ignoraba en
-- silencio. Acá se cierra eso: misma firma, misma secuencia de validación,
-- pero el paso 6 («requisitos bloqueantes del destino») ahora evalúa
-- cantidad y formato para `document` y `_vehicle_field_is_set()` para
-- `field`.
--
-- COMPORTAMIENTO PRESERVADO (fijado por
-- vehicle-state-requirement-evaluation.sql-parity.test.ts): para un
-- requisito con la forma de hoy (document, min_files = 1, sin tope ni
-- formatos), el mensaje sigue siendo byte a byte
-- 'Faltan documentos obligatorios para "%": %' con la misma lista de
-- nombres — la cuenta de aprobados se reduce exactamente al `not exists` de
-- siempre (ver nota en el cuerpo de la función). `scripts/rbac-smoke.sh
-- --check` no debe mostrar diferencias en absoluto: ningún `vehicle_state_
-- requirements` sembrado es `kind = 'field'` ni tiene tope/formato, así que
-- ninguna transición cambia de resultado.
--
-- DECISIÓN — mime_type/storage_path NULL en vehicle_documents (pedida en el
-- encargo, no decidible leyendo el código solo). Producción tiene filas
-- `approved` sin `mime_type` (documentos cargados antes de que esa columna
-- se empezara a llenar) y sin `storage_path` (originales físicos, logueados
-- pero nunca digitalizados — la columna siempre fue nullable, sin CHECK que
-- lo impida). NINGUNA de las dos se usaba hasta hoy para decidir si un
-- documento cuenta: change_vehicle_state sólo miraba `status = 'approved'
-- and deleted_at is null`. Que un requisito gane `allowed_mime_types` no
-- puede retroactivamente desaprobar esas filas viejas — "lo que no acepto es
-- que un vehículo que hoy avanza quede frenado solo por tener documentos
-- viejos sin mime_type" (encargo). Entonces: un documento con `mime_type
-- IS NULL` cuenta como válido para CUALQUIER `allowed_mime_types` (no se
-- excluye por falta de dato, sólo se excluye si su mime_type está presente
-- Y no matchea la lista); `storage_path` no participa en absoluto en el
-- conteo, ni antes ni ahora — sigue siendo "aprobado y vivo", nada más.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar (sólo
-- para dimensionar el impacto de la decisión de arriba; no bloquea nada):
--   select
--     count(*) filter (where mime_type is null)   as aprobados_sin_mime_type,
--     count(*) filter (where storage_path is null) as aprobados_sin_archivo
--   from vehicle_documents
--   where status = 'approved' and deleted_at is null;
--
-- DECISIÓN — allowed_mime_types = '{}' (lista vacía). Se RECHAZA con un CHECK
-- nuevo, no se normaliza a NULL en silencio: una lista vacía sólo puede ser
-- un error de carga (ningún formato cumpliría jamás ese requisito, dejándolo
-- imposible de satisfacer para siempre) y este repo prefiere fallar fuerte
-- ante una config sin sentido antes que adivinar qué quiso decir quien la
-- cargó (mismo criterio que "no adivinar equivalencias" en
-- 20260912150000). NULL sigue siendo la forma de decir "lo que acepte el
-- bucket".
--   VERIFICACIÓN DE SOLO LECTURA — correr antes de aplicar:
--     select count(*) from vehicle_state_requirements where allowed_mime_types = '{}';
--   Tiene que devolver 0: la columna nació en A5a (20261001150000) con esta
--   migración como la primera en poder setearla distinto de NULL.
--
-- ARREGLOS AL TRIGGER DE A5a (enforce_vehicle_state_requirement_shape, pedidos
-- en este encargo):
--   1. Pasa a SECURITY DEFINER: probado como `authenticated` (no `postgres`),
--      el trigger de A5a no podía leer storage.buckets (RLS sin ninguna
--      policy sobre esa tabla = cero filas para un rol sin bypass) y
--      `COALESCE(v_bucket_mimes, ARRAY[]::text[])` convertía ese "no puedo
--      leer" en "el bucket no acepta nada", rechazando subconjuntos
--      genuinamente válidos. Como SECURITY DEFINER (dueño postgres, sin RLS
--      de por medio) lee la fila real.
--   2. Bucket sin lista (`allowed_mime_types IS NULL`) ahora significa
--      "acepta cualquiera": el chequeo se saltea entero, no se compara
--      contra `'{}'`.
--
-- _vehicle_field_is_set(): lee `vehicles`/`vehicle_transport`, SECURITY
-- DEFINER (bypasea RLS para resolver el dato del vehículo YA confirmado vivo
-- por quien la llama — change_vehicle_state valida `deleted_at is null`
-- ANTES de evaluar requisitos; acá se repite el filtro por las dudas, mismo
-- patrón que vehicle_transport_contact_name()). GRANT EXECUTE a
-- `authenticated`, no sólo a quien la invoca como RPC interna: a diferencia
-- del helper típico "sólo lo llama cierta RPC", a ésta también la llaman
-- logistics_chain_summary() y logistics_inbox_facts() (SECURITY INVOKER),
-- que necesitan ejecutarla con sus propios privilegios para contar bloqueos
-- por dato en sus agregados — la condición "si sólo la llama la RPC" del
-- encargo no se cumple acá, así que no corresponde revocarle EXECUTE a
-- authenticated (si se hiciera, esas dos vistas se romperían con permission
-- denied). Sí se revoca de `anon`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. allowed_mime_types: lista vacía inválida (ver DECISIÓN arriba)
-- -----------------------------------------------------------------------------

ALTER TABLE public.vehicle_state_requirements
  ADD CONSTRAINT vehicle_state_requirements_allowed_mime_types_check
    CHECK (allowed_mime_types IS NULL OR cardinality(allowed_mime_types) > 0);

-- -----------------------------------------------------------------------------
-- 1. Trigger de A5a: SECURITY DEFINER + NULL del bucket = acepta cualquiera
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_bucket_mimes text[];
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._vehicle_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo de vehículos.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  IF NEW.allowed_mime_types IS NOT NULL THEN
    SELECT b.allowed_mime_types INTO v_bucket_mimes
      FROM storage.buckets b WHERE b.id = 'vehicle-files';

    -- v_bucket_mimes NULL (bucket sin lista, o fila no encontrada) = acepta
    -- cualquier formato: no hay nada contra qué comparar, no se rechaza.
    IF v_bucket_mimes IS NOT NULL AND NOT (NEW.allowed_mime_types <@ v_bucket_mimes) THEN
      RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_vehicle_state_requirement_shape() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_state_requirement_shape() IS
  'Valida vehicle_state_requirements.field_key contra _vehicle_state_requirement_fields() y allowed_mime_types contra storage.buckets(''vehicle-files''). SECURITY DEFINER desde A5b: como authenticated no tiene SELECT sobre storage.buckets (RLS sin policies), un trigger plain leía NULL y rechazaba subconjuntos válidos. NULL del bucket = acepta cualquier formato. Ver docs/repuestos-y-flujos.md §2.4 y docs/DECISIONES.md (A5b).';

REVOKE ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() FROM PUBLIC;
GRANT ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() TO service_role;

-- -----------------------------------------------------------------------------
-- 2. _vehicle_field_is_set(): evaluador de requisitos `kind = 'field'`
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(
  p_vehicle_id uuid,
  p_field_key  text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'transport.carrier'           THEN vt.carrier_company_id IS NOT NULL
      WHEN 'transport.origin_port'       THEN vt.origin_port_id IS NOT NULL
      WHEN 'transport.destination_port'  THEN vt.destination_port_id IS NOT NULL
      WHEN 'transport.container_number'  THEN NULLIF(BTRIM(vt.container_number), '') IS NOT NULL
      WHEN 'transport.booking_reference' THEN NULLIF(BTRIM(vt.booking_reference), '') IS NOT NULL
      WHEN 'transport.departed_at'       THEN vt.departed_at IS NOT NULL
      WHEN 'transport.eta'               THEN vt.eta IS NOT NULL
      WHEN 'vehicle.vin'                 THEN NULLIF(BTRIM(v.vin), '') IS NOT NULL
      WHEN 'vehicle.current_lead'        THEN v.current_lead_id IS NOT NULL
      ELSE false
    END
    FROM public.vehicles v
    LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id
    WHERE v.id = p_vehicle_id
      AND v.deleted_at IS NULL
  ), false)
$$;

ALTER FUNCTION public._vehicle_field_is_set(uuid, text) OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_field_is_set(uuid, text) IS
  'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY DEFINER: filtra deleted_at por las dudas (bypasea RLS). Llamada por change_vehicle_state(), logistics_chain_summary() y logistics_inbox_facts() — EXECUTE para authenticated porque estas dos últimas son SECURITY INVOKER y la ejecutan con sus propios privilegios, no sólo la RPC de cambio de fase. Un FK con ON DELETE SET NULL (p. ej. la naviera de vehicle_transport borrada) deja el dato sin cargar automáticamente, sin lógica aparte. docs/repuestos-y-flujos.md §2.2, §2.3.';

REVOKE ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO service_role;

-- -----------------------------------------------------------------------------
-- 3. change_vehicle_state(): misma firma, evalúa cantidad/formato/dato
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
  v_missing_docs   text;
  v_missing_fields text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if v_vehicle.current_state_id is not null then
    select * into v_transition
      from public.vehicle_state_transitions
      where from_state_id = v_vehicle.current_state_id and to_state_id = p_to_state_id;
    if not found then
      raise exception 'Transición no permitida entre esos estados';
    end if;
    v_allowed_roles := coalesce(v_transition.allowed_roles, v_dest.allowed_roles);
  else
    if not v_dest.is_initial then
      raise exception 'Este estado no puede ser el estado inicial del vehículo';
    end if;
    v_allowed_roles := v_dest.allowed_roles;
  end if;

  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles
  if v_caller_role not in ('owner', 'admin') then
    if not (v_caller_role = any(v_allowed_roles)) then
      raise exception 'Tu rol no tiene permiso para esta transición';
    end if;
  end if;

  -- Requisitos bloqueantes del estado destino: documentos (cantidad y
  -- formato) y datos (A5b, docs/repuestos-y-flujos.md §2.2). Sólo al ENTRAR
  -- a la fase destino — rechazar un documento o vaciar un dato después no
  -- hace retroceder a nadie, igual que siempre.
  --
  -- doc_reqs cuenta, por requisito, los vehicle_documents aprobados y vivos
  -- cuyo mime_type matchea `allowed_mime_types` (NULL en la columna O en el
  -- requisito = cuenta igual — ver DECISIÓN de mime_type NULL en la cabecera
  -- de esta migración). Para un requisito de la forma de hoy (min_files = 1,
  -- max_files NULL, allowed_mime_types NULL) el CASE de abajo da siempre ''
  -- y el WHERE se reduce a «n_matching < 1», exactamente el `not exists` que
  -- change_vehicle_state usaba antes de A5b — el mensaje para ese caso queda
  -- byte a byte igual.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (req.allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
      left join public.vehicle_documents vd
             on vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Prioridad cuando varias faltas aplican a la vez: tope
             -- excedido primero (es el único caso donde SUBIR más empeora
             -- las cosas), después formato (la causa más probable de un
             -- conteo en cero), después cantidad.
             when max_files is not null and n_matching > max_files
               then format(' (hay %s, máx. %s)', n_matching, max_files)
             when allowed_mime_types is not null
               then format(' (sólo %s)', array_to_string(allowed_mime_types, '/'))
             when min_files > 1
               then format(' (%s de %s)', n_matching, min_files)
             else ''
           end,
           ', ' order by doc_name
         )
    into v_missing_docs
    from doc_reqs
   where n_matching < min_files or (max_files is not null and n_matching > max_files);

  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.vehicle_state_requirements req
    join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._vehicle_field_is_set(p_vehicle_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;

  insert into public.vehicle_state_history
    (vehicle_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'vehicle_state_changed', auth.uid(), 'vehicles', p_vehicle_id,
    jsonb_build_object('state_id', v_vehicle.current_state_id),
    jsonb_build_object('state_id', p_to_state_id, 'note', p_note)
  );

  perform public.notify_vehicle_state_change(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id);
end;
$$;

ALTER FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS
  'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Mismo mensaje byte a byte que antes de A5b para un requisito con la forma de siempre. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b).';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO authenticated;
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 4. logistics_chain_summary(): blocked_count también cuenta datos faltantes
-- -----------------------------------------------------------------------------
-- Sólo se agrega la rama de datos a `blocked` — el chequeo de documentos de
-- este lector sigue siendo el de siempre (existencia, no cantidad/formato):
-- es un agregado para un panel, no el gate autoritativo, y ni cantidad > 1
-- ni formato existen todavía en producción. logistics_document_coverage() y
-- logistics_document_task_facts() NO se tocan: el primero es cobertura
-- documental (una métrica que por diseño excluye datos, A5a §2.6); el
-- segundo es candidatos a tarea de ARCHIVOS, que no tiene equivalente para
-- un dato (no hay nada que subir ni revisar). Ver docs/DECISIONES.md (A5b).

CREATE OR REPLACE FUNCTION public.logistics_chain_summary(
  p_scoped            boolean default true,
  p_q                 text    default null,
  p_min_days          integer default null,
  p_shipment_id       text    default null,
  p_declaration_id    text    default null,
  p_aforo             text[]  default null,
  p_pending_docs_only boolean default null,
  p_state_ids         uuid[]  default null
) RETURNS TABLE (
  state_id      uuid,
  vehicle_count bigint,
  blocked_count bigint,
  expected_docs bigint,
  approved_docs bigint
)
LANGUAGE sql STABLE
AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(
             p_scoped, p_q, p_min_days, p_shipment_id,
             p_declaration_id, p_aforo, p_pending_docs_only, p_state_ids) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz: la fase de tablero alcanzable con el menor
    -- sort_order mayor al actual. Espeja lib/next-phase.ts. `to_id` NULL = fin
    -- de la cadena (o sin transición hacia adelante configurada), que NO es lo
    -- mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  reqs as (
    -- El catálogo completo, bloqueantes y no: «lo esperado» es el checklist
    -- entero, igual que computeDocumentProgress, que a propósito no filtra por
    -- is_blocking. Acotado a fases de tablero, que es lo que cubre el
    -- `stateSortOrder` que esa función recibe.
    -- document_type_id is not null (A5a, docs/repuestos-y-flujos.md §2.6):
    -- un requisito `kind = 'field'` no es un documento esperado — contarlo acá
    -- inflaría expected_docs con algo que nunca se aprueba por esta vía.
    select r.id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where r.document_type_id is not null
  ),
  approved as (
    -- «Aprobado» = existe ALGÚN documento aprobado y no borrado de ese tipo.
    -- Predicado único del progreso documental (lib/document-progress.ts) y el
    -- mismo que valida change_vehicle_state(). Una re-subida encima de un
    -- aprobado no des-aprueba lo ya revisado.
    -- ⚠ Qué documentos entran acá lo decide la RLS de vehicle_documents, o sea
    -- `has_permission('logistics.read.all') OR can_access_vehicle_logistics()`,
    -- porque estas funciones son SECURITY INVOKER. Para un asesor ese conjunto
    -- NO es idéntico al de logistics_vehicles_scoped: la vista tiene la rama
    -- `created_by = auth.uid()` y can_access_vehicle_logistics() no (§E.3 del
    -- rediseño). Un vehículo que el asesor registró pero cuyo lead no le
    -- pertenece quedaría dentro de sus filas y fuera de sus documentos, y
    -- contaría 0 aprobados. Hoy es inalcanzable —el layout de (logistica) no
    -- deja entrar a ningún asesor— y unificar los dos conjuntos es una
    -- decisión de proyecto, no un parche acá; queda medido en
    -- scripts/verify-chain-scale.ts.
    select vd.vehicle_id, vd.document_type_id
      from public.vehicle_documents vd
     where vd.status = 'approved'
       and vd.deleted_at is null
       and vd.vehicle_id in (select v.vehicle_id from veh v)
     group by vd.vehicle_id, vd.document_type_id
  ),
  cover as (
    -- Un requisito de la etapa S cuenta para el vehículo V si
    -- `S.sort_order <= sort_order del estado actual de V`. Se cuenta POR FILA
    -- de requisito y no por tipo distinto: dos filas del mismo document_type
    -- en fases distintas suman dos, exactamente como el `for` de
    -- computeDocumentProgress. El `join board` deja afuera a los vehículos en
    -- estado jubilado, que dan 0/0 a propósito (la UI lo pinta «—»).
    select v.vehicle_id as cover_vehicle_id,
           count(rq.id)        as expected,
           count(a.vehicle_id) as approved
      from veh v
      join board bs on bs.id = v.vehicle_state_id
      left join reqs rq on rq.sort_order <= bs.sort_order
      left join approved a
             on a.vehicle_id = v.vehicle_id
            and a.document_type_id = rq.document_type_id
     group by v.vehicle_id
  ),
  blocked as (
    -- «Bloqueado» = no puede avanzar al destino del camino feliz porque le
    -- falta un requisito BLOQUEANTE de ESE destino. Es el mismo orden de
    -- validación que change_vehicle_state() y el mismo criterio que
    -- computeTransitionBlock(), así que el conteo del encabezado de grupo y el
    -- motivo que muestra cada fila son el mismo número. A5b: se evalúa tanto
    -- un documento (existencia, no cantidad/formato) como un dato
    -- (_vehicle_field_is_set()).
    select v.vehicle_id as blocked_vehicle_id
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id
     where np.to_id is not null
       and (
         exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.document_type_id is not null
              and not exists (
                select 1
                  from public.vehicle_documents vd
                 where vd.vehicle_id = v.vehicle_id
                   and vd.document_type_id = r.document_type_id
                   and vd.status = 'approved'
                   and vd.deleted_at is null))
         or exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.kind = 'field'
              and not public._vehicle_field_is_set(v.vehicle_id, r.field_key))
       )
  )
  select
    g.group_state_id                     as state_id,
    count(*)::bigint                     as vehicle_count,
    count(bl.blocked_vehicle_id)::bigint as blocked_count,
    coalesce(sum(c.expected), 0)::bigint as expected_docs,
    coalesce(sum(c.approved), 0)::bigint as approved_docs
  from (
    select v.vehicle_id,
           case when exists (select 1 from board b where b.id = v.vehicle_state_id)
                then v.vehicle_state_id
           end as group_state_id
      from veh v
  ) g
  left join cover   c  on c.cover_vehicle_id    = g.vehicle_id
  left join blocked bl on bl.blocked_vehicle_id = g.vehicle_id
  group by g.group_state_id;
$$;

ALTER FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) IS
'Agregado por fase de la pantalla «La cadena» (/logistica/cadena): por cada fase logistica, cuantos vehiculos hay, cuantos no pueden avanzar por un documento o dato bloqueante del destino siguiente, y el aprobados/esperados de documentacion. Una fila con state_id NULL agrupa los vehiculos en fase jubilada («Fuera de la cadena», §E.1). Una fase sin vehiculos NO devuelve fila: el llamante completa los ceros con el catalogo, que ya tiene.

POR QUE EXISTE: getDocumentCoverage listaba hasta 500 vehiculos y preguntaba sus documentos con .in(vehicle_id, <500 uuids>) — ~18,5 KB de URL contra un techo medido de 208 uuids (209 dan 414 Request-URI Too Large; el limite es el buffer de ~8 KiB de la linea de request de nginx dentro de Kong, no nada de PostgREST). El tope de 500 era inalcanzable y scanTruncated avisaba de un recorte que nunca ocurria. Un .rpc() viaja por POST con los argumentos en el body, asi que la request pasa a ser de tamano constante y el techo deja de estar en el camino. Ademas el conteo pasa a ser exacto a cualquier N: no hay cota que avisar.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.

La agrupacion es por FASE ACTUAL del vehiculo. logistics_document_coverage() descompone los mismos vehiculos por ETAPA EXIGIDA, que es otra pregunta; los totales coinciden, las filas no.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' no es un documento esperado, no infla expected_docs. A5b: blocked tambien cuenta un requisito kind = ''field'' bloqueante no satisfecho (via _vehicle_field_is_set()), ademas del de documento de siempre (existencia, no cantidad/formato — ese detalle solo lo evalua change_vehicle_state()).';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 5. logistics_inbox_facts(): is_blocked también cuenta datos faltantes
-- -----------------------------------------------------------------------------
-- missing_fields se suma a missing_blocking_docs (la MISMA columna, no una
-- nueva — ver docs/DECISIONES.md, A5b, por qué): la Bandeja hoy no tiene
-- acción distinta para "falta un dato" vs "falta un documento" (las dos
-- llevan al mismo "ver vehículo"), y una fila de dato bloqueante no existe
-- en producción hasta que A6 permita crearla. Cuando A6 exista, el único
-- efecto visible hoy (un label "Subir <nombre del dato>" en vez de "Subir
-- <nombre del documento>") se revisa junto con esa UI, no antes.

CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3
) RETURNS TABLE (
  vehicle_id             uuid,
  lot                    text,
  name                   text,
  state_id               uuid,
  state_name             text,
  state_color            text,
  state_entered_at       timestamptz,
  in_chain               boolean,
  has_next               boolean,
  next_state_id          uuid,
  next_state_name        text,
  missing_blocking_docs  text[],
  is_blocked             boolean,
  customs_overdue        boolean,
  customs_declaration_id uuid,
  customs_dui_number     text,
  customs_tax_due_date   date,
  shipment_pending       boolean,
  shipment_id            uuid,
  shipment_reference     text,
  shipment_eta           timestamptz
)
LANGUAGE sql STABLE
AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(p_scoped) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz. Es EL MISMO CTE que logistics_chain_summary(),
    -- que a su vez espeja lib/next-phase.ts (`nextBoardPhase`): la fase de
    -- tablero alcanzable con el menor sort_order mayor al actual, desempatada
    -- por id. G6 comparte esta resolución con G4, no la forkea.
    -- `to_id` NULL = fin de la cadena, que NO es lo mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  tax as (
    -- El estado de pago de cada declaración visible, TAL CUAL lo decide G8.
    -- SECURITY INVOKER en las dos puntas, así que la RLS de
    -- customs_declaration_vehicles y vehicle_expenses recorta sola: el asesor
    -- ve SU denominador, con la misma definición que recorta sus filas.
    select s.declaration_id, s.status
      from public.logistics_customs_tax_status() s
  ),
  missing as (
    -- Los requisitos BLOQUEANTES del destino que no tienen un documento
    -- aprobado y no borrado. `r.is_blocking` es lo que garantiza que los 5
    -- requisitos que sembró G3 —todos is_blocking = false— no puedan mandar a
    -- nadie al grupo de bloqueados: no llegan hasta acá.
    -- Mismo criterio y mismo orden de validación que change_vehicle_state() y
    -- que computeTransitionBlock(), así que el conteo del encabezado y el
    -- motivo que muestra la fila son el mismo hecho.
    select v.vehicle_id as mv_id,
           array_agg(dt.name order by dt.name) as docs
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking
      join public.document_types dt on dt.id = r.document_type_id
     where not exists (
             select 1
               from public.vehicle_documents vd
              where vd.vehicle_id = v.vehicle_id
                and vd.document_type_id = r.document_type_id
                and vd.status = 'approved'
                and vd.deleted_at is null)
     group by v.vehicle_id
  ),
  -- A5b: requisitos de dato bloqueantes del destino, no satisfechos. El
  -- `missing` de arriba ya deja afuera una fila `kind = 'field'` por su
  -- INNER JOIN a document_types (document_type_id NULL nunca matchea) —
  -- este CTE es el complemento que SÍ la evalúa.
  missing_fields as (
    select v.vehicle_id as mv_id,
           array_agg(cat.label order by cat.label) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'field'
      join public._vehicle_state_requirement_fields() cat on cat.field_key = r.field_key
     where not public._vehicle_field_is_set(v.vehicle_id, r.field_key)
     group by v.vehicle_id
  )
  select
    lv.id,
    lv.lot,
    lv.name,
    lv.current_state_id,
    vs.name,
    vs.color,
    lv.state_entered_at,
    (b.id is not null)                                      as in_chain,
    (np.to_id is not null)                                  as has_next,
    np.to_id,
    nb.name,
    coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])
                                                             as missing_blocking_docs,
    (cardinality(coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])) > 0)
                                                             as is_blocked,
    -- «Vencido en aduana»: vencido o venciendo hoy, Y TODAVÍA SIN PAGAR.
    --
    -- La condición de «pagada» NO se escribe acá: sale del `case` de
    -- logistics_customs_tax_status(), que es su único lugar en el proyecto
    -- (G8). Repetir el predicado sería la segunda definición que esa función
    -- existe para evitar, y es exactamente lo que producía el bug: la Bandeja
    -- metía en «Vencido en aduana» una DUI que /logistica/declaraciones pinta
    -- «Pagado el …» y que el badge de la sidebar ya no contaba.
    --
    -- El `<= p_today` se CONSERVA y es a propósito distinto del `< p_today` de
    -- logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja
    -- incluye además las que vencen hoy —todavía se puede hacer algo—.
    --
    -- coalesce(..., 'sin-pago') no es defensa cosmética: si una declaración no
    -- llegara a la función de arriba, el vehículo tiene que seguir apareciendo.
    -- Una DUI nunca se marca pagada por ausencia de dato.
    (cd.tax_due_date is not null
     and cd.tax_due_date <= p_today
     and coalesce(t.status, 'sin-pago') <> 'pagado')        as customs_overdue,
    cd.id,
    cd.dui_number,
    cd.tax_due_date,
    -- «Embarque por cerrar»: sin arribo confirmado y con la ETA ya dentro del
    -- plazo de aviso. Es el predicado de la rama `eta` de
    -- getUpcomingDeadlines() (`.is('arrived_at', null)` + la ventana
    -- logistics_eta_warn_days de app_settings), resuelto por VEHÍCULO en vez de
    -- por embarque, y sin su ventana hacia atrás de 30 días: recortar el pasado
    -- escondería justamente los embarques que más tarde llevan.
    -- La ETA se lleva al calendario de Bolivia antes de comparar, igual que
    -- boliviaDateKey() en TypeScript.
    (sh.id is not null
     and sh.arrived_at is null
     and sh.eta is not null
     and (sh.eta at time zone 'America/La_Paz')::date <= p_today + p_eta_warn_days)
                                                            as shipment_pending,
    sh.id,
    sh.reference,
    sh.eta
  from veh v
  join public.logistics_vehicles lv on lv.id = v.vehicle_id
  join public.vehicle_states vs     on vs.id = lv.current_state_id
  left join board b                 on b.id = lv.current_state_id
  left join next_phase np           on np.from_id = lv.current_state_id
  left join public.vehicle_states nb on nb.id = np.to_id
  left join missing m                on m.mv_id = lv.id
  left join missing_fields mf        on mf.mv_id = lv.id
  left join public.customs_declarations cd on cd.id = lv.active_declaration_id
  left join tax t                          on t.declaration_id = cd.id
  left join public.shipments sh            on sh.id = lv.active_shipment_id;
$$;

ALTER FUNCTION public.logistics_inbox_facts(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) IS
'Un renglon por vehiculo de la cadena con los HECHOS que la Bandeja del dia necesita, sin ninguna opinion sobre grupos: la regla de precedencia vive en lib/inbox-buckets.ts y es su unico lugar.

customs_overdue significa VENCIDO O VENCIENDO HOY Y TODAVIA SIN PAGAR. El estado de pago no se calcula aca: sale del case de logistics_customs_tax_status(), que es la unica definicion de «pagada» del proyecto (G8).

El <= p_today es deliberadamente distinto del < p_today de logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja incluye tambien las que vencen hoy.

missing_blocking_docs trae documentos Y datos faltantes mezclados (A5b, docs/repuestos-y-flujos.md §2, §12): un requisito kind = ''field'' bloqueante no satisfecho suma su etiqueta (_vehicle_state_requirement_fields().label) a la misma lista, no a una columna aparte — hoy no existe ninguno fuera de una insercion manual, y cuando A6 permita crearlos de verdad, lib/inbox-buckets.ts decide si el label "Subir X" sigue siendo el correcto para un dato.

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status().';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO service_role;

COMMIT;
