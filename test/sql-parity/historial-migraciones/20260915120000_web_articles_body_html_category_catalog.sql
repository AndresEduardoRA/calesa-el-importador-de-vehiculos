-- =============================================================================
-- 20260915120000 — Cuerpo de las guías a HTML, y catálogo de categorías
-- -----------------------------------------------------------------------------
-- Ver docs/DECISIONES.md (2026-09-15, "Cuerpo de las guías: HTML sanitizado
-- en origen, imágenes intercaladas en el mismo bucket, y las categorías
-- dejan de estar clavadas en tres lados") para el razonamiento completo. Acá
-- solo el resumen operativo de lo que esta migración hace.
--
-- 1. `web_articles.body_md` (Markdown, renderizado en dos repos distintos)
--    se renombra a `body_html`: de acá en más el cuerpo se guarda como HTML
--    y el sitio lo imprime tal cual, sin renderizarlo. Esta migración SOLO
--    renombra la columna — el editor enriquecido y su sanitizador
--    (`lib/web-articles-html.server.ts`, `sanitizeArticleHtml()`) son
--    trabajo aparte, todavía no escrito: hasta que exista, la pantalla del
--    CRM guarda el HTML tal cual lo tipea el dueño en un `<textarea>` crudo.
--
-- 2. `web_articles.category` (text + CHECK con las 5 categorías hardcodeadas)
--    se reemplaza por `category_id uuid NOT NULL REFERENCES
--    web_article_categories(id)`. El catálogo nace en tabla, no en ENUM ni en
--    un `CASE` de vista, calcado del precedente de ayer para
--    `document_types` (20260915110000_document_type_catalog_rpcs.sql) en la
--    forma de la tabla (id/is_active/sort_order/created_by/updated_by, sin
--    FK a profiles — 01_base.sql hace TRUNCATE ... profiles CASCADE en cada
--    reset, ver DECISIONES.md 2026-08-27) pero NO en el gate: acá la
--    compuerta es el rol (RLS con get_my_role(), igual que
--    "web_articles: admin/owner gestionar"), no una clave de permiso, así
--    que no hace falta ninguna RPC SECURITY DEFINER — se escribe directo
--    contra la tabla vía RLS.
--
-- Jubilar, no borrar: `is_active = false` dejar de ofrecerse para guías
-- nuevas, sin despublicar ni desvincular las que ya la usan (la FK no tiene
-- ON DELETE, mismo criterio que vehicle_documents.document_type_id: un
-- intento de borrar una categoría en uso falla con 23503, a propósito).
--
-- El backfill de category_id resuelve por SLUG, nunca por uuid literal: si
-- alguna vez hay filas en web_articles (hoy no las hay — `select count(*)`
-- → 0, ver DECISIONES.md), el join las ata a la fila del catálogo cuyo slug
-- coincide con el valor viejo de `category`, no a un id hardcodeado.
--
-- `web.guias` se recrea (DROP + CREATE, no CREATE OR REPLACE: renombrar
-- `cuerpo` a `cuerpo_html` es un rename de columna de salida, que
-- CREATE OR REPLACE VIEW no permite) y por eso el GRANT SELECT a "anon" se
-- reemite a mano — perderlo en silencio sería el mismo agujero que describe
-- docs/ESTADO.md para tablas nuevas, pero en una vista pública. Gana además
-- `categoria` (slug, sin bajar al dominio del sitio todavía — igual que
-- `orden`) y `categoria_etiqueta` (label, lo único que el sitio muestra hoy).
-- El join al catálogo es JOIN, no LEFT JOIN: category_id es NOT NULL con FK,
-- así que nunca hay una guía sin categoría que perder. Se preserva intacto
-- el join a profiles con `is_public_profile` (20260911180000): es una
-- corrección de seguridad separada, no algo que esta migración deba tocar.
--
-- Una tabla nueva nace con "anon" en su ACL por pg_default_acl (la deuda que
-- documenta docs/ESTADO.md, "anon tiene EXECUTE/arwdDxtm sobre casi todo
-- public" — el mismo problema existe para TABLES, no solo FUNCTIONS): se
-- revoca explícito para no sumarle una fila más a esa deuda. La RLS
-- (policies "TO authenticated") ya dejaría a "anon" sin filas de cualquier
-- forma, pero el REVOKE es defensa en profundidad, igual que el patrón que
-- ya usa este repo para RPC nuevas (20260914100000).
--
-- Renombrar una categoría (o jubilarla) cambia lo que el sitio muestra: se
-- suma `web_article_categories` al `case` de `notify_web_content_revalidate`
-- con la misma etiqueta ["guias"] que ya dispara `web_articles`, y un
-- trigger FOR EACH STATEMENT nuevo sobre la tabla. La función no cambia de
-- firma (sigue sin parámetros) así que es CREATE OR REPLACE, no DROP+CREATE
-- — los GRANT que ya tiene sobreviven sin reemitirse.
--
-- Revisado antes de escribir esto: ningún archivo de supabase/seed/ escribe
-- en web_articles (grep confirmado), así que no hay ningún INSERT de seed
-- que dependa del valor viejo de `category`.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Catálogo `web_article_categories`
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."web_article_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "slug" "text" NOT NULL,
    "label" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_article_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_article_categories_slug_key" UNIQUE ("slug"),
    CONSTRAINT "web_article_categories_slug_not_blank_chk" CHECK (("btrim"("slug") <> ''::"text")),
    CONSTRAINT "web_article_categories_label_not_blank_chk" CHECK (("btrim"("label") <> ''::"text"))
);

ALTER TABLE "public"."web_article_categories" OWNER TO "postgres";

COMMENT ON TABLE "public"."web_article_categories" IS 'Catálogo de categorías de las guías del sitio (public.web_articles.category_id). Reemplaza al CHECK hardcodeado web_articles_category_chk. Jubilar (is_active = false) no despublica ni desvincula las guías que ya la usan, solo deja de ofrecerse para guías nuevas — mismo criterio que document_types. slug es la clave estable (identidad = id, pero slug es lo que un humano puede leer y lo que resuelve el backfill); label es lo que el visitante lee en el sitio (web.guias.categoria_etiqueta).';

ALTER TABLE "public"."web_article_categories" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "web_article_categories: admin/owner gestionar" ON "public"."web_article_categories" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "web_article_categories: leer autenticado" ON "public"."web_article_categories" FOR SELECT TO "authenticated" USING (true);

CREATE OR REPLACE TRIGGER "trg_web_article_categories_upd" BEFORE UPDATE ON "public"."web_article_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

GRANT ALL ON TABLE "public"."web_article_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."web_article_categories" TO "service_role";

-- Tabla nueva ⇒ pg_default_acl le suma "anon" al ACL por default (ver
-- docs/ESTADO.md). La RLS de arriba ya lo deja sin filas, pero se revoca
-- explícito para no sumar otra fila a esa deuda.
REVOKE ALL ON TABLE "public"."web_article_categories" FROM "anon";

-- Siembra idempotente, resuelta por slug (ON CONFLICT (slug)), nunca por
-- uuid hardcodeado: sobrevive tanto a `supabase db reset` como a una
-- reaplicación manual contra una base que ya tenga estas filas.
INSERT INTO "public"."web_article_categories" ("slug", "label", "sort_order")
VALUES
  ('guia', 'Guía', 0),
  ('proceso', 'Proceso', 1),
  ('costos', 'Costos', 2),
  ('legal', 'Legal', 3),
  ('noticia', 'Noticia', 4)
ON CONFLICT ("slug") DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. `web_articles`: body_md → body_html, category → category_id
-- -----------------------------------------------------------------------------
-- `web.guias` depende de `web_articles.category` (y, tras el RENAME de
-- abajo, seguiría dependiendo de `body_html` bajo el nombre nuevo): un
-- RENAME COLUMN no rompe esa dependencia (Postgres actualiza la vista sola),
-- pero un DROP COLUMN sí — hay que sacar la vista de en medio antes de
-- llegar a `DROP COLUMN "category"`. Se recrea en la sección 3.

DROP VIEW "web"."guias";

ALTER TABLE "public"."web_articles" RENAME COLUMN "body_md" TO "body_html";

ALTER TABLE "public"."web_articles" ADD COLUMN "category_id" "uuid";

UPDATE "public"."web_articles" "a"
   SET "category_id" = "c"."id"
  FROM "public"."web_article_categories" "c"
 WHERE "c"."slug" = "a"."category";

ALTER TABLE "public"."web_articles"
    ADD CONSTRAINT "web_articles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."web_article_categories"("id");

ALTER TABLE "public"."web_articles" ALTER COLUMN "category_id" SET NOT NULL;

ALTER TABLE "public"."web_articles" DROP CONSTRAINT "web_articles_category_chk";
ALTER TABLE "public"."web_articles" DROP COLUMN "category";

COMMENT ON TABLE "public"."web_articles" IS 'Guías del sitio. body_html es HTML: hoy se guarda tal cual lo tipea el dueño en un <textarea> crudo del CRM (sin editor enriquecido ni sanitizador todavía — ver docs/DECISIONES.md 2026-09-15) y el sitio no lo va a renderizar, lo va a imprimir. category_id referencia el catálogo web_article_categories; la categoría no es decorativa: ordena la biblioteca y define en qué momento del embudo aparece cada pieza (costos y proceso convierten, guía y legal educan).';

-- -----------------------------------------------------------------------------
-- 3. `web.guias`: cuerpo_html + categoria/categoria_etiqueta desde el catálogo
-- -----------------------------------------------------------------------------
-- DROP + CREATE, no CREATE OR REPLACE: `cuerpo` pasa a llamarse `cuerpo_html`
-- y CREATE OR REPLACE VIEW no permite renombrar una columna de salida
-- existente (la vista ya se dropeó en la sección 2, porque dependía de la
-- columna `category` que hubo que borrar). El GRANT SELECT a
-- "anon"/"authenticated"/"service_role" no sobrevive el DROP, así que se
-- reemite a mano abajo.

CREATE VIEW "web"."guias" AS
 SELECT "a"."slug",
    "a"."title" AS "titulo",
    "a"."excerpt" AS "resumen",
    "a"."body_html" AS "cuerpo_html",
    "a"."cover_url" AS "portada",
    "c"."slug" AS "categoria",
    "c"."label" AS "categoria_etiqueta",
    "a"."reading_minutes" AS "minutos",
    "a"."seo_title",
    "a"."seo_description",
    "a"."published_at" AS "publicado_en",
    "a"."sort_order" AS "orden",
    "p"."full_name" AS "autor",
    "p"."avatar_url" AS "autor_avatar",
    "p"."handle" AS "autor_handle"
   FROM (("public"."web_articles" "a"
     JOIN "public"."web_article_categories" "c" ON (("c"."id" = "a"."category_id")))
     LEFT JOIN "public"."profiles" "p" ON ((("p"."id" = "a"."author_id") AND "p"."is_public_profile")))
  WHERE "a"."is_published";

COMMENT ON VIEW "web"."guias" IS 'Guías publicadas para el sitio público. cuerpo_html es HTML ya guardado tal cual (el sitio no lo renderiza, lo imprime). categoria (slug) y categoria_etiqueta (label) salen de un JOIN — no LEFT JOIN — a web_article_categories: category_id es NOT NULL con FK al catálogo, así que el join nunca puede perder una guía. El sitio hoy solo muestra categoria_etiqueta; categoria viaja igual, para cuando la biblioteca filtre por categoría. El join a profiles exige is_public_profile (20260911180000): un autor que deja de ser público sale como NULL (autor/autor_avatar/autor_handle) en vez de desaparecer la guía o seguir publicando sus datos.';

GRANT SELECT ON TABLE "web"."guias" TO "service_role";
GRANT SELECT ON TABLE "web"."guias" TO "anon";
GRANT SELECT ON TABLE "web"."guias" TO "authenticated";

-- -----------------------------------------------------------------------------
-- 4. Revalidación: renombrar/jubilar una categoría también dispara "guias"
-- -----------------------------------------------------------------------------
-- Firma sin cambios (sigue sin parámetros): CREATE OR REPLACE alcanza y los
-- GRANT que ya tiene la función sobreviven sin reemitirse.

CREATE OR REPLACE FUNCTION "public"."notify_web_content_revalidate"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_url text;
  v_secret text;
  v_etiquetas jsonb;
begin
  v_etiquetas := case tg_table_name
    when 'web_settings' then '["ajustes","catalogo"]'::jsonb
    when 'web_faqs' then '["preguntas"]'::jsonb
    when 'web_articles' then '["guias"]'::jsonb
    when 'web_article_categories' then '["guias"]'::jsonb
    else null
  end;

  if v_etiquetas is null then
    return null;
  end if;

  select decrypted_secret into v_url
    from vault.decrypted_secrets
   where name = 'web_revalidate_url';

  select decrypted_secret into v_secret
    from vault.decrypted_secrets
   where name = 'web_revalidate_secret';

  if v_url is null or v_secret is null then
    return null;
  end if;

  perform net.http_post(
    v_url,
    jsonb_build_object('etiquetas', v_etiquetas),
    '{}'::jsonb,
    jsonb_build_object('Content-type', 'application/json', 'x-secreto', v_secret),
    5000
  );

  return null;
exception
  when others then
    raise warning 'notify_web_content_revalidate: % (tabla %)', sqlerrm, tg_table_name;
    return null;
end;
$$;

COMMENT ON FUNCTION "public"."notify_web_content_revalidate"() IS 'Trigger por sentencia (AFTER INSERT/UPDATE/DELETE) en web_settings, web_faqs, web_articles y web_article_categories: avisa a POST <vault.web_revalidate_url>/api/revalidar (header x-secreto = vault.web_revalidate_secret) con las etiquetas de esa tabla, para que elimportadordevehiculos.com invalide su caché. web_article_categories dispara la misma etiqueta ["guias"] que web_articles: renombrar o jubilar una categoría cambia lo que el sitio muestra (categoria_etiqueta en web.guias). Sin los dos secretos en vault, no hace nada. Nunca aborta la escritura que lo disparó (EXCEPTION WHEN OTHERS). Ver docs/web-publica.md.';

CREATE OR REPLACE TRIGGER "trg_web_article_categories_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."web_article_categories" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();
