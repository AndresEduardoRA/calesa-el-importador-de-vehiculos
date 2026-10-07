-- =============================================================================
-- 20260917120000 — Precio público como rango: columnas + holgura configurable.
-- -----------------------------------------------------------------------------
-- Fase 2 de docs/precio-publico.md (§4 y §5). Sólo columnas: el cálculo vive en
-- TypeScript (el motor real de `computeQuote`/`computeChinaQuote`, el mismo
-- que `pnpm verify:formulas` vigila) y esta migración es aditiva y en NO-OP
-- para el sitio — ninguna vista de `web` se toca acá.
--
-- Las seis columnas de precio público son IDÉNTICAS en las tres tablas de
-- vehículos (mismo contrato de salida, entrada por origen — doc §3):
--
--   public_price_from_usd / public_price_to_usd   -- el rango, ya redondeado
--   public_price_version_id                        -- versión de fórmula usada
--   public_price_blue / public_price_official      -- TC con los que se calculó
--   public_price_at                                -- cuándo se calculó
--
-- `public_price_version_id` referencia `quote_formula_versions(id)` con
-- `ON DELETE SET NULL`: las versiones son append-only y nunca se borran una
-- vez publicadas, así que este ON DELETE es una red de más, no un camino que
-- se vaya a ejercitar. Queda NULL a propósito cuando la base es Oficina o un
-- `public_price_usd` cargado a mano (doc §5.1: "la ausencia significa algo").
--
-- El CHECK "par completo" (`(from IS NULL) = (to IS NULL)`) es lo que impide
-- que "sin precio" se exprese con una sola columna en NULL — doc §6: nunca se
-- escribe 0, nunca queda una sola en NULL.
-- =============================================================================

BEGIN;

-- ── catalog_vehicles (China) ────────────────────────────────────────────────

ALTER TABLE public.catalog_vehicles
  ADD COLUMN public_price_from_usd numeric(14, 2),
  ADD COLUMN public_price_to_usd numeric(14, 2),
  ADD COLUMN public_price_version_id uuid
    REFERENCES public.quote_formula_versions (id) ON DELETE SET NULL,
  ADD COLUMN public_price_blue numeric(10, 4),
  ADD COLUMN public_price_official numeric(10, 4),
  ADD COLUMN public_price_at timestamptz;

ALTER TABLE public.catalog_vehicles
  ADD CONSTRAINT catalog_vehicles_public_price_pair_chk
    CHECK ((public_price_from_usd IS NULL) = (public_price_to_usd IS NULL)),
  ADD CONSTRAINT catalog_vehicles_public_price_order_chk
    CHECK (
      public_price_to_usd IS NULL OR public_price_to_usd >= public_price_from_usd
    );

