-- =============================================================================
-- 20260731110001 — Buckets 'quote-files', 'avatars', 'catalog' + políticas
-- -----------------------------------------------------------------------------
-- Por qué faltaban: igual que vehicle-files (ver 20260731100003), estos
-- buckets viven en storage.buckets, fuera del schema `public` que dumpea
-- remote_schema.sql. A diferencia de vehicle-files, nunca se habían versionado
-- ni siquiera después: en la BD local no existían los buckets, y quedaba una
-- política huérfana 'quote_files_select_auth' sobre storage.objects apuntando
-- a un bucket 'quote-files' que no existía (visto en sesiones anteriores; si
-- sigue presente en tu entorno, esta migración la reemplaza por el set
-- completo de políticas de abajo).
--
-- Los tres se completan acá porque los tres tienen código de aplicación que
-- depende de ellos (src/features/cotizaciones/queries/quote-attachments.client.ts,
-- src/lib/supabase/avatar.ts, src/features/cotizaciones/lib/catalog-images.ts) y
-- ninguno tiene un fallback si el bucket no existe: el upload falla en el acto.
--
-- Parámetros y modelo de permisos por bucket (derivados del código que los usa,
-- no inventados):
--
-- · quote-files (privado, createSignedUrl — quote-attachments.client.ts):
--     Ruta: <quote_id>/<timestamp>-<filename>. Sin owner por-archivo posible
--     en storage (el path no lleva user id), así que el gating espeja la
--     política de la tabla public.quote_attachments: lectura para cualquier
--     autenticado, inserción para autenticado no bloqueado, edición/borrado
--     para admin/owner (ver "quote_attachments: leer/subir autenticado/editar
--     admin-owner/eliminar admin-owner" en pg_policies).
--
-- · avatars (público, getPublicUrl — src/lib/supabase/avatar.ts): ruta
--     determinística <user_id>/avatar (upsert:true, un archivo por usuario).
--     Self-service puro: cada usuario administra su propio avatar, sin chequeo
--     de rol en el código de app. La política replica eso con
--     storage.foldername(name))[1] = auth.uid()::text.
--
-- · catalog (público, getPublicUrl — src/features/cotizaciones/lib/catalog-images.ts,
--     CATALOG_BUCKET = 'catalog'): ruta content-addressed <sha256>.<ext>, sin
--     scoping por usuario. El código de app (catalog-actions.ts) gatea las
--     mutaciones de tabla con requireRole('admin','owner'), pero el propio
--     comentario del archivo dice "El gating por rol aquí es de UX; la
--     seguridad real la aplica RLS" — y el upload a Storage
--     (catalog-vehicle-images.client.ts) corre sin ese chequeo en absoluto.
--     Sin política de storage con el mismo rol, cualquier autenticado podría
--     subir al bucket público. La política usa get_my_role() en
--     ('admin','owner'), igual que "catalog_vehicles: admin/owner gestionar"
--     y "catalog_categories: admin/owner gestionar" en remote_schema.sql —
--     mismo dominio (catálogo China), mismo criterio; no se usa
--     has_permission() porque esa fachada es específica del módulo de
--     logística (logistics.*), no del catálogo China.
--
-- file_size_limit / allowed_mime_types elegidos igual que vehicle-files: sin
-- precedente propio que copiar (es la deuda que documenta 20260731100003), se
-- fijan acá con el mismo criterio (imagen de celular moderna + margen).
--
-- Idempotente: ON CONFLICT DO NOTHING en buckets, DROP POLICY IF EXISTS +
-- CREATE POLICY en políticas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Buckets
-- -----------------------------------------------------------------------------
INSERT INTO "storage"."buckets" ("id", "name", "public", "file_size_limit", "allowed_mime_types")
VALUES
  (
    'quote-files', 'quote-files', false,
    20971520, -- 20 MB
    ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
  ),
  (
    'avatars', 'avatars', true,
    5242880, -- 5 MB (ya se sube redimensionado a 512x512 webp desde el cliente)
    ARRAY['image/webp', 'image/jpeg', 'image/png']
  ),
  (
    'catalog', 'catalog', true,
    10485760, -- 10 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT ("id") DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. quote-files — espejo de la RLS de public.quote_attachments
-- -----------------------------------------------------------------------------
-- Reemplaza cualquier política huérfana previa con nombre distinto: no hay
-- forma de saber su nombre exacto de antemano si ya la creaste a mano, así que
-- si tu entorno la tiene, bórrala manualmente después de aplicar esta
-- migración (no se puede hacer DROP POLICY genérico por nombre desconocido).
DROP POLICY IF EXISTS "quote_files_select_auth" ON "storage"."objects";
CREATE POLICY "quote_files_select_auth" ON "storage"."objects"
  FOR SELECT TO "authenticated"
  USING ("bucket_id" = 'quote-files');

DROP POLICY IF EXISTS "quote_files_insert_auth" ON "storage"."objects";
CREATE POLICY "quote_files_insert_auth" ON "storage"."objects"
  FOR INSERT TO "authenticated"
  WITH CHECK (
    "bucket_id" = 'quote-files'
    AND NOT COALESCE(
      (SELECT "public"."profiles"."is_blocked" FROM "public"."profiles" WHERE "public"."profiles"."id" = "auth"."uid"()),
      false
    )
  );

DROP POLICY IF EXISTS "quote_files_update_admin_owner" ON "storage"."objects";
CREATE POLICY "quote_files_update_admin_owner" ON "storage"."objects"
  FOR UPDATE TO "authenticated"
  USING ("bucket_id" = 'quote-files' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))
  WITH CHECK ("bucket_id" = 'quote-files' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]));

