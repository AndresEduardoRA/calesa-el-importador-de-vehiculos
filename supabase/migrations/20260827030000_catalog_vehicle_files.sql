-- =============================================================================
-- 20260827030000 — Ficha técnica del catálogo China: tabla + bucket propios
-- -----------------------------------------------------------------------------
-- Adjuntar imágenes/PDF de ficha técnica a un `catalog_vehicles` desde su
-- drawer. Tabla y bucket PROPIOS, a propósito: NO reutiliza `vehicle_documents`
-- (arrastra document_type_id/status/borrado suave para logística, que acá no
-- aplica) ni el bucket `vehicle-files` (su RLS exige
-- has_permission('logistics.document.write'), un permiso de logística que no
-- tiene sentido darle a un admin de catálogo).
--
-- SIN BORRADO SUAVE Y SIN REFCOUNT: a diferencia de `catalog_vehicle_images`
-- (que dedupea por hash de contenido y puede compartir objeto entre filas) o
-- `vehicle_documents` (evidencia de logística que se preserva aunque la fila se
-- "borre"), acá 1 archivo = 1 fila = 1 objeto sin compartir — borrar la fila
-- borra también su objeto sin preguntar nada más (ver
-- catalog-vehicle-files.client.ts).
--
-- GATING CON get_my_role(), NO has_permission(): `catalog_vehicles` /
-- `catalog_vehicle_images` ya gatean escritura por rol real
-- (admin/owner), no por el sistema de permisos granular de logística — se
-- sigue ese mismo patrón en vez de sembrar una clave `catalog.*` nueva en
-- public.permissions.
--
-- LECTURA ABIERTA A CUALQUIER AUTENTICADO (incluido asesor): la ficha técnica
-- es material de venta — un asesor que no puede abrirla no puede vender el
-- auto. Por eso el bucket es PRIVADO (createSignedUrl(), no URL pública
-- estable como catalog/office): un bucket público no permite esta asimetría
-- lectura-abierta/escritura-restringida, porque su política de SELECT es
-- `to public` sin distinción de rol.
-- =============================================================================

CREATE TABLE IF NOT EXISTS "public"."catalog_vehicle_files" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "catalog_vehicle_id" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "filename" "text" NOT NULL,
    "mime_type" "text" NOT NULL,
    "size_bytes" bigint NOT NULL,
    "uploaded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "catalog_vehicle_files_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."catalog_vehicle_files" OWNER TO "postgres";

COMMENT ON TABLE "public"."catalog_vehicle_files" IS 'Ficha técnica (imágenes/PDF) de un vehículo del catálogo China. Un archivo = una fila = un objeto en el bucket privado catalog-files, sin dedupe ni borrado suave.';

ALTER TABLE ONLY "public"."catalog_vehicle_files"
    ADD CONSTRAINT "catalog_vehicle_files_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."catalog_vehicle_files"
    ADD CONSTRAINT "catalog_vehicle_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE INDEX "idx_cvf_vehicle" ON "public"."catalog_vehicle_files" USING "btree" ("catalog_vehicle_id");

ALTER TABLE "public"."catalog_vehicle_files" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "catalog_vehicle_files: admin/owner gestionar" ON "public"."catalog_vehicle_files" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "catalog_vehicle_files: leer autenticado" ON "public"."catalog_vehicle_files" FOR SELECT TO "authenticated" USING (true);

-- Bucket privado. Límite y whitelist calcados de vehicle-files (probados: 20
-- MB, PDF + los cuatro formatos de imagen incluido HEIC/HEIF porque iOS sube
-- HEIC por defecto).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'catalog-files', 'catalog-files', false, 20971520, ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif'
  ]
)
ON CONFLICT (id) DO NOTHING;

create policy "catalog_files_select_auth"
  on "storage"."objects"
  as permissive
  for select
  to authenticated
using ((bucket_id = 'catalog-files'::text));

create policy "catalog_files_insert_admin_owner"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

create policy "catalog_files_update_admin_owner"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

create policy "catalog_files_delete_admin_owner"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));
