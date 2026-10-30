-- COMPRA DIRECTA USA: el cuarto origen del cotizador (import_source = 'dealer').
--
-- Un vehículo que se compra directo a un dealer en EE. UU. (hoja COTIZACIÓN del Excel oficial, filas 80-111). No hay
-- lote ni vehículo cargado: la cotización es SÓLO PREVENTA y cuando se compra se crea el vehículo USA y la final se
-- cotiza ahí. Decisión y cálculo: docs/DECISIONES.md, 2026-10-30, y src/features/cotizaciones/README.md («Compra
-- directa USA»).
--
-- Qué deja:
--   · quotes: 'dealer' en quotes_import_source_check; dealer_container (20 | 40 Tn); quotes_dealer_container_chk y
--     quotes_dealer_preventa_chk (una dealer es preventa, con contenedor y sin ningún vehículo vinculado).
--     quotes_final_requires_vehicle no gana rama para 'dealer' A PROPÓSITO: ninguna dealer puede ser final.
--   · quote_formula_versions: 'dealer' en qfv_import_source_chk y su v1 publicada (23 claves). Las 15 que comparte con
--     USA (CIF, despacho, transferencia, GA/IVA/ICE) se copian de la USA publicada en vivo si existe (producción); si
--     no, del literal (local: ahí las fórmulas entran después, por supabase/seed/01_base.sql, que lleva la misma fila).
--   · validate_quote_formula_params / quote_formula_save_draft aceptan 'dealer' (el else de la allowlist ya no cae
--     en Oficina); convert_quote_to_sale dice por qué una dealer no se convierte en venta; update_quote_constants
--     escribe los seis ajustes de presentación de dealer.
--   · app_settings: quote_exchange_mode_dealer (default 'blue': el Excel lee en dólar paralelo), quote_show_bob_dealer
--     y los cuatro quote_show_exchange_mode_*_dealer, con sus dos CHECK.
--
-- quote_card_template_versions NO cambia: la tarjeta de dealer es la Parte B (docs/PLAN.md). El esquema web no se
-- toca: el precio público sale de las tablas de vehículos, nunca de quotes.
-- Sin tabla, política ni clave de permiso nuevas.

BEGIN;

-- ── quotes ──────────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.quotes DROP CONSTRAINT quotes_import_source_check;
ALTER TABLE public.quotes ADD CONSTRAINT quotes_import_source_check
  CHECK (import_source = ANY (ARRAY['usa'::text, 'china'::text, 'office'::text, 'dealer'::text]));

ALTER TABLE public.quotes ADD COLUMN dealer_container smallint;

ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_container_chk
  CHECK (dealer_container IS NULL OR (import_source = 'dealer' AND dealer_container IN (20, 40)));

ALTER TABLE public.quotes ADD CONSTRAINT quotes_dealer_preventa_chk
  CHECK (
    import_source <> 'dealer'
    OR (
      kind = 'preliminary'
      AND dealer_container IS NOT NULL
      AND vehicle_id IS NULL
      AND catalog_vehicle_id IS NULL
      AND office_vehicle_id IS NULL
    )
  );

COMMENT ON COLUMN public.quotes.dealer_container IS 'Compra directa USA (import_source = ''dealer''): contenedor en el que viaja, 20 Tn (1 vehículo) o 40 Tn (2 vehículos). Decide los defaults de transporte y export híbrido por vehículo. NULL en cualquier otro origen (quotes_dealer_container_chk).';
COMMENT ON CONSTRAINT quotes_dealer_preventa_chk ON public.quotes IS 'Una compra directa USA es sólo preventa y no tiene vehículo: cuando se compra, se crea el vehículo USA y la final se cotiza ahí. Además, quotes_final_requires_vehicle no tiene rama para dealer.';
COMMENT ON CONSTRAINT quotes_final_requires_vehicle ON public.quotes IS 'Una final necesita su vehículo según el origen. ''dealer'' no tiene rama a propósito: nunca puede ser final (ver quotes_dealer_preventa_chk).';

-- ── quote_formula_versions ──────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.quote_formula_versions DROP CONSTRAINT qfv_import_source_chk;
ALTER TABLE public.quote_formula_versions ADD CONSTRAINT qfv_import_source_chk
  CHECK (import_source = ANY (ARRAY['usa'::text, 'china'::text, 'office'::text, 'dealer'::text]));

