-- =============================================================================
-- 20260907170000 — La cadena: orden total por fase + agregado documental en SQL
-- -----------------------------------------------------------------------------
-- Implementa la fase G4 de docs/logistica-redesign-v2.md (pantalla «La cadena»,
-- §B.2) y cierra el techo de escala que §E.5 marca en rojo.
--
-- EL PROBLEMA QUE CIERRA. `getDocumentCoverage` (queries/logistics-metrics.ts)
-- listaba hasta COVERAGE_SCAN_LIMIT = 500 vehículos y después preguntaba sus
-- documentos con `.in('vehicle_id', <500 uuids>)`. Medido contra este mismo
-- stack (Kong 2.8.1 → PostgREST): 208 uuids devuelven 200 y 209 devuelven
-- `414 Request-URI Too Large`, porque el límite es el buffer de ~8 KiB de la
-- LÍNEA DE REQUEST de nginx dentro de Kong (`large_client_header_buffers` sin
-- setear), no nada de PostgREST. 500 uuids son ~18,5 KB: el tope de 500 era
-- inalcanzable, reventaba antes, y `scanTruncated` avisaba de un recorte que
-- nunca llegaba a ocurrir.
--
-- POR QUÉ UN RPC Y NO CHUNKING. Un `.rpc()` de supabase-js viaja por POST con
-- los argumentos en el BODY, así que la request pasa a ser de tamaño constante
-- y el techo de la línea de request deja de estar en el camino — no se aleja,
-- desaparece. El chunking solo mueve el problema y deja la agregación en
-- TypeScript; paginar por fase habría degradado el dato (conteos de la página
-- visible presentados como totales), que es justo lo que los comentarios de
-- `getDocumentCoverage` defienden.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Por eso
-- logistics_chain_summary() es SECURITY INVOKER, igual que
-- search_quote_vehicles() y search_leads_scoped().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. `state_sort_order` en el par de vistas
-- -----------------------------------------------------------------------------
-- La cadena agrupa por fase y pagina con `.range()`. §E.5: sin un ORDER BY
-- TOTAL (fase, state_entered_at, created_at, id) dos filas empatadas alternan
-- de página y el «Cargar 20 más» duplica o saltea. PostgREST no ordena por una
-- columna de otra tabla, así que el `sort_order` de la fase tiene que estar
-- proyectado. Y `is_active` con él: §E.1 manda que el grupo «Fuera de la
-- cadena» vaya AL FINAL, y las tres fases jubiladas tienen sort_order 40/50/60
-- — o sea, en el MEDIO de la cadena. Ordenar primero por `is_active desc` las
-- manda al final sin mentir sobre su sort_order.
--
-- ⚠ Las dos vistas tienen que proyectar SIEMPRE las mismas columnas
-- (lib/vehicle-scope.ts:7-18): cuando el nombre de relación es una unión de
-- literales, postgrest-js resuelve el `select` contra la UNIÓN de los dos Row
-- y una columna que exista en una sola envenena el tipo. Por eso se tocan las
-- dos, y la columna va al FINAL (CREATE OR REPLACE VIEW solo admite agregar
-- al final).

CREATE OR REPLACE VIEW public.logistics_vehicles WITH (security_invoker = 'on') AS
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
    sv.shipment_id AS active_shipment_id,
    cv.declaration_id AS active_declaration_id,
    cd.aforo_channel AS active_declaration_aforo,
    COALESCE(pd.pending_docs_count, (0)::bigint) AS pending_docs_count,
    vs.sort_order AS state_sort_order,
    vs.is_active AS state_is_active
   FROM public.vehicles v
     LEFT JOIN LATERAL ( SELECT hh.changed_at
           FROM public.vehicle_state_history hh
          WHERE hh.vehicle_id = v.id AND hh.to_state_id = v.current_state_id
          ORDER BY hh.changed_at DESC
         LIMIT 1) h ON true
     LEFT JOIN LATERAL ( SELECT ssv.shipment_id
           FROM public.shipment_vehicles ssv
          WHERE ssv.vehicle_id = v.id AND ssv.removed_at IS NULL
         LIMIT 1) sv ON true
     LEFT JOIN LATERAL ( SELECT ccv.declaration_id
           FROM public.customs_declaration_vehicles ccv
          WHERE ccv.vehicle_id = v.id AND ccv.removed_at IS NULL
         LIMIT 1) cv ON true
     LEFT JOIN public.customs_declarations cd ON cd.id = cv.declaration_id
     LEFT JOIN LATERAL ( SELECT count(*) AS pending_docs_count
           FROM public.vehicle_documents vd
          WHERE vd.vehicle_id = v.id AND vd.status = 'uploaded'::text AND vd.deleted_at IS NULL) pd ON true
     LEFT JOIN public.vehicle_states vs ON vs.id = v.current_state_id;

