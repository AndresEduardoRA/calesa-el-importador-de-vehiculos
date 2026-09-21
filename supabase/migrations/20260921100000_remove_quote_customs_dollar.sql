-- =============================================================================
-- 20260921100000 — Retirar por completo el dólar aduanero del cotizador
-- -----------------------------------------------------------------------------
-- Las migraciones 20260920110000/20260920120000 ya pueden estar aplicadas en
-- otros entornos, por eso se conserva el historial y esta migración elimina el
-- modo, sus tres columnas y la rama correspondiente del RPC vigente.
--
-- Las filas que alcanzaron a guardar `exchange_mode = 'customs'` pasan a
-- `official`: es la alternativa restante más cercana a la tasa aduanera que se
-- retiró. El total canónico guardado no se recalcula ni se reescribe.
-- =============================================================================

BEGIN;

UPDATE public.app_settings
SET quote_exchange_mode_usa = CASE
      WHEN quote_exchange_mode_usa = 'customs' THEN 'official'
      ELSE quote_exchange_mode_usa
    END,
    quote_exchange_mode_china = CASE
      WHEN quote_exchange_mode_china = 'customs' THEN 'official'
      ELSE quote_exchange_mode_china
    END,
    quote_exchange_mode_office = CASE
      WHEN quote_exchange_mode_office = 'customs' THEN 'official'
      ELSE quote_exchange_mode_office
    END
WHERE quote_exchange_mode_usa = 'customs'
   OR quote_exchange_mode_china = 'customs'
   OR quote_exchange_mode_office = 'customs';

-- Es una normalización de schema, no una edición del usuario: no debe crear
-- una revisión, mover `updated_at`, emitir auditoría ni quedar bloqueada por
-- `enforce_final_quote_edit()` cuando la migración corre sin `auth.uid()`.
ALTER TABLE public.quotes DISABLE TRIGGER USER;

UPDATE public.quotes
SET exchange_mode = 'official'
WHERE exchange_mode = 'customs';

ALTER TABLE public.quotes ENABLE TRIGGER USER;

ALTER TABLE public.app_settings
  DROP CONSTRAINT app_settings_exchange_mode_usa_chk,
  DROP CONSTRAINT app_settings_exchange_mode_china_chk,
  DROP CONSTRAINT app_settings_exchange_mode_office_chk,
  ADD CONSTRAINT app_settings_exchange_mode_usa_chk
    CHECK (quote_exchange_mode_usa = ANY (ARRAY['official','blue','unified','both'])),
  ADD CONSTRAINT app_settings_exchange_mode_china_chk
    CHECK (quote_exchange_mode_china = ANY (ARRAY['official','blue','unified','both'])),
  ADD CONSTRAINT app_settings_exchange_mode_office_chk
    CHECK (quote_exchange_mode_office = ANY (ARRAY['official','blue','unified','both']));

ALTER TABLE public.quotes
  DROP CONSTRAINT quotes_exchange_mode_chk,
  ADD CONSTRAINT quotes_exchange_mode_chk
    CHECK (exchange_mode IS NULL OR exchange_mode = ANY (ARRAY['official','blue','unified','both']));

COMMENT ON COLUMN public.app_settings.quote_exchange_mode_usa IS 'Modo de tipo de cambio por defecto de cotizaciones USA nuevas: official | blue | unified | both.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_china IS 'Modo de tipo de cambio por defecto de cotizaciones China nuevas: official | blue | unified | both.';
COMMENT ON COLUMN public.app_settings.quote_exchange_mode_office IS 'Modo de tipo de cambio por defecto de cotizaciones Oficina nuevas: official | blue | unified | both.';
COMMENT ON COLUMN public.quotes.exchange_mode IS 'Modo de cambio congelado por cotización: official | blue | unified | both. NULL usa el default del origen.';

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
     and (p_constants->>'quote_exchange_mode_usa') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para usa: %', p_constants->>'quote_exchange_mode_usa';
  end if;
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
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION public.update_quote_constants(jsonb) OWNER TO postgres;

ALTER TABLE public.quotes
  DROP COLUMN customs_dollar;

ALTER TABLE public.app_settings
  DROP COLUMN quote_customs_dollar,
  DROP COLUMN quote_label_customs;

COMMIT;
