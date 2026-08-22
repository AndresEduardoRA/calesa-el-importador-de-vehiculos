-- =============================================================================
-- 20260822120000 — Colores de estado logístico: desempate + croma
-- -----------------------------------------------------------------------------
-- Dos bugs de datos heredados en `vehicle_states`, detectados corriendo el
-- validador de paleta de la skill `dataviz` (color = punto de identidad junto
-- al StatePill, no relleno de gráfico — ver docs/logistica-redesign.md 2.2.3):
--
--   1. "En chapería (Chile)" (sort_order 42) y "Alistamiento / preparación
--      final" (sort_order 85) comparten el mismo `#0891b2` exacto. En el
--      tablero son dos columnas distintas con el mismo StatePill.
--   2. "RUAT en trámite" (sort_order 54) es `#a3a3a3`: croma 0, el validador
--      lo marca "reads gray" — no distinguible como estado en ningún uso
--      categórico.
--
-- Se cambia la fila más reciente de cada par/problema, no la más antigua:
-- "En chapería (Chile)" conserva `#0891b2` sin cambios.
--
-- Espejo en `supabase/seed/03_logistica.sql` (mismas 2 filas, mismos colores).
-- =============================================================================

UPDATE public.vehicle_states
   SET color = '#8b5cf6'
 WHERE id = 'b0000000-0000-0000-0000-000000000008'; -- Alistamiento / preparación final

UPDATE public.vehicle_states
   SET color = '#6366f1'
 WHERE id = 'b0000000-0000-0000-0000-000000000024'; -- RUAT en trámite
