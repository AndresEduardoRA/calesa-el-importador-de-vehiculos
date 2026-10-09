-- Revalidación de la web pública cuando cambia un perfil (docs/web-publica.md).
--
-- El problema. `web.asesores` y `web.guias` leen `public.profiles`, pero `notify_web_content_revalidate()`
-- no tenía caso para `profiles` y la tabla no tenía trigger `*_revalidate`: publicar o despublicar a un
-- asesor, o cambiarle la foto, el cargo o el WhatsApp público, no refrescaba /asesores ni /a/<handle>
-- hasta que vencía la caché del sitio; tampoco la firma de autor de las guías (`autor`, `autor_avatar`,
-- `autor_handle` salen de `profiles`).
--
-- Qué hace.
--   1. `notify_web_content_revalidate()` suma el caso `profiles` → ["asesores","guias"]. Son dos de las
--      cinco etiquetas de ../elimportador-web/src/app/api/revalidar/esquemas/entrada.ts. El resto del
--      cuerpo, el SECURITY DEFINER, el search_path y el ACL no cambian.
--   2. `trg_profiles_revalidate`: AFTER INSERT OR DELETE OR UPDATE OF <columnas> … FOR EACH STATEMENT, la
--      misma forma que los otros ocho `*_revalidate`. La lista sale de pg_get_viewdef de las dos vistas
--      (SELECT + WHERE + el JOIN de `web.guias`), no de memoria:
--        web.asesores  id, handle, full_name, avatar_url, public_title, bio, public_whatsapp,
--                      public_specialties, public_started_at, social_fb, social_tiktok,
--                      public_sort_order; filtro: is_public_profile, is_active, is_blocked, role.
--        web.guias     full_name, avatar_url, handle (id y is_public_profile en el JOIN).
--      Un UPDATE de cualquier otra columna (last_seen, updated_at, phone, push, etc.) no dispara nada.
--      INSERT y DELETE sí disparan siempre: no se pueden acotar por columna.
--   3. Los ocho triggers `*_revalidate` previos cubren las ocho tablas que ya tenía el CASE: no falta
--      ninguno.
--
-- Sin los dos secretos del vault la función no hace nada (como siempre) y nunca aborta la escritura.

BEGIN;

CREATE OR REPLACE FUNCTION public.notify_web_content_revalidate() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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
    when 'profiles' then '["asesores","guias"]'::jsonb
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

REVOKE ALL ON FUNCTION public.notify_web_content_revalidate() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.notify_web_content_revalidate() FROM anon;

COMMENT ON FUNCTION public.notify_web_content_revalidate() IS 'Trigger por sentencia (AFTER INSERT/UPDATE/DELETE) en web_settings, web_faqs, web_articles, web_article_categories, catalog_vehicles, office_vehicles, vehicles, vehicle_states y profiles: hace POST a la URL guardada tal cual en vault (secreto web_revalidate_url — debe incluir ya el path completo, ej. https://sitio/api/revalidar; la función no le agrega ningún sufijo), con header x-secreto = vault.web_revalidate_secret y las etiquetas de esa tabla, para que elimportadordevehiculos.com invalide su caché. Las cuatro tablas de vehículos mandan ["catalogo"], la etiqueta con la que el sitio cachea el listado público; vehicle_states entra porque is_public_listing gatea web.vehiculos_usa; profiles manda ["asesores","guias"] y su trigger sólo salta con las columnas que leen web.asesores y web.guias. Sin los dos secretos en vault, no hace nada. Nunca aborta la escritura que lo disparó (EXCEPTION WHEN OTHERS). Ver docs/web-publica.md.';

CREATE OR REPLACE TRIGGER trg_profiles_revalidate
  AFTER INSERT OR DELETE OR UPDATE OF
    id, handle, full_name, avatar_url, public_title, bio, public_whatsapp,
    public_specialties, public_started_at, social_fb, social_tiktok, public_sort_order,
    is_public_profile, is_active, is_blocked, role
  ON public.profiles
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_web_content_revalidate();

COMMIT;
