-- =============================================================================
-- 20260823120000 — Alcance del asesor en SQL: `logistics_vehicles_scoped`
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- El recorte por asesor sobre vehículos de logística NO es RLS: la política de
-- `vehicles` es `vehicles: leer todos autenticado` → USING (deleted_at IS NULL).
-- Lo único que limitaba a un asesor a sus vehículos era un `.or()` armado en
-- TypeScript (`features/logistica/lib/vehicle-scope.ts`) con TODOS los ids de
-- sus leads y de sus vínculos:
--
--   created_by.eq.<uid>,current_lead_id.in.(<N leads>),id.in.(<M vinculados>)
--
-- Sin cota. Es el mismo patrón que rompió el tablero y que cerró
-- 20260816120000_logistics_vehicles_view.sql para el historial, sobreviviendo
-- en el último rincón del módulo. Medido contra ESTE stack (Kong + PostgREST
-- 14.5, agosto 2026), con un asesor de 404 leads y 550 vehículos accesibles:
--
--   217 uuids → query string 8.143 B → HTTP 200   ← el último que pasa
--   218 uuids → query string 8.177 B → HTTP 414 URI Too Long
--   404 uuids → query string 15.271 B → HTTP 414
--
-- No es una lista truncada: es un error. Un asesor con más de ~217 leads no
-- veía "menos vehículos", veía el tablero **vacío**. Y el 414 pegaba dos veces,
-- porque la lectura que alimentaba el filtro (`vehicle_leads` con
-- `.in('lead_id', <404 ids>)`, 14.997 B) fallaba antes que la query final.
--
-- Debajo del 414 hay un segundo techo, más silencioso: esas dos lecturas no
-- paginan y PostgREST corta en `db-max-rows = 1000`. Un asesor con más de 1.000
-- leads —o más de 1.000 vínculos activos— perdía vehículos sin ningún error.
--
-- Esta vista es el MISMO predicado, en SQL: sin URL, sin techo, y sin las dos
-- lecturas previas.
--
-- POR QUÉ UNA VISTA Y NO UN RPC NI UNA POLÍTICA
--
-- · **RPC**: los dos consumidores encadenan filtros dinámicos sobre PostgREST
--   (fase, aforo, embarque, DUI, búsqueda, docs pendientes, orden triple,
--   `range`, `count: 'exact'`). Un RPC obliga a reimplementar todo eso en SQL o
--   a pasar una docena de parámetros, o sea a cambiar el contrato de datos de
--   la app para arreglar un cálculo de alcance. Con una vista, cada filtro
--   sigue siendo el mismo: lo único que cambia es de qué relación se lee.
-- · **Columna booleana en `logistics_vehicles`**: la pagarían TODOS sus
--   consumidores (métricas, carpetas, drawer), no solo los dos que recortan.
--   Una vista aparte deja `logistics_vehicles` intacta.
-- · **Apretar la RLS de `vehicles`**: esa política es global. Tocarla cambia lo
--   que un asesor ve en leads, cotizaciones, catálogo e inventario. Sería
--   cambiar el alcance, no cómo se calcula.
-- · **Reusar `can_access_vehicle_logistics()`**: tentador y equivocado. Esa
--   función usa `can_access_lead()`, que NO tiene la rama `created_by =
--   auth.uid()` que sí tiene la policy `leads: leer`, y no mira
--   `leads.deleted_at`. Define OTRO conjunto. Acá se replica la policy `leads:
--   leer` leyendo `public.leads` de verdad, que es lo que hacía el TypeScript.
--
-- EL ALCANCE NO CAMBIA — Y DÓNDE SÍ CAMBIA
--
-- Rama por rama, esta vista es el conjunto que armaba el TypeScript:
--   created_by.eq.<profile.id>       ≡  lv.created_by = auth.uid()
--   from('leads').select('id')       ≡  SELECT id FROM public.leads   (misma RLS)
--   vehicle_leads bajo su RLS + .in  ≡  EXISTS(...) bajo la misma RLS
-- Se verificó con EXCEPT en las dos direcciones, por asesor: 0 y 0.
--
-- La ÚNICA diferencia es la de arriba, y es a favor: donde antes había 414 o
-- truncamiento a 1.000, ahora está el conjunto completo. El asesor pasa a ver
-- vehículos **a los que siempre tuvo derecho** — nunca uno de más.
--
-- El gate de rol NO se mueve acá. La vista no tiene ninguna cláusula de rol ni
-- de permiso a propósito: sigue siendo TypeScript quien elige
-- `role === 'advisor' ? scoped : base`, contra el rol REAL (`requireProfile()`),
-- perspective-blind, igual que antes. Meter `has_permission('logistics.read.all')`
-- acá adentro haría que un rol aditivo futuro caiga de un lado distinto del que
-- cae hoy.
--
-- LÍMITE DE ESCALA, MEDIDO Y EXPLÍCITO
--
-- El predicado se planifica como dos SubPlan HASHEADOS (uno por cada
-- `IN (SELECT id FROM leads)`): se evalúan UNA vez por statement y después se
-- prueban por fila. O sea, exactamente el algoritmo que corría el TypeScript
-- —armar los conjuntos de ids una vez y testear contra ellos— pero adentro de
-- Postgres y sin URL en el medio. Se probó la variante con EXISTS correlacionado
-- y con join a `leads`: el planner produce el mismo plan.
--
-- El costo que sí sube es la CANTIDAD de veces que se paga el scan RLS de
-- `leads`: antes una vez por request, ahora una vez por statement, y el tablero
-- dispara hasta 15 columnas en paralelo más la de existencia. Ese scan es el
-- término dominante y es lineal en los leads VISIBLES al asesor, porque la
-- policy `leads: leer` llama a `can_access_lead()` por fila y no hay índice que
-- sirva para eso. Medido (EXPLAIN ANALYZE de una columna del tablero, 25 filas,
-- con 558 vehículos; los leads extra se insertaron en transacciones revertidas):
--
--      404 leads →  12 ms  (de los cuales  5 ms el scan de `leads`)
--    4.004 leads →  54 ms  (de los cuales 45 ms el scan de `leads`)
--   40.004 leads → 433 ms  (de los cuales 410 ms el scan de `leads`)
--
-- O sea ~10 µs por lead visible, por statement. Hasta unos pocos miles de leads
-- por asesor no se nota; el orden de magnitud siguiente sí. Para referencia, la
-- misma columna leída por un admin (relación base, sin predicado) son ~6 ms.
--
-- Si algún día eso midiera mal, la salida NO es copiar la policy de `leads`
-- dentro de la vista (dos fuentes de verdad para el mismo permiso, justo lo que
-- este archivo evita), sino atacar `can_access_lead()` por fila o reducir la
-- cantidad de statements por carga.
--
-- NO SE CREA NINGÚN ÍNDICE
--
-- `= ANY (hashed SubPlan)` no es indexable, así que las tres ramas del OR nunca
-- pueden convertirse en un BitmapOr: da igual qué índice haya. Y no hace falta,
-- porque quien maneja la query es `current_state_id` (`idx_vehicles_state`), y
-- el recorte queda de post-filtro sobre una fase. Los subplans ya usan
-- `idx_vl_lead` y `idx_la_active`.
--
-- SEED: no necesita espejo en supabase/seed/. Los objetos de esquema sobreviven
-- al TRUNCATE del reset; solo las migraciones de DATOS necesitan espejo.
-- =============================================================================