COMMENT ON VIEW public.logistics_vehicles IS 'Proyección de vehículos para la lista paginada y el tablero de /logistica: columnas del vehículo mas state_entered_at (última entrada al estado actual, con fallback a created_at), embarque y declaración activos, canal de aforo, conteo de documentos por revisar y, desde 20260907170000, state_sort_order + state_is_active (sort_order e is_active de la fase actual, para que La cadena pueda ordenar por fase — y dejar las fases jubiladas al final — sin salir de PostgREST). Sin filtros: eso lo hace la query layer. security_invoker: respeta la RLS del usuario.';

CREATE OR REPLACE VIEW public.logistics_vehicles_scoped WITH (security_invoker = 'on') AS
 SELECT id,
    lot,
    name,
    vin,
    year,
    current_state_id,
    current_lead_id,
    created_by,
    created_at,
    deleted_at,
    state_entered_at,
    active_shipment_id,
    active_declaration_id,
    active_declaration_aforo,
    pending_docs_count,
    state_sort_order,
    state_is_active
   FROM public.logistics_vehicles lv
  WHERE created_by = auth.uid()
     OR current_lead_id IN ( SELECT leads.id FROM public.leads)
     OR EXISTS ( SELECT 1
           FROM public.vehicle_leads vl
          WHERE vl.vehicle_id = lv.id AND vl.is_active AND vl.lead_id IN ( SELECT leads.id FROM public.leads));

COMMENT ON VIEW public.logistics_vehicles_scoped IS 'Subconjunto de logistics_vehicles accesible al asesor que consulta: los que él registró, los de sus leads, y los vinculados a sus leads. Reemplaza el `.or()` sin cota que armaba features/logistica/lib/vehicle-scope.ts y que daba 414 URI Too Long a partir de 218 uuids. NO decide el rol: admin/owner leen logistics_vehicles directo, y esa decisión vive en TypeScript contra el rol real. ⚠ Recorta solo mientras esta vista Y logistics_vehicles sean security_invoker. ⚠ NO leerla con service_role (BYPASSRLS y auth.uid() NULL: degenera en "todo vehículo con lead vivo"). ⚠ Sus 17 columnas tienen que ser siempre las mismas que logistics_vehicles (eran 15 hasta 20260907170000, que agregó state_sort_order y state_is_active).';

COMMIT;


BEGIN;

-- -----------------------------------------------------------------------------
-- 2. `logistics_chain_scope()` — el filtro, UNA sola vez
-- -----------------------------------------------------------------------------
-- Los dos agregados de abajo miran el mismo conjunto de vehículos y lo
-- descomponen distinto. El predicado vive acá para que no haya dos versiones
-- del filtro en SQL además de la que ya vive en TypeScript: si el encabezado
-- de grupo de La cadena y el meter de Medición no cuentan lo mismo, es un bug
-- que nadie ve.

