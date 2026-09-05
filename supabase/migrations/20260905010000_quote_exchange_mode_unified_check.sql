-- ═══════════════════════════════════════════════════════════════════════════
-- exchange_mode = 'unified': cierra el hallazgo de docs/PLAN.md
-- ("quote_exchange_mode = 'unified' pasa la validación y muere en el CHECK").
--
-- Decisión de producto (no una tasa nueva): 'unified' dice "hay un solo dólar,
-- el paralelo (blue_dollar)" — deja de existir la distinción oficial/paralelo
-- para el FRONTEND. update_quote_constants() (remote_schema.sql:4729-4732) YA
-- acepta 'unified' desde que se escribió el RPC; lo único que faltaba era
-- este CHECK. No se toca la función: nada más se ensancha el enum-como-CHECK
-- en las dos tablas que lo usan.
--
-- Ambos ALTER son estrictamente un SUPERSET del CHECK anterior (se agrega un
-- valor permitido, no se saca ninguno) — toda fila existente ya es válida
-- bajo el nuevo CHECK, no hace falta NOT VALID/VALIDATE CONSTRAINT.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.app_settings
  DROP CONSTRAINT app_settings_exchange_mode_chk;

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_exchange_mode_chk
  CHECK (quote_exchange_mode = ANY (ARRAY['official'::text, 'blue'::text, 'unified'::text, 'both'::text]));

COMMENT ON COLUMN public.app_settings.quote_exchange_mode IS
  'Modo de tipo de cambio de referencia para el frontend: official | blue | unified | both. unified = un solo dólar (el paralelo/blue_dollar); no distingue oficial de paralelo en el display.';

ALTER TABLE public.quotes
  DROP CONSTRAINT quotes_exchange_mode_chk;

ALTER TABLE public.quotes
  ADD CONSTRAINT quotes_exchange_mode_chk
  CHECK (exchange_mode IS NULL OR exchange_mode = ANY (ARRAY['official'::text, 'blue'::text, 'unified'::text, 'both'::text]));

COMMENT ON COLUMN public.quotes.exchange_mode IS
  'Modo de cambio a mostrar: official | blue | unified | both. NULL = usar app_settings.quote_exchange_mode. unified = un solo dólar (el paralelo); no muestra columna oficial.';

-- ── Columnas VESTIGIALES (2026-09-05) ───────────────────────────────────────
-- Reservadas para una FUTURA tasa "unificada" propia, distinta de blue_dollar.
-- Decisión de producto tomada en este cambio: exchange_mode = 'unified' NO
-- introduce una tasa nueva y NO usa estas tres columnas — reutiliza
-- blue_dollar/computed_total_usd_blue tal cual (grep exhaustivo: no se leen
-- ni se escriben en ningún render/motor hoy). No se dropean: si el negocio
-- decide después una tasa unificada real y separada de la paralela, la
-- columna ya existe con su semántica documentada.

COMMENT ON COLUMN public.app_settings.quote_unified_dollar IS
  'VESTIGIAL (2026-09-05): reservada para una futura tasa "unificada" propia y distinta de quote_blue_dollar. El modo unified actual NO la usa — reutiliza quote_blue_dollar. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';

COMMENT ON COLUMN public.quotes.unified_dollar IS
  'VESTIGIAL (2026-09-05): reservada para una futura tasa "unificada" propia y distinta de blue_dollar. exchange_mode = ''unified'' NO la usa — reutiliza blue_dollar. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';

COMMENT ON COLUMN public.quotes.computed_total_unified IS
  'VESTIGIAL (2026-09-05): pensada para el total calculado con una futura tasa unificada propia. exchange_mode = ''unified'' NO la usa — el total mostrado en ese modo es computed_total_usd_blue. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';
