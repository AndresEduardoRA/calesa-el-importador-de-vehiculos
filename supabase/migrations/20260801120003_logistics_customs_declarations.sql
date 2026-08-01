-- =============================================================================
-- 20260801120003 — Nacionalización: declaraciones aduaneras (DUI)
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Agrega la clave 'logistics.customs.write' a public.has_permission().
--   · public.customs_declarations      — la DUI como dato estructurado.
--   · public.customs_declaration_vehicles — qué vehículos ampara cada DUI,
--     con soft-removal, espejo de shipment_vehicles.
--   · RLS + índices de ambas.
--
-- Qué asume:
--   · 20260731090001 (has_permission, can_access_vehicle_logistics) aplicada.
--   · public.contact_companies, public.vehicles, public.profiles existen.
--
-- ---------------------------------------------------------------------------
-- QUÉ **NO** VA ACÁ, Y POR QUÉ LA TABLA ES DELGADA
-- ---------------------------------------------------------------------------
-- Buena parte de la nacionalización ya tiene dónde vivir y NO se duplica:
--   · El archivo de la DUI y del MIC/DTA → public.vehicle_documents (los tipos
--     'DUI' y 'MIC/DTA' ya están sembrados en 20260731090007, y son requisitos
--     bloqueantes del estado "En nacionalización (aduana Bolivia)").
--   · Los tributos aduaneros, el despachante y el almacenaje en recinto →
--     public.vehicle_expenses (las tres categorías ya están sembradas).
--   · El avance del trámite → vehicle_states / vehicle_state_history
--     ("En nacionalización (aduana Bolivia)" → "RUAT en trámite").
--   · El panel de nacionalización → según §7 del diseño NO es pantalla nueva,
--     es el tablero de operaciones filtrado. No necesita modelo propio.
--
-- Lo único que hoy no tiene dónde vivir son los datos ESTRUCTURADOS de la
-- declaración: número de DUI, canal de aforo, fecha de aceptación, fecha
-- límite de pago de tributos, despachante y recinto. Eso —y nada más— es esta
-- tabla. En particular NO se guarda acá el monto de los tributos: sería el
-- costo más grande de la etapa viviendo fuera de vehicle_expenses, y
-- get_vehicle_margin() dejaría de verlo.
--
-- ---------------------------------------------------------------------------
-- CARDINALIDAD: N:M, CONFIRMADO CON EL NEGOCIO
-- ---------------------------------------------------------------------------
-- Una DUI puede amparar VARIOS vehículos (confirmado por el dueño del
-- producto; el "informe de investigación" que el encargo citaba no existe en
-- el repo, ver README de logistica). Por lo tanto rige el mismo principio que
-- embarques:
--
--   > La declaración es una superficie de operación masiva, no dueña de
--   > datos. El vehículo sigue siendo la única fuente de verdad de costos,
--   > documentos y estado.
--
-- Consecuencia práctica, ya implementada para embarques y reutilizable tal
-- cual: los tributos se cargan como N filas de vehicle_expenses (prorrateadas
-- si la DUI es común), la DUI como N filas de vehicle_documents apuntando al
-- mismo objeto de Storage, y el avance de fase como N llamadas a
-- change_vehicle_state(). Nada de eso vive en estas dos tablas.
--
-- Un vehículo se nacionaliza una sola vez, así que solo puede estar activo en
-- UNA declaración a la vez: mismo índice único parcial que shipment_vehicles.
--
-- ---------------------------------------------------------------------------
-- Fuera de alcance: UI (prompt siguiente), alertas (la de tax_due_date es la
-- de mayor valor del módulo — 3 días hábiles y vencerla cuesta caro — pero se
-- construye con el resto de las alertas), y seed: no hace falta ninguno, los
-- document_types y expense_categories que la nacionalización usa ya están
-- sembrados desde 20260731090007.
--
-- Idempotente: create table if not exists, create index if not exists,
-- drop policy if exists + create policy, create or replace function.
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Clave de permiso nueva
-- -----------------------------------------------------------------------------
-- has_permission() devuelve false para cualquier clave que no esté en el CASE
-- (lo dice su propio COMMENT). Sin agregar la clave acá, las políticas de
-- abajo negarían la escritura a TODOS, incluido owner, en silencio.
--
-- Se agrega una clave propia en vez de reusar 'logistics.shipment.write':
-- nacionalizar y consolidar un embarque son dos operaciones distintas, y hoy
-- coinciden en rol (admin/owner) por casualidad, no por definición. Con clave
-- propia, restringir una sin la otra el día de mañana es editar este CASE.
--
-- El resto del CASE queda idéntico a 20260731090001.
CREATE OR REPLACE FUNCTION "public"."has_permission"("p_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    AS $$
  select case p_key
    when 'logistics.document.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.expense.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.shipment.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.customs.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.state_config.write' then public.get_my_role() = 'owner'
    when 'logistics.catalog.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.margin.read'        then public.get_my_role() in ('admin','owner')
    else false
  end;
$$;


-- -----------------------------------------------------------------------------
-- 1. customs_declarations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."customs_declarations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "dui_number" "text",
    "aforo_channel" "text",
    "accepted_at" "date",
    "tax_due_date" "date",
    "broker_company_id" "uuid" REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL,
    "customs_warehouse" "text",
    "notes" "text",
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "updated_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customs_declarations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customs_declarations_aforo_chk" CHECK (
      ("aforo_channel" IS NULL) OR ("aforo_channel" = ANY (ARRAY['green'::"text", 'yellow'::"text", 'red'::"text"]))
    )
);


