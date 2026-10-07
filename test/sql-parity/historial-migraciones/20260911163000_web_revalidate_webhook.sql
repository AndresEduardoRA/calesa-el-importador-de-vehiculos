-- =============================================================================
-- 20260911163000 — Avisar a elimportadordevehiculos.com cuando cambia
-- contenido editable desde el CRM, para que invalide su caché
-- -----------------------------------------------------------------------------
-- Hoy nadie llama a `POST /api/revalidar` del sitio público: el perfil de
-- caché más largo (`ajustes`, `web_settings`) tarda hasta 30 días en verse
-- reflejado si nadie lo purga a mano. Esta migración agrega el aviso
-- automático, por trigger, para las tablas que el sitio cachea con etiqueta
-- propia — ver `elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`
-- (contrato de solo lectura, no se toca desde acá):
--
--   web_settings  → ['ajustes', 'catalogo']  (los show_* filtran vitrina)
--   web_faqs      → ['preguntas']
--   web_articles  → ['guias']
--
-- `web_testimonials` queda afuera a propósito: el sitio todavía no tiene
-- etiqueta para testimonios en su esquema de entrada — agregar una acá sin
-- que exista del otro lado daría 400 y no revalidaría nada. `vehicles` y
-- `profiles` también quedan afuera: su caché en el sitio (`catalogo`,
-- `asesores`) vence sola cada hora, y el scraper escribe vehículos todo el
-- día — un trigger por fila ahí saturaría el webhook sin necesidad.
--
-- MISMO PATRÓN QUE `notify_push_webhook` (`20260907123007`), con una
-- diferencia deliberada: ahí la URL vive hardcodeada en la función porque el
-- destino es siempre el mismo backend. Acá NO — el sitio todavía no está
-- desplegado, y local/producción van a apuntar a hosts distintos
-- (`localhost:3001` vs. el dominio real), así que la URL también sale por
-- `vault`, junto con el secreto compartido (`REVALIDATE_SECRET` del lado del
-- sitio). Sin los dos secretos cargados el trigger no hace nada — ni error,
-- ni request.
--
-- OTRA DIFERENCIA DELIBERADA: acá SÍ hay `EXCEPTION WHEN OTHERS`.
-- `notify_push_webhook` no lo tiene y por eso un fallo suyo aborta la
-- transacción de `notifications` que lo disparó (documentado en
-- `docs/rbac/README.md`). Para contenido del sitio eso sería inaceptable:
-- nadie debería perder un `UPDATE` de `web_settings` porque el sitio esté
-- caído o el secreto de vault todavía no se haya cargado.
--
-- Trigger por SENTENCIA (`FOR EACH STATEMENT`), no por fila: no hace falta
-- ninguna columna de la fila tocada, solo la etiqueta según qué tabla
-- cambió, así que un `UPDATE` o `DELETE` masivo dispara una sola llamada al
-- webhook en vez de una por fila.
--
-- Ningún secreto ni URL en esta migración ni en el seed — se cargan a mano
-- en cada entorno. Ver `docs/web-publica.md` (paso 6, después de desplegar
-- el sitio) y `docs/DECISIONES.md` (2026-09-11, "Aviso de revalidación al
-- sitio público").
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. La función
-- -----------------------------------------------------------------------------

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

ALTER FUNCTION "public"."notify_web_content_revalidate"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_web_content_revalidate"() IS 'Trigger por sentencia (AFTER INSERT/UPDATE/DELETE) en web_settings, web_faqs y web_articles: avisa a POST <vault.web_revalidate_url>/api/revalidar (header x-secreto = vault.web_revalidate_secret) con las etiquetas de esa tabla, para que elimportadordevehiculos.com invalide su caché. Sin los dos secretos en vault, no hace nada. Nunca aborta la escritura que lo disparó (EXCEPTION WHEN OTHERS). Ver docs/web-publica.md.';

REVOKE ALL ON FUNCTION "public"."notify_web_content_revalidate"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_web_content_revalidate"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_web_content_revalidate"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. Los tres triggers
-- -----------------------------------------------------------------------------

CREATE OR REPLACE TRIGGER "trg_web_settings_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."web_settings" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();

CREATE OR REPLACE TRIGGER "trg_web_faqs_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."web_faqs" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();

CREATE OR REPLACE TRIGGER "trg_web_articles_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."web_articles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();
