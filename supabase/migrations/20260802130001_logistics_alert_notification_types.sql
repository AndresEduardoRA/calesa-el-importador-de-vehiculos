-- =============================================================================
-- 20260802130001 — Valores nuevos de public.notification_type
-- -----------------------------------------------------------------------------
-- Qué hace:
--   Agrega los 4 valores que usan las alertas de logística (20260802130002).
--
-- POR QUÉ ESTÁ SOLO EN SU PROPIA MIGRACIÓN
-- ---------------------------------------------------------------------------
-- `ALTER TYPE ... ADD VALUE` se permite dentro de una transacción desde PG12,
-- pero el valor nuevo NO se puede USAR hasta que esa transacción commitee
-- (error "unsafe use of new value of enum type"). El CLI de Supabase corre
-- cada archivo de migración en su propia transacción, así que separar el
-- ALTER TYPE de las funciones que lo referencian es obligatorio, no
-- estilístico. Juntarlos falla en `supabase db reset`.
--
-- Por qué valores nuevos y no `general`
-- ---------------------------------------------------------------------------
-- Reusar 'general' rompería las dos cosas que hacen útil a esta tanda:
--   · El anti-spam deduplica por (recipient_id, type, ref_id) dentro de una
--     ventana. Con 'general' compartido, una alerta de ETA silenciaría la de
--     tributos del mismo embarque/declaración por pura colisión de tipo.
--   · `notificationTypeLabel` (src/lib/utils.ts) etiqueta la campanita por
--     tipo; todo caería en "General" y el usuario no sabría qué le llegó.
--
-- Nombres: se sigue la convención `<entidad>_<evento>` de los valores que ya
-- existen (auction_ending_soon, lead_inactive, payment_confirmed), sin prefijo
-- de módulo — el enum no lo usa en ningún valor previo.
--
-- Impacto en el push: el webhook (`src/app/api/push/webhook/route.ts`) pasa
-- `type` como string opaco al payload, sin switch ni validación, así que los
-- tipos nuevos no lo rompen. Sí obliga a agregar los 4 labels en
-- `notificationTypeLabel`, que es `Record<NotificationType, string>` —
-- exhaustivo, TypeScript falla si falta uno.
--
-- Idempotente: `ADD VALUE IF NOT EXISTS`.
-- =============================================================================

ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'expense_over_budget';
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'customs_tax_due';
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'vehicle_stalled';
ALTER TYPE "public"."notification_type" ADD VALUE IF NOT EXISTS 'shipment_eta_due';
