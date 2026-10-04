-- =============================================================================
-- 20261003220000 — Valores de log_action de las unidades China
-- -----------------------------------------------------------------------------
-- C2 de docs/flujos-por-origen.md (§2.2, §2.5, §10.4). La migración 20261003230000
-- crea las unidades China y sus RPC, que auditan en la misma transacción que
-- escriben:
--
--   china_unit_created        se creó una unidad desde una venta China (una fila por
--                             unidad, aunque la RPC cree varias de una vez)
--   china_unit_deleted        se borró una unidad que no tenía más historial que el
--                             de su alta
--   china_quote_units_set     se anotó (o se corrigió) cuántas unidades cubre una
--                             venta China: old_data y new_data llevan `units_count`
--   china_unit_state_changed  una unidad cambió de fase
--
-- `china_container_transport_updated` (la edición del transporte de un contenedor)
-- llega con C4, en su propia migración previa.
--
-- Van SOLOS en su archivo: un valor agregado con ALTER TYPE … ADD VALUE no se puede
-- USAR en la misma transacción que lo agrega (55P04), y la CLI aplica cada archivo en
-- una (misma razón que 20261003150000, 20261003130000 y 20261002180000).
--
-- Comportamiento observable: ninguno. `pnpm gen:types` amplía la unión
-- Enums<'log_action'>, y ACTION_LABEL/ACTION_TONE (Record exhaustivos) no compilan
-- hasta que se agregue su etiqueta — a propósito.
--
-- Idempotente: ADD VALUE IF NOT EXISTS. Irreversible sin recrear el tipo.
-- =============================================================================

ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'china_unit_created';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'china_unit_deleted';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'china_quote_units_set';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'china_unit_state_changed';