ALTER TABLE "public"."customs_declarations" OWNER TO "postgres";


COMMENT ON TABLE "public"."customs_declarations" IS 'Declaración Única de Importación (DUI) como dato estructurado. Una DUI puede amparar varios vehículos (ver customs_declaration_vehicles). Deliberadamente delgada: el archivo de la DUI va en vehicle_documents, los tributos y honorarios del despachante en vehicle_expenses, y el avance del trámite en vehicle_states. Acá solo vive lo que no tiene otro lugar.';

COMMENT ON COLUMN "public"."customs_declarations"."dui_number" IS 'Número de DUI asignado por la Aduana. Nullable: la fila puede crearse mientras el trámite está en curso y el número todavía no salió. Único entre las que sí lo tienen (índice parcial).';

COMMENT ON COLUMN "public"."customs_declarations"."aforo_channel" IS 'Canal de aforo asignado: green (verde, levante directo), yellow (amarillo, revisión documental), red (rojo, reconocimiento físico). Nullable hasta que la Aduana lo asigna. Determina cuánto se demora y cuánto almacenaje se paga.';

COMMENT ON COLUMN "public"."customs_declarations"."accepted_at" IS 'Fecha de aceptación de la declaración por la Aduana. Es el hecho que arranca el plazo de pago de tributos.';

COMMENT ON COLUMN "public"."customs_declarations"."tax_due_date" IS 'Fecha límite de pago de los tributos aduaneros (3 días hábiles desde la aceptación). Se guarda como fecha calculada y no se deriva de accepted_at en tiempo de lectura porque los días hábiles dependen de feriados que el sistema no modela. Alimenta la alerta de mayor valor del módulo: vencerla cuesta multas y almacenaje.';

COMMENT ON COLUMN "public"."customs_declarations"."broker_company_id" IS 'Despachante de aduana interviniente (contact_companies). Sus honorarios NO van acá: son un vehicle_expenses con categoría "Despachante de aduana".';

COMMENT ON COLUMN "public"."customs_declarations"."customs_warehouse" IS 'Recinto aduanero donde está la mercadería. Texto libre y no FK: no existe catálogo de recintos en el proyecto y crear uno para un campo informativo sería más superficie que valor.';


CREATE UNIQUE INDEX IF NOT EXISTS "customs_declarations_dui_number_uq" ON "public"."customs_declarations"
  USING "btree" ("dui_number") WHERE ("dui_number" IS NOT NULL);

-- Sirve la futura alerta de vencimiento de pago de tributos.
CREATE INDEX IF NOT EXISTS "idx_customs_declarations_tax_due" ON "public"."customs_declarations"
  USING "btree" ("tax_due_date") WHERE ("tax_due_date" IS NOT NULL);


CREATE OR REPLACE TRIGGER "trg_customs_declarations_upd" BEFORE UPDATE ON "public"."customs_declarations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."customs_declarations" ENABLE ROW LEVEL SECURITY;


-- La política SELECT depende de customs_declaration_vehicles: se define al
-- final del archivo, después de crear esa tabla (mismo orden que shipments).
-- Escritura por comando (INSERT/UPDATE/DELETE), no FOR ALL: una política
-- FOR ALL también habilitaría SELECT y, como las políticas se combinan con OR,
-- dejaría pasar filas que la política de lectura no aprobó.
DROP POLICY IF EXISTS "customs_declarations: insertar" ON "public"."customs_declarations";
CREATE POLICY "customs_declarations: insertar" ON "public"."customs_declarations" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.customs.write')));

DROP POLICY IF EXISTS "customs_declarations: editar" ON "public"."customs_declarations";
CREATE POLICY "customs_declarations: editar" ON "public"."customs_declarations" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.customs.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.customs.write')));

