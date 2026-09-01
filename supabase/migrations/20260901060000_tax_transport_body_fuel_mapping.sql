-- ═══════════════════════════════════════════════════════════════════════════
-- Mapeo carrocería/combustible → tipo fiscal y categoría de transporte
-- ═══════════════════════════════════════════════════════════════════════════
-- El vínculo vive en las FILAS de los catálogos que ya existen, no en una
-- tabla de mapeo aparte: así renombrar un `label` desde /configuracion no
-- rompe nada, porque lo que matchea es el valor del enum, no el texto.
--
-- Solo schema: DEFAULT '{}' para todas las filas existentes, incluidas las de
-- producción. No hay backfill de datos reales — nadie puede adivinar la
-- categorización fiscal real de un negocio desde una migración. Cargar estos
-- arrays a mano es una UI futura, fuera de esta entrega.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE "public"."tax_vehicle_types"
  ADD COLUMN "body_styles" "public"."catalog_body_style"[] DEFAULT '{}' NOT NULL,
  ADD COLUMN "fuel_types" "public"."catalog_fuel_type"[] DEFAULT '{}' NOT NULL;

ALTER TABLE "public"."transport_rates"
  ADD COLUMN "body_styles" "public"."catalog_body_style"[] DEFAULT '{}' NOT NULL;

COMMENT ON COLUMN "public"."tax_vehicle_types"."body_styles" IS 'Carrocerías que resuelven a este tipo fiscal (resolveTaxVehicleType, configuracion/lib/tax-transport-resolver.ts). Vacío = no participa en la resolución automática.';
COMMENT ON COLUMN "public"."tax_vehicle_types"."fuel_types" IS 'Combustibles que resuelven a este tipo fiscal, con precedencia sobre body_styles.';
COMMENT ON COLUMN "public"."transport_rates"."body_styles" IS 'Carrocerías que resuelven a esta tarifa dentro de su ruta (resolveTransportRate). Vacío = no participa en la resolución automática.';
