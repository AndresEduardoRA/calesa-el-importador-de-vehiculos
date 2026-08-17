-- =============================================================================
-- 20260816120000 — Vista logistics_vehicles (+ 2 índices de soporte)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- La lista paginada de `/logistica` y el tablero de operaciones necesitan
-- filtrar y ordenar por "días en la fase actual". Ese valor NO es una columna:
-- se deriva de la última fila de `vehicle_state_history` cuyo `to_state_id`
-- coincide con `vehicles.current_state_id` (o de `vehicles.created_at` si el
-- vehículo nunca pasó por `change_vehicle_state()`).
--
-- Hoy eso se calcula en TypeScript, después de traer TODOS los vehículos en
-- fase logística (`queries/operations-board.ts`). Eso impide paginar del lado
-- del servidor, y además ya está roto:
--
--   · `operations-board.ts:130` trae los vehículos sin `limit` → PostgREST lo
--     trunca en `db-max-rows` (1000 por defecto) EN SILENCIO.
--   · `operations-board.ts:151` hace `.in('vehicle_id', vehicleIds)` con todos
--     esos ids en la query string. Medido contra este mismo stack (Kong →
--     PostgREST): 207 uuids devuelven 200, **209 devuelven 414 URI Too Long**.
--     O sea, el tablero se cae a los ~208 vehículos en la cadena logística.
--
-- Se evaluó resolverlo sin tocar la BD, invirtiendo el filtro: traer los ids
-- con actividad reciente y excluirlos con `.not('id','in',(…))`. La
-- equivalencia lógica es correcta, pero el set viaja en la URL y choca contra
-- ese mismo 414 a los ~208 ids — y antes de eso `db-max-rows` lo trunca, con lo
-- que el `.not(...)` deja pasar filas que debía filtrar, sin ningún error. Es
-- decir: la alternativa sin migración falla en silencio. Por eso esta vista.
--
-- Con `state_entered_at` como columna proyectada, "días en la fase" pasa a ser
-- un predicado SQL normal, compatible con `.range()` y `count: 'exact'`: sin
-- set de ids, sin URL, sin truncamiento, y con costo independiente del tamaño
-- del resultado.
--
-- PATRÓN: es el mismo de `public.quote_picker_vehicles` (ver
-- 20260812012809_remote_schema.sql:5770) — proyección `security_invoker` sobre
-- `vehicles` con columnas derivadas, SIN filtros propios (los pone el caller) y
-- con las columnas listadas explícitamente.
--
-- SEED: esta migración **no necesita espejo en `supabase/seed/`**, a diferencia
-- de `vehicle_states.is_logistics_phase` (que sí lo necesita, porque es un DATO
-- y `01_base.sql` hace TRUNCATE de esa tabla y la reinserta sin la bandera).
-- Una vista es un objeto de esquema: en `supabase db reset` las migraciones
-- corren ANTES que los seeds, y ninguno de los tres seeds hace `DROP` — solo
-- `TRUNCATE ... CASCADE`, que cascadea a tablas con FK, nunca a vistas. La
-- vista sobrevive los tres seeds intacta.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Índices de soporte
-- -----------------------------------------------------------------------------

-- El subquery de `state_entered_at` busca la última entrada al estado ACTUAL de
-- cada vehículo. `vehicle_state_history` solo tenía `idx_vsh_vehicle
-- (vehicle_id)` e `idx_vsh_changed (changed_at DESC)`: ninguno de los dos sirve
-- para "de este vehículo, hacia este estado, la más reciente" sin ordenar en
-- memoria. Este compuesto lo resuelve con un index-only scan de una fila.
CREATE INDEX IF NOT EXISTS idx_vsh_vehicle_state_changed
  ON public.vehicle_state_history (vehicle_id, to_state_id, changed_at DESC);

-- Espejo exacto de `idx_vehicle_documents_approved`, que ya existe con el mismo
-- criterio para el otro status que se consulta por vehículo. `pending_docs_count`
-- es además un filtro de la lista ("con documentos por revisar"), así que se
-- evalúa sobre el universo, no sobre una página.
CREATE INDEX IF NOT EXISTS idx_vehicle_documents_uploaded
  ON public.vehicle_documents (vehicle_id)
  WHERE (status = 'uploaded' AND deleted_at IS NULL);

-- -----------------------------------------------------------------------------
-- 2. La vista
-- -----------------------------------------------------------------------------
--
-- Columnas de `vehicles` listadas UNA POR UNA, nunca `v.*`: Postgres expande el
-- asterisco al crear la vista, así que una columna nueva en `vehicles` no
-- aparecería jamás acá y la vista quedaría desincronizada sin que nada avise.
-- Mismo criterio que `quote_picker_vehicles`.
--
-- Ojo al extender: `CREATE OR REPLACE VIEW` solo permite AGREGAR columnas al
-- final. Para reordenar o quitar hay que `DROP VIEW` primero, en su propia
-- migración.
--
-- `security_invoker = on`: la RLS de `vehicles`, `vehicle_state_history`,
-- `vehicle_documents`, `shipment_vehicles` y `customs_declaration_vehicles` se
-- evalúa con el rol REAL del usuario, igual que si consultara las tablas
-- directamente. Consecuencia deliberada: un asesor sin alcance sobre un
-- vehículo ve `pending_docs_count = 0` en vez del número real — exactamente lo
-- mismo que ve hoy, porque la query separada del tablero también pasa por RLS.
--
-- La vista NO filtra `deleted_at`: se expone la columna y filtra el caller,
-- igual que `quote_picker_vehicles`. Así sigue siendo una proyección pura.

