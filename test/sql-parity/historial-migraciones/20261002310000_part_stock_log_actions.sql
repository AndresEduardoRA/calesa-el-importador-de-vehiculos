-- =============================================================================
-- 20261002310000 — Valores de log_action para el stock de repuestos
-- -----------------------------------------------------------------------------
-- B8 de docs/repuestos-y-flujos.md (§6.2, §12, decisión #6 de §14). La migración
-- siguiente (20261002320000) crea mark_part_item_surplus y move_part_item_to_project,
-- que auditan en la misma transacción que el cambio.
--
--   part_item_surplus_marked   un repuesto pasó a stock (surplus_at, con su nota)
--   part_item_project_moved    un repuesto salió del stock hacia otro proyecto
--                              (reasignado, o vendido suelto)
--
-- Verbos propios y no `part_item_state_changed`: ése dice «Fase del repuesto
-- cambiada» y el stock no cambia la fase. Ninguno termina en `_updated`, así que
-- features/actividad/lib/audit-summary.ts no intenta dibujar un diff campo a
-- campo y muestra el movimiento tal cual.
--
-- Va SOLO en su archivo: un valor agregado con ALTER TYPE … ADD VALUE no se puede
-- USAR en la misma transacción que lo agrega (55P04), y la CLI aplica cada archivo
-- en una (misma razón que 20261002200000, 20261002180000 y 20261002120000).
--
-- Comportamiento observable: ninguno. `pnpm gen:types` amplía la unión
-- Enums<'log_action'>, y ACTION_LABEL/ACTION_TONE (Record exhaustivos) no
-- compilan hasta que se agregue su etiqueta — a propósito.
--
-- Idempotente: ADD VALUE IF NOT EXISTS. Irreversible sin recrear el tipo.
-- =============================================================================

ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'part_item_surplus_marked';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'part_item_project_moved';