CREATE OR REPLACE FUNCTION public.logistics_chain_scope(
  p_scoped            boolean default true,
  p_q                 text    default null,
  p_min_days          integer default null,
  p_shipment_id       text    default null,
  p_declaration_id    text    default null,
  p_aforo             text[]  default null,
  p_pending_docs_only boolean default null,
  p_state_ids         uuid[]  default null
) RETURNS TABLE (
  vehicle_id       uuid,
  vehicle_state_id uuid
)
LANGUAGE sql STABLE
AS $$
  with params as (
    select
      -- Espeja EXACTAMENTE lo que hace la lista en TypeScript
      -- (`escapeLikePattern(normalizeSearch(q))`, logistics-vehicles-list.ts):
      -- sin acentos, minúsculas, comodines de LIKE escapados. Tres caracteres
      -- acá y cuatro en TypeScript, y no es una inconsistencia — el cuarto es
      -- el asterisco, que no es comodín de LIKE sino un alias de la sintaxis
      -- de filtros de PostgREST, así que solo aplica al camino
      -- `.or()`/`.ilike()`. Mismo razonamiento que el COMMENT de
      -- search_pattern(). NO lleva btrim (search_pattern() sí): la lista
      -- tampoco lo hace, y este agregado tiene que dar el mismo conjunto que
      -- las filas que acompaña.
      case
        when coalesce(p_q, '') = '' then null
        else replace(replace(replace(
               public.f_unaccent(lower(p_q)),
             '\', '\\'), '%', '\%'), '_', '\_')
      end as q
  ),
  chain as (
    -- `is_logistics_phase ∧ ¬is_final`: las 12 fases del tablero MÁS las 3
    -- jubiladas (005 En tránsito, 006 En aduana, 007 Liberado de aduana), que
    -- §E.1 manda mostrar en el grupo «Fuera de la cadena» en vez de esconder —
    -- si no, un vehículo jubilado no aparece en ninguna parte de la pantalla y
    -- el total del encabezado deja de cerrar. `is_active` es lo que separa
    -- unas de otras, exactamente como isBoardPhaseState()
    -- (lib/board-phases.ts).
    select vs.id, vs.sort_order, vs.is_active
      from public.vehicle_states vs
     where vs.is_logistics_phase and not vs.is_final
  )
  select lv.id, lv.current_state_id
    from public.logistics_vehicles lv, params p
   where lv.deleted_at is null
     and lv.current_state_id in (select c.id from chain c)
     -- `p_state_ids` acota el universo a las fases elegidas en el filtro
     -- (`?fase=`). NULL = toda la cadena, que es lo que pide la cinta de La
     -- cadena: §E.2 manda mostrar siempre las 12 fases con su cero, y filtrar
     -- por fase no cambia cuántos vehículos hay en cada una. La tarjeta de
     -- Medición sí lo pasa, porque su denominador es el filtro activo.
     and (p_state_ids is null or lv.current_state_id = any(p_state_ids))
     -- El ámbito del asesor como PREDICADO, reusando la vista que YA lo
     -- define: una sola definición de «quién ve qué», no una segunda copia.
     -- Y como BOOLEANO, nunca como uuid — mismo argumento que
     -- search_leads_scoped: un uuid ajeno convertiría esto en una sonda.
     -- `default true` a propósito: olvidar el parámetro recorta de más, nunca
     -- de menos (bug visible, no fuga).
     and (not coalesce(p_scoped, true)
          or exists (select 1 from public.logistics_vehicles_scoped s
                      where s.id = lv.id))
     and (p.q is null
          or lv.name ilike '%' || p.q || '%' escape '\'
          or lv.lot  ilike '%' || p.q || '%' escape '\'
          or lv.vin  ilike '%' || p.q || '%' escape '\')
     and (p_min_days is null
          or lv.state_entered_at <= now() - make_interval(days => p_min_days))
     -- 'none' es el centinela EMBARQUE_NONE/DECLARACION_NONE/AFORO_NONE de
     -- lib/logistics-filters.ts ("sin embarque" / "sin declaración" / "sin
     -- aforo"), no un uuid.
     and (p_shipment_id is null
          or (p_shipment_id =  'none' and lv.active_shipment_id is null)
          or (p_shipment_id <> 'none' and lv.active_shipment_id = p_shipment_id::uuid))
     and (p_declaration_id is null
          or (p_declaration_id =  'none' and lv.active_declaration_id is null)
          or (p_declaration_id <> 'none' and lv.active_declaration_id = p_declaration_id::uuid))
     and (p_aforo is null or cardinality(p_aforo) = 0
          or lv.active_declaration_aforo = any(p_aforo)
          or ('none' = any(p_aforo) and lv.active_declaration_aforo is null))
     and (p_pending_docs_only is null
          or (    p_pending_docs_only and lv.pending_docs_count >  0)
          or (not p_pending_docs_only and lv.pending_docs_count =  0));
$$;

ALTER FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) IS
'Los vehiculos de la cadena logistica que pasan los filtros activos, con su estado actual. Insumo compartido de logistics_chain_summary() y logistics_document_coverage(): existe para que el predicado de filtros tenga UNA sola implementacion en SQL, no una por agregado.

Sus predicados espejan uno a uno los de getLogisticsVehiclesList (queries/logistics-vehicles-list.ts). Si divergen, el encabezado de grupo de La cadena deja de cerrar con las filas que tiene debajo, y el meter de Medicion deja de cerrar con los dos. La red es el comparador TS-contra-SQL de scripts/verify-chain-scale.ts, no este comentario.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso es SECURITY INVOKER: corre sobre logistics_vehicles / logistics_vehicles_scoped (las dos security_invoker), asi que el recorte del asesor lo aplica la MISMA definicion que recorta las filas de la lista. Con DEFINER pasaria lo contrario: logistics_vehicles_scoped avisa en su propio COMMENT que leida sin la identidad del llamante degenera en "todo vehiculo con lead vivo".

El ambito es un BOOLEANO y no un uuid, por el mismo motivo que search_leads_scoped: un uuid ajeno convertiria esto en una sonda. p_scoped default true — olvidarlo recorta de mas, nunca de menos.';

REVOKE ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 3. `logistics_chain_summary()` — el agregado por fase de La cadena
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
    select r.id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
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
    select v.vehicle_id as blocked_vehicle_id
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id
     where np.to_id is not null
       and exists (
         select 1
           from public.vehicle_state_requirements r
          where r.state_id = np.to_id
            and r.is_blocking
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

La agrupacion es por FASE ACTUAL del vehiculo. logistics_document_coverage() descompone los mismos vehiculos por ETAPA EXIGIDA, que es otra pregunta; los totales coinciden, las filas no.';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

COMMIT;

BEGIN;

-- -----------------------------------------------------------------------------
-- 4. `logistics_document_coverage()` — el meter por etapa de Medición
-- -----------------------------------------------------------------------------
-- Misma pregunta documental, OTRA descomposición: acá la fila es la ETAPA QUE
-- EXIGE el documento y el denominador son los vehículos que ya la alcanzaron
-- (`sort_order del estado actual >= sort_order de la etapa`), que es lo que la
-- tarjeta «Cobertura documental» viene mostrando. Los totales coinciden con
-- logistics_chain_summary(); las filas no, y no tienen por qué.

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
    select r.id, r.state_id as stage_id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where p_state_ids is null or r.state_id = any(p_state_ids)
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

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion.';

REVOKE ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_coverage(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

COMMIT;
