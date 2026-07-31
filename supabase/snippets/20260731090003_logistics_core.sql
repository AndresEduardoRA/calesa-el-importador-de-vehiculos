-- =============================================================================
-- 20260731090003 — Núcleo de logística: documentos y gastos del vehículo
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · public.vehicle_documents — un documento (o su pendiente) por vehículo.
--   · public.vehicle_expenses  — el gasto real, externo (factura de tercero) o
--     interno (mano de obra / repuestos propios de la chapería), con
--     amount_usd como columna generada a partir del TC snapshot de la fila.
--   · RLS + índices de ambas.
--
-- Qué asume:
--   · 20260731090001 (has_permission, can_access_vehicle_logistics) aplicada.
--   · 20260731090002 (document_types, expense_categories) aplicada.
--   · public.vehicles, public.contact_companies, public.profiles existen.
--
-- FUERA de alcance de esta migración (queda anotado, no se ejecuta):
--   · El bucket privado de Storage `vehicle-files` y sus políticas. El dump
--     `remote_schema.sql` solo cubre el schema `public`; los buckets del
--     proyecto (p. ej. `quote-files`) se gestionan fuera de él. Crear el bucket
--     aquí introduciría objetos que el flujo de dump del proyecto no versiona.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. vehicle_documents
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."vehicle_documents" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL REFERENCES "public"."vehicles"("id") ON DELETE CASCADE,
    "document_type_id" "uuid" NOT NULL REFERENCES "public"."document_types"("id"),
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "storage_path" "text",
    "url" "text",
    "filename" "text",
    "mime_type" "text",
    "size_bytes" bigint,
    "issued_at" "date",
    "received_at" "date",
    "notes" "text",
    "uploaded_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "reviewed_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vehicle_documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_documents_status_chk" CHECK (("status" = ANY (ARRAY['pending'::"text", 'uploaded'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."vehicle_documents" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_documents" IS 'Documentos del ciclo logístico de un vehículo. Sin índice único por (vehicle_id, document_type_id): un mismo tipo puede recargarse tras un rechazo y se conserva el historial de intentos. El "vigente" es el approved más reciente.';

COMMENT ON COLUMN "public"."vehicle_documents"."status" IS 'pending (esperado, sin archivo) | uploaded (cargado, sin revisar) | approved (aprobado; es el único estado que satisface un requisito bloqueante) | rejected.';

COMMENT ON COLUMN "public"."vehicle_documents"."storage_path" IS 'Ruta en el bucket privado vehicle-files. Null mientras status = pending.';


CREATE INDEX IF NOT EXISTS "idx_vehicle_documents_vehicle" ON "public"."vehicle_documents" USING "btree" ("vehicle_id");
CREATE INDEX IF NOT EXISTS "idx_vehicle_documents_vehicle_type" ON "public"."vehicle_documents" USING "btree" ("vehicle_id", "document_type_id");
-- Sirve al NOT EXISTS de change_vehicle_state(), que busca approved por (vehículo, tipo).
CREATE INDEX IF NOT EXISTS "idx_vehicle_documents_approved" ON "public"."vehicle_documents" USING "btree" ("vehicle_id", "document_type_id") WHERE ("status" = 'approved'::"text");


CREATE OR REPLACE TRIGGER "trg_vehicle_documents_upd" BEFORE UPDATE ON "public"."vehicle_documents" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."vehicle_documents" ENABLE ROW LEVEL SECURITY;


-- can_access_vehicle_logistics() NO se envuelve en subquery: su argumento
-- depende de la fila evaluada (vehicle_id), así que no puede promoverse a
-- InitPlan. Es una evaluación por fila inevitable, igual que can_access_lead()
-- en las políticas ya existentes de leads/follow_ups/sales.
DROP POLICY IF EXISTS "vehicle_documents: leer" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: leer" ON "public"."vehicle_documents" FOR SELECT TO "authenticated"
  USING ("public"."can_access_vehicle_logistics"("vehicle_id"));


-- Escritura por comando (INSERT/UPDATE/DELETE), no FOR ALL: una política FOR ALL
-- también habilita SELECT, y las políticas se combinan con OR — dejaría a
-- admin/owner leyendo por un camino que no pasa por la política de lectura.
-- has_permission() sí se envuelve en subquery: el argumento es constante.
DROP POLICY IF EXISTS "vehicle_documents: gestionar" ON "public"."vehicle_documents";

DROP POLICY IF EXISTS "vehicle_documents: insertar" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: insertar" ON "public"."vehicle_documents" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.document.write')));

DROP POLICY IF EXISTS "vehicle_documents: editar" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: editar" ON "public"."vehicle_documents" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.document.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.document.write')));

DROP POLICY IF EXISTS "vehicle_documents: eliminar" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: eliminar" ON "public"."vehicle_documents" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.document.write')));


