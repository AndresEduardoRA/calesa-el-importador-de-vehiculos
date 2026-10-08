-- Paso 5 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §4.4 y
-- §14; docs/DECISIONES.md, 2026-10-08), primera de dos: LOS DOS TIPOS DE NOTIFICACIÓN NUEVOS.
--
--   · document_expiring           — el aviso diario de notify_document_expiry() (un documento de un tipo
--                                    que vence entra en la ventana de aviso, vence hoy o venció ayer).
--   · document_renewal_requested  — «Pedir la renovación» (request_vehicle_document_renewal): a una
--                                    persona del equipo que elige quien pide.
--
-- Va SOLA y sólo con ADD VALUE IF NOT EXISTS (test/sql-parity/migration-atomicity.test.ts): un valor
-- nuevo de un enum no se puede usar en la misma transacción que lo agrega, y repetir la sentencia es
-- inocuo. La que los usa es 20261008161000_documentos_vencimiento_config.sql, que va DESPUÉS y aborta
-- si éstos no están.
--
-- No depende de nada más. Producción: aplicarla ANTES que la 161000. Verificación de solo lectura,
-- antes (0) y después (2):
--
--   SELECT count(*) AS valores_nuevos
--     FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
--    WHERE t.typname = 'notification_type'
--      AND e.enumlabel IN ('document_expiring', 'document_renewal_requested');

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'document_expiring';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'document_renewal_requested';
