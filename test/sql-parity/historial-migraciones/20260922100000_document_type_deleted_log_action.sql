-- =============================================================================
-- 20260922100000 — Verbo de auditoría para borrar tipos de documento
-- -----------------------------------------------------------------------------
-- Va en una migración propia porque PostgreSQL no permite usar con seguridad
-- un valor nuevo de enum dentro de la misma transacción que lo agrega. La RPC
-- que lo emite llega en la migración siguiente.
-- =============================================================================

ALTER TYPE "public"."log_action"
  ADD VALUE IF NOT EXISTS 'document_type_deleted';