GRANT ALL ON TABLE "public"."vehicle_documents" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_documents" TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. vehicle_expenses
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."vehicle_expenses" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL REFERENCES "public"."vehicles"("id") ON DELETE CASCADE,
    "expense_category_id" "uuid" NOT NULL REFERENCES "public"."expense_categories"("id"),
    "kind" "text" NOT NULL,
    "contact_company_id" "uuid" REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL,
    "currency" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "exchange_rate_applied" numeric(10,4),
    "amount_usd" numeric(14,2) GENERATED ALWAYS AS (
      CASE WHEN "currency" = 'usd'::"text" THEN "amount"
           ELSE round("amount" / NULLIF("exchange_rate_applied", (0)::numeric), 2) END
    ) STORED,
    "expense_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "receipt_storage_path" "text",
    "receipt_url" "text",
    "notes" "text",
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "updated_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vehicle_expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_expenses_kind_chk" CHECK (("kind" = ANY (ARRAY['external'::"text", 'internal'::"text"]))),
    CONSTRAINT "vehicle_expenses_currency_chk" CHECK (("currency" = ANY (ARRAY['usd'::"text", 'bob'::"text"]))),
    CONSTRAINT "vehicle_expenses_amount_chk" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "vehicle_expenses_kind_company_chk" CHECK (
      (("kind" = 'external'::"text") AND ("contact_company_id" IS NOT NULL))
      OR (("kind" = 'internal'::"text") AND ("contact_company_id" IS NULL))
    ),
    CONSTRAINT "vehicle_expenses_rate_chk" CHECK (
      ("currency" = 'usd'::"text") OR ("exchange_rate_applied" IS NOT NULL AND "exchange_rate_applied" > (0)::numeric)
    )
);


ALTER TABLE "public"."vehicle_expenses" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_expenses" IS 'Gasto real imputado a un vehículo. kind = external (factura de un tercero, exige contact_company_id) | internal (mano de obra y repuestos propios de la chapería, sin empresa). Soft delete vía deleted_at, igual que vehicle_payments.';

COMMENT ON COLUMN "public"."vehicle_expenses"."exchange_rate_applied" IS 'Snapshot del TC usado para convertir a USD, no una referencia viva a app_settings. El margen histórico de un vehículo ya entregado no debe moverse si el TC de referencia se corrige después.';

COMMENT ON COLUMN "public"."vehicle_expenses"."amount_usd" IS 'Columna generada: amount si currency = usd, si no amount / exchange_rate_applied. Evita recalcular en cada lectura del margen.';


CREATE INDEX IF NOT EXISTS "idx_vehicle_expenses_vehicle" ON "public"."vehicle_expenses" USING "btree" ("vehicle_id");
CREATE INDEX IF NOT EXISTS "idx_vehicle_expenses_vehicle_alive" ON "public"."vehicle_expenses" USING "btree" ("vehicle_id") WHERE ("deleted_at" IS NULL);
CREATE INDEX IF NOT EXISTS "idx_vehicle_expenses_category" ON "public"."vehicle_expenses" USING "btree" ("expense_category_id");


CREATE OR REPLACE TRIGGER "trg_vehicle_expenses_upd" BEFORE UPDATE ON "public"."vehicle_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."vehicle_expenses" ENABLE ROW LEVEL SECURITY;


-- deleted_at se filtra en el propio USING, mismo patrón que "vehicle_payments: leer".
-- can_access_vehicle_logistics() va directa (argumento dependiente de la fila).
DROP POLICY IF EXISTS "vehicle_expenses: leer" ON "public"."vehicle_expenses";
CREATE POLICY "vehicle_expenses: leer" ON "public"."vehicle_expenses" FOR SELECT TO "authenticated"
  USING ((("deleted_at" IS NULL) AND "public"."can_access_vehicle_logistics"("vehicle_id")));


-- Escritura por comando: ver la nota en vehicle_documents. Acá importa además
-- porque una política FOR ALL dejaría a admin/owner leyendo los gastos con
-- deleted_at NOT NULL, saltándose el filtro de soft delete de la política de
-- lectura (las políticas se combinan con OR).
DROP POLICY IF EXISTS "vehicle_expenses: gestionar" ON "public"."vehicle_expenses";

DROP POLICY IF EXISTS "vehicle_expenses: insertar" ON "public"."vehicle_expenses";
CREATE POLICY "vehicle_expenses: insertar" ON "public"."vehicle_expenses" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.expense.write')));

DROP POLICY IF EXISTS "vehicle_expenses: editar" ON "public"."vehicle_expenses";
CREATE POLICY "vehicle_expenses: editar" ON "public"."vehicle_expenses" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.expense.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.expense.write')));

DROP POLICY IF EXISTS "vehicle_expenses: eliminar" ON "public"."vehicle_expenses";
CREATE POLICY "vehicle_expenses: eliminar" ON "public"."vehicle_expenses" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.expense.write')));


GRANT ALL ON TABLE "public"."vehicle_expenses" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_expenses" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_expenses" TO "service_role";
