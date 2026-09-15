-- =============================================================================
-- 20260914130000 — China gana los modos "oficial" y "ambos"
-- -----------------------------------------------------------------------------
-- PROBLEMA. `app_settings_exchange_mode_china_chk` (20260909010000) restringe
-- el default de China a 'blue'/'unified' porque en ese momento no existía un
-- total "oficial" distinto del paralelo que mostrar: `computeChinaQuote` arma
-- primero el total en bolivianos y recién después lo divide por el paralelo
-- (`china/lib/build-quote-china.ts`), así que `total_usd_blue === total_usd`
-- siempre — eso no cambió y esta migración no lo toca.
--
-- LO QUE SÍ CAMBIÓ: `china_snapshot` guarda, para toda cotización escrita por
-- el motor, los ocho componentes en dólares del cálculo (`purchase_china`,
-- `export_docs`, `transfer`, `crane`, `transport`, `logistics_commission`,
-- `entry_docs`, `policy_usd`). Sumarlos da un total "oficial" real y distinto
-- del paralelo — la diferencia es exactamente `policy_usd * (1 - oficial /
-- paralelo)`, porque la póliza es el único tramo que el motor paga al TC
-- oficial en vez de al paralelo. Ese total se DERIVA en presentación
-- (`chinaNominalTotalUsd`, `china/lib/build-quote-china.ts`): esta migración
-- NO agrega ninguna columna ni backfillea nada, sólo amplía qué modos admite
-- el default de China, exactamente como ya admite USA/Oficina.
--
-- Ver docs/DECISIONES.md (esta fecha) para el detalle — deroga la entrada del
-- 2026-09-09 ("China SÍ muestra selector... pero de sólo dos modos").
-- =============================================================================

BEGIN;

ALTER TABLE public.app_settings
  DROP CONSTRAINT app_settings_exchange_mode_china_chk,
  ADD CONSTRAINT app_settings_exchange_mode_china_chk
    CHECK (quote_exchange_mode_china = ANY (ARRAY['official','blue','unified','both']));

COMMENT ON COLUMN public.app_settings.quote_exchange_mode_china IS 'Modo de tipo de cambio por defecto de las cotizaciones China nuevas: official | blue | unified | both. Desde 20260914130000 admite los cuatro, igual que usa/office: el total "oficial" de China se deriva en presentación desde china_snapshot (chinaNominalTotalUsd, china/lib/build-quote-china.ts), sin agregar columna. total_usd_blue sigue siendo siempre el total en dólares que arma el motor (el paralelo) — eso no cambió.';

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
  -- China ya admite los cuatro (20260914130000): mismo set que usa/office.
  if p_constants ? 'quote_exchange_mode_china'
     and (p_constants->>'quote_exchange_mode_china') not in ('official','blue','unified','both') then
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
