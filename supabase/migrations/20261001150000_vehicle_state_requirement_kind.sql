-- =============================================================================
-- 20261001150000 — vehicle_state_requirements admite requisitos de «dato»
-- -----------------------------------------------------------------------------
-- A5a de docs/repuestos-y-flujos.md (§2, §12). Agrega `kind` ('document' |
-- 'field') a vehicle_state_requirements para que una fila pueda pedir un dato
-- cargado (naviera, puerto, contenedor...) en vez de un documento aprobado.
-- Solo SCHEMA + LECTORES TOLERANTES: la evaluación real de una fila `field`
-- (que change_vehicle_state la bloquee de verdad) es A5b, deliberadamente
-- fuera de esta migración. Hoy nadie puede crear una fila `field` desde la UI
-- ni desde add_state_requirement (sigue exigiendo document_type_id no nulo) —
-- la única vía es una inserción manual, que es el caso que esta migración
-- tiene que tolerar sin romper ningún número de los requisitos `document` de
-- siempre.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar:
--   select count(*) from public.vehicle_state_requirements
--    where document_type_id is null;
-- Tiene que devolver 0: hoy document_type_id es NOT NULL, así que ninguna fila
-- real puede violar (kind = 'document') = (document_type_id is not null) una
-- vez que `kind` adopte su DEFAULT 'document' en todas las filas existentes.
-- min_files nace con DEFAULT 1 (satisface su CHECK >= 1 trivialmente) y
-- field_key nace NULL en todas (UNIQUE(state_id, field_key) no choca —
-- Postgres no compara NULLs entre sí como iguales).
--
-- POR QUÉ UN TRIGGER Y NO UN CHECK PARA field_key. Una función IMMUTABLE
-- referenciada desde un CHECK no se re-evalúa fila por fila cuando cambia el
-- catálogo de claves válidas (el planner puede cachear el resultado); un
-- trigger BEFORE INSERT OR UPDATE sí corre en cada escritura, así que se
-- comporta como la regla dice que se comporta. La política "vehicle_state_
-- requirements: gestionar" es FOR ALL: la RPC no es la única puerta de
-- escritura, así que el trigger tiene que vivir en la tabla, no solo en
-- add_state_requirement.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Columnas nuevas + relajación de document_type_id + CHECKs
-- -----------------------------------------------------------------------------

ALTER TABLE public.vehicle_state_requirements
  ADD COLUMN kind text NOT NULL DEFAULT 'document',
  ADD COLUMN field_key text NULL,
  ADD COLUMN min_files integer NOT NULL DEFAULT 1,
  ADD COLUMN max_files integer NULL,
  ADD COLUMN allowed_mime_types text[] NULL;

ALTER TABLE public.vehicle_state_requirements
  ALTER COLUMN document_type_id DROP NOT NULL;

ALTER TABLE public.vehicle_state_requirements
  ADD CONSTRAINT vehicle_state_requirements_kind_check
    CHECK (kind IN ('document', 'field')),
  ADD CONSTRAINT vehicle_state_requirements_document_type_id_check
    CHECK ((kind = 'document') = (document_type_id IS NOT NULL)),
  ADD CONSTRAINT vehicle_state_requirements_field_key_check
    CHECK ((kind = 'field') = (field_key IS NOT NULL)),
  ADD CONSTRAINT vehicle_state_requirements_min_files_check
    CHECK (min_files >= 1),
  ADD CONSTRAINT vehicle_state_requirements_max_files_check
    CHECK (max_files IS NULL OR max_files >= min_files);

ALTER TABLE public.vehicle_state_requirements
  ADD CONSTRAINT vehicle_state_requirements_state_field_key_key
    UNIQUE (state_id, field_key);

COMMENT ON COLUMN public.vehicle_state_requirements.kind IS
  'document: requisito de siempre, document_type_id manda. field: requisito de dato, field_key manda (catálogo: _vehicle_state_requirement_fields()).';
COMMENT ON COLUMN public.vehicle_state_requirements.field_key IS
  'Clave del dato pedido (ver _vehicle_state_requirement_fields()). NULL salvo kind = ''field''.';
