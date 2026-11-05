-- Un admin o dueño BLOQUEADO no escribe el catálogo China ni el de Oficina por la API (docs/DECISIONES.md, 2026-11-05;
-- docs/PLAN.md, «las políticas de catalog_vehicles … no miran is_blocked»).
--
-- El problema. Las 18 políticas de escritura de abajo pedían sólo `get_my_role() = ANY (admin, owner)`, y `get_my_role()` es
-- `select role from profiles where id = auth.uid()`: no mira el bloqueo. Un admin o dueño con `profiles.is_blocked = true`
-- insertaba, editaba y borraba fichas, fotos, documentos y categorías de China, fichas y fotos de Oficina, y objetos de los
-- buckets `catalog`, `catalog-files` y `office`, llamando a PostgREST o a Storage directo. Lo frenaba la interfaz
-- (`requireProfile` → /bloqueado), no la base. Medido con `test/sql-parity/catalog-blocked-probe.ts` antes de esta migración.
--
-- Qué cambia. Cada política conserva su expresión de hoy —tal como la tenía, con el rol suelto donde estaba suelto y en
-- `(SELECT …)` donde lo estaba— y suma la condición de las políticas dealer (20261105120000_catalogo_dealer.sql):
--
--   AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true)
--
-- El `COALESCE(…, true)` cuenta como bloqueado a un usuario sin fila en profiles (a ése ya se le negaba: `get_my_role()` da
-- NULL). No cambia el nombre, el comando, los roles (`ALTER POLICY` no toca el TO: siguen siendo de `authenticated`), ni
-- `get_my_role()`.
--
-- Las 18:
--   - tablas, FOR ALL: catalog_vehicles, catalog_vehicle_images, catalog_vehicle_files, catalog_categories, office_vehicles y
--     office_vehicle_images, cada una «<tabla>: admin/owner gestionar»;
--   - bucket catalog: catalog_{insert,update,delete}_admin y catalog_{insert,update,delete}_admin_owner. Son DOS juegos que
--     dicen lo mismo (uno con el rol suelto, el otro en `(SELECT …)`), los dos en producción; como son permisivas, cerrar uno
--     solo no cierra nada. Se cierran los dos; borrar el juego repetido es otra decisión y queda en docs/PLAN.md;
--   - bucket catalog-files: catalog_files_{insert,update,delete}_admin_owner;
--   - bucket office: office_{insert,update,delete}_admin_owner.
--
-- Qué NO cambia. La lectura. Las seis FOR ALL también dan SELECT al admin y al dueño, pero cada tabla tiene además
-- «<tabla>: leer autenticado» (FOR SELECT, USING true), permisiva: un bloqueado sigue leyendo lo mismo que antes, por ésa. Por
-- eso no hace falta partir las FOR ALL. Las de storage que se tocan son de INSERT/UPDATE/DELETE: las de lectura
-- (catalog_read_public, catalog_select_public, office_select_public, catalog_files_select_auth) no se tocan. La vitrina pública
-- lee por las vistas de `web` (de postgres, sin security_invoker: no pasan por RLS) y por la URL pública de los buckets. El
-- asesor ya no escribía estas tablas, y vincular una ficha a su cotización escribe `quotes`. Las funciones que escriben estas
-- tablas (trash_vehicles, trash_restore, _trash_purge_one, convert_quote_to_sale) son SECURITY DEFINER.
--
-- No depende de código ni de ninguna otra migración de la tanda: sólo de que las 18 políticas existan (están en producción
-- desde antes del aplastado). El código viejo y el nuevo funcionan igual con ella: ninguna pantalla deja entrar a un bloqueado.
--
-- Idempotente: `ALTER POLICY … USING/WITH CHECK` fija la expresión; correrla dos veces deja lo mismo.
--
-- Comprobación de sólo lectura, después (docs/despliegue-repuestos.md): las políticas de escritura de esas seis tablas y de
-- esos tres buckets que no nombran is_blocked tienen que ser 0 (antes, 18).
--
-- Rollback: el mismo ALTER POLICY sin la condición, es decir con la expresión de antes. Para las seis de tabla:
--   ALTER POLICY "<tabla>: admin/owner gestionar" ON public.<tabla>
--     USING (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
--     WITH CHECK (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]));
-- y para las de storage, la expresión de cada una en 20261007120002_storage_y_cron.sql:52-82 (USING para DELETE y para
-- catalog_update_admin, WITH CHECK para INSERT, los dos para las otras UPDATE).

BEGIN;

-- ── Las seis tablas (FOR ALL: USING y WITH CHECK) ────────────────────────────

ALTER POLICY "catalog_vehicles: admin/owner gestionar" ON public.catalog_vehicles
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY "catalog_vehicle_images: admin/owner gestionar" ON public.catalog_vehicle_images
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY "catalog_vehicle_files: admin/owner gestionar" ON public.catalog_vehicle_files
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY "catalog_categories: admin/owner gestionar" ON public.catalog_categories
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY "office_vehicles: admin/owner gestionar" ON public.office_vehicles
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY "office_vehicle_images: admin/owner gestionar" ON public.office_vehicle_images
  USING ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- ── Bucket catalog: los dos juegos ───────────────────────────────────────────

-- El juego con el rol suelto.
ALTER POLICY catalog_insert_admin ON storage.objects
  WITH CHECK ((bucket_id = 'catalog'::text)
              AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- Nunca tuvo WITH CHECK: para UPDATE vale el USING.
ALTER POLICY catalog_update_admin ON storage.objects
  USING ((bucket_id = 'catalog'::text)
         AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY catalog_delete_admin ON storage.objects
  USING ((bucket_id = 'catalog'::text)
         AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- El juego con el rol en (SELECT …).
ALTER POLICY catalog_insert_admin_owner ON storage.objects
  WITH CHECK ((bucket_id = 'catalog'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY catalog_update_admin_owner ON storage.objects
  USING ((bucket_id = 'catalog'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((bucket_id = 'catalog'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY catalog_delete_admin_owner ON storage.objects
  USING ((bucket_id = 'catalog'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- ── Bucket catalog-files (documentos de la ficha China, privado) ─────────────

ALTER POLICY catalog_files_insert_admin_owner ON storage.objects
  WITH CHECK ((bucket_id = 'catalog-files'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY catalog_files_update_admin_owner ON storage.objects
  USING ((bucket_id = 'catalog-files'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((bucket_id = 'catalog-files'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY catalog_files_delete_admin_owner ON storage.objects
  USING ((bucket_id = 'catalog-files'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

-- ── Bucket office ────────────────────────────────────────────────────────────

ALTER POLICY office_insert_admin_owner ON storage.objects
  WITH CHECK ((bucket_id = 'office'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY office_update_admin_owner ON storage.objects
  USING ((bucket_id = 'office'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true))
  WITH CHECK ((bucket_id = 'office'::text)
              AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
              AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

ALTER POLICY office_delete_admin_owner ON storage.objects
  USING ((bucket_id = 'office'::text)
         AND ((SELECT public.get_my_role()) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))
         AND NOT COALESCE((SELECT p.is_blocked FROM public.profiles p WHERE p.id = auth.uid()), true));

COMMIT;
