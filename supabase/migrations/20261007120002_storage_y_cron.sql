-- =============================================================================
-- 20261007120002 — Storage y cron (aplastado el 2026-10-07)
-- -----------------------------------------------------------------------------
-- Lo que las migraciones originales creaban fuera de public (ver la cabecera de
-- 20261007120000_esquema.sql):
--
--   1. Las filas de storage.buckets. Un volcado del schema public no las lleva
--      y sin ellas las políticas de abajo apuntan a buckets que no existen.
--   2. Las políticas de storage.objects. Los buckets públicos (avatars,
--      catalog, office, web-articles) se leen TO public; vehicle-files separa
--      logística, repuestos (`parts/`) y China (`china/`) por prefijo.
--   3. Los jobs de pg_cron, en el orden de su jobid. cron.schedule usa como
--      usuario el de la sesión (postgres), igual que antes.
-- =============================================================================

BEGIN;

--
-- 1. Buckets
--

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('office', 'office', true, 5242880, '{image/webp,image/jpeg,image/png}'),
  ('vehicle-files', 'vehicle-files', false, 20971520, '{application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif}'),
  ('catalog-files', 'catalog-files', false, 20971520, '{application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif}'),
  ('web-articles', 'web-articles', true, 5242880, '{image/webp,image/jpeg,image/png}'),
  ('web-testimonials', 'web-testimonials', true, 5242880, '{image/webp,image/jpeg,image/png}'),
  ('avatars', 'avatars', true, 10485760, '{image/webp,image/jpeg,image/png}'),
  ('catalog', 'catalog', true, 10485760, '{image/webp,image/jpeg,image/png}'),
  ('quote-files', 'quote-files', false, 20971520, '{application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif}');

--
-- 2. Políticas de storage.objects (48)
--

CREATE POLICY avatar_delete_own ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatar_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatar_select_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'avatars'::text));

CREATE POLICY avatar_update_own ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_delete_own ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY avatars_select_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'avatars'::text));

CREATE POLICY avatars_update_own ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text))) WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY catalog_delete_admin ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_files_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_files_insert_admin_owner ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_files_select_auth ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'catalog-files'::text));

CREATE POLICY catalog_files_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_insert_admin ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_insert_admin_owner ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_read_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'catalog'::text));

CREATE POLICY catalog_select_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'catalog'::text));

CREATE POLICY catalog_update_admin ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY catalog_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY office_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY office_insert_admin_owner ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY office_select_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'office'::text));

CREATE POLICY office_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY quote_files_delete_admin ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'quote-files'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY quote_files_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY quote_files_insert_auth ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'quote-files'::text) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())), false))));

CREATE POLICY quote_files_select_auth ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'quote-files'::text));

CREATE POLICY quote_files_update_admin ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'quote-files'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY quote_files_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY vehicle_files_delete_china ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT public.has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_delete_logistics ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_delete_parts ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT public.has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_china ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT public.has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_logistics ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_insert_parts ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT public.has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_select_auth ON storage.objects FOR SELECT TO authenticated USING ((bucket_id = 'vehicle-files'::text));

CREATE POLICY vehicle_files_update_china ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT public.has_permission('china.document.write'::text) AS has_permission))) WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'china/'::text) AND ( SELECT public.has_permission('china.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_update_logistics ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission))) WITH CHECK (((bucket_id = 'vehicle-files'::text) AND (NOT COALESCE(starts_with(name, 'parts/'::text), false)) AND (NOT COALESCE(starts_with(name, 'china/'::text), false)) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));

CREATE POLICY vehicle_files_update_parts ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT public.has_permission('parts.document.write'::text) AS has_permission))) WITH CHECK (((bucket_id = 'vehicle-files'::text) AND starts_with(name, 'parts/'::text) AND ( SELECT public.has_permission('parts.document.write'::text) AS has_permission)));

CREATE POLICY web_articles_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'web-articles'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_articles_insert_admin_owner ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'web-articles'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_articles_select_public ON storage.objects FOR SELECT TO public USING ((bucket_id = 'web-articles'::text));

CREATE POLICY web_articles_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'web-articles'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'web-articles'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_testimonials_delete_admin_owner ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'web-testimonials'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_testimonials_insert_admin_owner ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'web-testimonials'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_testimonials_select_admin_owner ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'web-testimonials'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

CREATE POLICY web_testimonials_update_admin_owner ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'web-testimonials'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))) WITH CHECK (((bucket_id = 'web-testimonials'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));

--
-- 3. Jobs de pg_cron, en el orden de su jobid
--

SELECT cron.schedule('web-purgar-eventos', '0 7 * * *', $$SELECT public.web_purge_old_events();$$);
SELECT cron.schedule('web-anonimizar-contactos', '10 7 * * *', $$SELECT public.web_anonymize_stale_contact_requests();$$);
SELECT cron.schedule('papelera-purgar', '30 7 * * *', $$select public.trash_purge_due();$$);
SELECT cron.schedule('papelera-storage-gc', '45 7 * * *', $$select public.trash_storage_gc_dispatch();$$);
SELECT cron.schedule('china-stalled-units', '25 12 * * *', $$SELECT public.notify_stalled_china_units();$$);
SELECT cron.schedule('logistics-customs-tax-due', '40 12 * * *', $$SELECT public.notify_customs_tax_due();$$);

-- Los de la papelera se crean INACTIVOS: prenderlos es una decisión del dueño
-- (docs/papelera-vehiculos.md), no un efecto de levantar la base.
SELECT cron.alter_job(jobid, active := false)
  FROM cron.job
 WHERE jobname IN ('papelera-purgar', 'papelera-storage-gc');

COMMIT;
