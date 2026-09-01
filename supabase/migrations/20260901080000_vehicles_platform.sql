-- ═══════════════════════════════════════════════════════════════════════════
-- vehicles.platform: cierra el gap dejado por la detección de duplicados
-- (docs/ESTADO.md, fila vehiculos/cotizaciones del 2026-09-01)
-- ═══════════════════════════════════════════════════════════════════════════
-- idx_vehicles_lot_active es un índice único GLOBAL sobre `lot`. Copart e
-- IAAI numeran sus lotes por su cuenta — si alguna vez asignan el mismo
-- número, el INSERT del segundo choca contra el primero aunque sean dos
-- autos distintos. Esta migración agrega la columna que faltaba y vuelve el
-- índice compuesto (platform, lot).
--
-- Conteo hecho en la BD local antes de escribir esto (70 filas, 66 activas):
-- 100% resuelve por host a 'copart' (source_url siempre
-- https://www.copart.com/lot/<lot>, el patrón que generaba el toCopartUrl
-- que se sacó del código — todas son seed, no hay dato orgánico en este
-- entorno). 0 filas sin evidencia, 0 colisiones (platform, lot) tras el
-- backfill simulado. Por eso la columna es NULLABLE igual: el propio pedido
-- describe filas reales con source_url NULL ("lote pelado") que este seed no
-- ejercita, y Postgres no choca dos NULL entre sí en un índice único — esas
-- filas simplemente quedan fuera de la protección (no hay forma honesta de
-- saber si dos lotes sin plataforma conocida son o no el mismo).
--
-- La regla de host del backfill es la misma que ya usa la validación de
-- scraping (SUPPORTED_HOSTS en vehiculos/actions/actions-copart.ts, ahora
-- factorizada en vehiculos/lib/vehicle-auction/platform.ts): host exacto o
-- subdominio de copart.com/iaai.com.
--
-- idx_vehicles_lot (el btree plano sobre lot solo) NO se toca: sigue
-- haciendo falta para las consultas que filtran únicamente por lot sin
-- conocer la plataforma (lookupVehicleByLot cuando no hay URL pegada) — el
-- índice compuesto no sirve de prefijo para eso porque platform va primero.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TYPE "public"."auction_platform" AS ENUM (
    'copart',
    'iaai'
);
ALTER TYPE "public"."auction_platform" OWNER TO "postgres";

ALTER TABLE "public"."vehicles"
  ADD COLUMN IF NOT EXISTS "platform" "public"."auction_platform";

COMMENT ON COLUMN "public"."vehicles"."platform" IS 'Plataforma de subasta de origen (copart | iaai). NULL = sin evidencia suficiente para determinarla (fila legada sin source_url reconocible, o alta manual sin link) — deliberado, no se adivina.';

-- ── Backfill: deducir por host de source_url, misma regla que el scraping ──

UPDATE "public"."vehicles"
SET "platform" = 'copart'
WHERE "platform" IS NULL
  AND "source_url" ~* '^https?://([a-z0-9-]+\.)*copart\.com(/|$|\?)';

UPDATE "public"."vehicles"
SET "platform" = 'iaai'
WHERE "platform" IS NULL
  AND "source_url" ~* '^https?://([a-z0-9-]+\.)*iaai\.com(/|$|\?)';

-- ── Índice único: de (lot) global a (platform, lot) ─────────────────────────
-- Verificado antes de llegar acá que no hay colisiones (platform, lot) entre
-- filas activas tras el backfill de arriba — si las hubiera, este DROP+CREATE
-- rompería el deploy a propósito en vez de dejarlo pasar silenciosamente.

DROP INDEX IF EXISTS "public"."idx_vehicles_lot_active";

CREATE UNIQUE INDEX "idx_vehicles_platform_lot_active" ON "public"."vehicles" USING "btree" ("platform", "lot") WHERE ("deleted_at" IS NULL);