COMMENT ON COLUMN public.catalog_vehicles.public_price_from_usd IS 'Piso del rango de precio público (USD), ya redondeado a la grilla del §4 de docs/precio-publico.md. NULL junto con public_price_to_usd = "sin precio publicado" (ver public_price_pair_chk).';
COMMENT ON COLUMN public.catalog_vehicles.public_price_to_usd IS 'Techo del rango de precio público (USD), ya redondeado. Siempre >= public_price_from_usd (public_price_order_chk).';
COMMENT ON COLUMN public.catalog_vehicles.public_price_version_id IS 'Versión de quote_formula_versions (origin=china) con la que se calculó el rango. NULL cuando la base salió de public_price_usd (override manual): esa fila no tiene versión con la que compararse.';
COMMENT ON COLUMN public.catalog_vehicles.public_price_blue IS 'Dólar paralelo (app_settings.quote_blue_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.catalog_vehicles.public_price_official IS 'Dólar oficial (app_settings.quote_official_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.catalog_vehicles.public_price_at IS 'Cuándo se calculó el rango vigente.';

-- ── vehicles (USA) ───────────────────────────────────────────────────────────

ALTER TABLE public.vehicles
  ADD COLUMN public_price_from_usd numeric(14, 2),
  ADD COLUMN public_price_to_usd numeric(14, 2),
  ADD COLUMN public_price_version_id uuid
    REFERENCES public.quote_formula_versions (id) ON DELETE SET NULL,
  ADD COLUMN public_price_blue numeric(10, 4),
  ADD COLUMN public_price_official numeric(10, 4),
  ADD COLUMN public_price_at timestamptz;

ALTER TABLE public.vehicles
  ADD CONSTRAINT vehicles_public_price_pair_chk
    CHECK ((public_price_from_usd IS NULL) = (public_price_to_usd IS NULL)),
  ADD CONSTRAINT vehicles_public_price_order_chk
    CHECK (
      public_price_to_usd IS NULL OR public_price_to_usd >= public_price_from_usd
    );

COMMENT ON COLUMN public.vehicles.public_price_from_usd IS 'Piso del rango de precio público (USD), ya redondeado a la grilla del §4 de docs/precio-publico.md. NULL junto con public_price_to_usd = "sin precio publicado" (ver public_price_pair_chk). Sin buy_now_price no hay base: el lote queda sin precio, nunca se estima el martillo (doc §3).';
COMMENT ON COLUMN public.vehicles.public_price_to_usd IS 'Techo del rango de precio público (USD), ya redondeado. Siempre >= public_price_from_usd (public_price_order_chk).';
COMMENT ON COLUMN public.vehicles.public_price_version_id IS 'Versión de quote_formula_versions (origin=usa) con la que se calculó el rango. NULL cuando la base salió de public_price_usd (override manual).';
COMMENT ON COLUMN public.vehicles.public_price_blue IS 'Dólar paralelo (app_settings.quote_blue_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.vehicles.public_price_official IS 'Dólar oficial (app_settings.quote_official_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.vehicles.public_price_at IS 'Cuándo se calculó el rango vigente.';

-- ── office_vehicles (Oficina) ────────────────────────────────────────────────

ALTER TABLE public.office_vehicles
  ADD COLUMN public_price_from_usd numeric(14, 2),
  ADD COLUMN public_price_to_usd numeric(14, 2),
  ADD COLUMN public_price_version_id uuid
    REFERENCES public.quote_formula_versions (id) ON DELETE SET NULL,
  ADD COLUMN public_price_blue numeric(10, 4),
  ADD COLUMN public_price_official numeric(10, 4),
  ADD COLUMN public_price_at timestamptz;

ALTER TABLE public.office_vehicles
  ADD CONSTRAINT office_vehicles_public_price_pair_chk
    CHECK ((public_price_from_usd IS NULL) = (public_price_to_usd IS NULL)),
  ADD CONSTRAINT office_vehicles_public_price_order_chk
    CHECK (
      public_price_to_usd IS NULL OR public_price_to_usd >= public_price_from_usd
    );

COMMENT ON COLUMN public.office_vehicles.public_price_from_usd IS 'Piso del rango de precio público (USD), ya redondeado a la grilla del §4 de docs/precio-publico.md. Base = price_usd tal cual: Oficina no corre ninguna fórmula (doc §3).';
COMMENT ON COLUMN public.office_vehicles.public_price_to_usd IS 'Techo del rango de precio público (USD), ya redondeado. Siempre >= public_price_from_usd (public_price_order_chk).';
COMMENT ON COLUMN public.office_vehicles.public_price_version_id IS 'Siempre NULL a propósito: una venta en plaza no tiene versión de fórmula de la que salir (OFFICE_FORMULA_KEYS vacío). Oficina nunca cae "sin precio" por falta de versión publicada (doc §6).';
COMMENT ON COLUMN public.office_vehicles.public_price_blue IS 'Dólar paralelo (app_settings.quote_blue_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.office_vehicles.public_price_official IS 'Dólar oficial (app_settings.quote_official_dollar) vigente al momento del cálculo.';
COMMENT ON COLUMN public.office_vehicles.public_price_at IS 'Cuándo se calculó el rango vigente.';

-- ── web_settings: holgura del rango, una por origen ─────────────────────────
--
-- No en `quote_formula_versions.params` (no es un parámetro de fórmula, lo
-- rechazaría `validateFormulaParams`) ni en `app_settings` (no es una
-- constante de cálculo, es una decisión de qué muestra el sitio). Una por
-- origen, mismo precedente que `quote_exchange_mode_usa/china/office`
-- (20260909010000): la brecha paralelo/oficial que hay que absorber es el
-- doble en USA que en China (doc §4).

ALTER TABLE public.web_settings
  ADD COLUMN price_range_slack_usa numeric NOT NULL DEFAULT 0.15,
  ADD COLUMN price_range_slack_china numeric NOT NULL DEFAULT 0.15,
  ADD COLUMN price_range_slack_office numeric NOT NULL DEFAULT 0.15;

ALTER TABLE public.web_settings
  ADD CONSTRAINT web_settings_price_range_slack_usa_chk
    CHECK (price_range_slack_usa >= 0 AND price_range_slack_usa <= 1),
  ADD CONSTRAINT web_settings_price_range_slack_china_chk
    CHECK (price_range_slack_china >= 0 AND price_range_slack_china <= 1),
  ADD CONSTRAINT web_settings_price_range_slack_office_chk
    CHECK (price_range_slack_office >= 0 AND price_range_slack_office <= 1);

COMMENT ON COLUMN public.web_settings.price_range_slack_usa IS 'Holgura del rango de precio público de USA (0 a 1, ej. 0.15 = 15%). Ver docs/precio-publico.md §4: cubre la brecha entre el total "paralelo" y el "oficial" de una misma cotización.';
COMMENT ON COLUMN public.web_settings.price_range_slack_china IS 'Holgura del rango de precio público de China (0 a 1). Ver docs/precio-publico.md §4.';
COMMENT ON COLUMN public.web_settings.price_range_slack_office IS 'Holgura del rango de precio público de Oficina (0 a 1). Ver docs/precio-publico.md §4.';

COMMIT;
