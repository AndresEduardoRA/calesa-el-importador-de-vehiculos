-- Dos constantes nuevas de la fórmula China: DESCONSOLIDACIÓN (900) y
-- TRANSPORTE TERRESTRE (600). Mismo patrón que el resto de las constantes
-- China desde 20260827000000 (quote_formula_versions): la columna de
-- app_settings existe sólo por completitud de tipos (AppSettings indexa
-- TODAS las QuoteSettingKey, incluidas las versionadas — ver
-- `quote-default-modal.tsx`), pero nace inerte: el valor real que usa el
-- motor sale de `quote_formula_versions.params` (import_source = 'china'),
-- nunca de acá. Ver docs/formulas-versionadas.md §5.5.

ALTER TABLE "public"."app_settings"
  ADD COLUMN "quote_china_deconsolidation" numeric(12,2) DEFAULT 900 NOT NULL,
  ADD COLUMN "quote_china_land_transport" numeric(12,2) DEFAULT 600 NOT NULL;

COMMENT ON COLUMN "public"."app_settings"."quote_china_deconsolidation" IS 'Superseded por quote_formula_versions (import_source = china) desde que se creó. Columna inerte, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';
COMMENT ON COLUMN "public"."app_settings"."quote_china_land_transport" IS 'Superseded por quote_formula_versions (import_source = china) desde que se creó. Columna inerte, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';

-- `update_quote_constants`: agrega las dos columnas al coalesce, mismo
-- patrón que el resto de columnas `quote_china_*` — en la práctica nunca las
-- recibe desde la app (son versionadas: `isVersionedQuoteSetting` las enruta
-- a `quote_formula_save_draft`/`quote_formula_publish`), pero se listan
-- igual que sus hermanas para no dejar una columna de `app_settings` fuera
-- del único RPC que la escribe.
CREATE OR REPLACE FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  update public.app_settings set
    quote_commission                 = coalesce((p_constants->>'quote_commission')::numeric,                 quote_commission),
    quote_documentation              = coalesce((p_constants->>'quote_documentation')::numeric,              quote_documentation),
    quote_hybrid_export_cost         = coalesce((p_constants->>'quote_hybrid_export_cost')::numeric,         quote_hybrid_export_cost),
    quote_official_dollar            = coalesce((p_constants->>'quote_official_dollar')::numeric,            quote_official_dollar),
    quote_blue_dollar                = coalesce((p_constants->>'quote_blue_dollar')::numeric,                quote_blue_dollar),
    quote_unified_dollar             = coalesce((p_constants->>'quote_unified_dollar')::numeric,             quote_unified_dollar),
    quote_exchange_mode              = coalesce(p_constants->>'quote_exchange_mode',                         quote_exchange_mode),
    quote_show_bob                   = coalesce((p_constants->>'quote_show_bob')::boolean,                    quote_show_bob),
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
    quote_china_deconsolidation      = coalesce((p_constants->>'quote_china_deconsolidation')::numeric,      quote_china_deconsolidation),
    quote_china_land_transport       = coalesce((p_constants->>'quote_china_land_transport')::numeric,       quote_china_land_transport),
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

-- `validate_quote_formula_params`: agrega las dos claves al allowlist de
-- 'china'. Es el candado real (SECURITY DEFINER, PostgREST expone las tres
-- RPC de escritura directo al navegador) — `CHINA_FORMULA_KEYS` en
-- `quote-formula.ts` es sólo el feedback rápido del lado de TypeScript.
CREATE OR REPLACE FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
declare
  v_allowed text[];
  v_key text;
begin
  if p_source not in ('usa','china','office') then
    return format('Origen desconocido: %s', p_source);
  end if;

  if jsonb_typeof(p_params) is distinct from 'object' then
    return 'params debe ser un objeto jsonb';
  end if;

  v_allowed := case p_source
    when 'usa' then array[
      'quote_commission','quote_documentation','quote_fees_percent',
      'quote_hybrid_export_cost','quote_special_usa_account','quote_ga_percent',
      'quote_iva_percent','quote_ice_percent','quote_participation_guarantee_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    when 'china' then array[
      'quote_china_export_docs','quote_china_crane','quote_china_deconsolidation',
      'quote_china_land_transport','quote_china_logistics_commission',
      'quote_china_entry_docs','quote_china_ga_percent','quote_china_iva_percent',
      'quote_china_ice_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    -- Oficina: array vacío a propósito. No tiene ningún parámetro versionable
    -- (una venta en plaza no importa nada) — cualquier clave la rechaza.
    else array[]::text[]
  end;

  for v_key in select jsonb_object_keys(p_params) loop
    if not (v_key = any(v_allowed)) then
      return format('La clave "%s" no pertenece a la fórmula de %s (o es tipo de cambio / presentación, que no se versiona)', v_key, p_source);
    end if;
    if jsonb_typeof(p_params -> v_key) <> 'number' then
      return format('Valor no numérico para "%s"', v_key);
    end if;
  end loop;

  return null;
end;
$$;

-- Backfill de `quote_formula_versions.params` (import_source = 'china'): las
-- dos claves nuevas no existían, así que ninguna fila las tiene. Sin esto
-- `readFormulaParams('china', ...)` (que exige el set EXACTO de
-- `CHINA_FORMULA_KEYS`) empieza a devolver `null` para TODA fila china
-- existente — no sólo la publicada: también los borradores abiertos y
-- cualquier versión archivada, lo que rompería "editar una cotización vieja"
-- (`getFormulaVersionById` cae a la publicada vigente y pierde el vínculo
-- histórico). Se backfillean las tres condiciones (`published`, `draft`,
-- `archived`) con el `||` de jsonb, que sólo agrega claves nuevas y no toca
-- las que ya había.
--
-- Esto NO mueve el total de ninguna cotización ya emitida: una cotización
-- vieja lee su propio `china_snapshot.constants_used`, nunca
-- `quote_formula_versions.params` de acá — y del lado de TypeScript,
-- `resolveNewChinaComponents` (`build-quote-china.ts`) fuerza estas dos
-- claves a 0 cuando faltan del `constants_used` de una cotización existente,
-- sin importar qué diga esta fila.
UPDATE "public"."quote_formula_versions"
SET params = params || jsonb_build_object(
  'quote_china_deconsolidation', 900,
  'quote_china_land_transport', 600
)
WHERE import_source = 'china'
  AND NOT (params ? 'quote_china_deconsolidation');
