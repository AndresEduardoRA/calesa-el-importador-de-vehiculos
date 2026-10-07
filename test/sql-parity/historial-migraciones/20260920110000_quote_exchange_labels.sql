-- =============================================================================
-- 20260920110000 — Nombres visibles de los tipos de dólar: editables desde
-- `/configuracion/cotizacion`, resueltos en RENDER
-- -----------------------------------------------------------------------------
-- PROBLEMA. "Oficial" / "Paralelo" / "Unificado" estaban escritos a mano en
-- tres lugares independientes que nunca se pusieron de acuerdo: la tabla
-- `EXCHANGE_MODE_RATE_INFO` de `rateForMode` (`configuracion/lib/
-- quote-settings.ts`), `EXCHANGE_MODE_LABEL` (`cotizaciones/constants.ts`), y
-- los `tipoCambio: 'Paralelo' | 'Oficial'` sueltos de los tres builders de
-- export (`{usa,china,office}/lib/build-quote-*-export-data.ts`). Cambiar cómo
-- se llama un dólar no podía hacerse sin editar código y desplegar.
--
-- FORMA ELEGIDA: cuatro columnas de texto, no jsonb ni tabla propia. Mismo
-- argumento que `quote_exchange_mode_{usa,china,office}`
-- (`20260909010000_quote_exchange_mode_by_source.sql`, ver también
-- docs/DECISIONES.md 2026-09-09): un jsonb pierde el CHECK por valor y el tipo
-- generado sería `Json` (cast a mano en cada lectura); una tabla propia suma
-- tabla + RLS + grants + una segunda query en cada sitio que hoy lee
-- `app_settings` de un saque, por un beneficio — agregar un tipo de dólar sin
-- migración — que ya es falso hoy (hay cuatro columnas fijas, no un catálogo
-- abierto).
--
-- LA CUARTA COLUMNA (`quote_label_customs`) SE CREA AHORA, SIN UI TODAVÍA. El
-- modo de cambio "aduanero" no existe como opción del cotizador — no hay un
-- quinto valor en `EXCHANGE_MODE_VALUES` ni un CHECK que lo admita en
-- `quote_exchange_mode_{usa,china,office}`. Se adelanta la columna de nombre
-- para no volver con una segunda migración de `ALTER TABLE` el día que el modo
-- exista; hasta entonces es una columna con valor por defecto que nadie edita
-- ni lee (`PRESENTATION_KEYS`/`QUOTE_SETTING_TYPES` la admiten para que el ⚙
-- pueda cambiarla algún día sin otra migración, pero ningún componente la
-- consume todavía).
--
-- VAN A `PRESENTATION_KEYS`, NUNCA A LAS DE FÓRMULA. Mismo argumento que el
-- modo y `show_bob` (docs/DECISIONES.md 2026-09-09): renombrar una etiqueta no
-- es un cambio de cálculo, así que no puede publicar una versión N+1 de
-- `quote_formula_versions` — el historial de precios registraría un cambio que
-- nunca ocurrió. Por eso viajan por el `coalesce` de `update_quote_constants`
-- (RPC no versionado), igual que los dos tipos de cambio y las seis de
-- presentación.
--
-- SE RESUELVEN EN RENDER, NO SE CONGELAN POR COTIZACIÓN. A diferencia de
-- `quotes.exchange_mode` (que sí queda fijo por fila, es un HECHO de esa
-- cotización), el NOMBRE del modo es sólo vocabulario de pantalla — vive
-- entero en `app_settings`, y una cotización vieja se re-exporta con el
-- nombre de HOY, no con el que tenía cuando se guardó. Es la misma distinción
-- que ya separaba `quote_exchange_mode_usa` (el default, editable) de
-- `quotes.exchange_mode` (el hecho, fijo) — acá no hay ni siquiera un "hecho"
-- por fila: el nombre nunca se guardó en `quotes`.
--
-- EL CHECK DE LARGO. `char_length(btrim(...))` y no `char_length(...)` a
-- secas: un nombre de sólo espacios tiene que rechazarse igual que uno vacío,
-- sin necesitar un trigger que lo trimee antes de guardar. El máximo (40) es
-- generoso para una o dos palabras ("Dólar blue", "Oficial BCB") sin dejar
-- pasar una frase — mismo criterio que cualquier otro campo de nombre corto de
-- la app. `app_settings_quote_label_{official,blue,unified,customs}_chk` entra
-- a `test/sql-parity/manifest.ts`: `validateQuoteSetting`
-- (`configuracion/lib/quote-settings.ts`) espeja el mismo mínimo/máximo en
-- TypeScript, y `quote-label-settings.sql-parity.test.ts` fija que los dos no
-- diverjan.
-- =============================================================================

BEGIN;

