-- ════════════════════════════════════════════════════════════════════════════
-- Datos legales de la empresa en web_settings
--
-- ⚠️  SE APLICA SOBRE LA BASE DE PRODUCCIÓN DEL CRM. Revisar antes.
--     Origen: ../elimportador-web/supabase/migrations/publico/ (el CRM es
--     el dueño del esquema). Ver docs/DECISIONES.md (2026-09-01).
--     Debe correrse DESPUÉS de 20260902020000.
--
-- El aviso legal, los términos de uso y la política de privacidad tienen que
-- decir la razón social y el NIT reales. Sin estas dos columnas, quien escriba
-- esas páginas va a poner un marcador de posición, y un marcador de posición en
-- una página legal publicada es peor que no tener la página.
--
-- Van en `web_settings` y no como constante del repositorio para que el dueño
-- pueda corregirlas sin desplegar, y para que la web y el CRM digan lo mismo.
-- ════════════════════════════════════════════════════════════════════════════

SET search_path = '';

ALTER TABLE "public"."web_settings"
  ADD COLUMN IF NOT EXISTS "legal_business_name" "text",
  ADD COLUMN IF NOT EXISTS "tax_id"              "text";

COMMENT ON COLUMN "public"."web_settings"."legal_business_name" IS
  'Razón social completa, tal como está inscrita. La usan el aviso legal, los términos de uso y la política de privacidad. Es lo único que identifica al responsable del tratamiento de datos.';
COMMENT ON COLUMN "public"."web_settings"."tax_id" IS
  'NIT. Solo para las páginas legales. No es un dato sensible: figura en toda factura que emite la empresa.';

-- ── Vista pública, con las dos columnas nuevas al final ─────────────────────
-- `CREATE OR REPLACE VIEW` solo permite agregar columnas al final, y conserva
-- los grants existentes de la vista.
--
-- Sigue dejando fuera a propósito los parámetros de la cola
-- (contact_ttl_minutes, sticky_days, max_open_requests_default): son política
-- interna y no le incumben al navegador.
CREATE OR REPLACE VIEW "web"."ajustes" AS
 SELECT
    "w"."site_name"           AS "nombre",
    "w"."site_tagline"        AS "lema",
    "w"."whatsapp_fallback"   AS "whatsapp",
    "w"."office_address"      AS "direccion",
    "w"."office_city"         AS "ciudad",
    "w"."office_hours"        AS "horario",
    "w"."facebook_url"        AS "facebook",
    "w"."tiktok_url"          AS "tiktok",
    "w"."show_prices_bob"     AS "mostrar_bob",
    -- ── nuevas, al final ──
    "w"."legal_business_name" AS "razon_social",
    "w"."tax_id"              AS "nit"
   FROM "public"."web_settings" "w"
  WHERE ("w"."id" = 1);

GRANT SELECT ON "web"."ajustes" TO "anon", "authenticated", "service_role";

-- ── Recordatorio de puesta en marcha ────────────────────────────────────────
-- Estas dos columnas arrancan en NULL. Las páginas legales tienen que mostrar
-- un aviso visible mientras estén vacías, en vez de imprimir «null» o inventar
-- una razón social. Llenarlas es el paso 0.d de docs/PENDIENTES-CRM.md:
--
--   update public.web_settings
--      set legal_business_name = '...',
--          tax_id              = '...'
--    where id = 1;
