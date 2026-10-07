-- =============================================================================
-- 20260917110000 — Extender el aviso de revalidación a los vehículos
-- -----------------------------------------------------------------------------
-- `notify_web_content_revalidate()` (20260911163000) cuelga hoy de
-- `web_settings`, `web_faqs` y `web_articles`. Con esta migración cuelga
-- además de las tres tablas de vehículos y del catálogo de fases:
--
--   catalog_vehicles → ['catalogo']   (China)
--   office_vehicles  → ['catalogo']   (Oficina)
--   vehicles         → ['catalogo']   (USA)
--   vehicle_states   → ['catalogo']   (is_public_listing gatea web.vehiculos_usa)
--
-- `catalogo` es una etiqueta que el sitio ya acepta (ver `ETIQUETAS` en
-- `elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`, contrato de
-- solo lectura desde acá) y es exactamente la que cachea el listado público.
--
-- POR QUÉ SE REVIERTE LO QUE 20260911163000 DECIDIÓ PARA `vehicles`.
-- Aquella migración dejó `vehicles` afuera con dos razones: «su caché en el
-- sitio vence sola cada hora» y «el scraper escribe vehículos todo el día — un
-- trigger POR FILA ahí saturaría el webhook». Las dos cambian de peso ahora:
--
--   1. Hasta hoy nadie podía publicar un vehículo: `is_public`,
--      `public_highlight` y `vehicle_states.is_public_listing` no tenían un
--      solo escritor en `src/`. Esperar hasta una hora era inocuo porque no
--      había nada que esperar. Con la pantalla de publicación, el usuario
--      aprieta «Publicar» y espera verlo; una hora de caché convierte una
--      acción deliberada en una que parece no haber pasado.
--   2. El trigger es POR SENTENCIA, no por fila — que es justo lo que aquella
--      nota temía. Un `UPDATE` masivo dispara una sola llamada. Y el scraper
--      de este repo (`scrapeVehicle`) importa de a un lote por acción del
--      usuario, no en lotes.
--
-- Costo asumido y explícito: cualquier escritura sobre `vehicles` —cambiar de
-- fase, editar el kilometraje, vincular un lead— dispara una llamada al
-- webhook, aunque no toque ninguna columna que el sitio muestre. Es a
-- propósito: acotar el trigger a una lista de columnas (`AFTER UPDATE OF …`)
-- sería una segunda copia, mantenida a mano, de qué columnas lee
-- `web.vehiculos_usa` — y el día que la vista sume una, el trigger quedaría
-- corto sin que nada falle en rojo. El endpoint del sitio es idempotente y
-- `net.http_post` es asíncrono, así que el precio real de una llamada de más
-- es cero.
--
-- No cambia nada más de la función: el mismo `EXCEPTION WHEN OTHERS` (una
-- revalidación fallida nunca aborta la escritura que la disparó) y la misma
-- salida temprana si falta cualquiera de los dos secretos de vault. La rama
-- `web_article_categories` que agregó 20260915120000 se reescribe tal cual:
-- un `CREATE OR REPLACE` que la omitiera dejaría de revalidar al renombrar
-- una categoría de guías, sin que nada fallara en rojo.
--
-- El COMMENT vuelve a la redacción correcta de 20260911171500 («la URL sale
-- de vault tal cual, la función no le agrega ningún sufijo»): 20260915120000
-- reintrodujo sin querer la versión vieja, que describía un comportamiento
-- que el código nunca tuvo.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. La función: cuatro ramas nuevas en el `case`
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
    when 'web_article_categories' then '["guias"]'::jsonb
    when 'catalog_vehicles' then '["catalogo"]'::jsonb
    when 'office_vehicles' then '["catalogo"]'::jsonb
    when 'vehicles' then '["catalogo"]'::jsonb
    when 'vehicle_states' then '["catalogo"]'::jsonb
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

COMMENT ON FUNCTION "public"."notify_web_content_revalidate"() IS 'Trigger por sentencia (AFTER INSERT/UPDATE/DELETE) en web_settings, web_faqs, web_articles, web_article_categories, catalog_vehicles, office_vehicles, vehicles y vehicle_states: hace POST a la URL guardada tal cual en vault (secreto web_revalidate_url — debe incluir ya el path completo, ej. https://sitio/api/revalidar; la función no le agrega ningún sufijo), con header x-secreto = vault.web_revalidate_secret y las etiquetas de esa tabla, para que elimportadordevehiculos.com invalide su caché. Las cuatro tablas sumadas en 20260917110000 mandan ["catalogo"], la etiqueta con la que el sitio cachea el listado público; vehicle_states entra porque is_public_listing gatea web.vehiculos_usa. Sin los dos secretos en vault, no hace nada. Nunca aborta la escritura que lo disparó (EXCEPTION WHEN OTHERS). Ver docs/web-publica.md.';

REVOKE ALL ON FUNCTION "public"."notify_web_content_revalidate"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_web_content_revalidate"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_web_content_revalidate"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. Los cuatro triggers nuevos (los tres viejos siguen como estaban)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE TRIGGER "trg_catalog_vehicles_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."catalog_vehicles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();

CREATE OR REPLACE TRIGGER "trg_office_vehicles_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."office_vehicles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();

CREATE OR REPLACE TRIGGER "trg_vehicles_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."vehicles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();

CREATE OR REPLACE TRIGGER "trg_vehicle_states_revalidate" AFTER INSERT OR UPDATE OR DELETE ON "public"."vehicle_states" FOR EACH STATEMENT EXECUTE FUNCTION "public"."notify_web_content_revalidate"();
