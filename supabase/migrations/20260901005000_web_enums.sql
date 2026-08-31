-- ═══════════════════════════════════════════════════════════════════════════
-- Valores de enum que consume la web pública
-- ═══════════════════════════════════════════════════════════════════════════
-- Va SOLA, sin nada que los use, por la lección ya aprendida en este repo:
-- ALTER TYPE ... ADD VALUE no puede usarse en la misma transacción que lo
-- consume (es exactamente por eso que 20260827020000 y 20260827020001 están
-- partidas). Las migraciones que siguen sí pueden referenciar estos valores.
-- ═══════════════════════════════════════════════════════════════════════════

-- Notificaciones de la campanita del CRM
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'web_contact_assigned';
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'web_contact_expiring';
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'web_contact_lost';

-- Bitácora (audit_logs). 'lead_password_changed' ya existe desde el dump
-- original y es el que corresponde para el cambio de clave del portal —
-- no se agrega uno nuevo para eso.
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'web_contact_assigned';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'web_contact_confirmed';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'web_contact_expired';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'portal_access_granted';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'portal_access_revoked';
ALTER TYPE "public"."log_action" ADD VALUE IF NOT EXISTS 'portal_login';