-- La v1 de dealer. El literal (23 claves) es el mismo que lleva supabase/seed/01_base.sql para este UUID: los dos se
-- mueven juntos (dealer-formula-seed.test.ts los compara). Encima se pisan las 15 compartidas con los valores de la
-- USA publicada en vivo, si existe.
INSERT INTO public.quote_formula_versions
  (id, import_source, version, status, params, flags, label, note, source_version_id, created_by, published_by, published_at)
SELECT
  'ba8b286c-0bce-4868-971a-3c47d4c63d09',
  'dealer',
  1,
  'published',
  -- dealer-v1-params
  '{"quote_dealer_transport_20": 9000, "quote_dealer_transport_40": 5300, "quote_dealer_hybrid_export_20": 1200, "quote_dealer_hybrid_export_40": 600, "quote_dealer_fees_percent": 0.1, "quote_dealer_crane": 1200, "quote_dealer_commission": 1000, "quote_dealer_documentation": 700, "quote_transfer_percent": 0.04, "quote_gasoline_dp_factor": 1, "quote_sure_percent": 0.02, "quote_flete": 900, "quote_gto_pto": 35, "quote_gto_garage": 200, "quote_utility": 20, "quote_policy_garage_invoice": 100, "quote_policy_agencia": 150, "quote_policy_gas_and_sao": 70, "quote_policy_sales_invoice": 300, "quote_policy_storage": 160, "quote_ga_percent": 0.05, "quote_iva_percent": 0.1494, "quote_ice_percent": 0.15}'::jsonb
    || coalesce(
      (
        SELECT jsonb_object_agg(e.key, e.value)
        FROM public.quote_formula_versions u, jsonb_each(u.params) e
        WHERE u.import_source = 'usa'
          AND u.status = 'published'
          AND jsonb_typeof(e.value) = 'number'
          AND e.key = ANY (ARRAY[
            'quote_transfer_percent', 'quote_gasoline_dp_factor', 'quote_sure_percent', 'quote_flete',
            'quote_gto_pto', 'quote_gto_garage', 'quote_utility', 'quote_policy_garage_invoice',
            'quote_policy_agencia', 'quote_policy_gas_and_sao', 'quote_policy_sales_invoice',
            'quote_policy_storage', 'quote_ga_percent', 'quote_iva_percent', 'quote_ice_percent'
          ])
      ),
      '{}'::jsonb
    ),
  '{}'::jsonb,
  NULL,
  'Versión inicial de Compra directa USA: transporte y export híbrido por contenedor (20 Tn: 9.000 / 1.200; 40 Tn: 5.300 / 600), fee/tax 10 %, transferencia 4 %, grúa 1.200, comisión 1.000, documentación 700; la póliza con los valores de la USA publicada (hoja COTIZACIÓN, filas 80-111).',
  NULL,
  NULL,
  NULL,
  now()
WHERE NOT EXISTS (SELECT 1 FROM public.quote_formula_versions WHERE import_source = 'dealer');

-- ── validate_quote_formula_params ───────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.validate_quote_formula_params(p_source text, p_params jsonb) RETURNS text
    LANGUAGE plpgsql
    AS $$
declare
  v_allowed text[];
  v_key text;