ALTER TABLE public.app_settings
  ADD COLUMN quote_label_official text NOT NULL DEFAULT 'Oficial',
  ADD COLUMN quote_label_blue text NOT NULL DEFAULT 'Paralelo',
  ADD COLUMN quote_label_unified text NOT NULL DEFAULT 'Unificado',
  ADD COLUMN quote_label_customs text NOT NULL DEFAULT 'Aduanero';

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_quote_label_official_chk
    CHECK (char_length(btrim(quote_label_official)) BETWEEN 1 AND 40),
  ADD CONSTRAINT app_settings_quote_label_blue_chk
    CHECK (char_length(btrim(quote_label_blue)) BETWEEN 1 AND 40),
  ADD CONSTRAINT app_settings_quote_label_unified_chk
    CHECK (char_length(btrim(quote_label_unified)) BETWEEN 1 AND 40),
  ADD CONSTRAINT app_settings_quote_label_customs_chk
    CHECK (char_length(btrim(quote_label_customs)) BETWEEN 1 AND 40);

COMMENT ON COLUMN public.app_settings.quote_label_official IS 'Nombre visible del modo "official" (EXCHANGE_MODE_VALUES). Editable desde /configuracion/cotizacion, se resuelve en render — no se congela por cotización ni por export.';
COMMENT ON COLUMN public.app_settings.quote_label_blue IS 'Nombre visible del modo "blue" (EXCHANGE_MODE_VALUES). Editable desde /configuracion/cotizacion, se resuelve en render.';
COMMENT ON COLUMN public.app_settings.quote_label_unified IS 'Nombre visible del modo "unified" (EXCHANGE_MODE_VALUES). Editable desde /configuracion/cotizacion, se resuelve en render.';
COMMENT ON COLUMN public.app_settings.quote_label_customs IS 'Nombre visible de un futuro modo "customs" (aduanero) — la columna existe desde 20260920110000 para no sumar una segunda migración de ALTER TABLE, pero ese modo todavía no existe: no hay quinto valor en EXCHANGE_MODE_VALUES ni CHECK que lo admita en quote_exchange_mode_{usa,china,office}, y ningún componente la lee todavía.';

-- -----------------------------------------------------------------------------
-- `update_quote_constants` — agrega los cuatro `coalesce` nuevos sobre el
-- cuerpo vivo de `20260920100000_fix_update_quote_constants_live_columns.sql`.
-- No se toca nada más de ese cuerpo (ver su propia cabecera para la historia
-- de las tres roturas anteriores por `CREATE OR REPLACE` copiado de memoria).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  -- Un CHECK por columna (app_settings_exchange_mode_{usa,china,office}_chk)
  -- ya lo impide a nivel de fila; este `raise` sólo adelanta un mensaje legible
  -- antes de llegar ahí.
  if p_constants ? 'quote_exchange_mode_usa'
     and (p_constants->>'quote_exchange_mode_usa') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para usa: %', p_constants->>'quote_exchange_mode_usa';
  end if;
  -- China admite los cuatro desde 20260914130000: mismo set que usa/office.
  if p_constants ? 'quote_exchange_mode_china'
     and (p_constants->>'quote_exchange_mode_china') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para china: %', p_constants->>'quote_exchange_mode_china';
  end if;
  if p_constants ? 'quote_exchange_mode_office'
     and (p_constants->>'quote_exchange_mode_office') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para office: %', p_constants->>'quote_exchange_mode_office';
  end if;

  update public.app_settings set
    quote_official_dollar      = coalesce((p_constants->>'quote_official_dollar')::numeric, quote_official_dollar),
    quote_blue_dollar          = coalesce((p_constants->>'quote_blue_dollar')::numeric,      quote_blue_dollar),
    quote_exchange_mode_usa    = coalesce(p_constants->>'quote_exchange_mode_usa',           quote_exchange_mode_usa),
    quote_exchange_mode_china  = coalesce(p_constants->>'quote_exchange_mode_china',         quote_exchange_mode_china),
    quote_exchange_mode_office = coalesce(p_constants->>'quote_exchange_mode_office',        quote_exchange_mode_office),
    quote_show_bob_usa         = coalesce((p_constants->>'quote_show_bob_usa')::boolean,     quote_show_bob_usa),
    quote_show_bob_china       = coalesce((p_constants->>'quote_show_bob_china')::boolean,   quote_show_bob_china),
    quote_show_bob_office      = coalesce((p_constants->>'quote_show_bob_office')::boolean,  quote_show_bob_office),
    quote_label_official       = coalesce(p_constants->>'quote_label_official',              quote_label_official),
    quote_label_blue           = coalesce(p_constants->>'quote_label_blue',                  quote_label_blue),
    quote_label_unified        = coalesce(p_constants->>'quote_label_unified',               quote_label_unified),
    quote_label_customs        = coalesce(p_constants->>'quote_label_customs',               quote_label_customs),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") OWNER TO "postgres";

COMMIT;