COMMENT ON COLUMN public.vehicle_state_requirements.min_files IS
  'Solo document: cantidad mínima de archivos aprobados y vivos del tipo pedido.';
COMMENT ON COLUMN public.vehicle_state_requirements.max_files IS
  'Solo document: tope de archivos aprobados y vivos. NULL = sin tope.';
COMMENT ON COLUMN public.vehicle_state_requirements.allowed_mime_types IS
  'Solo document: subconjunto de storage.buckets(''vehicle-files'').allowed_mime_types. NULL = lo que acepte el bucket.';

-- -----------------------------------------------------------------------------
-- 2. Catálogo de campos evaluables del flujo de vehículos (solo para validar
--    field_key y para nombrar un requisito de dato en la auditoría — evaluar
--    SI el dato está cargado es _vehicle_field_is_set(), que es A5b).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._vehicle_state_requirement_fields()
RETURNS TABLE (field_key text, label text)
LANGUAGE sql STABLE
AS $$
  VALUES
    ('transport.carrier',           'Naviera'),
    ('transport.origin_port',       'Puerto de origen'),
    ('transport.destination_port',  'Puerto de destino'),
    ('transport.container_number',  'Contenedor'),
    ('transport.booking_reference', 'Booking / BL'),
    ('transport.departed_at',       'Fecha de salida'),
    ('transport.eta',               'Llegada estimada'),
    ('vehicle.vin',                 'VIN'),
    ('vehicle.current_lead',        'Cliente vinculado')
$$;

ALTER FUNCTION public._vehicle_state_requirement_fields() OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_state_requirement_fields() IS
  'Catálogo de field_key válidos para un requisito `kind = ''field''` del flujo de vehículos, con su etiqueta legible. Fijo por código (docs/repuestos-y-flujos.md §2.3) — agregar una clave es una migración nueva, no una fila de datos. Usado por el trigger de validación y por la auditoría; NO evalúa si el dato está cargado (eso es _vehicle_field_is_set(), A5b).';

-- EXECUTE para authenticated (no solo service_role): el trigger de abajo NO es
-- SECURITY DEFINER, corre con el rol de quien escribe. Sin privacidad que
-- proteger: misma sensibilidad que vehicle_states/document_types, ya legibles
-- por authenticated.
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_fields() FROM PUBLIC;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_fields() TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_fields() TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Trigger de validación: field_key contra el catálogo, allowed_mime_types
--    contra el bucket vehicle-files.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape()
RETURNS trigger
LANGUAGE plpgsql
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

    IF NOT (NEW.allowed_mime_types <@ COALESCE(v_bucket_mimes, ARRAY[]::text[])) THEN
      RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_vehicle_state_requirement_shape() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_state_requirement_shape() IS
  'Valida vehicle_state_requirements.field_key contra _vehicle_state_requirement_fields() y allowed_mime_types contra storage.buckets(''vehicle-files''). La política "gestionar" es FOR ALL, así que este trigger es la única puerta que de verdad no se puede saltear. Ver docs/repuestos-y-flujos.md §2.4.';

REVOKE ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() FROM PUBLIC;
GRANT ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() TO authenticated;
GRANT ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() TO service_role;

CREATE TRIGGER trg_vehicle_state_requirements_shape_guard
  BEFORE INSERT OR UPDATE ON public.vehicle_state_requirements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_vehicle_state_requirement_shape();

-- -----------------------------------------------------------------------------
-- 4. Auditoría legible: set_state_requirement_blocking y remove_state_requirement
--    resuelven el nombre por `kind` (documento vs. catálogo de campos) y
--    coalescen contra NULL. add_state_requirement NO se toca: su propio
--    `select ... where id = p_document_type_id; if not found then raise`
--    sigue exigiendo un document_type_id válido, así que no puede crear una
--    fila `field` hoy — eso es a propósito de A6, cuando cambie de firma.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_state_requirement_blocking"(
  "p_id" "uuid",
  "p_is_blocking" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_old.field_key;
  else
    select name into v_doc_name from public.document_types where id = v_old.document_type_id;
  end if;

  update public.vehicle_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', p_is_blocking));