begin
  if p_source not in ('usa','china','office','dealer') then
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
    -- Compra directa USA: sus ocho claves propias (por contenedor y del lado EE. UU.) más las de la póliza, con los
    -- mismos nombres que USA y China pero en su propia serie de versiones.
    when 'dealer' then array[
      'quote_dealer_transport_20','quote_dealer_transport_40',
      'quote_dealer_hybrid_export_20','quote_dealer_hybrid_export_40',
      'quote_dealer_fees_percent','quote_dealer_crane',
      'quote_dealer_commission','quote_dealer_documentation',
      'quote_ga_percent','quote_iva_percent','quote_ice_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    -- Oficina: array vacío a propósito. No tiene ningún parámetro versionable
    -- (una venta en plaza no importa nada) — cualquier clave la rechaza.
    when 'office' then array[]::text[]
    -- Inalcanzable (el guard de arriba ya devolvió): un origen sin rama no acepta ninguna clave.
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

REVOKE ALL ON FUNCTION public.validate_quote_formula_params(p_source text, p_params jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_quote_formula_params(p_source text, p_params jsonb) FROM anon;

-- ── quote_formula_save_draft ────────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.quote_formula_save_draft(p_source text, p_params jsonb, p_label text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_flags jsonb DEFAULT '{}'::jsonb, p_source_version_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_err  text;
  v_id   uuid;
  v_published_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  if p_source not in ('usa','china','office','dealer') then
    raise exception 'Origen desconocido: %', p_source;
  end if;

  v_err := public.validate_quote_formula_params(p_source, p_params);
  if v_err is not null then
    raise exception '%', v_err;
  end if;

  select id into v_id
  from public.quote_formula_versions
  where import_source = p_source and status = 'draft';

  if v_id is not null then
    update public.quote_formula_versions
    set params = p_params,
        flags  = coalesce(p_flags, '{}'::jsonb),
        label  = p_label,
        note   = p_note,
        source_version_id = coalesce(p_source_version_id, source_version_id)
    where id = v_id;
  else
    select id into v_published_id
    from public.quote_formula_versions
    where import_source = p_source and status = 'published';

    insert into public.quote_formula_versions
      (import_source, status, params, flags, label, note, source_version_id, created_by)
    values
      (p_source, 'draft', p_params, coalesce(p_flags, '{}'::jsonb), p_label, p_note,
       coalesce(p_source_version_id, v_published_id), auth.uid())
    returning id into v_id;
  end if;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_id,
    jsonb_build_object('op', 'save_draft', 'import_source', p_source, 'params', p_params)
  );

  return v_id;
end;
$$;

REVOKE ALL ON FUNCTION public.quote_formula_save_draft(p_source text, p_params jsonb, p_label text, p_note text, p_flags jsonb, p_source_version_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quote_formula_save_draft(p_source text, p_params jsonb, p_label text, p_note text, p_flags jsonb, p_source_version_id uuid) FROM anon;

-- ── convert_quote_to_sale ───────────────────────────────────────────────────────────────────────────────────────────
-- Igual que antes, más la rama de dealer en (5f): un mensaje legible en vez del error crudo de
-- quotes_dealer_preventa_chk.

CREATE OR REPLACE FUNCTION public.convert_quote_to_sale(p_quote_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_quote  public.quotes;
  v_office public.office_vehicles;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Papelera (docs/papelera-vehiculos.md §1.2): una cotización de la
  -- papelera no se convierte en venta. Se trata como inexistente.
  select * into v_quote from public.quotes where id = p_quote_id and deleted_at is null;
  if not found then
    raise exception 'Cotización no encontrada';
  end if;

  select role into v_role from public.profiles where id = v_uid;

  -- (5e) autor o admin/owner — calco de delete_quote (remote_schema.sql:1041-1043)
  if v_uid <> v_quote.created_by and v_role not in ('owner', 'admin') then
    raise exception 'Solo el autor o un admin puede convertir esta cotización en venta.';
  end if;

  -- (5d) status='active' Y reports_count=0 — 'reported' nunca se escribe en
  -- status (remote_schema.sql:6397 lo permite pero ningún flujo lo asigna); el
  -- semáforo deriva "reportada" de reports_count > 0 (quote-card-vm.ts:31-33).
  if v_quote.status <> 'active' or v_quote.reports_count > 0 then
    raise exception 'Solo una cotización vigente puede convertirse en venta.';
  end if;

  -- (5a) no-op idempotente: ya es una venta, nada que hacer ni que reportar
  -- como error (evita el error crudo de doble clic).
  if v_quote.kind = 'final' then
    return;
  end if;

  -- (5f) adelanta los CHECK quotes_final_requires_vehicle y
  -- quotes_dealer_preventa_chk con un mensaje legible en vez del error crudo de
  -- constraint. Una compra directa USA nunca pasa a final: no tiene vehículo.
  if v_quote.import_source = 'dealer' then
    raise exception 'Una compra directa USA es sólo preventa: cuando se compre, se crea el vehículo USA y se cotiza la final ahí.';
  elsif v_quote.import_source = 'usa' and v_quote.vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del inventario vinculado.';
  elsif v_quote.import_source = 'china'
    and v_quote.catalog_vehicle_id is null
    and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo del catálogo vinculado.';
  elsif v_quote.import_source = 'office' and v_quote.office_vehicle_id is null then
    raise exception 'Esta cotización no tiene un vehículo de oficina vinculado.';
  end if;

  -- (5c) unidad física ya vendida — sólo aplica con office_vehicle_id (Oficina
  -- o China con unidad). 'reserved' y 'withdrawn' NO bloquean: 'reserved' es
  -- el paso previo a vender y 'withdrawn' es info vieja si la venta se cerró
  -- igual; los dos se sobrescriben a 'sold'. Una unidad en la papelera no se
  -- marca 'sold' (sería escribir una fila escondida).
  if v_quote.office_vehicle_id is not null then
    select * into v_office from public.office_vehicles
     where id = v_quote.office_vehicle_id and deleted_at is null;
    if not found then
      raise exception 'El vehículo vinculado ya no existe o está en la papelera.';
    end if;

    if v_office.status = 'sold' then
      raise exception 'Este vehículo ya figura vendido en el catálogo.';
    end if;
  end if;

  -- (5b) ya existe otra final+active para el mismo vehículo físico. Sólo
  -- aplica con unidad física (vehicle_id u office_vehicle_id): dos finales
  -- sobre el mismo catalog_vehicle_id (China modelo) son ventas legítimas
  -- (sold-vehicles.ts:18-25). Las preventas hermanas no se tocan, sólo se
  -- bloquea esta conversión. Una final hermana en la papelera no cuenta: no
  -- es una venta visible, y bloquearía convertir a su hermana viva.
  if v_quote.vehicle_id is not null or v_quote.office_vehicle_id is not null then
    if exists (
      select 1 from public.quotes
      where id <> p_quote_id
        and kind = 'final'
        and status = 'active'
        and deleted_at is null
        and (
          (v_quote.vehicle_id is not null and vehicle_id = v_quote.vehicle_id)
          or (v_quote.office_vehicle_id is not null and office_vehicle_id = v_quote.office_vehicle_id)
        )
    ) then
      raise exception 'Este vehículo ya tiene una venta registrada en otra cotización.';
    end if;
  end if;

  update public.quotes set kind = 'final', updated_at = now() where id = p_quote_id;

  if v_quote.office_vehicle_id is not null then
    update public.office_vehicles
       set status = 'sold',
           sold_at = coalesce(sold_at, now()),
           updated_by = v_uid,
           updated_at = now()
     where id = v_quote.office_vehicle_id;
  end if;
end;
$$;

REVOKE ALL ON FUNCTION public.convert_quote_to_sale(p_quote_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.convert_quote_to_sale(p_quote_id uuid) FROM anon;

-- ── app_settings: presentación de dealer ────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.app_settings
  ADD COLUMN quote_exchange_mode_dealer text DEFAULT 'blue'::text NOT NULL,
  ADD COLUMN quote_show_bob_dealer boolean DEFAULT true NOT NULL,
  ADD COLUMN quote_show_exchange_mode_official_dealer boolean DEFAULT true NOT NULL,
  ADD COLUMN quote_show_exchange_mode_blue_dealer boolean DEFAULT true NOT NULL,
  ADD COLUMN quote_show_exchange_mode_unified_dealer boolean DEFAULT true NOT NULL,
  ADD COLUMN quote_show_exchange_mode_both_dealer boolean DEFAULT true NOT NULL;

ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_exchange_mode_dealer_chk
  CHECK (quote_exchange_mode_dealer = ANY (ARRAY['official'::text, 'blue'::text, 'unified'::text, 'both'::text]));

ALTER TABLE public.app_settings ADD CONSTRAINT app_settings_visible_exchange_mode_dealer_chk
  CHECK (
    CASE quote_exchange_mode_dealer
      WHEN 'official'::text THEN quote_show_exchange_mode_official_dealer
      WHEN 'blue'::text THEN quote_show_exchange_mode_blue_dealer
      WHEN 'unified'::text THEN quote_show_exchange_mode_unified_dealer
      WHEN 'both'::text THEN quote_show_exchange_mode_both_dealer
      ELSE false
    END
  );

COMMENT ON COLUMN public.app_settings.quote_exchange_mode_dealer IS 'Modo de tipo de cambio por defecto de cotizaciones Compra directa USA nuevas: official | blue | unified | both. Default blue: el Excel lee el total en dólar paralelo.';
COMMENT ON COLUMN public.app_settings.quote_show_bob_dealer IS 'Default: mostrar el total en bolivianos en las cotizaciones Compra directa USA nuevas.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_official_dealer IS 'Selector del header Compra directa USA: mostrar la opción Oficial. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_blue_dealer IS 'Selector del header Compra directa USA: mostrar la opción Paralelo. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_unified_dealer IS 'Selector del header Compra directa USA: mostrar la opción Unificado. No controla los XCell.';
COMMENT ON COLUMN public.app_settings.quote_show_exchange_mode_both_dealer IS 'Selector del header Compra directa USA: mostrar la opción Ambos. No controla los XCell.';

-- ── update_quote_constants ──────────────────────────────────────────────────────────────────────────────────────────
-- El cuerpo aplastado (20261007120000_esquema.sql) más los seis ajustes de dealer.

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
  if p_constants ? 'quote_exchange_mode_dealer'
     and (p_constants->>'quote_exchange_mode_dealer') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido para dealer: %', p_constants->>'quote_exchange_mode_dealer';
  end if;

  update public.app_settings set
    quote_official_dollar                    = coalesce((p_constants->>'quote_official_dollar')::numeric,                         quote_official_dollar),
    quote_blue_dollar                        = coalesce((p_constants->>'quote_blue_dollar')::numeric,                             quote_blue_dollar),
    quote_exchange_mode_usa                  = coalesce(p_constants->>'quote_exchange_mode_usa',                                  quote_exchange_mode_usa),
    quote_exchange_mode_china                = coalesce(p_constants->>'quote_exchange_mode_china',                                quote_exchange_mode_china),
    quote_exchange_mode_office               = coalesce(p_constants->>'quote_exchange_mode_office',                               quote_exchange_mode_office),
    quote_exchange_mode_dealer               = coalesce(p_constants->>'quote_exchange_mode_dealer',                               quote_exchange_mode_dealer),
    quote_show_bob_usa                       = coalesce((p_constants->>'quote_show_bob_usa')::boolean,                            quote_show_bob_usa),
    quote_show_bob_china                     = coalesce((p_constants->>'quote_show_bob_china')::boolean,                          quote_show_bob_china),
    quote_show_bob_office                    = coalesce((p_constants->>'quote_show_bob_office')::boolean,                         quote_show_bob_office),
    quote_show_bob_dealer                    = coalesce((p_constants->>'quote_show_bob_dealer')::boolean,                         quote_show_bob_dealer),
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
    quote_show_exchange_mode_official_dealer = coalesce((p_constants->>'quote_show_exchange_mode_official_dealer')::boolean,     quote_show_exchange_mode_official_dealer),
    quote_show_exchange_mode_blue_dealer     = coalesce((p_constants->>'quote_show_exchange_mode_blue_dealer')::boolean,         quote_show_exchange_mode_blue_dealer),
    quote_show_exchange_mode_unified_dealer  = coalesce((p_constants->>'quote_show_exchange_mode_unified_dealer')::boolean,      quote_show_exchange_mode_unified_dealer),
    quote_show_exchange_mode_both_dealer     = coalesce((p_constants->>'quote_show_exchange_mode_both_dealer')::boolean,         quote_show_exchange_mode_both_dealer),
    quote_label_official                     = coalesce(p_constants->>'quote_label_official',                                     quote_label_official),
    quote_label_blue                         = coalesce(p_constants->>'quote_label_blue',                                         quote_label_blue),
    quote_label_unified                      = coalesce(p_constants->>'quote_label_unified',                                      quote_label_unified),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $$;

REVOKE ALL ON FUNCTION public.update_quote_constants(p_constants jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_quote_constants(p_constants jsonb) FROM anon;

COMMIT;