DROP POLICY IF EXISTS "quote_files_delete_admin_owner" ON "storage"."objects";
CREATE POLICY "quote_files_delete_admin_owner" ON "storage"."objects"
  FOR DELETE TO "authenticated"
  USING ("bucket_id" = 'quote-files' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]));

-- -----------------------------------------------------------------------------
-- 3. avatars — self-service por prefijo de ruta (<user_id>/avatar)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "avatars_select_public" ON "storage"."objects";
CREATE POLICY "avatars_select_public" ON "storage"."objects"
  FOR SELECT TO "public"
  USING ("bucket_id" = 'avatars');

DROP POLICY IF EXISTS "avatars_insert_own" ON "storage"."objects";
CREATE POLICY "avatars_insert_own" ON "storage"."objects"
  FOR INSERT TO "authenticated"
  WITH CHECK (
    "bucket_id" = 'avatars'
    AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text")
  );

DROP POLICY IF EXISTS "avatars_update_own" ON "storage"."objects";
CREATE POLICY "avatars_update_own" ON "storage"."objects"
  FOR UPDATE TO "authenticated"
  USING ("bucket_id" = 'avatars' AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text"))
  WITH CHECK ("bucket_id" = 'avatars' AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text"));

DROP POLICY IF EXISTS "avatars_delete_own" ON "storage"."objects";
CREATE POLICY "avatars_delete_own" ON "storage"."objects"
  FOR DELETE TO "authenticated"
  USING ("bucket_id" = 'avatars' AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text"));

-- -----------------------------------------------------------------------------
-- 4. catalog — lectura pública, escritura admin/owner
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "catalog_select_public" ON "storage"."objects";
CREATE POLICY "catalog_select_public" ON "storage"."objects"
  FOR SELECT TO "public"
  USING ("bucket_id" = 'catalog');

DROP POLICY IF EXISTS "catalog_insert_admin_owner" ON "storage"."objects";
CREATE POLICY "catalog_insert_admin_owner" ON "storage"."objects"
  FOR INSERT TO "authenticated"
  WITH CHECK ("bucket_id" = 'catalog' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]));

DROP POLICY IF EXISTS "catalog_update_admin_owner" ON "storage"."objects";
CREATE POLICY "catalog_update_admin_owner" ON "storage"."objects"
  FOR UPDATE TO "authenticated"
  USING ("bucket_id" = 'catalog' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))
  WITH CHECK ("bucket_id" = 'catalog' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]));

DROP POLICY IF EXISTS "catalog_delete_admin_owner" ON "storage"."objects";
CREATE POLICY "catalog_delete_admin_owner" ON "storage"."objects"
  FOR DELETE TO "authenticated"
  USING ("bucket_id" = 'catalog' AND (SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]));
