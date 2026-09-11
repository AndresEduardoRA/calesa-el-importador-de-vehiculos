-- =============================================================================
-- 20260911190000 — Alcance del consentimiento de testimonios (qué autorizó
-- el cliente, no solo que autorizó) + bucket para sus fotos
-- -----------------------------------------------------------------------------
-- `20260911110000_web_testimonios_consentimiento.sql` guarda QUIÉN autorizó,
-- CUÁNDO y por QUÉ CANAL, pero no el ALCANCE: hoy un testimonio con las tres
-- columnas cargadas publica ciudad, foto y vehículo sin que quede registrado
-- que el cliente autorizó específicamente esos tres datos (podría haber
-- autorizado solo el texto). P-19 de
-- `elimportador-web/docs/LEGALES-BRIEF.md` ("¿cubre foto, nombre y ciudad?,
-- ¿se puede retirar?") sigue abierta y se resuelve por testimonio, no en
-- general: cada fila declara su propio alcance.
--
-- El nombre queda afuera de las casillas de alcance a propósito: se publica
-- tal como se carga (`client_name`) — si el cliente autorizó solo iniciales,
-- se cargan iniciales en esa misma columna. El texto (`quote`) tampoco tiene
-- casilla: sin texto no hay testimonio que mostrar.
--
-- QUÉ HACE ESTA MIGRACIÓN Y QUÉ NO: agrega las casillas de alcance y el
-- registro de retiro, y ajusta el `WHERE`/`SELECT` de `web.testimonios` para
-- que cada dato salga en `NULL` si su casilla está apagada y ninguna fila
-- salga si el consentimiento se retiró. NO construye la pantalla del CRM
-- para cargarlo (va en otra pieza de trabajo aparte) ni el trigger de
-- revalidación (el sitio no tiene etiqueta `testimonios` en
-- `elimportador-web/src/app/api/revalidar/esquemas/entrada.ts`, ver
-- `docs/web-publica.md` §Aviso de revalidación).
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- BLOQUE 1 — Alcance por dato publicado + retiro del consentimiento
--
-- `NOT NULL DEFAULT false`: a diferencia de `consent_given_by/at/channel`
-- (nullable, porque su ausencia ya bloquea toda la fila en la vista), acá no
-- tendría sentido un tercer estado "no se sabe" — si nadie cargó el alcance
-- todavía, lo correcto es no publicar ese dato, no dejarlo ambiguo. El
-- `DEFAULT false` alcanza también a las filas existentes (`ADD COLUMN` con
-- default en Postgres backfillea sin necesidad de un `UPDATE` aparte).
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."web_testimonials"
  ADD COLUMN "consent_scope_city" boolean NOT NULL DEFAULT false,
  ADD COLUMN "consent_scope_photo" boolean NOT NULL DEFAULT false,
  ADD COLUMN "consent_scope_vehicle" boolean NOT NULL DEFAULT false,
  ADD COLUMN "consent_withdrawn_at" timestamp with time zone;

COMMENT ON COLUMN "public"."web_testimonials"."consent_scope_city" IS 'El cliente autorizó publicar su ciudad. Arranca en false: sin esta casilla, web.testimonios no publica city aunque la fila tenga consentimiento y esté published.';
COMMENT ON COLUMN "public"."web_testimonials"."consent_scope_photo" IS 'El cliente autorizó publicar su foto. Arranca en false, mismo criterio que consent_scope_city.';
COMMENT ON COLUMN "public"."web_testimonials"."consent_scope_vehicle" IS 'El cliente autorizó publicar el vehículo (vehicle_label). Arranca en false, mismo criterio que consent_scope_city.';
COMMENT ON COLUMN "public"."web_testimonials"."consent_withdrawn_at" IS 'Cuándo el cliente retiró el permiso, si lo hizo. NULL = sigue vigente. Retirar NO borra consent_given_by/consent_given_at/consent_channel: queda registrado quién y cuándo autorizó originalmente, y aparte, si y cuándo lo retiró. web.testimonios no publica ninguna fila con este campo cargado.';

-- -----------------------------------------------------------------------------
-- BLOQUE 2 — `web.testimonios`: cada dato sale NULL si su casilla está
-- apagada; ninguna fila sale si el consentimiento se retiró
--
-- Mismas 6 columnas, mismo orden, mismos tipos que siempre
-- (cliente/ciudad/texto/vehiculo/foto/orden) — el contrato de
-- elimportador-web no cambia. `cliente` (client_name) y `texto` (quote)
-- siguen sin condicionar: no tienen casilla de alcance (ver más arriba).
-- `CREATE OR REPLACE VIEW` con la misma lista de columnas conserva los
-- grants existentes; se restata el `GRANT` de todas formas por el régimen
-- de grants explícitos del schema `web` (ver `docs/web-publica.md`).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW "web"."testimonios" AS
 SELECT "client_name" AS "cliente",
    CASE WHEN "consent_scope_city" THEN "city" ELSE NULL END AS "ciudad",
    "quote" AS "texto",
    CASE WHEN "consent_scope_vehicle" THEN "vehicle_label" ELSE NULL END AS "vehiculo",
    CASE WHEN "consent_scope_photo" THEN "photo_url" ELSE NULL END AS "foto",
    "sort_order" AS "orden"
   FROM "public"."web_testimonials" "t"
  WHERE "is_published"
    AND "consent_given_by" IS NOT NULL
    AND "consent_given_at" IS NOT NULL
    AND "consent_channel" IS NOT NULL
    AND "consent_withdrawn_at" IS NULL;

ALTER VIEW "web"."testimonios" OWNER TO "postgres";

GRANT SELECT ON "web"."testimonios" TO "anon", "authenticated", "service_role";

-- -----------------------------------------------------------------------------
-- BLOQUE 3 — bucket `web-testimonials` para las fotos, SIN lectura pública
--
-- Mismo formato que `web-articles` (público a nivel de bucket, 5 MB, solo
-- webp/jpeg/png), pero sin su policy `select ... to public`: son caras de
-- clientes reales, no material de catálogo — no tienen que poder listarse
-- ni enumerarse por nadie fuera de admin/owner. `bucket.public = true` sigue
-- haciendo que la URL pública de un objeto conocido (la que guarda
-- `photo_url`) sirva la imagen sin autenticar — necesario para que el sitio
-- la muestre con `next/image` sin signed URLs de 1 h—, pero sin una policy
-- de `select` para `public`/`anon`, listar el bucket (`storage.objects`)
-- devuelve vacío para cualquiera que no sea admin/owner. Verificado en local
-- (ver `docs/web-publica.md`).
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'web-testimonials', 'web-testimonials', true, 5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "web_testimonials_select_admin_owner"
ON storage.objects
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (
  bucket_id = 'web-testimonials'
  AND public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
);

CREATE POLICY "web_testimonials_insert_admin_owner"
ON storage.objects
AS PERMISSIVE
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'web-testimonials'
  AND public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
);

CREATE POLICY "web_testimonials_update_admin_owner"
ON storage.objects
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'web-testimonials'
  AND public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
)
WITH CHECK (
  bucket_id = 'web-testimonials'
  AND public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
);

CREATE POLICY "web_testimonials_delete_admin_owner"
ON storage.objects
AS PERMISSIVE
FOR DELETE
TO authenticated
USING (
  bucket_id = 'web-testimonials'
  AND public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
);
