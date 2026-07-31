-- =============================================================================
-- 20260731090002 — Catálogos de logística
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · public.document_types     — tipos de documento del ciclo logístico.
--   · public.expense_categories — categorías de gasto real (externo e interno).
--   Ambos con RLS: lectura para todo autenticado (igual que transport_routes),
--   escritura vía has_permission('logistics.catalog.write') = admin/owner.
--
-- Qué asume:
--   · 20260731090001 (has_permission) ya aplicada.
--   · public.set_updated_at() existe (remote_schema).
--
-- Idempotencia: las restricciones van inline en el CREATE TABLE IF NOT EXISTS
-- (a diferencia del estilo del dump, que las separa) para que una re-ejecución
-- sea un no-op limpio. Las políticas usan DROP POLICY IF EXISTS + CREATE.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. document_types
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."document_types" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "updated_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "document_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "document_types_name_key" UNIQUE ("name"),
    CONSTRAINT "document_types_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."document_types" OWNER TO "postgres";


COMMENT ON TABLE "public"."document_types" IS 'Catálogo de tipos de documento del ciclo logístico (título, BL, MIC/DTA, DUI, RUAT, evidencia fotográfica...). Gestionable por admin/owner.';


CREATE OR REPLACE TRIGGER "trg_document_types_upd" BEFORE UPDATE ON "public"."document_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."document_types" ENABLE ROW LEVEL SECURITY;


DROP POLICY IF EXISTS "document_types: leer" ON "public"."document_types";
CREATE POLICY "document_types: leer" ON "public"."document_types" FOR SELECT TO "authenticated" USING (true);


-- has_permission() envuelta en subquery escalar: fuerza un InitPlan (una sola
-- evaluación por sentencia) en vez de una llamada por fila. STABLE por sí sola
-- NO memoiza la llamada.
DROP POLICY IF EXISTS "document_types: gestionar" ON "public"."document_types";
CREATE POLICY "document_types: gestionar" ON "public"."document_types" TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.catalog.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.catalog.write')));


GRANT ALL ON TABLE "public"."document_types" TO "anon";
GRANT ALL ON TABLE "public"."document_types" TO "authenticated";
GRANT ALL ON TABLE "public"."document_types" TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. expense_categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."expense_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "updated_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expense_categories_name_key" UNIQUE ("name"),
    CONSTRAINT "expense_categories_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."expense_categories" OWNER TO "postgres";


COMMENT ON TABLE "public"."expense_categories" IS 'Catálogo de categorías de gasto real del vehículo (grúa, flete, chapería mano de obra/repuestos, despachante, tributos...). Gestionable por admin/owner.';


CREATE OR REPLACE TRIGGER "trg_expense_categories_upd" BEFORE UPDATE ON "public"."expense_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."expense_categories" ENABLE ROW LEVEL SECURITY;


DROP POLICY IF EXISTS "expense_categories: leer" ON "public"."expense_categories";
CREATE POLICY "expense_categories: leer" ON "public"."expense_categories" FOR SELECT TO "authenticated" USING (true);


DROP POLICY IF EXISTS "expense_categories: gestionar" ON "public"."expense_categories";
CREATE POLICY "expense_categories: gestionar" ON "public"."expense_categories" TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.catalog.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.catalog.write')));


GRANT ALL ON TABLE "public"."expense_categories" TO "anon";
GRANT ALL ON TABLE "public"."expense_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."expense_categories" TO "service_role";