CREATE OR REPLACE VIEW public.logistics_vehicles
WITH (security_invoker = 'on') AS
SELECT
  -- Identidad y columnas de `vehicles` que consumen la lista, el tablero y el
  -- drawer. Nada más: no es un espejo de la tabla.
  v.id,
  v.lot,
  v.name,
  v.vin,
  v.year,
  v.current_state_id,
  -- Resuelve el asesor responsable (lead_advisors) en una query aparte, sobre
  -- las filas ya paginadas — igual que hoy.
  v.current_lead_id,
  -- Lo necesita el recorte por rol del asesor (`created_by = auth.uid()`).
  v.created_by,
  -- Fallback de `state_entered_at`, y desempate estable de la paginación: sin
  -- un segundo criterio, dos vehículos con el mismo `state_entered_at` pueden
  -- alternar de página entre requests.
  v.created_at,
  v.deleted_at,

  -- Última entrada al estado ACTUAL. No alcanza con la fila más reciente del
  -- historial sin más: si `current_state_id` se reasignó alguna vez por fuera
  -- de `change_vehicle_state()` (pasó al jubilar estados, ver
  -- 20260731100002_logistics_repoint_retired_states.sql, que deliberadamente no
  -- tocó el historial), esa fila puede apuntar a un estado que ya no es el
  -- actual. Se filtra por `to_state_id` y se cae a `created_at` si ninguna
  -- coincide — misma regla, al carácter, que la que hoy vive en
  -- `operations-board.ts:194-205`.
  COALESCE(h.changed_at, v.created_at) AS state_entered_at,

  -- Embarque y declaración ACTIVOS. Ambas puentes tienen índice único parcial
  -- sobre (vehicle_id) WHERE removed_at IS NULL, así que es 1:1 garantizado por
  -- la BD: el subquery no puede devolver más de una fila.
  sv.shipment_id      AS active_shipment_id,
  cv.declaration_id   AS active_declaration_id,
  cd.aforo_channel    AS active_declaration_aforo,

  -- Documentos esperando aprobar o rechazar. Mismo criterio que
  -- `getVehicleLogisticsData.pendingReviewCount` y que `BoardVehicle.pendingDocsCount`.
  COALESCE(pd.pending_docs_count, 0) AS pending_docs_count

FROM public.vehicles v

LEFT JOIN LATERAL (
  SELECT hh.changed_at
    FROM public.vehicle_state_history hh
   WHERE hh.vehicle_id = v.id
     AND hh.to_state_id = v.current_state_id
   ORDER BY hh.changed_at DESC
   LIMIT 1
) h ON true

LEFT JOIN LATERAL (
  SELECT ssv.shipment_id
    FROM public.shipment_vehicles ssv
   WHERE ssv.vehicle_id = v.id
     AND ssv.removed_at IS NULL
   LIMIT 1
) sv ON true

LEFT JOIN LATERAL (
  SELECT ccv.declaration_id
    FROM public.customs_declaration_vehicles ccv
   WHERE ccv.vehicle_id = v.id
     AND ccv.removed_at IS NULL
   LIMIT 1
) cv ON true

LEFT JOIN public.customs_declarations cd
  ON cd.id = cv.declaration_id

LEFT JOIN LATERAL (
  SELECT count(*) AS pending_docs_count
    FROM public.vehicle_documents vd
   WHERE vd.vehicle_id = v.id
     AND vd.status = 'uploaded'
     AND vd.deleted_at IS NULL
) pd ON true;

ALTER VIEW public.logistics_vehicles OWNER TO postgres;

COMMENT ON VIEW public.logistics_vehicles IS
  'Proyección de vehículos para la lista paginada y el tablero de /logistica: columnas del vehículo mas state_entered_at (última entrada al estado actual, con fallback a created_at), embarque y declaración activos, canal de aforo y conteo de documentos por revisar. Sin filtros: eso lo hace la query layer. security_invoker: respeta la RLS del usuario.';

-- GRANT ALL (no solo SELECT) para "authenticated" es el mismo precedente que
-- `quote_picker_vehicles` (20260812012809_remote_schema.sql:10509): técnicamente
-- de más para una vista de solo lectura (INSERT/UPDATE/DELETE sobre una vista
-- sin regla propia fallan igual, PostgreSQL no tiene adónde escribirlos), pero
-- cambiarlo acá dejaría las dos vistas inconsistentes entre sí sin resolver la
-- deuda real. Se mantiene el patrón; ajustar ambas al mismo tiempo (GRANT
-- SELECT) queda pendiente como su propia migración, no de este cambio.
GRANT ALL ON TABLE public.logistics_vehicles TO "authenticated";
GRANT ALL ON TABLE public.logistics_vehicles TO "service_role";
