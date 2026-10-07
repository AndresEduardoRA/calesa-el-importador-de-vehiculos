-- =============================================================================
-- 20260911110000 — Registro guardado y fechado del consentimiento de
-- testimonios; la vista pública solo publica lo que lo tiene
-- -----------------------------------------------------------------------------
-- `web.testimonios` ya tiene `GRANT SELECT` a `anon`
-- (régimen de grants explícitos de `web`) y expone nombre, ciudad y foto de
-- clientes reales. No existe hoy ningún registro de que esas personas hayan
-- autorizado la publicación: el permiso es verbal o por WhatsApp, y eso vale
-- como consentimiento pero no como prueba.
--
-- Origen de la decisión: elimportador-web/docs/LEGALES-BRIEF.md P-18
-- (respondida 2026-09-10) y elimportador-web/docs/PENDIENTES-CRM.md ítem 7.
-- Ver docs/DECISIONES.md (2026-09-11) y docs/web-publica.md §Consentimiento
-- de testimonios de este repositorio.
--
-- QUÉ HACE ESTA MIGRACIÓN Y QUÉ NO:
-- Agrega dónde vive el registro (quién autorizó, cuándo, por qué medio) y
-- condiciona la vista pública a que exista. NO construye la pantalla del CRM
-- para cargarlo — eso sigue siendo el ítem 7 de PENDIENTES-CRM.md, sin
-- tocar acá. En este schema la vista ES la frontera de seguridad
-- (`security_invoker = false`, ver docs/web-publica.md §Precios): por eso el
-- `WHERE` de `web.testimonios`, no un `NOT NULL` en la tabla, es quien exige
-- el consentimiento completo.
--
-- Las tres columnas nuevas arrancan `NULL` para toda fila existente y
-- futura hasta que alguien las cargue — mismo criterio que
-- `is_client_visible` en logística ("preferimos un portal que muestre de
-- menos"): un testimonio nuevo no sale a internet hasta que alguien decida
-- que tiene permiso probado. Consecuencia esperada e intencional: después de
-- esta migración, `web.testimonios` devuelve CERO filas hasta que se cargue
-- el consentimiento de al menos una, aunque ya estuvieran `is_published`.
--
-- La vista mantiene exactamente las mismas 6 columnas públicas
-- (cliente/ciudad/texto/vehiculo/foto/orden): no hay cambio de forma para
-- elimportador-web, solo un recorte de qué filas devuelve.
--
-- Aditiva: sin DROP ni RENAME. `CREATE OR REPLACE VIEW` conserva los grants
-- existentes al no cambiar la lista de columnas; se restatan igual por el
-- régimen de grants explícitos de `web`.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Dónde vive el registro
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."web_testimonials"
  ADD COLUMN "consent_given_by" "text",
  ADD COLUMN "consent_given_at" timestamp with time zone,
  ADD COLUMN "consent_channel" "text";

ALTER TABLE "public"."web_testimonials"
  ADD CONSTRAINT "web_testimonials_consent_channel_chk"
  CHECK (("consent_channel" IS NULL) OR ("consent_channel" = ANY (ARRAY['whatsapp'::"text", 'llamada'::"text", 'presencial'::"text", 'email'::"text", 'formulario'::"text", 'otro'::"text"])));

COMMENT ON COLUMN "public"."web_testimonials"."consent_given_by" IS 'Nombre de quien autorizó publicar el testimonio. Copia fija al momento del permiso: si client_name se corrige después, este campo no cambia con él — es evidencia, no display.';
COMMENT ON COLUMN "public"."web_testimonials"."consent_given_at" IS 'Cuándo se obtuvo el permiso. NULL = no hay registro todavía; web.testimonios no publica la fila mientras falte.';
COMMENT ON COLUMN "public"."web_testimonials"."consent_channel" IS 'Medio por el que se obtuvo el permiso. Sin esto, un consentimiento no es verificable — P-18 de LEGALES-BRIEF.md en elimportador-web.';

-- -----------------------------------------------------------------------------
-- 2. La vista pública exige las tres, además de is_published
-- -----------------------------------------------------------------------------

CREATE OR REPLACE VIEW "web"."testimonios" AS
 SELECT "client_name" AS "cliente",
    "city" AS "ciudad",
    "quote" AS "texto",
    "vehicle_label" AS "vehiculo",
    "photo_url" AS "foto",
    "sort_order" AS "orden"
   FROM "public"."web_testimonials" "t"
  WHERE "is_published"
    AND "consent_given_by" IS NOT NULL
    AND "consent_given_at" IS NOT NULL
    AND "consent_channel" IS NOT NULL;

ALTER VIEW "web"."testimonios" OWNER TO "postgres";

GRANT SELECT ON "web"."testimonios" TO "anon", "authenticated", "service_role";
