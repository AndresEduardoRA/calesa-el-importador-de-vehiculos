-- ═══════════════════════════════════════════════════════════════════════════
-- Ficha técnica de catalog_vehicles (China): valores nuevos en enums existentes
-- ═══════════════════════════════════════════════════════════════════════════
-- Va SOLA, sin nada que los use, por la misma razón que
-- 20260901005000_web_enums.sql: ALTER TYPE ... ADD VALUE no puede usarse en
-- la misma transacción en la que se agrega el valor, y cada archivo de
-- migración corre en su propia transacción. Los dos enums NUEVOS
-- (catalog_drivetrain, catalog_body_style) no tienen esta restricción — un
-- CREATE TYPE ... AS ENUM se puede usar de inmediato — así que van, junto con
-- las columnas que los usan, en la siguiente migración
-- (20260901050000_catalog_ficha_tecnica.sql).
-- ═══════════════════════════════════════════════════════════════════════════

-- Transmisión — transmission_type ya lo usan vehicles y office_vehicles.
-- Aditivo: el formulario USA sigue ofreciendo sus 4 opciones de siempre, sin
-- cambios.
ALTER TYPE "public"."transmission_type" ADD VALUE IF NOT EXISTS 'robotizada';
ALTER TYPE "public"."transmission_type" ADD VALUE IF NOT EXISTS 'secuencial';

-- Combustible — catalog_fuel_type ya lo usan catalog_vehicles y
-- office_vehicles.
ALTER TYPE "public"."catalog_fuel_type" ADD VALUE IF NOT EXISTS 'gnv';
ALTER TYPE "public"."catalog_fuel_type" ADD VALUE IF NOT EXISTS 'glp';
ALTER TYPE "public"."catalog_fuel_type" ADD VALUE IF NOT EXISTS 'hidrogeno';
