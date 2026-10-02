-- =============================================================================
-- 20261002250000 — Valor de log_action para borrar un repuesto
-- -----------------------------------------------------------------------------
-- B4b de docs/repuestos-y-flujos.md (§6.2, §12). La migración siguiente
-- (20261002260000) crea delete_part_item, que audita el borrado de un repuesto
-- en la misma transacción que lo borra.
--
-- Va SOLO en su archivo: un valor agregado con ALTER TYPE … ADD VALUE no se
-- puede USAR en la misma transacción que lo agrega (55P04), y la CLI aplica
-- cada archivo en una (misma razón que 20261002200000 y 20261002180000).
--
-- Comportamiento observable: ninguno. `pnpm gen:types` amplía la unión
-- Enums<'log_action'>, y ACTION_LABEL/ACTION_TONE (Record exhaustivos) no
-- compilan hasta que se agregue su etiqueta — a propósito.
--
-- Idempotente: ADD VALUE IF NOT EXISTS. Irreversible sin recrear el tipo.
-- =============================================================================

ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'part_item_deleted';
