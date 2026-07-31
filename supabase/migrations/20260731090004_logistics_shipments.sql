-- =============================================================================
-- 20260731090004 — Embarques consolidados
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · public.shipments         — booking/contenedor con naviera y puertos.
--   · public.shipment_vehicles — qué vehículos consolidan en cada embarque,
--     con soft-removal (removed_at) para no perder el historial.
--   · RLS + índices, incluido el único parcial que impide que un vehículo esté
--     activo en dos embarques a la vez.
--
-- Qué asume:
--   · 20260731090001 (has_permission, can_access_vehicle_logistics) aplicada.
--   · public.contact_companies, public.ports, public.vehicles existen.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. shipments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."shipments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "reference" "text",
    "carrier_company_id" "uuid" REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL,
    "origin_port_id" "uuid" REFERENCES "public"."ports"("id") ON DELETE SET NULL,
    "destination_port_id" "uuid" REFERENCES "public"."ports"("id") ON DELETE SET NULL,
    "status" "text" DEFAULT 'planned'::"text" NOT NULL,
    "departure_at" timestamp with time zone,
    "eta" timestamp with time zone,
    "arrived_at" timestamp with time zone,
    "notes" "text",
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "updated_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shipments_status_chk" CHECK (("status" = ANY (ARRAY['planned'::"text", 'in_transit'::"text", 'arrived'::"text", 'closed'::"text"])))
);


ALTER TABLE "public"."shipments" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipments" IS 'Consolidados de embarque (booking/contenedor). Un embarque agrupa varios vehículos; un vehículo está activo en un solo embarque a la vez.';


CREATE INDEX IF NOT EXISTS "idx_shipments_status" ON "public"."shipments" USING "btree" ("status");
CREATE INDEX IF NOT EXISTS "idx_shipments_eta" ON "public"."shipments" USING "btree" ("eta");


CREATE OR REPLACE TRIGGER "trg_shipments_upd" BEFORE UPDATE ON "public"."shipments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


ALTER TABLE "public"."shipments" ENABLE ROW LEVEL SECURITY;


-- La política SELECT de shipments depende de shipment_vehicles: se define al
-- final del archivo, después de crear esa tabla.
-- Escritura por comando (INSERT/UPDATE/DELETE), no FOR ALL: una política FOR ALL
-- también habilitaría SELECT y, como las políticas se combinan con OR, dejaría
-- pasar filas que la política de lectura no aprobó.
DROP POLICY IF EXISTS "shipments: gestionar" ON "public"."shipments";

DROP POLICY IF EXISTS "shipments: insertar" ON "public"."shipments";
CREATE POLICY "shipments: insertar" ON "public"."shipments" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.shipment.write')));

DROP POLICY IF EXISTS "shipments: editar" ON "public"."shipments";
CREATE POLICY "shipments: editar" ON "public"."shipments" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.shipment.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.shipment.write')));

DROP POLICY IF EXISTS "shipments: eliminar" ON "public"."shipments";
CREATE POLICY "shipments: eliminar" ON "public"."shipments" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.shipment.write')));


GRANT ALL ON TABLE "public"."shipments" TO "anon";
GRANT ALL ON TABLE "public"."shipments" TO "authenticated";
GRANT ALL ON TABLE "public"."shipments" TO "service_role";


-- -----------------------------------------------------------------------------
-- 2. shipment_vehicles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."shipment_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "shipment_id" "uuid" NOT NULL REFERENCES "public"."shipments"("id") ON DELETE CASCADE,
    "vehicle_id" "uuid" NOT NULL REFERENCES "public"."vehicles"("id") ON DELETE CASCADE,
    "added_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "removed_at" timestamp with time zone,
    CONSTRAINT "shipment_vehicles_pkey" PRIMARY KEY ("id")
);


ALTER TABLE "public"."shipment_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipment_vehicles" IS 'Vehículos consolidados en un embarque. removed_at = soft-removal: sacar un vehículo del embarque sin perder el historial de que estuvo ahí.';


CREATE INDEX IF NOT EXISTS "idx_shipment_vehicles_shipment" ON "public"."shipment_vehicles" USING "btree" ("shipment_id");
CREATE INDEX IF NOT EXISTS "idx_shipment_vehicles_vehicle" ON "public"."shipment_vehicles" USING "btree" ("vehicle_id");
CREATE UNIQUE INDEX IF NOT EXISTS "shipment_vehicles_active_vehicle_uq" ON "public"."shipment_vehicles" USING "btree" ("vehicle_id") WHERE ("removed_at" IS NULL);


ALTER TABLE "public"."shipment_vehicles" ENABLE ROW LEVEL SECURITY;


-- Argumento dependiente de la fila: no se puede envolver en subquery.
DROP POLICY IF EXISTS "shipment_vehicles: leer" ON "public"."shipment_vehicles";
CREATE POLICY "shipment_vehicles: leer" ON "public"."shipment_vehicles" FOR SELECT TO "authenticated"
  USING ("public"."can_access_vehicle_logistics"("vehicle_id"));


DROP POLICY IF EXISTS "shipment_vehicles: gestionar" ON "public"."shipment_vehicles";

DROP POLICY IF EXISTS "shipment_vehicles: insertar" ON "public"."shipment_vehicles";
CREATE POLICY "shipment_vehicles: insertar" ON "public"."shipment_vehicles" FOR INSERT TO "authenticated"
  WITH CHECK ((SELECT "public"."has_permission"('logistics.shipment.write')));

DROP POLICY IF EXISTS "shipment_vehicles: editar" ON "public"."shipment_vehicles";
CREATE POLICY "shipment_vehicles: editar" ON "public"."shipment_vehicles" FOR UPDATE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.shipment.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.shipment.write')));

DROP POLICY IF EXISTS "shipment_vehicles: eliminar" ON "public"."shipment_vehicles";
CREATE POLICY "shipment_vehicles: eliminar" ON "public"."shipment_vehicles" FOR DELETE TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.shipment.write')));


GRANT ALL ON TABLE "public"."shipment_vehicles" TO "anon";
GRANT ALL ON TABLE "public"."shipment_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."shipment_vehicles" TO "service_role";


-- -----------------------------------------------------------------------------
-- 3. Lectura de shipments (depende de shipment_vehicles, por eso va al final)
-- -----------------------------------------------------------------------------
-- get_my_role() envuelta en subquery (argumento constante, se promueve a
-- InitPlan). El EXISTS sí depende de la fila (shipments.id) y no puede
-- promoverse: un embarque es visible si el usuario ve alguno de sus vehículos.
DROP POLICY IF EXISTS "shipments: leer" ON "public"."shipments";
CREATE POLICY "shipments: leer" ON "public"."shipments" FOR SELECT TO "authenticated"
  USING (
    ((SELECT "public"."get_my_role"()) = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))
    OR EXISTS (
      SELECT 1 FROM "public"."shipment_vehicles" "sv"
      WHERE "sv"."shipment_id" = "shipments"."id"
        AND "sv"."removed_at" IS NULL
        AND "public"."can_access_vehicle_logistics"("sv"."vehicle_id")
    )
  );
