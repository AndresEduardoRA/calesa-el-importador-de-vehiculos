-- =============================================================================
-- 20260824040745 — Factores de depreciación del cotizador (solo DATOS)
-- -----------------------------------------------------------------------------
-- POR QUÉ EXISTE ESTA MIGRACIÓN
--
-- `20260824040742_remote_schema.sql` es un dump SCHEMA-ONLY: trae la tabla
-- `public.quote_depreciation_factors` con sus policies e índices, pero ninguna
-- de sus 27 filas. Sin ellas el cotizador USA y el de China no tienen de dónde
-- sacar el factor del año y quedan inservibles en cualquier base recién creada.
--
-- Va como migración y no como seed por el mismo motivo que en su versión
-- original (20260817120000): es la configuración de arranque del cotizador, no
-- datos de prueba. Producción ya las tiene, así que re-aplicar esto allá es un
-- no-op gracias al ON CONFLICT.
--
-- Los valores son los de la migración original, sin tocar una sola cifra.
-- =============================================================================

-- Origen: `src/features/cotizaciones/depreciation.ts` tal como estaba antes de
-- que la tabla existiera. `sort_order` = el índice del array (0…8), para que
-- las pills salgan en el mismo orden visual 2026 → 2018.
--
-- `usa` y `china` son idénticas fila por fila. Se siembran por separado igual,
-- porque son configuraciones independientes: el sentido de esta migración es
-- justamente que puedan divergir sin tocar código.
--
-- `ON CONFLICT DO NOTHING`: si la fila ya existe (re-aplicación, `db reset` con
-- datos ya editados) se respeta lo que hay. Este seed siembra, no reinicia.
INSERT INTO public.quote_depreciation_factors (scope, year, factor, sort_order)
VALUES
  -- USA — auto gasolina / híbrido / USA→Chile (DP_BY_YEAR)
  ('usa',      2026, 1.0,   0),
  ('usa',      2025, 0.8,   1),
  ('usa',      2024, 0.64,  2),
  ('usa',      2023, 0.512, 3),
  ('usa',      2022, 0.41,  4),
  ('usa',      2021, 0.328, 5),
  ('usa',      2020, 0.328, 6),
  ('usa',      2019, 0.328, 7),
  ('usa',      2018, 0.326, 8),

  -- USA — motos (DP_BY_YEAR_MOTO). Multiplicadores, no proporciones: ver el
  -- comentario de la columna `factor` y el CHECK que deliberadamente no existe.
  ('usa_moto', 2026, 5,     0),
  ('usa_moto', 2025, 10,    1),
  ('usa_moto', 2024, 20,    2),
  ('usa_moto', 2023, 25,    3),
  ('usa_moto', 2022, 30,    4),
  ('usa_moto', 2021, 30,    5),
  ('usa_moto', 2020, 30,    6),
  ('usa_moto', 2019, 30,    7),
  ('usa_moto', 2018, 30,    8),

  -- China (DP_BY_YEAR_CHINA)
  ('china',    2026, 1.0,   0),
  ('china',    2025, 0.8,   1),
  ('china',    2024, 0.64,  2),
  ('china',    2023, 0.512, 3),
  ('china',    2022, 0.41,  4),
  ('china',    2021, 0.328, 5),
  ('china',    2020, 0.328, 6),
  ('china',    2019, 0.328, 7),
  ('china',    2018, 0.326, 8)
ON CONFLICT (scope, year) DO NOTHING;
