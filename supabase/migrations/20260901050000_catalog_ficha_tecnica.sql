-- ═══════════════════════════════════════════════════════════════════════════
-- Ficha técnica de catalog_vehicles (China): enums nuevos + columnas nuevas
-- ═══════════════════════════════════════════════════════════════════════════
-- No depende transaccionalmente de 20260901040000_catalog_ficha_tecnica_enum_values.sql:
-- lo de acá solo usa TIPOS preexistentes (transmission_type) o recién creados
-- en esta misma migración (catalog_drivetrain, catalog_body_style), nunca un
-- valor de enum agregado con ADD VALUE en otra transacción. El orden entre
-- ambos archivos es narrativo (vocabulario antes que lo que lo usa), no una
-- dependencia dura.
--
-- year/model/fuel_type/condition ya existen y no se tocan. Todas las columnas
-- nuevas son nullable: las filas existentes quedan en NULL, no hay forma de
-- derivar estos datos retroactivamente. "Kilometraje solo si es usado" es
-- regla de formulario, no CHECK — hay filas usadas viejas que podrían
-- violarla.
--
-- Nota de alcance: la vista pública `web.vehiculos_china`
-- (20260901000000_web_publicacion.sql) sigue devolviendo NULL fijo para
-- transmision/carroceria/traccion/km — cablearla con datos reales es un
-- follow-up, no parte de esta migración (solo schema + tipos).
-- ═══════════════════════════════════════════════════════════════════════════

-- Tracción — nuevo, exclusivo de catalog_vehicles por ahora.
CREATE TYPE "public"."catalog_drivetrain" AS ENUM (
    'delantera',
    'trasera',
    'awd',
    '4x4',
    '6x6',
    'otra'
);
ALTER TYPE "public"."catalog_drivetrain" OWNER TO "postgres";

-- Carrocería — nuevo, exclusivo de catalog_vehicles por ahora. Claves en
-- español snake_case a propósito: "vagoneta" y "camioneta" no tienen
-- traducción estable al inglés, y renombrar un valor de enum después sale
-- caro.
CREATE TYPE "public"."catalog_body_style" AS ENUM (
    'auto',
    'crossover',
    'vagoneta',
    'vagoneta_grande',
    'camioneta',
    'camioneta_grande',
    'camion',
    'tracto_camion',
    'utv',
    'atv',
    'motocicleta'
);
ALTER TYPE "public"."catalog_body_style" OWNER TO "postgres";

ALTER TABLE "public"."catalog_vehicles"
  ADD COLUMN IF NOT EXISTS "brand" "text",
  ADD COLUMN IF NOT EXISTS "displacement_cc" integer,
  ADD COLUMN IF NOT EXISTS "drivetrain" "public"."catalog_drivetrain",
  ADD COLUMN IF NOT EXISTS "transmission" "public"."transmission_type",
  ADD COLUMN IF NOT EXISTS "body_style" "public"."catalog_body_style",
  ADD COLUMN IF NOT EXISTS "mileage_km" integer,
  ADD CONSTRAINT "catalog_vehicles_mileage_km_chk" CHECK ((("mileage_km" IS NULL) OR ("mileage_km" >= 0))),
  ADD CONSTRAINT "catalog_vehicles_displacement_cc_chk" CHECK ((("displacement_cc" IS NULL) OR ("displacement_cc" > 0))),
  ADD CONSTRAINT "catalog_vehicles_brand_not_blank_chk" CHECK ((("brand" IS NULL) OR ("btrim"("brand") <> ''::"text")));

COMMENT ON COLUMN "public"."catalog_vehicles"."brand" IS 'Marca (ej. BYD, Geely). Nullable: filas viejas no la tienen.';
COMMENT ON COLUMN "public"."catalog_vehicles"."displacement_cc" IS 'Cilindrada del motor en cc. NULL en eléctricos y en filas sin dato.';
COMMENT ON COLUMN "public"."catalog_vehicles"."drivetrain" IS 'delantera | trasera | awd | 4x4 | 6x6 | otra.';
COMMENT ON COLUMN "public"."catalog_vehicles"."transmission" IS 'automatic | manual | cvt | other | robotizada | secuencial. Mismo enum que vehicles.transmission y office_vehicles.transmission.';
COMMENT ON COLUMN "public"."catalog_vehicles"."body_style" IS 'auto | crossover | vagoneta | vagoneta_grande | camioneta | camioneta_grande | camion | tracto_camion | utv | atv | motocicleta.';
COMMENT ON COLUMN "public"."catalog_vehicles"."mileage_km" IS 'Kilometraje. "Solo si es usado" es regla de formulario, no CHECK: hay filas usadas viejas que podrían violarlo.';
COMMENT ON COLUMN "public"."catalog_vehicles"."fuel_type" IS 'gasoline | hybrid | plugin_hybrid | diesel | electric | other | gnv | glp | hidrogeno.';

-- Índices para los filtros que va a necesitar la ficha técnica.
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_brand" ON "public"."catalog_vehicles" USING "btree" ("brand");
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_body_style" ON "public"."catalog_vehicles" USING "btree" ("body_style");
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_year" ON "public"."catalog_vehicles" USING "btree" ("year");
CREATE INDEX IF NOT EXISTS "idx_catalog_vehicles_condition" ON "public"."catalog_vehicles" USING "btree" ("condition");
