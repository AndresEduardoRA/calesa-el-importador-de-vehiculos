-- =============================================================================
-- 20260920100000 — Fix (3ª vez): `update_quote_constants` volvía a escribir
-- columnas ya dropeadas y había dejado de escribir las seis por origen
-- -----------------------------------------------------------------------------
-- CAUSA RAÍZ, otra vez: `CREATE OR REPLACE FUNCTION` en plpgsql no valida
-- columnas al crear — el cuerpo es texto opaco hasta que se ejecuta el `UPDATE`
-- de adentro. Eso ya pasó dos veces:
--
--   1. `20260914130000_quote_exchange_mode_china_official_both.sql`, cuyo
--      único propósito era ampliar el CHECK de `quote_exchange_mode_china`,
--      hizo un `CREATE OR REPLACE FUNCTION update_quote_constants` a partir de
--      una copia anterior al cierre de `20260909020000` y resucitó sin querer
--      el `if`/`coalesce` de `quote_exchange_mode`/`quote_show_bob`, ya
--      dropeadas. `20260916160000_fix_update_quote_constants_stale_columns.sql`
--      lo arregló: sacó las referencias a las dos columnas muertas y dejó las
--      seis por origen (`quote_exchange_mode_usa/china/office`,
--      `quote_show_bob_usa/china/office`) tal como las había dejado
--      `20260909020000`.
--
--   2. `20260917150000_quote_china_deconsolidation_land_transport.sql`, cuyo
--      único propósito era sumar `quote_china_deconsolidation`/
--      `quote_china_land_transport` a `app_settings` y al allowlist de
--      `validate_quote_formula_params`, volvió a hacer
--      `CREATE OR REPLACE FUNCTION update_quote_constants` — pero copiando un
--      cuerpo TODAVÍA más viejo que el que `20260914130000` había resucitado
--      por error: uno anterior incluso a `20260909010000`. Ese `CREATE OR
--      REPLACE` (a) volvió a escribir `quote_exchange_mode`/`quote_show_bob`
--      (columnas que no existen desde `20260909020000`, error real recién al
--      ejecutar el `UPDATE`) y (b) no llegó a traer nunca las seis columnas
--      por origen, así que hoy no las escribe ninguna. Es el cuerpo que sigue
--      vivo: rompe `updateDollarRates` (el dólar del topbar),
--      `updateQuoteSetting` para toda clave no versionada, y
--      `QuoteDisplayDefaultsCard` entero (`/configuracion/cotizacion`).
--
-- ESTA MIGRACIÓN. Reescribe `update_quote_constants` sobre el cuerpo vivo de
-- `20260917150000` (que trae desconsolidación/transporte terrestre — no se
-- toca ninguna otra parte de esa migración) con dos cambios:
--
--   - Saca el `if`/`coalesce` de `quote_exchange_mode`/`quote_show_bob`
--     (globales, dropeadas) y pone las seis por origen con su validación
--     `if … raise exception` — igual que dejó `20260916160000`.
--   - Deja de escribir las 28 columnas VERSIONADAS (`quote_commission`,
--     `quote_china_*`, los 12 compartidas…). No es un descuido: `updateQuoteSetting`
--     (`configuracion/actions/settings-actions.ts`) sólo llama a este RPC para
--     claves NO versionadas (`isVersionedQuoteSetting` enruta las 28 a
--     `quote_formula_save_draft`/`quote_formula_publish`) — la app nunca le
--     mandó una versionada a este RPC, así que mantenerlas en el `coalesce`
--     nunca tuvo beneficio y sí el costo real de las tres roturas de arriba:
--     cada columna nueva de `app_settings` (`quote_china_deconsolidation` acá
--     mismo) forzaba tocar este cuerpo por copia/pega. `update_quote_constants`
--     pasa a asignar EXACTAMENTE las columnas de `QUOTE_SETTING_TYPES`
--     (`configuracion/lib/quote-settings.ts`) que `isVersionedQuoteSetting`
--     marca `false` — hoy 8: `quote_official_dollar`, `quote_blue_dollar` y
--     las seis de presentación — y ninguna otra. Las 28 versionadas quedan
--     inertes en `app_settings` (ya lo estaban: nadie las leía) — no se
--     dropean, es trabajo aparte.
--
-- `quote_unified_dollar` SALE de `QUOTE_SETTING_TYPES`/`RATE_KEYS` en este
-- mismo commit (`configuracion/lib/quote-settings.ts` y `quote-formula.ts`),
-- así que también sale de acá: entra en el mismo balde que las 28
-- versionadas (una columna de `app_settings` que el RPC ya no toca), no
-- porque se haya versionado, sino porque nunca tuvo una lectura real (el modo
-- `unified` reutiliza `quote_blue_dollar` — ver `docs/PLAN.md`). La COLUMNA y
-- sus datos NO se dropean acá: sigue vestigial, tal como decidió
-- `20260905010000` y confirma `docs/PLAN.md`.
--
-- LA RED NUEVA. `update_quote_constants` entra a `MANIFEST_FUNCTIONS`
-- (`test/sql-parity/manifest.ts`) y
-- `configuracion/lib/update-quote-constants-columns.sql-parity.test.ts` fija
-- por código que el `UPDATE` de este cuerpo asigna exactamente ese conjunto de
-- 8 columnas contra `QUOTE_SETTING_TYPES` \ versionadas — una columna de más o
-- de menos dejaría ese test en rojo, no dependería de que alguien lo note en
-- producción una cuarta vez.
-- =============================================================================

BEGIN;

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
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") OWNER TO "postgres";

COMMIT;
