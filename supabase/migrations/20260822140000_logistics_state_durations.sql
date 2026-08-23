-- =============================================================================
-- 20260822140000 — Duración por etapa logística (2 vistas, sin índice nuevo)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- El panel de `/logistica` (docs/logistica-redesign.md §2.2.2, métrica #3)
-- muestra el **tiempo promedio por etapa contra su umbral**. Es la única de las
-- siete métricas del panel que no se puede resolver con lo que ya existe:
-- `logistics_vehicles` proyecta `state_entered_at`, o sea cuándo entró el
-- vehículo a su estado ACTUAL, y con eso alcanza para "vehículos trabados"
-- (métrica #1) pero no para la duración de las estadías ya terminadas.
--
-- Esa duración sale de emparejar cada fila de `vehicle_state_history` con la
-- siguiente del mismo vehículo (`LEAD` particionado por `vehicle_id`).
-- Calcularlo en TypeScript obliga a traer el historial completo al servidor de
-- Next — exactamente el error que corrigió 20260816120000_logistics_vehicles_view.sql
-- (ver ahí el detalle del `db-max-rows` silencioso y del 414 de PostgREST).
-- Acá el historial no sale nunca de Postgres: la vista agregada devuelve una
-- fila por estado, ~24 filas hoy, y su cardinalidad NO crece con los vehículos.
--
-- POR QUÉ DOS VISTAS Y NO UNA
--
-- `logistics_state_spans` es el paso intermedio (una fila por estadía) y existe
-- porque una función ventana no se puede agregar en el mismo nivel de query.
-- No la consume TypeScript: la consume `logistics_state_durations`.
--
-- POR QUÉ NO SE CREA NINGÚN ÍNDICE
--
-- El diseño original preveía `(vehicle_id, changed_at) INCLUDE (to_state_id)`
-- para darle a la ventana su orden exacto. **Se midió y el planner no lo usa.**
-- Con datos sintéticos (5.000 y 50.000 vehículos × 8 transiciones, dentro de una
-- transacción revertida), el plan elegido es siempre el mismo con y sin el
-- índice: `Index Scan using idx_vsh_vehicle` + `Incremental Sort` (aprovecha que
-- `idx_vsh_vehicle` ya deja presorteado `vehicle_id`, y solo ordena
-- `changed_at, id` dentro de cada partición, que son ~8 filas).
--
--   40.013 filas  → 82-88 ms sin índice · 83-90 ms con índice
--  400.013 filas  → 749-782 ms sin índice · 741-750 ms con índice (2,3 MB)
--
-- Crearlo sería puro costo de escritura en `vehicle_state_history` a cambio de
-- nada. Si algún día el plan cambia, el índice está acá documentado.
--
-- LÍMITE DE ESCALA, MEDIDO Y EXPLÍCITO
--
-- El agregado es O(n) sobre el historial completo: no hay filtro que lo acote
-- sin romper el `LEAD` (filtrar filas ANTES de la ventana le daría a alguna
-- estadía el `exited_at` de otra). A 400k filas, el desglose es ~550 ms de scan
-- + ventana y ~200 ms de los dos `percentile_cont`, que fuerzan `GroupAggregate`
-- con un sort que se derrama a disco (12,5 MB con el `work_mem` por defecto).
-- Se midieron las dos salidas y ninguna cambia el orden de magnitud: sin
-- percentiles (HashAggregate) son 550 ms; con percentiles y `work_mem = 64MB`
-- (sin derrame) son 719 ms. Se conservan la mediana y el p90 a propósito: el
-- promedio de una duración es justo el estadístico que un outlier destruye (un
-- vehículo trabado 300 días), y la métrica #3 se usa para decidir cuál es el
-- cuello de botella.
--
-- Traducido a vehículos: ~85 ms con 5.000, ~750 ms con 50.000. Sirve de sobra
-- para el volumen actual y para un orden de magnitud más. Si se llega ahí, la
-- escalera siguiente es una vista MATERIALIZADA con refresh programado — no un
-- índice, y no partir la query.
--
-- SEED: no necesita espejo en `supabase/seed/`. Son objetos de esquema, no
-- datos; el mismo razonamiento de 20260816120000:40-46.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Vista de tramos — una fila por estadía (vehículo × visita a un estado)
-- -----------------------------------------------------------------------------
-- Tres decisiones de corrección, cada una con su porqué:
--
--   · El `WHERE v.deleted_at IS NULL` filtra por VEHÍCULO ENTERO, no por fila.
--     Las particiones que sobreviven quedan completas, así que ningún tramo
--     hereda el `exited_at` de otro. Un filtro por fila sí rompería el `LEAD`.
--   · Desempate por `h.id` en el ORDER BY de la ventana: dos transiciones con
--     el mismo `changed_at` darían un orden no determinista y duraciones que
--     cambian entre ejecuciones.
--   · Un vehículo puede REVISITAR un estado (rollback). Cada visita es su
--     propio tramo: el promedio de más abajo es por estadía, no por vehículo.
--
-- El último tramo de cada vehículo está ABIERTO (`is_open`): su `duration_days`
-- se mide contra `now()` y por eso la vista no es estable ni materializable
-- tal cual.
CREATE OR REPLACE VIEW public.logistics_state_spans
WITH (security_invoker = 'on') AS
SELECT
  h.vehicle_id,
  h.to_state_id                       AS state_id,
  h.changed_at                        AS entered_at,
  LEAD(h.changed_at) OVER w           AS exited_at,
  (LEAD(h.changed_at) OVER w) IS NULL AS is_open,
  EXTRACT(
    EPOCH FROM (COALESCE(LEAD(h.changed_at) OVER w, now()) - h.changed_at)
  ) / 86400.0                         AS duration_days
FROM public.vehicle_state_history h
JOIN public.vehicles v ON v.id = h.vehicle_id
WHERE v.deleted_at IS NULL
WINDOW w AS (PARTITION BY h.vehicle_id ORDER BY h.changed_at, h.id);

ALTER VIEW public.logistics_state_spans OWNER TO postgres;

COMMENT ON VIEW public.logistics_state_spans IS
  'Una fila por ESTADÍA: cada tránsito de vehicle_state_history emparejado con '
  'el siguiente del mismo vehículo (LEAD). El último tramo de cada vehículo '
  'queda abierto (is_open) y se mide contra now(). Excluye vehículos con '
  'deleted_at. Paso intermedio de logistics_state_durations — no consultar '
  'desde la app: devuelve el historial entero.';

-- -----------------------------------------------------------------------------
-- 2. Vista agregada — una fila por estado. Es la que consume la app.
-- -----------------------------------------------------------------------------
-- Los promedios cuentan SOLO estadías cerradas. Incluir las abiertas sesgaría
-- el número hacia abajo: un vehículo que lleva 2 días en un estado cuyo
-- promedio real es 20 no dice que la etapa dure 2 días, dice que la observación
-- está censurada. Las abiertas se exponen aparte, en `open_spans`.
--
-- Un solo GROUP BY con FILTER, NO un JOIN LATERAL por estado: el LATERAL
-- recalcularía la ventana una vez por estado (24 barridos del historial).
--
-- LEFT JOIN desde `vehicle_states`: un estado por el que todavía no pasó nadie
-- aparece con closed_spans = 0 y avg_days NULL. El gráfico necesita sus 12
-- barras aunque alguna esté vacía; si la vista las omitiera, el eje cambiaría
-- de largo según los datos.
--
-- Sin filtro propio por is_logistics_phase / is_active: los expone como
-- columnas y filtra quien consulta, igual que logistics_vehicles.
CREATE OR REPLACE VIEW public.logistics_state_durations
WITH (security_invoker = 'on') AS
WITH agg AS (
  SELECT
    sp.state_id,
    count(*) FILTER (WHERE NOT sp.is_open)              AS closed_spans,
    count(*) FILTER (WHERE sp.is_open)                  AS open_spans,
    avg(sp.duration_days) FILTER (WHERE NOT sp.is_open) AS avg_days,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY sp.duration_days)
      FILTER (WHERE NOT sp.is_open)                     AS median_days,
    percentile_cont(0.9) WITHIN GROUP (ORDER BY sp.duration_days)
      FILTER (WHERE NOT sp.is_open)                     AS p90_days,
    max(sp.duration_days) FILTER (WHERE NOT sp.is_open) AS max_days
  FROM public.logistics_state_spans sp
  GROUP BY sp.state_id
)
SELECT
  s.id                              AS state_id,
  s.name                            AS state_name,
  s.sort_order,
  s.color,
  s.stale_after_days,
  s.is_logistics_phase,
  s.is_active,
  COALESCE(a.closed_spans, 0)       AS closed_spans,
  COALESCE(a.open_spans, 0)         AS open_spans,
  round(a.avg_days::numeric, 2)     AS avg_days,
  round(a.median_days::numeric, 2)  AS median_days,
  round(a.p90_days::numeric, 2)     AS p90_days,
  round(a.max_days::numeric, 2)     AS max_days
FROM public.vehicle_states s
LEFT JOIN agg a ON a.state_id = s.id;

ALTER VIEW public.logistics_state_durations OWNER TO postgres;

COMMENT ON VIEW public.logistics_state_durations IS
  'Métrica #3 del panel de logística: duración por etapa. Una fila por estado '
  'de vehicle_states (cardinalidad fija, no crece con los vehículos). Los '
  'estadísticos (avg/median/p90/max en DÍAS) cubren solo estadías CERRADAS; '
  'las abiertas se cuentan en open_spans. stale_after_days viene del estado y '
  'es la marca de referencia contra la que se lee el promedio. Excluye '
  'vehículos con deleted_at y vehículos sin ninguna fila de historial.';

-- -----------------------------------------------------------------------------
-- 3. Grants
-- -----------------------------------------------------------------------------
-- Solo SELECT: ninguna de las dos es actualizable y GRANT ALL diría otra cosa.
-- Ambas lo necesitan: con `security_invoker` la vista agregada lee la de tramos
-- con los permisos de quien consulta, no con los del owner.
--
-- El recorte a owner/admin NO vive acá — vive en el gate del route group
-- (src/app/(logistica)/layout.tsx) y lo repite la query
-- (features/logistica/queries/logistics-metrics.ts). Estas vistas no exponen
-- nada por vehículo: son agregados por etapa sobre datos que
-- `vehicle_state_history` ya deja leer a cualquier autenticado
-- (policy "vehicle_state_history: leer autenticado", USING (true)).
GRANT SELECT ON TABLE public.logistics_state_spans     TO "authenticated";
GRANT SELECT ON TABLE public.logistics_state_spans     TO "service_role";
GRANT SELECT ON TABLE public.logistics_state_durations TO "authenticated";
GRANT SELECT ON TABLE public.logistics_state_durations TO "service_role";