DROP POLICY IF EXISTS "customs_declarations: eliminar" ON "public"."customs_declarations";
CREATE POLICY "customs_declarations: eliminar" ON "public"."customs_declarations" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.customs.write')));


GRANT ALL ON TABLE "public"."customs_declarations" TO "anon";
GRANT ALL ON TABLE "public"."customs_declarations" TO "authenticated";
GRANT ALL ON TABLE "public"."customs_declarations" TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. customs_declaration_vehicles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."customs_declaration_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "declaration_id" "uuid" NOT NULL REFERENCES "public"."customs_declarations"("id") ON DELETE CASCADE,
    "vehicle_id" "uuid" NOT NULL REFERENCES "public"."vehicles"("id") ON DELETE CASCADE,
    "added_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "removed_at" timestamp with time zone,
    CONSTRAINT "customs_declaration_vehicles_pkey" PRIMARY KEY ("id")
);


ALTER TABLE "public"."customs_declaration_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."customs_declaration_vehicles" IS 'Vehículos amparados por una DUI. Espejo exacto de shipment_vehicles: removed_at = soft-removal, para sacar un vehículo de la declaración sin perder el historial de que estuvo ahí.';


CREATE INDEX IF NOT EXISTS "idx_customs_declaration_vehicles_declaration" ON "public"."customs_declaration_vehicles" USING "btree" ("declaration_id");
CREATE INDEX IF NOT EXISTS "idx_customs_declaration_vehicles_vehicle" ON "public"."customs_declaration_vehicles" USING "btree" ("vehicle_id");

-- Un vehículo se nacionaliza una sola vez: no puede estar activo en dos
-- declaraciones a la vez. Mismo índice único parcial que
-- shipment_vehicles_active_vehicle_uq.
CREATE UNIQUE INDEX IF NOT EXISTS "customs_declaration_vehicles_active_vehicle_uq" ON "public"."customs_declaration_vehicles"
  USING "btree" ("vehicle_id") WHERE ("removed_at" IS NULL);


ALTER TABLE "public"."customs_declaration_vehicles" ENABLE ROW LEVEL SECURITY;


-- Argumento dependiente de la fila: no se puede envolver en subquery.
DROP POLICY IF EXISTS "customs_declaration_vehicles: leer" ON "public"."customs_declaration_vehicles";
CREATE POLICY "customs_declaration_vehicles: leer" ON "public"."customs_declaration_vehicles" FOR SELECT TO "authenticated"
  USING ("public"."can_access_vehicle_logistics"("vehicle_id"));


DROP POLICY IF EXISTS "customs_declaration_vehicles: insertar" ON "public"."customs_declaration_vehicles";
CREATE POLICY "customs_declaration_vehicles: insertar" ON "public"."customs_declaration_vehicles" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.customs.write')));

DROP POLICY IF EXISTS "customs_declaration_vehicles: editar" ON "public"."customs_declaration_vehicles";
CREATE POLICY "customs_declaration_vehicles: editar" ON "public"."customs_declaration_vehicles" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.customs.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.customs.write')));

DROP POLICY IF EXISTS "customs_declaration_vehicles: eliminar" ON "public"."customs_declaration_vehicles";
CREATE POLICY "customs_declaration_vehicles: eliminar" ON "public"."customs_declaration_vehicles" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.customs.write')));


GRANT ALL ON TABLE "public"."customs_declaration_vehicles" TO "anon";
GRANT ALL ON TABLE "public"."customs_declaration_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."customs_declaration_vehicles" TO "service_role";


-- -----------------------------------------------------------------------------
-- 3. Lectura de customs_declarations (depende de la tabla puente)
-- -----------------------------------------------------------------------------
-- Copia exacta del criterio de "shipments: leer": get_my_role() envuelta en
-- subquery (argumento constante → InitPlan); el EXISTS depende de la fila
-- (customs_declarations.id) y no puede promoverse. Una declaración es visible
-- si el usuario puede ver alguno de los vehículos que ampara.
DROP POLICY IF EXISTS "customs_declarations: leer" ON "public"."customs_declarations";
CREATE POLICY "customs_declarations: leer" ON "public"."customs_declarations" FOR SELECT TO "authenticated"
  USING (
    ((SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))
    OR EXISTS (
      SELECT 1 FROM "public"."customs_declaration_vehicles" "cdv"
      WHERE "cdv"."declaration_id" = "customs_declarations"."id"
        AND "cdv"."removed_at" IS NULL
        AND "public"."can_access_vehicle_logistics"("cdv"."vehicle_id")
    )
  );
