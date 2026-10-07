-- Cuarta variante de `quote_depreciation_factors`: `china_moto`, mismo
-- patrón que `usa`/`usa_moto` (dos tablas para el mismo cotizador según el
-- tipo de vehículo). La señal para elegir tabla en el cotizador China es
-- `catalog_vehicles.body_style = 'motocicleta'` — ya se usa hoy para sugerir
-- tipo fiscal y tarifa de transporte (`resolveTaxVehicleType`/
-- `resolveTransportRate`), así que reutilizarla acá no suma un concepto
-- nuevo.
--
-- `china_moto` usa la MISMA semántica que `china` (multiplicador 0.326–1.0),
-- no la de `usa_moto` (5–30): por eso se siembra como copia exacta de las
-- filas de `china` (mismos años, mismos factores), no de `usa_moto`. El día 1
-- una moto China cotiza exactamente igual que hoy (que no distinguía moto de
-- auto) — cero sorpresa en producción. Los valores reales de moto los carga
-- después el admin desde el propio modal de depreciación
-- (`DepreciationModal`, pestaña «Motos»).

SET search_path = '';

ALTER TABLE "public"."quote_depreciation_factors"
  DROP CONSTRAINT "quote_depreciation_factors_scope_chk";

ALTER TABLE "public"."quote_depreciation_factors"
  ADD CONSTRAINT "quote_depreciation_factors_scope_chk"
  CHECK (("scope" = ANY (ARRAY['usa'::"text", 'usa_moto'::"text", 'china'::"text", 'china_moto'::"text"])));

COMMENT ON COLUMN "public"."quote_depreciation_factors"."scope" IS 'usa = auto/híbrido/USA→Chile · usa_moto = motos USA (multiplicadores 5-30, no proporciones) · china = cotizador China (autos) · china_moto = cotizador China (motos, misma semántica 0.326-1.0 que china).';

-- Copia exacta de `china` (mismos años, mismos factores) — ver comentario de
-- arriba. `ON CONFLICT` por si esta migración se reaplica contra una base que
-- ya tenga filas `china_moto`.
INSERT INTO "public"."quote_depreciation_factors"
  ("scope", "year", "factor", "sort_order", "is_active", "created_by")
SELECT 'china_moto', "year", "factor", "sort_order", "is_active", "created_by"
FROM "public"."quote_depreciation_factors"
WHERE "scope" = 'china'
ON CONFLICT ("scope", "year") DO NOTHING;
