-- =============================================================================
-- 20260909010000 — Modo de cambio / "ver Bs" por defecto: de global a POR ORIGEN
-- -----------------------------------------------------------------------------
-- PROBLEMA. `app_settings.quote_exchange_mode` / `quote_show_bob` son un único
-- default para los tres orígenes (usa/china/office). El estado del cotizador es
-- compartido entre los tres wizards (`new-quote-switcher.tsx`), así que elegir
-- "Oficial" en el tab USA y tabular a China persistía `exchange_mode: 'official'`
-- en la fila China sin que el usuario lo hubiera visto ni elegido — y en China
-- ese modo pinta el total del PARALELO (`total_usd_blue === total_usd` siempre,
-- ver `china/lib/build-quote-china.ts`) con la etiqueta "Oficial". No era una
-- opción inerte: era una que mentía.
--
-- ESTA MIGRACIÓN ES ADITIVA. Agrega el almacenamiento por origen y lo backfillea
-- desde las columnas actuales; NO las toca. `update_quote_constants` pasa a
-- escribir las seis columnas nuevas Y sigue manteniendo las dos viejas. El drop
-- de `quote_exchange_mode`/`quote_show_bob` va en su propia migración posterior,
-- cuando ya no quede un solo lector en `src/` (mismo criterio que
-- `quote_unified_dollar`/`quotes.unified_dollar`/`quotes.computed_total_unified`,
-- que se dejaron comentadas como vestigiales en vez de dropearse de una: acá el
-- motivo es más fuerte porque las columnas viejas SIGUEN teniendo lectores
-- durante los próximos pasos, no son vestigiales desde el día uno). Ver
-- docs/DECISIONES.md (esta fecha) para el detalle de las alternativas
-- descartadas (jsonb, tabla propia, versionarlo).
--
-- POR QUÉ CHINA TIENE SU PROPIO CHECK, MÁS CHICO. En China no existe una línea
-- "oficial" distinta que mostrar (ver arriba): 'official' pintaría el número del
-- paralelo con la etiqueta equivocada, y 'both' —que promete dos líneas—
-- degeneraría en "paralelo + Bs", que ya hace el checkbox "Ver total Bs". El
-- CHECK impide guardar esos dos valores como default de China aunque alguien
-- escriba directo por SQL o por PostgREST, sin pasar por `EXCHANGE_MODES_BY_SOURCE`
-- de TypeScript (`src/features/configuracion/lib/quote-settings.ts`) ni por la
-- validación de la RPC. `app_settings_exchange_mode_china_chk` entra a
-- `test/sql-parity/manifest.ts`: si algún día alguien agrega 'official' al array
-- de TypeScript sin tocar este CHECK (o viceversa), el test de paridad
-- correspondiente cae en rojo en vez de quedar como una promesa sin cumplir.
--
-- BACKFILL, NO DEFAULT CIEGO. La fila singleton (`id = 1`) ya tiene un valor
-- real: usa/office heredan literalmente `quote_exchange_mode`/`quote_show_bob`
-- (misma semántica, ya validada por su propio CHECK desde 2026-09-05). China
-- mapea 'official'/'both' → 'blue' (la lectura más cercana a lo que hoy se ve:
-- el número del paralelo, con el dólar oficial todavía visible en pantalla) y
-- conserva 'unified' si ya estaba. Este backfill NO toca `quotes.exchange_mode`
-- de cotizaciones ya guardadas — son historia, no default; incluye las que el
-- deep-link `?source=china&exchange_mode=official` pudo haber dejado con
-- 'official'/'both' antes de que `src/app/(dashboard)/cotizaciones/nuevo/page.tsx`
-- empezara a validar contra el origen (commit previo a esta migración). Esas
-- filas se resuelven a su modo de display en el paso que mueve los LECTORES
-- (no éste), y esta migración no las reescribe.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Columnas nuevas — arrancan en el DEFAULT declarado; el UPDATE de más
--    abajo las backfillea con el valor real de la fila singleton.
-- -----------------------------------------------------------------------------

ALTER TABLE public.app_settings
  ADD COLUMN quote_exchange_mode_usa text NOT NULL DEFAULT 'both',
  ADD COLUMN quote_exchange_mode_china text NOT NULL DEFAULT 'blue',
  ADD COLUMN quote_exchange_mode_office text NOT NULL DEFAULT 'both',
  ADD COLUMN quote_show_bob_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_bob_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_bob_office boolean NOT NULL DEFAULT true;

ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_exchange_mode_usa_chk
    CHECK (quote_exchange_mode_usa = ANY (ARRAY['official','blue','unified','both'])),
  ADD CONSTRAINT app_settings_exchange_mode_office_chk
    CHECK (quote_exchange_mode_office = ANY (ARRAY['official','blue','unified','both'])),
  -- Deliberadamente sin 'official' ni 'both' — ver el docblock de arriba.
  ADD CONSTRAINT app_settings_exchange_mode_china_chk
    CHECK (quote_exchange_mode_china = ANY (ARRAY['blue','unified']));

