-- =============================================================================
-- 20260911180000 — Portada de guías: bucket propio + autor no público sale
-- NULL en `web.guias`
-- -----------------------------------------------------------------------------
-- BLOQUE 1 — bucket `web-articles` + policies de `storage.objects`
--
-- `public.web_articles.cover_url` existe desde siempre pero hasta ahora
-- ningún código la subía: la pantalla de guías del CRM
-- (`/configuracion/sitio-web/guias`) la deja fuera a propósito (ver
-- `docs/DECISIONES.md`, 2026-09-11 "Pantalla de administración de
-- `web_articles`..."). Esta migración habilita el storage para que esa
-- pantalla pueda subir/reemplazar/quitar la portada.
--
-- Bucket propio, no `catalog` ni `office`: los objetos se nombran por hash de
-- contenido (`uploadImageByHash`, dedupe), así que dos catálogos compartiendo
-- un bucket compartirían objeto — y el refcount de huérfanos de uno borraría
-- la foto que el otro seguía usando. Mismo motivo por el que `catalog` y
-- `office` ya son buckets separados entre sí pese a ser ambos "fotos de
-- vehículo". Nombrado como la tabla dueña, igual que `office` ↔
-- `office_vehicles` y `catalog` ↔ `catalog_vehicles`.
--
-- Mismo tamaño/mime types que `office` (5 MB, solo webp/jpeg/png, sin HEIC):
-- son fotos que el sitio sirve directo en `<img>`/`next/image`, no evidencia
-- que deba preservarse intacta. Mismo patrón de policies que las de
-- `bucket_id = 'office'`: lectura pública sin chequeo de rol (el bucket ya es
-- público), escritura (insert/update/delete) solo para `admin`/`owner` vía
-- `public.get_my_role()`.
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'web-articles', 'web-articles', true, 5242880,
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do nothing;

create policy "web_articles_select_public"
on storage.objects
as permissive
for select
to public
using (bucket_id = 'web-articles');

create policy "web_articles_insert_admin_owner"
on storage.objects
as permissive
for insert
to authenticated
with check (
  bucket_id = 'web-articles'
  and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
);

create policy "web_articles_update_admin_owner"
on storage.objects
as permissive
for update
to authenticated
using (
  bucket_id = 'web-articles'
  and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
)
with check (
  bucket_id = 'web-articles'
  and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
);

create policy "web_articles_delete_admin_owner"
on storage.objects
as permissive
for delete
to authenticated
using (
  bucket_id = 'web-articles'
  and public.get_my_role() = any (array['admin'::public.user_role, 'owner'::public.user_role])
);

-- -----------------------------------------------------------------------------
-- BLOQUE 2 — `web.guias`: el join del autor exige `is_public_profile`
--
-- Hasta ahora el `LEFT JOIN` a `profiles` no filtraba por `is_public_profile`
-- (a diferencia de `web.asesores`, que sí exige esa columna): la restricción
-- de que el autor de una guía tenga que ser un perfil público vivía solo del
-- lado del CRM (`resolveAuthorId` en
-- `src/features/configuracion/actions/web-articles-actions.ts`), no en la
-- base. Si algo escribiera `author_id` por fuera de esa pantalla, o si un
-- autor deja de ser público después de habérselo asignado a una guía ya
-- publicada, `web.guias` (con GRANT a `anon`) seguía publicando su nombre y
-- foto.
--
-- Se mueve la condición al join (no a un `WHERE`) para no cambiar la
-- cardinalidad de la vista: una guía con autor no público sigue publicándose,
-- solo que con `autor`/`autor_avatar`/`autor_handle` en `NULL` — mismas
-- columnas, mismo orden, mismos tipos que antes, el contrato del sitio no
-- cambia. Ver `docs/DECISIONES.md` (2026-09-11).
-- -----------------------------------------------------------------------------

create or replace view web.guias as
 select a.slug,
    a.title as titulo,
    a.excerpt as resumen,
    a.body_md as cuerpo,
    a.cover_url as portada,
    a.category as categoria,
    a.reading_minutes as minutos,
    a.seo_title,
    a.seo_description,
    a.published_at as publicado_en,
    a.sort_order as orden,
    p.full_name as autor,
    p.avatar_url as autor_avatar,
    p.handle as autor_handle
   from public.web_articles a
     left join public.profiles p
       on p.id = a.author_id and p.is_public_profile
  where a.is_published;

comment on view web.guias is 'Guías publicadas para el sitio público. El join a profiles exige is_public_profile: un autor que deja de ser público sale como NULL (autor/autor_avatar/autor_handle) en vez de desaparecer la guía o seguir publicando sus datos.';