end;
$$;

ALTER FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea vehicle_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento o campo de dato, nunca NULL). Gate: has_permission(logistics.state_config.write).';

REVOKE ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO authenticated;
GRANT ALL ON FUNCTION "public"."set_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO service_role;

CREATE OR REPLACE FUNCTION "public"."remove_state_requirement"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  select * into v_old from public.vehicle_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_state_name from public.vehicle_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_old.field_key;
  else
    select name into v_doc_name from public.document_types where id = v_old.document_type_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'vehicle_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.vehicle_state_requirements where id = p_id;
end;
$$;

ALTER FUNCTION "public"."remove_state_requirement"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") IS 'Borra un vehicle_state_requirements y audita state_requirement_deleted con un nombre legible (documento o campo de dato, nunca NULL). El insert de auditoria va ANTES del delete. Gate: has_permission(logistics.state_config.write).';

REVOKE ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO authenticated;
GRANT ALL ON FUNCTION "public"."remove_state_requirement"("p_id" "uuid") TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 5. logistics_chain_summary y logistics_document_coverage: sus CTE `reqs` y
--    `blocked` contaban toda fila de vehicle_state_requirements como un
--    documento esperado (sin join a document_types). Una fila `kind = 'field'`
--    sumaría a expected_docs sin poder aprobarse nunca, y en `blocked` dejaría
--    el vehículo bloqueado para siempre (not exists contra vehicle_documents
--    nunca matchea document_type_id = NULL). logistics_inbox_facts y
--    logistics_document_task_facts NO se tocan: su CTE `missing` ya hace
--    `join document_types dt on dt.id = r.document_type_id`, así que una fila
--    `field` (document_type_id NULL) queda afuera del join por construcción.
-- -----------------------------------------------------------------------------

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
    -- motivo que muestra cada fila son el mismo número.
    -- document_type_id is not null (A5a): un requisito `kind = 'field'`
    -- bloqueante nunca matchea el `not exists` de abajo contra
    -- vehicle_documents (document_type_id = NULL no matchea nada), así que sin
    -- este filtro dejaría el vehículo bloqueado para siempre — change_vehicle_
    -- state todavía no evalúa datos (eso es A5b), así que esta vista tampoco
    -- debe adelantarse a bloquear por uno.
    select v.vehicle_id as blocked_vehicle_id
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id
     where np.to_id is not null
       and exists (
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
'Agregado por fase de la pantalla «La cadena» (/logistica/cadena): por cada fase logistica, cuantos vehiculos hay, cuantos no pueden avanzar por un documento bloqueante del destino siguiente, y el aprobados/esperados de documentacion. Una fila con state_id NULL agrupa los vehiculos en fase jubilada («Fuera de la cadena», §E.1). Una fase sin vehiculos NO devuelve fila: el llamante completa los ceros con el catalogo, que ya tiene.

POR QUE EXISTE: getDocumentCoverage listaba hasta 500 vehiculos y preguntaba sus documentos con .in(vehicle_id, <500 uuids>) — ~18,5 KB de URL contra un techo medido de 208 uuids (209 dan 414 Request-URI Too Large; el limite es el buffer de ~8 KiB de la linea de request de nginx dentro de Kong, no nada de PostgREST). El tope de 500 era inalcanzable y scanTruncated avisaba de un recorte que nunca ocurria. Un .rpc() viaja por POST con los argumentos en el body, asi que la request pasa a ser de tamano constante y el techo deja de estar en el camino. Ademas el conteo pasa a ser exacto a cualquier N: no hay cota que avisar.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.

La agrupacion es por FASE ACTUAL del vehiculo. logistics_document_coverage() descompone los mismos vehiculos por ETAPA EXIGIDA, que es otra pregunta; los totales coinciden, las filas no.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs y blocked filtran document_type_id is not null — un requisito kind = ''field'' (dato, sin document_type_id) todavia no se evalua (eso es A5b) y por eso tampoco debe contarse como documento esperado ni bloquear.';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.logistics_document_coverage(
  p_scoped            boolean default true,
  p_q                 text    default null,
  p_min_days          integer default null,
  p_shipment_id       text    default null,
  p_declaration_id    text    default null,
  p_aforo             text[]  default null,
  p_pending_docs_only boolean default null,
  p_state_ids         uuid[]  default null
) RETURNS TABLE (
  state_id       uuid,
  vehicles       bigint,
  expected_docs  bigint,
  approved_docs  bigint,
  scope_vehicles bigint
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
  reqs as (
    -- Las etapas que la tarjeta reporta son las MISMAS que el filtro dejó en
    -- pie, igual que hacía la versión en TypeScript: `visible` alimentaba a la
    -- vez el universo de vehículos y la lista de filas.
    -- document_type_id is not null (A5a): mismo motivo que en
    -- logistics_chain_summary — un requisito `kind = 'field'` todavía no se
    -- evalúa (A5b) y no debe inflar expected_docs.
    select r.id, r.state_id as stage_id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where (p_state_ids is null or r.state_id = any(p_state_ids))
       and r.document_type_id is not null
  ),
  approved as (
    select vd.vehicle_id, vd.document_type_id
      from public.vehicle_documents vd
     where vd.status = 'approved'
       and vd.deleted_at is null
       and vd.vehicle_id in (select v.vehicle_id from veh v)
     group by vd.vehicle_id, vd.document_type_id
  ),
  -- Vehículos «alcanzados» por cada etapa: los únicos a los que se les puede
  -- exigir su documentación. Un vehículo en fase jubilada no alcanza ninguna
  -- (no entra en `board`) y por eso no infla ningún denominador.
  reached as (
    select rq.stage_id, rq.id as req_id, rq.document_type_id, v.vehicle_id
      from reqs rq
      join veh v on true
      join board bs on bs.id = v.vehicle_state_id and bs.sort_order >= rq.sort_order
  )
  select
    rc.stage_id                                        as state_id,
    count(distinct rc.vehicle_id)::bigint              as vehicles,
    count(*)::bigint                                   as expected_docs,
    count(a.vehicle_id)::bigint                        as approved_docs,
    (select count(*) from veh)::bigint                 as scope_vehicles
  from reached rc
  left join approved a
         on a.vehicle_id = rc.vehicle_id
        and a.document_type_id = rc.document_type_id
  group by rc.stage_id;
$$;

ALTER FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) IS
'Cobertura documental por ETAPA para la tarjeta del panel (metrica #5): aprobados vs. esperados, donde esperado = nº de requisitos de la etapa x nº de vehiculos que ya la alcanzaron. Espeja el predicado de computeDocumentProgress (lib/document-progress.ts) — un requisito de la etapa S cuenta para el vehiculo V si S.sort_order <= sort_order del estado actual de V, y un tipo cuenta como aprobado si existe algun documento aprobado y no borrado de ese tipo. Incluye los requisitos NO bloqueantes: lo esperado es el checklist completo.

REEMPLAZA UN ESCANEO QUE NO PODIA FUNCIONAR. Hasta 20260907170000 esto se resolvia en TypeScript listando hasta COVERAGE_SCAN_LIMIT = 500 vehiculos y pidiendo sus documentos con .in(vehicle_id, <500 uuids>): ~18,5 KB de URL contra un techo de 208 (209 dan 414 Request-URI Too Large en Kong). El tope de 500 era inalcanzable y el aviso scanTruncated nunca podia dispararse porque el 414 llegaba primero. Agregado en SQL, la cifra es exacta a cualquier N y no queda ninguna cota que avisar.

scope_vehicles va en cada fila y es el mismo numero en todas: cuantos vehiculos dejo el filtro en pie. Sirve para distinguir "ningun vehiculo entra en este filtro" de "estas etapas no piden documentos", que son dos mensajes distintos y la UI tiene que decir cual es (README de logistica, "Cero no es lo mismo que no se"). Sin el, un filtro angosto se lee como un catalogo vacio. Una etapa sin requisitos no devuelve fila.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' todavia no se evalua (A5b) y no debe contarse como documento esperado.';

REVOKE ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

COMMIT;
