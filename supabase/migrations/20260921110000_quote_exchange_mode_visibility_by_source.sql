-- =============================================================================
-- 20260921110000 — Opciones visibles del selector de cambio por origen
-- -----------------------------------------------------------------------------
-- Cada origen decide individualmente qué modos aparecen en el selector del
-- encabezado. Esto no oculta los XCell de las tasas ni cambia los cálculos.
--
-- Los DEFAULT true preservan la interfaz anterior. Cada CHECK exige que el
-- modo por defecto permanezca visible; por transitividad siempre queda al
-- menos una opción disponible.
-- =============================================================================

BEGIN;

ALTER TABLE public.app_settings
  ADD COLUMN quote_show_exchange_mode_official_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_blue_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_unified_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_both_usa boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_official_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_blue_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_unified_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_both_china boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_official_office boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_blue_office boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_unified_office boolean NOT NULL DEFAULT true,
  ADD COLUMN quote_show_exchange_mode_both_office boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT app_settings_visible_exchange_mode_usa_chk CHECK (
    CASE quote_exchange_mode_usa
      WHEN 'official' THEN quote_show_exchange_mode_official_usa
      WHEN 'blue' THEN quote_show_exchange_mode_blue_usa
      WHEN 'unified' THEN quote_show_exchange_mode_unified_usa
      WHEN 'both' THEN quote_show_exchange_mode_both_usa
      ELSE false
    END
  ),
  ADD CONSTRAINT app_settings_visible_exchange_mode_china_chk CHECK (
    CASE quote_exchange_mode_china
      WHEN 'official' THEN quote_show_exchange_mode_official_china
      WHEN 'blue' THEN quote_show_exchange_mode_blue_china
      WHEN 'unified' THEN quote_show_exchange_mode_unified_china
      WHEN 'both' THEN quote_show_exchange_mode_both_china
      ELSE false
    END
  ),
  ADD CONSTRAINT app_settings_visible_exchange_mode_office_chk CHECK (
    CASE quote_exchange_mode_office
      WHEN 'official' THEN quote_show_exchange_mode_official_office
      WHEN 'blue' THEN quote_show_exchange_mode_blue_office
      WHEN 'unified' THEN quote_show_exchange_mode_unified_office
      WHEN 'both' THEN quote_show_exchange_mode_both_office
      ELSE false
    END
  );

COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_official_usa IS 'Selector del header USA: mostrar la opción Oficial. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_blue_usa IS 'Selector del header USA: mostrar la opción Paralelo. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_unified_usa IS 'Selector del header USA: mostrar la opción Unificado. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_both_usa IS 'Selector del header USA: mostrar la opción Ambos. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_official_china IS 'Selector del header China: mostrar la opción Oficial. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_blue_china IS 'Selector del header China: mostrar la opción Paralelo. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_unified_china IS 'Selector del header China: mostrar la opción Unificado. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_both_china IS 'Selector del header China: mostrar la opción Ambos. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_official_office IS 'Selector del header Oficina: mostrar la opción Oficial. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_blue_office IS 'Selector del header Oficina: mostrar la opción Paralelo. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_unified_office IS 'Selector del header Oficina: mostrar la opción Unificado. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_both_office IS 'Selector del header Oficina: mostrar la opción Ambos. No controla los XCell.';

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
    quote_official_dollar                    = coalesce((p_constants->>'quote_official_dollar')::numeric,                         quote_official_dollar),
    quote_blue_dollar                        = coalesce((p_constants->>'quote_blue_dollar')::numeric,                             quote_blue_dollar),
    quote_exchange_mode_usa                  = coalesce(p_constants->>'quote_exchange_mode_usa',                                  quote_exchange_mode_usa),
    quote_exchange_mode_china                = coalesce(p_constants->>'quote_exchange_mode_china',                                quote_exchange_mode_china),
    quote_exchange_mode_office               = coalesce(p_constants->>'quote_exchange_mode_office',                               quote_exchange_mode_office),
    quote_show_bob_usa                       = coalesce((p_constants->>'quote_show_bob_usa')::boolean,                            quote_show_bob_usa),
    quote_show_bob_china                     = coalesce((p_constants->>'quote_show_bob_china')::boolean,                          quote_show_bob_china),
    quote_show_bob_office                    = coalesce((p_constants->>'quote_show_bob_office')::boolean,                         quote_show_bob_office),
    quote_show_exchange_mode_official_usa    = coalesce((p_constants->>'quote_show_exchange_mode_official_usa')::boolean,        quote_show_exchange_mode_official_usa),
    quote_show_exchange_mode_blue_usa        = coalesce((p_constants->>'quote_show_exchange_mode_blue_usa')::boolean,            quote_show_exchange_mode_blue_usa),
    quote_show_exchange_mode_unified_usa     = coalesce((p_constants->>'quote_show_exchange_mode_unified_usa')::boolean,         quote_show_exchange_mode_unified_usa),
    quote_show_exchange_mode_both_usa        = coalesce((p_constants->>'quote_show_exchange_mode_both_usa')::boolean,            quote_show_exchange_mode_both_usa),
    quote_show_exchange_mode_official_china  = coalesce((p_constants->>'quote_show_exchange_mode_official_china')::boolean,      quote_show_exchange_mode_official_china),
    quote_show_exchange_mode_blue_china      = coalesce((p_constants->>'quote_show_exchange_mode_blue_china')::boolean,          quote_show_exchange_mode_blue_china),
    quote_show_exchange_mode_unified_china   = coalesce((p_constants->>'quote_show_exchange_mode_unified_china')::boolean,       quote_show_exchange_mode_unified_china),
    quote_show_exchange_mode_both_china      = coalesce((p_constants->>'quote_show_exchange_mode_both_china')::boolean,          quote_show_exchange_mode_both_china),
    quote_show_exchange_mode_official_office = coalesce((p_constants->>'quote_show_exchange_mode_official_office')::boolean,     quote_show_exchange_mode_official_office),
    quote_show_exchange_mode_blue_office     = coalesce((p_constants->>'quote_show_exchange_mode_blue_office')::boolean,         quote_show_exchange_mode_blue_office),
    quote_show_exchange_mode_unified_office  = coalesce((p_constants->>'quote_show_exchange_mode_unified_office')::boolean,      quote_show_exchange_mode_unified_office),
    quote_show_exchange_mode_both_office     = coalesce((p_constants->>'quote_show_exchange_mode_both_office')::boolean,         quote_show_exchange_mode_both_office),
    quote_label_official                     = coalesce(p_constants->>'quote_label_official',                                     quote_label_official),
    quote_label_blue                         = coalesce(p_constants->>'quote_label_blue',                                         quote_label_blue),
    quote_label_unified                      = coalesce(p_constants->>'quote_label_unified',                                      quote_label_unified),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

ALTER FUNCTION public.update_quote_constants(jsonb) OWNER TO postgres;

COMMIT;
