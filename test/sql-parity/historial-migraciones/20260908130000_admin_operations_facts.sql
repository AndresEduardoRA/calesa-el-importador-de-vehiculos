-- =============================================================================
-- 20260908130000 — `getAdminOperations`: el mismo patrón, la cuarta vez
-- -----------------------------------------------------------------------------
-- Cierra la Deuda abierta §2.1 de docs/logistica-redesign-v2.md.
--
-- EL PROBLEMA. `dashboard/queries/admin-operations.ts` acotaba el universo con
-- `VEHICLE_SCAN_LIMIT = 200` y después hacía CINCO `.in('vehicle_id', <200
-- uuids>)` distintos (historial de estado, documentos por revisar, documentos
-- aprobados, embarque activo, declaración activa). Medido contra este mismo
-- stack (§E.5: ~8 KiB de línea de request en Kong, ~220 uuids), 200 sobrevive
-- por poco y por casualidad — no está roto hoy, pero cualquiera de estas tres
-- cosas lo tira: subir VEHICLE_SCAN_LIMIT, agregar una columna a alguno de los
-- cinco `select`, o que el path crezca. Y no avisa: da 200 hasta el uuid exacto
-- en que empieza a dar 414.
--
-- EL ARREGLO. El mismo patrón que ya se aplicó cuatro veces (Decisión 7):
-- `logistics_chain_scope`/`logistics_document_coverage` (G4),
-- `logistics_inbox_facts` (G6), `logistics_customs_tax_status` (G8),
-- `logistics_document_task_facts` (G9). Un RPC `SECURITY INVOKER` que resuelve
-- el universo EN SQL (no recibe una lista de ids: recibe el tope de escaneo
-- como argumento) y devuelve un renglón por vehículo con todo lo que
-- `getAdminOperations` necesita. Un `.rpc()` viaja por POST con los argumentos
-- en el body, así que la request es de tamaño constante y el techo de la línea
-- de request deja de estar en el camino por construcción — no se aleja,
-- desaparece.
--
-- QUÉ VIVE ACÁ Y QUÉ NO. Acá vive la SELECCIÓN del universo (200 más
-- recientemente actualizados en fase de tablero) y los HECHOS ya unidos
-- (estado, entrada a fase, documentos pendientes/aprobados, embarque y
-- declaración activos). NO vive acá la derivación de señales
-- (`blocked`/`stale`/`eta_due`/`tax_due`) ni `computeTransitionBlock`: esa
-- regla de negocio sigue en TypeScript, con un solo dueño
-- (`features/logistica/lib/state-transition.ts`), igual que
-- `assignDocumentTaskBucket` se quedó en TypeScript cuando G9 hizo lo mismo
-- con Archivos.
--
-- REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un
-- permiso, o para operar sobre una fila que el llamante nombró por id. Nunca
-- para devolver un conjunto que el llamante no nombró. Por eso esta función es
-- SECURITY INVOKER: corre sobre `logistics_vehicles` (security_invoker) para
-- `state_entered_at`/`pending_docs_count`/`active_shipment_id`/
-- `active_declaration_id` — la MISMA definición que ya usan La cadena, la
-- Bandeja y Archivos, no una quinta copia — y sobre `vehicles`/
-- `vehicle_documents`/`shipments`/`customs_declarations` directo, cuya RLS
-- decide sola qué ve el llamante. `getAdminOperations` ya documentaba "sin
-- scoping de asesor a propósito: esta vista solo se renderiza con perspectiva
-- admin/owner, y la RLS (logistics.read.all) evalúa el rol real" — sigue
-- siendo así: el INVOKER no cambia esa decisión, solo saca el escaneo de
-- TypeScript.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.logistics_admin_operations_facts(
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
  shipment_id               uuid,
  shipment_reference        text,
  shipment_status           text,
  shipment_departure_at     timestamptz,
  shipment_eta              timestamptz,
  shipment_arrived_at       timestamptz,
  declaration_id            uuid,
  declaration_dui_number    text,
  declaration_aforo_channel text,
  declaration_tax_due_date  date,
  total_in_phase            bigint
)
LANGUAGE sql STABLE
AS $$
  with board as (
    -- `is_logistics_phase ∧ is_active ∧ ¬is_final`: las 12 fases de tablero,
    -- espejo textual de isBoardPhaseState() (lib/board-phases.ts) y del mismo
    -- CTE `board` que ya usan logistics_chain_summary(), logistics_inbox_facts()
    -- y logistics_document_task_facts(). getAdminOperations usaba
    -- getBoardPhaseStates(), que filtra con ese mismo predicado en JS.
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
  -- recientemente actualizados primero — mismo criterio que
  -- `.order('updated_at', {ascending: false}).limit(VEHICLE_SCAN_LIMIT)`. El
  -- desempate por id es nuevo (el código viejo no lo tenía) y no cambia qué
  -- vehículos entran en un empate real de `updated_at`, solo hace el orden
  -- determinista.
  scan as (
    select lv.id, lv.lot, lv.name, lv.current_state_id, lv.created_at,
           lv.state_entered_at, lv.pending_docs_count, lv.active_shipment_id,
           lv.active_declaration_id, v.updated_at
      from public.logistics_vehicles lv
      join public.vehicles v on v.id = lv.id
     where lv.deleted_at is null
       and lv.current_state_id in (select id from board)
     order by v.updated_at desc, lv.id
     limit greatest(p_scan_limit, 0)
  ),
  approved as (
    -- Tipos de documento con ALGÚN documento aprobado y no borrado — mismo
    -- predicado que `approvedTypesByVehicle` en admin-operations.ts, que a su
    -- vez espeja lib/document-progress.ts. Acotado al universo ya resuelto por
    -- `scan`, no a una lista de ids que viaja desde TypeScript.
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
    sh.id, sh.reference, sh.status, sh.departure_at, sh.eta, sh.arrived_at,
    cd.id, cd.dui_number, cd.aforo_channel, cd.tax_due_date,
    t.n
  from scan s
  left join approved a on a.vehicle_id = s.id
  left join public.shipments sh on sh.id = s.active_shipment_id
  left join public.customs_declarations cd on cd.id = s.active_declaration_id
  cross join total t
  order by s.updated_at desc, s.id;
$$;

ALTER FUNCTION public.logistics_admin_operations_facts(integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_admin_operations_facts(integer) IS
'Universo escaneado por el panel de operaciones del admin (dashboard/queries/admin-operations.ts#getAdminOperations): hasta p_scan_limit vehiculos en fase de tablero, los mas recientemente actualizados primero, con estado actual, entrada a fase, documentos pendientes/aprobados y embarque/declaracion activos ya resueltos. total_in_phase va en cada fila (mismo patron que scope_vehicles de logistics_document_coverage()) y es cuantos vehiculos hay en fase de tablero en TOTAL, no solo los escaneados — es lo que alimenta scanTruncated.

NO decide ninguna senal (blocked/stale/eta_due/tax_due) ni corre computeTransitionBlock: esa regla de negocio se queda en TypeScript, con un solo dueno, igual que assignDocumentTaskBucket se quedo en TypeScript cuando logistics_document_task_facts() salio a SQL.

REEMPLAZA UN ESCANEO QUE SOBREVIVIA POR POCO. Hasta esta migracion, getAdminOperations resolvia el universo en TypeScript (VEHICLE_SCAN_LIMIT = 200 vehiculos) y despues hacia CINCO `.in(vehicle_id, <200 uuids>)` distintos para historial, documentos pendientes, documentos aprobados, embarque activo y declaracion activa. Contra este stack el techo esta en la LINEA DE REQUEST (~8 KiB del buffer de nginx dentro de Kong, ~220 uuids segun el path — ver el COMMENT de logistics_chain_scope()): 200 sobrevivia por poco y por casualidad, sin ningun aviso si subia el escaneo o crecia un `select`. Un `.rpc()` viaja por POST con los argumentos en el body, asi que la request pasa a ser de tamano constante y el techo deja de estar en el camino por construccion.

SECURITY INVOKER: corre sobre logistics_vehicles (security_invoker), la MISMA definicion que ya usan La cadena, la Bandeja del dia y Archivos por tareas para state_entered_at/pending_docs_count/active_shipment_id/active_declaration_id — no una quinta copia. vehicles/vehicle_documents/shipments/customs_declarations se leen directo: su RLS decide sola que ve el llamante, igual que decidia antes con las queries sueltas. getAdminOperations sigue sin scoping de asesor a proposito — se renderiza solo con perspectiva admin/owner, con logistics.read.all — y esta funcion no cambia esa decision.';

REVOKE ALL ON FUNCTION public.logistics_admin_operations_facts(integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(integer) TO service_role;

COMMIT;
