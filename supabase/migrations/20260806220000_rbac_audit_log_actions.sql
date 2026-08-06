-- =============================================================================
-- 20260806220000 — RBAC: valores de log_action para las operaciones de RBAC
-- -----------------------------------------------------------------------------
-- Implementa §9.2 punto 4 de docs/rbac/00-diseno-rbac.md:
--
--   "Cada operación de RBAC escribe en audit_logs. Ya existe la acción
--    user_role_changed; hay que agregar role_created, role_deleted,
--    role_permissions_changed, user_role_granted, user_role_revoked.
--    SIN ESTO, LA RECUPERACIÓN DE §9.4 ES A CIEGAS — no habría forma de saber
--    qué había antes."
--
-- POR QUÉ ESTO VA EN UN ARCHIVO APARTE Y NO DENTRO DE 20260806220001
--
--   Desde PostgreSQL 12 `ALTER TYPE … ADD VALUE` SÍ puede ejecutarse dentro de
--   un bloque de transacción, pero el valor nuevo NO puede USARSE en la misma
--   transacción: PostgreSQL levanta
--       55P04  unsafe use of new value "…" of enum type log_action
--   La CLI de Supabase aplica cada archivo de migración dentro de UNA
--   transacción, así que la migración que crea las RPC —que además se
--   autoverifica insertando en audit_logs con estas acciones— no puede ser la
--   misma que las agrega. Dos archivos es la forma soportada de hacerlo.
--
-- POR QUÉ role_updated NO ESTÁ EN LA LISTA DE §9.2
--   Porque el diseño no separa "editar los metadatos de un rol" (nombre,
--   descripción, color, orden) de "editar sus permisos". La implementación sí
--   los separa —son dos RPC con dos gates distintos— y por lo tanto necesita
--   dos acciones distintas, o la auditoría no distinguiría un renombre de un
--   cambio de capacidades.
--
-- Comportamiento observable esperado: NINGUNO. Agregar valores a un enum no
-- cambia ninguna política, ningún dato y ninguna función. La única
-- consecuencia fuera de la base es que `pnpm gen:types` amplía la unión
-- Enums<'log_action'> en src/types/database.generated.ts.
--
-- Idempotente: ADD VALUE IF NOT EXISTS.
--
-- REVERSIÓN: PostgreSQL NO permite eliminar valores de un enum. Revertir exige
-- recrear el tipo entero (crear log_action_new, ALTER TABLE audit_logs ALTER
-- COLUMN action TYPE …, DROP TYPE viejo). Es el costo conocido de los enums y
-- la razón por la que estos seis valores se agregan de una sola vez, después
-- de haber fijado las seis operaciones de escritura del RBAC.
-- =============================================================================

ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'role_created';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'role_updated';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'role_deleted';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'role_permissions_changed';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'user_role_granted';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'user_role_revoked';