COMMENT ON COLUMN public.app_settings.quote_exchange_mode_usa IS 'Modo de tipo de cambio por defecto de las cotizaciones USA nuevas: official | blue | unified | both. Reemplaza a quote_exchange_mode para este origen (20260909010000); mientras esa columna exista, update_quote_constants mantiene las dos en sync desde el mismo valor.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_china IS 'Modo de tipo de cambio por defecto de las cotizaciones China nuevas: solo blue | unified. China no tiene una línea "oficial" distinta que mostrar (total_usd_blue === total_usd siempre, ver china/lib/build-quote-china.ts) — official/both no tienen lectura válida acá y el CHECK app_settings_exchange_mode_china_chk lo impide a nivel de fila, no solo en TypeScript.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_office IS 'Modo de tipo de cambio por defecto de las cotizaciones Oficina nuevas: official | blue | unified | both. Reemplaza a quote_exchange_mode para este origen (20260909010000).';
COMMENT ON COLUMN public.app_settings.quote_show_bob_usa IS 'Default: mostrar el total en bolivianos en las cotizaciones USA nuevas. Reemplaza a quote_show_bob para este origen (20260909010000).';
COMMENT ON COLUMN public.app_settings.quote_show_bob_china IS 'Default: mostrar el total en bolivianos en las cotizaciones China nuevas. Reemplaza a quote_show_bob para este origen (20260909010000).';
COMMENT ON COLUMN public.app_settings.quote_show_bob_office IS 'Default: mostrar el total en bolivianos en las cotizaciones Oficina nuevas. Reemplaza a quote_show_bob para este origen (20260909010000).';

COMMENT ON COLUMN public.app_settings.quote_exchange_mode IS 'Modo de tipo de cambio de referencia para el frontend: official | blue | unified | both. DEPRECADA A FAVOR de quote_exchange_mode_usa/china/office (20260909010000): sigue viva y en sync mientras algún lector en src/ la use — ver docs/PLAN.md para el estado de esa migración. No agregar lectores nuevos.';
COMMENT ON COLUMN public.app_settings.quote_show_bob IS 'Default: mostrar u ocultar el total en bolivianos en las cotizaciones nuevas. DEPRECADA A FAVOR de quote_show_bob_usa/china/office (20260909010000): mismo estado que quote_exchange_mode. No agregar lectores nuevos.';

-- -----------------------------------------------------------------------------
-- 2. Backfill de la fila singleton.
-- -----------------------------------------------------------------------------

UPDATE public.app_settings SET
  quote_exchange_mode_usa    = quote_exchange_mode,
  quote_exchange_mode_office = quote_exchange_mode,
  quote_exchange_mode_china  = CASE
    WHEN quote_exchange_mode = 'unified' THEN 'unified'
    ELSE 'blue'
  END,
  quote_show_bob_usa    = quote_show_bob,
  quote_show_bob_china  = quote_show_bob,
  quote_show_bob_office = quote_show_bob
WHERE id = 1;

