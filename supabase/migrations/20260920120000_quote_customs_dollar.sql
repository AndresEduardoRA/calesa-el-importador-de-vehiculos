-- =============================================================================
-- 20260920120000 — Dólar aduanero como quinto modo de presentación
-- -----------------------------------------------------------------------------
-- `customs` es una tasa real y separada. No reutiliza las columnas vestigiales
-- de "unificado": ese modo sigue usando el paralelo. La tasa vigente vive en
-- app_settings y cada cotización congela la suya en quotes.customs_dollar.
--
-- El modo sólo cambia cómo se expresa el total: los impuestos y la póliza
-- conservan su cálculo mixto oficial/paralelo. Para USA y China, el total USD
-- aduanero se deriva de `computed_total_bob / customs_dollar`; Oficina muestra
-- su precio cerrado en bolivianos al TC aduanero. No hace falta otra columna de
-- total ni sumar el dato a los snapshots JSON.
-- =============================================================================

BEGIN;

ALTER TABLE public.app_settings
  ADD COLUMN quote_customs_dollar numeric(10,4) NOT NULL DEFAULT 6.97;

ALTER TABLE public.quotes
  ADD COLUMN customs_dollar numeric(10,4) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.app_settings.quote_customs_dollar IS 'Tipo de cambio aduanero vigente. Default de cotizaciones nuevas; cada fila congela el valor usado en quotes.customs_dollar.';
COMMENT ON COLUMN public.quotes.customs_dollar IS 'Tipo de cambio aduanero congelado al guardar la cotización. exchange_mode = ''customs'' lo usa sólo para presentación; no recalcula impuestos ni póliza.';
COMMENT ON COLUMN public.app_settings.quote_label_customs IS 'Nombre visible del modo "customs" (EXCHANGE_MODE_VALUES). Editable desde /configuracion/cotizacion, se resuelve en render.';

ALTER TABLE public.app_settings
  DROP CONSTRAINT app_settings_exchange_mode_usa_chk,
  DROP CONSTRAINT app_settings_exchange_mode_china_chk,
  DROP CONSTRAINT app_settings_exchange_mode_office_chk,
  ADD CONSTRAINT app_settings_exchange_mode_usa_chk
    CHECK (quote_exchange_mode_usa = ANY (ARRAY['official','blue','unified','both','customs'])),
  ADD CONSTRAINT app_settings_exchange_mode_china_chk
    CHECK (quote_exchange_mode_china = ANY (ARRAY['official','blue','unified','both','customs'])),
  ADD CONSTRAINT app_settings_exchange_mode_office_chk
    CHECK (quote_exchange_mode_office = ANY (ARRAY['official','blue','unified','both','customs']));

ALTER TABLE public.quotes
  DROP CONSTRAINT quotes_exchange_mode_chk,
  ADD CONSTRAINT quotes_exchange_mode_chk
    CHECK (exchange_mode IS NULL OR exchange_mode = ANY (ARRAY['official','blue','unified','both','customs']));

COMMENT ON COLUMN public.app_settings.quote_exchange_mode_usa IS 'Modo de tipo de cambio por defecto de cotizaciones USA nuevas: official | blue | unified | both | customs.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_china IS 'Modo de tipo de cambio por defecto de cotizaciones China nuevas: official | blue | unified | both | customs.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_office IS 'Modo de tipo de cambio por defecto de cotizaciones Oficina nuevas: official | blue | unified | both | customs.';
COMMENT ON COLUMN public.quotes.exchange_mode IS 'Modo de cambio congelado por cotización: official | blue | unified | both | customs. NULL usa el default del origen.';

CREATE OR REPLACE FUNCTION public.update_quote_constants(p_constants jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  if p_constants ? 'quote_exchange_mode_usa'
     and (p_constants->>'quote_exchange_mode_usa') not in ('official','blue','unified','both','customs') then
    raise exception 'Modo de cambio inválido para usa: %', p_constants->>'quote_exchange_mode_usa';
  end if;
  if p_constants ? 'quote_exchange_mode_china'
     and (p_constants->>'quote_exchange_mode_china') not in ('official','blue','unified','both','customs') then
    raise exception 'Modo de cambio inválido para china: %', p_constants->>'quote_exchange_mode_china';
  end if;
  if p_constants ? 'quote_exchange_mode_office'
     and (p_constants->>'quote_exchange_mode_office') not in ('official','blue','unified','both','customs') then
    raise exception 'Modo de cambio inválido para office: %', p_constants->>'quote_exchange_mode_office';
  end if;

  update public.app_settings set
    quote_official_dollar      = coalesce((p_constants->>'quote_official_dollar')::numeric, quote_official_dollar),
    quote_blue_dollar          = coalesce((p_constants->>'quote_blue_dollar')::numeric,      quote_blue_dollar),
    quote_customs_dollar       = coalesce((p_constants->>'quote_customs_dollar')::numeric,   quote_customs_dollar),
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

ALTER FUNCTION public.update_quote_constants(jsonb) OWNER TO postgres;

COMMIT;