-- 1. La invariante de la que depende todo esto.
--
-- ⚠ `logistics_vehicles_scoped` recorta SOLO mientras las DOS vistas sean
-- `security_invoker`. Si a alguna se le cae la bandera, `checkAsUser` pasa a ser
-- el dueño (`postgres`, que es BYPASSRLS), los sub-SELECT de `leads` y
-- `vehicle_leads` dejan de estar recortados por RLS y esta vista devuelve la
-- tabla ENTERA sin fallar ni avisar. Hoy `logistics_vehicles` ya la tiene: el
-- ALTER de abajo es un no-op, y está para dejar la dependencia escrita en el
-- mismo archivo que la necesita.
ALTER VIEW public.logistics_vehicles SET (security_invoker = on);

-- 2. La vista.
--
-- Las 15 columnas son las MISMAS de `logistics_vehicles`, en el mismo orden, y
-- tienen que seguir siéndolo: `postgrest-js` resuelve el `select` contra la
-- UNIÓN de los dos Row cuando el nombre de relación es una unión de literales
-- (`from(scoped ? 'a' : 'b')`), así que una columna que exista en una sola
-- envenena el tipo de la fila. La buena noticia es que eso convierte el desvío
-- en un error de compilación; la mala es que el mensaje culpa a la vista
-- equivocada. Si `logistics_vehicles` gana una columna, agregarla acá también.
--
-- Nunca `lv.*`: Postgres expande el asterisco al crear la vista y la deja
-- desincronizada en silencio (mismo criterio que 20260816120000).
--
-- No filtra `deleted_at`: proyección pura, filtra el caller — igual que
-- `logistics_vehicles`.
CREATE OR REPLACE VIEW public.logistics_vehicles_scoped
WITH (security_invoker = 'on') AS
SELECT
  lv.id,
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
  lv.active_shipment_id,
  lv.active_declaration_id,
  lv.active_declaration_aforo,
  lv.pending_docs_count