-- -----------------------------------------------------------------------------
-- 3. `update_quote_constants` — agrega las seis claves nuevas, valida cada
--    modo contra el set de SU origen, y sigue escribiendo las dos viejas
--    exactamente como antes (ningún lector actual se entera de este cambio).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_quote_constants(p_constants jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  if p_constants ? 'quote_exchange_mode'
     and (p_constants->>'quote_exchange_mode') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido: %', p_constants->>'quote_exchange_mode';
  end if;

  -- Un CHECK por columna (app_settings_exchange_mode_{usa,china,office}_chk)
  -- ya lo impide a nivel de fila; este `raise` sólo adelanta un mensaje legible
  -- antes de llegar ahí — mismo patrón que el chequeo de la clave vieja arriba.
  if p_constants ? 'quote_exchange_mode_usa'
     and (p_constants->>'quote_exchange_mode_usa') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para usa: %', p_constants->>'quote_exchange_mode_usa';
  end if;
  if p_constants ? 'quote_exchange_mode_china'
     and (p_constants->>'quote_exchange_mode_china') not in ('blue','unified') then
    raise exception 'Modo de cambio inválido para china: %', p_constants->>'quote_exchange_mode_china';
  end if;
  if p_constants ? 'quote_exchange_mode_office'
     and (p_constants->>'quote_exchange_mode_office') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para office: %', p_constants->>'quote_exchange_mode_office';
  end if;

  update public.app_settings set
    quote_commission                 = coalesce((p_constants->>'quote_commission')::numeric,                 quote_commission),
    quote_documentation              = coalesce((p_constants->>'quote_documentation')::numeric,              quote_documentation),
    quote_hybrid_export_cost         = coalesce((p_constants->>'quote_hybrid_export_cost')::numeric,         quote_hybrid_export_cost),
    quote_official_dollar            = coalesce((p_constants->>'quote_official_dollar')::numeric,            quote_official_dollar),
    quote_blue_dollar                = coalesce((p_constants->>'quote_blue_dollar')::numeric,                quote_blue_dollar),
    quote_unified_dollar             = coalesce((p_constants->>'quote_unified_dollar')::numeric,             quote_unified_dollar),
    quote_exchange_mode              = coalesce(p_constants->>'quote_exchange_mode',                         quote_exchange_mode),
    quote_show_bob                   = coalesce((p_constants->>'quote_show_bob')::boolean,                    quote_show_bob),
    quote_exchange_mode_usa          = coalesce(p_constants->>'quote_exchange_mode_usa',                     quote_exchange_mode_usa),
    quote_exchange_mode_china        = coalesce(p_constants->>'quote_exchange_mode_china',                   quote_exchange_mode_china),
    quote_exchange_mode_office       = coalesce(p_constants->>'quote_exchange_mode_office',                  quote_exchange_mode_office),
    quote_show_bob_usa               = coalesce((p_constants->>'quote_show_bob_usa')::boolean,                quote_show_bob_usa),
    quote_show_bob_china             = coalesce((p_constants->>'quote_show_bob_china')::boolean,              quote_show_bob_china),
    quote_show_bob_office            = coalesce((p_constants->>'quote_show_bob_office')::boolean,             quote_show_bob_office),
    quote_participation_guarantee_percent = coalesce((p_constants->>'quote_participation_guarantee_percent')::numeric, quote_participation_guarantee_percent),
    quote_fees_percent               = coalesce((p_constants->>'quote_fees_percent')::numeric,               quote_fees_percent),
    quote_transfer_percent           = coalesce((p_constants->>'quote_transfer_percent')::numeric,           quote_transfer_percent),
    quote_gasoline_dp_factor         = coalesce((p_constants->>'quote_gasoline_dp_factor')::numeric,         quote_gasoline_dp_factor),
    quote_sure_percent               = coalesce((p_constants->>'quote_sure_percent')::numeric,               quote_sure_percent),
    quote_flete                      = coalesce((p_constants->>'quote_flete')::numeric,                      quote_flete),
    quote_gto_pto                    = coalesce((p_constants->>'quote_gto_pto')::numeric,                    quote_gto_pto),
    quote_gto_garage                 = coalesce((p_constants->>'quote_gto_garage')::numeric,                 quote_gto_garage),
    quote_utility                    = coalesce((p_constants->>'quote_utility')::numeric,                    quote_utility),
    quote_ga_percent                 = coalesce((p_constants->>'quote_ga_percent')::numeric,                 quote_ga_percent),
    quote_iva_percent                = coalesce((p_constants->>'quote_iva_percent')::numeric,                quote_iva_percent),
    quote_ice_percent                = coalesce((p_constants->>'quote_ice_percent')::numeric,                quote_ice_percent),
    quote_policy_garage_invoice      = coalesce((p_constants->>'quote_policy_garage_invoice')::numeric,      quote_policy_garage_invoice),
    quote_policy_agencia             = coalesce((p_constants->>'quote_policy_agencia')::numeric,             quote_policy_agencia),
    quote_policy_gas_and_sao         = coalesce((p_constants->>'quote_policy_gas_and_sao')::numeric,         quote_policy_gas_and_sao),
    quote_policy_sales_invoice       = coalesce((p_constants->>'quote_policy_sales_invoice')::numeric,       quote_policy_sales_invoice),
    quote_policy_storage             = coalesce((p_constants->>'quote_policy_storage')::numeric,             quote_policy_storage),
    quote_special_usa_account        = coalesce((p_constants->>'quote_special_usa_account')::numeric,        quote_special_usa_account),
    quote_china_export_docs          = coalesce((p_constants->>'quote_china_export_docs')::numeric,          quote_china_export_docs),
    quote_china_crane                = coalesce((p_constants->>'quote_china_crane')::numeric,                quote_china_crane),
    quote_china_logistics_commission = coalesce((p_constants->>'quote_china_logistics_commission')::numeric, quote_china_logistics_commission),
    quote_china_entry_docs           = coalesce((p_constants->>'quote_china_entry_docs')::numeric,           quote_china_entry_docs),
    quote_china_ga_percent           = coalesce((p_constants->>'quote_china_ga_percent')::numeric,           quote_china_ga_percent),
    quote_china_iva_percent          = coalesce((p_constants->>'quote_china_iva_percent')::numeric,          quote_china_iva_percent),
    quote_china_ice_percent          = coalesce((p_constants->>'quote_china_ice_percent')::numeric,          quote_china_ice_percent),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION public.update_quote_constants(jsonb) OWNER TO postgres;

COMMIT;
