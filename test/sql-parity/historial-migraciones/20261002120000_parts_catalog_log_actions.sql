-- =============================================================================
-- 20261002120000 — Valores de log_action para los catálogos de repuestos
-- -----------------------------------------------------------------------------
-- B1 de docs/repuestos-y-flujos.md (§6.6, §12). La migración siguiente
-- (20261002130000) crea las RPC que editan los cinco catálogos propios de
-- repuestos (condición, vía, tipo de pieza, país de origen, tipo de
-- documento) y las audita. Los tres verbos son genéricos a propósito: las
-- cinco tablas comparten forma y se distinguen por `audit_logs.target_table`,
-- así que no hace falta un trío por catálogo (el catálogo de tipos de
-- documento de logística sí tiene el suyo, document_type_*, por historia).
--
-- Terminan en `_created` / `_updated` / `_deleted` para que /actividad y el
-- historial dibujen el diff campo por campo y el tono correcto (ver
-- features/actividad/lib/audit-summary.ts).
--
-- Va SOLO en su archivo: un valor agregado con ALTER TYPE … ADD VALUE no se
-- puede USAR en la misma transacción que lo agrega (55P04), y la CLI aplica
-- cada archivo en una (misma razón que 20260907140000 y 20261002100000).
--
-- Comportamiento observable: ninguno. `pnpm gen:types` amplía la unión
-- Enums<'log_action'>, y ACTION_LABEL/ACTION_TONE (Record exhaustivos) no
-- compilan hasta que se agregue su etiqueta — a propósito.
--
-- Idempotente: ADD VALUE IF NOT EXISTS. Irreversible sin recrear el tipo.
-- =============================================================================

ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'parts_catalog_created';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'parts_catalog_updated';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'parts_catalog_deleted';
