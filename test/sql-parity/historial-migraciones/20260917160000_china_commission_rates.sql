-- Comisiones China: las seis categorías de `ChinaCommissionModal` (hoy un
-- array `ROWS` hardcodeado en el componente) pasan a vivir en base de datos y
-- se editan desde el propio modal — mismo patrón que `tax_vehicle_types`
-- (referencia de impuestos del cotizador): RLS/políticas/grants calcados de
-- ahí. `total` es columna generada (venta + transporte + grúa) a propósito:
-- hoy los seis totales de `ROWS` son exactamente esa suma y no debe poder
-- desincronizarse a mano.

SET search_path = '';

CREATE TABLE "public"."china_commission_rates" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "category" "text" NOT NULL,
    "venta" numeric(12,2) NOT NULL,
    "transporte" numeric(12,2) NOT NULL,
    "grua" numeric(12,2) NOT NULL,
    "total" numeric(12,2) GENERATED ALWAYS AS ("venta" + "transporte" + "grua") STORED,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "china_commission_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "china_commission_rates_category_key" UNIQUE ("category")
);

ALTER TABLE "public"."china_commission_rates" OWNER TO "postgres";

COMMENT ON TABLE "public"."china_commission_rates" IS 'Comisiones China por categoría de vehículo (venta + transporte + grúa), referencia del cotizador (ChinaCommissionModal). total es columna generada a propósito: no puede desincronizarse a mano de sus tres partes. Gestionable por admin/owner, igual que tax_vehicle_types.';

ALTER TABLE "public"."china_commission_rates"
    ADD CONSTRAINT "china_commission_rates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

ALTER TABLE "public"."china_commission_rates"
    ADD CONSTRAINT "china_commission_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;

CREATE OR REPLACE TRIGGER "trg_china_commission_rates_upd" BEFORE UPDATE ON "public"."china_commission_rates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."china_commission_rates" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "china_commission_rates: gestionar" ON "public"."china_commission_rates" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "china_commission_rates: leer" ON "public"."china_commission_rates" FOR SELECT TO "authenticated" USING (true);

GRANT ALL ON TABLE "public"."china_commission_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."china_commission_rates" TO "service_role";

-- Tabla nueva ⇒ pg_default_acl le suma "anon" al ACL por default (ver
-- docs/ESTADO.md). La RLS de arriba ya la deja sin filas, pero se revoca
-- explícito para no sumar otra fila a esa deuda — mismo patrón que
-- 20260915120000 (web_article_categories).
REVOKE ALL ON TABLE "public"."china_commission_rates" FROM "anon";

-- Siembra idempotente con los valores de hoy (ROWS en commission-modal.tsx),
-- resuelta por category (ON CONFLICT), no por uuid hardcodeado: sobrevive
-- tanto a `supabase db reset` como a una reaplicación manual.
INSERT INTO "public"."china_commission_rates" ("category", "venta", "transporte", "grua", "sort_order")
VALUES
  ('Autos', 200, 100, 350, 0),
  ('Vagoneta mediana', 250, 150, 350, 1),
  ('Vagoneta grande', 300, 150, 350, 2),
  ('Camioneta', 300, 150, 350, 3),
  ('Minibús', 350, 150, 350, 4),
  ('Camión de 4 a 6TN', 400, 400, 350, 5)
ON CONFLICT ("category") DO NOTHING;
