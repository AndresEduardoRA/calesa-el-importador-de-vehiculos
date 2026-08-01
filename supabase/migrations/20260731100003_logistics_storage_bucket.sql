-- =============================================================================
-- 20260731100003 — Bucket privado vehicle-files + políticas de Storage
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Crea el bucket privado 'vehicle-files', donde viven los archivos de
--     public.vehicle_documents (y los comprobantes de vehicle_expenses).
--   · Crea las 4 políticas de storage.objects para ese bucket, espejando la RLS
--     de la tabla vehicle_documents: leer = autenticado; escribir/actualizar/
--     borrar = has_permission('logistics.document.write') (admin/owner).
--
-- Por qué va como migración y no a mano por el dashboard: sin el bucket la UI no
-- puede subir documentos, y sin documentos 'approved' change_vehicle_state()
-- rechaza toda transición con requisito bloqueante. Es infraestructura del
-- módulo, tiene que desplegarse igual en local y en producción.
--
-- Convención de ruta (la misma de quote-files, ver
-- src/features/cotizaciones/queries/quote-attachments.client.ts):
--     <vehicle_id>/<timestamp>-<filename>
-- El primer segmento es el vehículo, no el usuario: el control de acceso es por
-- permiso, no por dueño del archivo.
--
-- DEUDA CONOCIDA: el bucket 'quote-files' NO está versionado en ninguna parte —
-- ni en remote_schema.sql (que es un dump del schema `public` únicamente, sin
-- storage) ni en migrations/. En la BD local ni siquiera existe: hay una
-- política huérfana 'quote_files_select_auth' sobre storage.objects apuntando a
-- un bucket inexistente. Por eso los parámetros de abajo NO se copian de él (no
-- hay de dónde), sino que se eligen y se justifican acá. Versionar quote-files,
-- avatars y catalog con el mismo patrón es la misma deuda y conviene saldarla
-- en un paso aparte.
--
-- Parámetros elegidos:
--   · public = false: los documentos logísticos (títulos, DUI, facturas) son
--     privados; la UI los sirve con signed URLs, igual que los adjuntos de
--     cotización.
--   · file_size_limit = 20 MB: un DUI escaneado de varias páginas o una foto de
--     celular moderna no bajan de 5-8 MB; 20 MB deja margen sin habilitar
--     subidas absurdas.
--   · allowed_mime_types: PDF + los formatos de foto que efectivamente salen de
--     un celular o un escáner (JPEG, PNG, WEBP, HEIC/HEIF — iOS sube HEIC por
--     defecto y sin él la evidencia fotográfica de chapería fallaría al subir).
--
-- Idempotente: ON CONFLICT DO NOTHING en el bucket, DROP POLICY IF EXISTS +
-- CREATE POLICY en las políticas (Postgres no tiene CREATE POLICY IF NOT EXISTS).
-- No modifica ninguna política de Storage existente (avatars, catalog,
-- quote-files quedan intactas).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. El bucket
-- -----------------------------------------------------------------------------
INSERT INTO "storage"."buckets" ("id", "name", "public", "file_size_limit", "allowed_mime_types")
VALUES (
  'vehicle-files',
  'vehicle-files',
  false,
  20971520,  -- 20 MB
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ]
)
ON CONFLICT ("id") DO NOTHING;


-- -----------------------------------------------------------------------------
-- 2. Políticas sobre storage.objects
-- -----------------------------------------------------------------------------
-- Nombres en snake_case, como las políticas de Storage que ya existen
-- (quote_files_select_auth, avatar_insert_own...). Las de public.* usan otra
-- convención ("tabla: acción") — acá se respeta la del vecindario de Storage.

-- Lectura: cualquier autenticado, igual que quote_attachments. El filtro por
-- vehículo lo hace la tabla vehicle_documents, que sí aplica
-- can_access_vehicle_logistics(); a los objetos se llega por signed URL desde
-- una fila que el usuario ya pudo leer.
DROP POLICY IF EXISTS "vehicle_files_select_auth" ON "storage"."objects";
CREATE POLICY "vehicle_files_select_auth" ON "storage"."objects"
  FOR SELECT TO "authenticated"
  USING ("bucket_id" = 'vehicle-files');


-- Escritura: solo quien puede gestionar documentos logísticos (admin/owner).
-- has_permission() envuelta en subquery escalar -> InitPlan, una sola
-- evaluación por sentencia en vez de una por fila.
DROP POLICY IF EXISTS "vehicle_files_insert_logistics" ON "storage"."objects";
CREATE POLICY "vehicle_files_insert_logistics" ON "storage"."objects"
  FOR INSERT TO "authenticated"
  WITH CHECK (
    "bucket_id" = 'vehicle-files'
    AND (SELECT "public"."has_permission"('logistics.document.write'))
  );


DROP POLICY IF EXISTS "vehicle_files_update_logistics" ON "storage"."objects";
CREATE POLICY "vehicle_files_update_logistics" ON "storage"."objects"
  FOR UPDATE TO "authenticated"
  USING (
    "bucket_id" = 'vehicle-files'
    AND (SELECT "public"."has_permission"('logistics.document.write'))
  )
  WITH CHECK (
    "bucket_id" = 'vehicle-files'
    AND (SELECT "public"."has_permission"('logistics.document.write'))
  );


DROP POLICY IF EXISTS "vehicle_files_delete_logistics" ON "storage"."objects";
CREATE POLICY "vehicle_files_delete_logistics" ON "storage"."objects"
  FOR DELETE TO "authenticated"
  USING (
    "bucket_id" = 'vehicle-files'
    AND (SELECT "public"."has_permission"('logistics.document.write'))
  );
