-- =============================================================================
-- 20260801120002 — vehicle_states.is_logistics_phase
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Agrega public.vehicle_states.is_logistics_phase (default false).
--   · Backfill que reproduce EXACTAMENTE el conjunto de columnas que el
--     tablero de operaciones muestra hoy.
--
-- Por qué:
--   El tablero (src/features/logistica/lib/board-phases.ts) derivaba sus
--   columnas de una heurística explícitamente marcada como provisoria:
--   sort_order entre 30 y 85, más is_active y not is_final. Funciona hoy por
--   casualidad del orden sembrado y se rompe en silencio apenas alguien
--   reordene los estados o agregue uno nuevo desde configuración — que es
--   justamente lo que vehicle_states, siendo un catálogo editable, invita a
--   hacer. Con esta columna, "¿esta fase va al tablero?" pasa a ser un dato
--   del negocio en vez de una inferencia del rango numérico.
--
-- Nombre: se mantiene el prefijo is_* de las banderas que ya tiene la tabla
-- (is_initial, is_final, is_active). Se evaluó un enum phase_kind
-- ('logistics'|'sales') y se descartó: hoy solo hace falta separar un
-- subconjunto del resto, y un booleano no obliga a clasificar estados que no
-- son ni una cosa ni la otra (Cancelado, Subasta perdida).
--
-- ORTOGONALIDAD (decisión de diseño, importa para el backfill):
--   is_logistics_phase responde "¿esto es conceptualmente una fase del proceso
--   de importación?" — NO "¿se muestra en el tablero?". Son preguntas
--   distintas y se combinan en la query:
--     · is_logistics_phase → es una fase de importación
--     · is_active          → sigue vigente (un estado jubilado no puede ser
--                            destino de ninguna transición, ver 20260731090005)
--     · not is_final       → todavía hay algo que destrabar; un estado final
--                            está cerrado, no trabado
--   Por eso los tres estados jubilados que SÍ son logística conceptualmente
--   (…005 En tránsito, …006 En aduana, …007 Liberado de aduana) se marcan
--   is_logistics_phase = true aunque no se muestren: los filtra is_active, no
--   esta columna. Conflatir ambas cosas en un solo booleano haría que
--   reactivar un estado jubilado lo dejara fuera del tablero sin motivo
--   aparente.
--
-- El default es false a propósito: un estado nuevo creado desde configuración
-- no aparece en el tablero hasta que alguien lo marque explícitamente. Lo
-- contrario (default true) llenaría el tablero de columnas comerciales.
--
-- Qué asume:
--   · 20260731090005 (vehicle_states.is_active) aplicada.
--   · 20260731090007 / 20260731100001 (estados logísticos granulares
--     sembrados) aplicadas — si no lo están, el backfill por rango simplemente
--     marca menos filas y el explícito por id no encuentra nada: en ambos
--     casos es un no-op limpio, no un error.
--
-- Fuera de alcance: no se agrega índice. vehicle_states tiene 24 filas y se
-- lee entera en cada carga del tablero; un índice sobre un booleano acá sería
-- ruido.
--
-- Idempotente: add column if not exists + UPDATEs que convergen al mismo valor.
-- No modifica ninguna política RLS.
-- =============================================================================

ALTER TABLE "public"."vehicle_states"
  ADD COLUMN IF NOT EXISTS "is_logistics_phase" boolean DEFAULT false NOT NULL;


COMMENT ON COLUMN "public"."vehicle_states"."is_logistics_phase" IS
'true = el estado es una fase del proceso de importación (origen → marítimo → Chile → nacionalización → patio), y por lo tanto una columna candidata del tablero de operaciones. NO responde "¿se muestra hoy?": el tablero combina esta bandera con is_active (estado vigente) y not is_final (todavía hay algo que destrabar). Los estados comerciales posteriores a la entrega física (Reservado → Entregado), los finales (Subasta perdida, Cancelado) y los previos al remate (En subasta, Pendiente de resultado) van en false.';


-- -----------------------------------------------------------------------------
-- Backfill
-- -----------------------------------------------------------------------------
-- Paso 1 — reproduce la heurística vieja tal cual, para que el tablero muestre
-- exactamente las mismas columnas después de aplicar esta migración. Se hace
-- por rango (no por lista de ids) justamente para que el resultado sea el que
-- la heurística producía en ESTA base, sea cual sea.
UPDATE "public"."vehicle_states"
   SET "is_logistics_phase" = true
 WHERE "sort_order" BETWEEN 30 AND 85
   AND "is_active"
   AND NOT "is_final"
   AND NOT "is_logistics_phase";


-- Paso 2 — los tres estados jubilados que son logística conceptualmente (ver
-- ORTOGONALIDAD arriba). No cambia lo que el tablero muestra: is_active = false
-- los sigue excluyendo. Por id porque el paso 1 no puede alcanzarlos sin
-- ensuciar la condición.
UPDATE "public"."vehicle_states"
   SET "is_logistics_phase" = true
 WHERE "id" IN (
   'b0000000-0000-0000-0000-000000000005',  -- En tránsito (jubilado)
   'b0000000-0000-0000-0000-000000000006',  -- En aduana (jubilado)
   'b0000000-0000-0000-0000-000000000007'   -- Liberado de aduana (jubilado)
 )
   AND NOT "is_logistics_phase";


-- Resultado esperado sobre el catálogo sembrado (15 en true):
--   30 Subasta ganada · 32 Grúa a patio USA · 34 En patio/warehouse USA
--   36 Embarcado (naviera) · 38 Arribado a puerto Chile · 42 En chapería (Chile)
--   44 Chapería finalizada / control de calidad · 46 En tránsito terrestre a Bolivia
--   52 En nacionalización (aduana Bolivia) · 54 RUAT en trámite
--   80 En patio · 85 Alistamiento / preparación final
--   + los 3 jubilados (40 En tránsito, 50 En aduana, 60 Liberado de aduana)
-- De esos 15, el tablero muestra 12: los jubilados los filtra is_active.
