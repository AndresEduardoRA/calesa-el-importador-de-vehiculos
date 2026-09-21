-- =============================================================================
-- 20260921110000 — Visibilidad por defecto de los campos de tipo de cambio
-- -----------------------------------------------------------------------------
-- Es una preferencia del editor, separada por origen. Ocultar los campos no
-- cambia las tasas ni el cálculo y no se congela en `quotes`; sólo decide si
-- el formulario nuevo arranca mostrando dólar oficial y paralelo.
--
-- Los DEFAULT true preservan el comportamiento anterior en instalaciones
-- existentes y nuevas. `update_quote_constants` se reemplaza desde su último
-- cuerpo vivo (20260921100000) para sumar únicamente estas tres columnas.
-- =============================================================================

BEGIN;

ALTER TABLE public.app_settings
  ADD COLUMN quote_show_exchange_rates_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_rates_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_rates_office boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.app_settings.quote_show_exchange_rates_usa IS 'Default del editor: mostrar los campos de dólar oficial y paralelo al crear una cotización USA. No cambia el cálculo ni se guarda en quotes.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_rates_china IS 'Default del editor: mostrar los campos de dólar oficial y paralelo al crear una cotización China. No cambia el cálculo ni se guarda en quotes.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_rates_office IS 'Default del editor: mostrar los campos de dólar oficial y paralelo al crear una cotización Oficina. No cambia el cálculo ni se guarda en quotes.';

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
    quote_official_dollar            = coalesce((p_constants->>'quote_official_dollar')::numeric,                 quote_official_dollar),
    quote_blue_dollar                = coalesce((p_constants->>'quote_blue_dollar')::numeric,                     quote_blue_dollar),
    quote_exchange_mode_usa          = coalesce(p_constants->>'quote_exchange_mode_usa',                          quote_exchange_mode_usa),
    quote_exchange_mode_china        = coalesce(p_constants->>'quote_exchange_mode_china',                        quote_exchange_mode_china),
    quote_exchange_mode_office       = coalesce(p_constants->>'quote_exchange_mode_office',                       quote_exchange_mode_office),
    quote_show_bob_usa               = coalesce((p_constants->>'quote_show_bob_usa')::boolean,                    quote_show_bob_usa),
    quote_show_bob_china             = coalesce((p_constants->>'quote_show_bob_china')::boolean,                  quote_show_bob_china),
    quote_show_bob_office            = coalesce((p_constants->>'quote_show_bob_office')::boolean,                 quote_show_bob_office),
    quote_show_exchange_rates_usa    = coalesce((p_constants->>'quote_show_exchange_rates_usa')::boolean,         quote_show_exchange_rates_usa),
    quote_show_exchange_rates_china  = coalesce((p_constants->>'quote_show_exchange_rates_china')::boolean,       quote_show_exchange_rates_china),
    quote_show_exchange_rates_office = coalesce((p_constants->>'quote_show_exchange_rates_office')::boolean,      quote_show_exchange_rates_office),
    quote_label_official             = coalesce(p_constants->>'quote_label_official',                             quote_label_official),
    quote_label_blue                 = coalesce(p_constants->>'quote_label_blue',                                 quote_label_blue),
    quote_label_unified              = coalesce(p_constants->>'quote_label_unified',                              quote_label_unified),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION public.update_quote_constants(jsonb) OWNER TO postgres;

COMMIT;