FROM public.logistics_vehicles lv
WHERE
  -- Rama 1: lo registró él.
  lv.created_by = auth.uid()
  -- Rama 2: el vehículo apunta a un lead que él ve (policy `leads: leer`, que
  -- ya incluye `deleted_at IS NULL` y la rama `created_by = auth.uid()`).
  OR lv.current_lead_id IN (SELECT id FROM public.leads)
  -- Rama 3: vínculo activo con uno de esos leads. El sub-SELECT sobre
  -- `vehicle_leads` también corre bajo la RLS del caller
  -- (`vehicle_leads: leer` → can_access_lead), igual que la lectura que hacía
  -- el TypeScript.
  OR EXISTS (
    SELECT 1
    FROM public.vehicle_leads vl
    WHERE vl.vehicle_id = lv.id
      AND vl.is_active
      AND vl.lead_id IN (SELECT id FROM public.leads)
  );

ALTER VIEW public.logistics_vehicles_scoped OWNER TO postgres;

COMMENT ON VIEW public.logistics_vehicles_scoped IS
  'Subconjunto de logistics_vehicles accesible al asesor que consulta: los que él registró, los de sus leads, y los vinculados a sus leads. Reemplaza el `.or()` sin cota que armaba features/logistica/lib/vehicle-scope.ts y que daba 414 URI Too Long a partir de 218 uuids. NO decide el rol: admin/owner leen logistics_vehicles directo, y esa decisión vive en TypeScript contra el rol real. ⚠ Recorta solo mientras esta vista Y logistics_vehicles sean security_invoker. ⚠ NO leerla con service_role (BYPASSRLS y auth.uid() NULL: degenera en "todo vehículo con lead vivo"). ⚠ Sus 15 columnas tienen que ser siempre las mismas que logistics_vehicles.';

-- 3. Grants. Solo SELECT (precedente 20260822140000): no es actualizable y
-- GRANT ALL diría lo contrario. `service_role` lo recibe por consistencia con
-- el resto del esquema, con el ⚠ de arriba: para esa clave la vista no es un
-- alcance.
GRANT SELECT ON TABLE public.logistics_vehicles_scoped TO "authenticated";
GRANT SELECT ON TABLE public.logistics_vehicles_scoped TO "service_role";
