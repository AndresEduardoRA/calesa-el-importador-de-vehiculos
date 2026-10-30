-- TARJETA DE COMPRA DIRECTA USA: la plantilla v1 del origen 'dealer' (Parte B de docs/PLAN.md, punto 2).
--
-- La Parte A (20261030120000) dejó 'dealer' como origen de cotización pero sin plantilla de tarjeta. Esta migración
-- le da la suya, con el bloque de la hoja COTIZACIÓN del Excel oficial (filas 80-111):
--
--   · qctv_import_source_chk acepta 'dealer' (la FK compuesta quotes_card_template_version_fk ya lo permite).
--   · validate_quote_card_definition y quote_card_template_save_draft conocen 'dealer': su allowlist de variables
--     (22) espeja cotizaciones/lib/card-variables/dealer.ts. La rama de Oficina pasa a ser explícita y el else ya no
--     cae en ella (mismo arreglo que validate_quote_formula_params en la Parte A).
--   · La v1 publicada (UUID fijo). El JSON es el de cotizaciones/lib/card-templates/seed/dealer.ts y el mismo que lleva
--     supabase/seed/01_base.sql para este UUID: dealer-card-template-seed.test.ts los compara los tres.
--
-- Las plantillas de USA, China y Oficina no se tocan. Sin tabla, política ni clave de permiso nuevas.

BEGIN;

ALTER TABLE public.quote_card_template_versions DROP CONSTRAINT qctv_import_source_chk;
ALTER TABLE public.quote_card_template_versions ADD CONSTRAINT qctv_import_source_chk
  CHECK (import_source = ANY (ARRAY['usa'::text, 'china'::text, 'office'::text, 'dealer'::text]));

COMMENT ON TABLE public.quote_card_template_versions IS 'Versiones de la plantilla de tarjeta de cotización, una serie por import_source (usa | china | office | dealer). Append-only: "volver atrás" publica una copia, nunca reactiva una fila vieja. Independiente de quote_formula_versions (docs/plantillas-cotizacion.md §2.1): definition nunca nombra una clave de params, y viceversa. Ver docs/plantillas-cotizacion.md.';

-- ── validate_quote_card_definition ──────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.validate_quote_card_definition(p_source text, p_definition jsonb) RETURNS text
    LANGUAGE plpgsql
    AS $_$
declare
  v_expected_keys text[] := array['schema','source','width','fontFamily','grid','palette','columns','styles','lookups','header','groups','totals','footer'];
  v_key text;
  v_color_keys text[];
  v_style_keys text[];
  v_allowed_vars text[];
  v_col_ids text[];
  v_col_widths int[];
  v_width int;
  v_sum int;
  v_used_styles text[];
  v_used_bg text[];
  v_used_fg text[];
  v_used_vars text[];
  v_v text;
  v_group_count int;
  v_row_count int;
begin
  if p_source not in ('usa','china','office','dealer') then
    return format('Origen desconocido: %s', p_source);
  end if;

  if jsonb_typeof(p_definition) is distinct from 'object' then
    return 'definition debe ser un objeto jsonb';
  end if;

  -- claves de nivel superior: ninguna de más, ninguna de menos
  for v_key in select jsonb_object_keys(p_definition) loop
    if not (v_key = any(v_expected_keys)) then
      return format('Clave de nivel superior desconocida: %s', v_key);
    end if;
  end loop;
  for v_key in select unnest(v_expected_keys) loop
    if not (p_definition ? v_key) then
      return format('Falta la clave de nivel superior: %s', v_key);
    end if;
  end loop;

  if (p_definition->>'schema') is distinct from '1' then
    return 'schema debe ser 1';
  end if;
  if p_definition->>'source' is distinct from p_source then
    return format('definition.source (%s) no coincide con el origen de la fila (%s)', p_definition->>'source', p_source);
  end if;

  -- v1: ancho y tipografía fijos (docs/plantillas-cotizacion.md §8.3 y §3.1)
  v_width := (p_definition->>'width')::int;
  if v_width is distinct from 960 then
    return 'width debe ser 960 en v1';
  end if;
  if p_definition->>'fontFamily' is distinct from 'Arial, Helvetica, sans-serif' then
    return 'fontFamily sólo admite Arial, Helvetica, sans-serif en v1';
  end if;

  -- paleta: todo valor es un hex de 6 dígitos
  for v_key in select jsonb_object_keys(p_definition->'palette') loop
    if (p_definition->'palette'->>v_key) !~ '^#[0-9A-Fa-f]{6}$' then
      return format('Color inválido en palette.%s: %s', v_key, p_definition->'palette'->>v_key);
    end if;
  end loop;
  select array_agg(k) into v_color_keys from jsonb_object_keys(p_definition->'palette') as k;
  select array_agg(k) into v_style_keys from jsonb_object_keys(p_definition->'styles') as k;

  if not (p_definition->>'grid' = any(v_color_keys)) then
    return format('grid referencia un color desconocido: %s', p_definition->>'grid');
  end if;

  -- columnas: ids únicos, anchos positivos, Σ = width, tope duro de cantidad
  select array_agg(c->>'id'), array_agg((c->>'width')::int)
    into v_col_ids, v_col_widths
    from jsonb_array_elements(p_definition->'columns') as c;

  if v_col_ids is null or array_length(v_col_ids, 1) = 0 then
    return 'columns no puede estar vacío';
  end if;
  if array_length(v_col_ids, 1) > 12 then
    return 'demasiadas columnas (máximo 12)';
  end if;
  if (select count(distinct x) from unnest(v_col_ids) as x) <> array_length(v_col_ids, 1) then
    return 'ids de columna duplicados';
  end if;
  if exists (select 1 from unnest(v_col_widths) as w where w <= 0) then
    return 'un ancho de columna debe ser mayor a 0';
  end if;
  select sum(w) into v_sum from unnest(v_col_widths) as w;
  if v_sum is distinct from v_width then
    return format('Σ columns.width (%s) distinto de width (%s)', v_sum, v_width);
  end if;

  -- tamaño: grupos y filas de ítem (tope duro; el aviso ~40 es de la capa TS)
  select count(*) into v_group_count from jsonb_array_elements(p_definition->'groups');
  if v_group_count > 20 then
    return 'demasiados grupos (máximo 20)';
  end if;
  select count(*) into v_row_count
    from jsonb_array_elements(p_definition->'groups') as g,
         jsonb_array_elements(g->'rows') as r;
  if v_row_count > 80 then
    return 'demasiadas filas de ítem (máximo 80)';
  end if;
  if octet_length(p_definition::text) > 200000 then
    return 'la definición supera el tamaño máximo (200 KB)';
  end if;

  -- allowlist de variables por origen — ESPEJO del catálogo de TypeScript
  -- (cotizaciones/lib/card-variables/{usa,china,office,dealer}.ts, etapa 3 de
  -- docs/plantillas-cotizacion.md). Hasta que exista, la lista canónica es
  -- el §4 de ese documento.
  v_allowed_vars := case p_source
    when 'china' then array[
      'date','title','asesor',
      'purchase_china','export_docs','transfer','crane','transport',
      'deconsolidation','land_transport','logistics_commission','entry_docs',
      'policy_usd','tc_paralelo','tc_oficial','total_usd','total_bob',
      'total_usd_display','show_bob','hide_currency','exchange_mode'
    ]
    when 'usa' then array[
      'date','title','asesor','vehicle_type','kind',
      'auction','special_usa_account_enabled','special_usa_account','fees',
      'transfer_percent','transfer_usa','crane','show_hybrid_export',
      'hybrid_export_cost','transport','commission','show_documentation',
      'documentation','show_policy','nationalization','blue_dollar',
      'official_dollar','total_usd_display','total_bob','show_bob',
      'hide_currency','exchange_mode','show_participation_guarantee','garantia_value'
    ]
    when 'office' then array[
      'date','title','asesor','agreed_price','discount','rate',
      'total_usd','total_bob','total_bob_official','show_bob',
      'has_official_bob','hide_currency','exchange_mode'
    ]
    when 'dealer' then array[
      'date','title','asesor','container','dealer_price','fees',
      'transfer_percent','transfer_usa','crane','show_hybrid_export',
      'hybrid_export_cost','transport','commission','documentation',
      'nationalization','blue_dollar','official_dollar','total_usd_display',
      'total_bob','show_bob','hide_currency','exchange_mode'
    ]
    else array[]::text[]
  end;

  -- Recorrido único de todo el documento con jsonpath recursivo en vez de
  -- reimplementar a mano el descenso por header/groups/totals/footer:
  -- `$.**.campo` visita el árbol entero y junta cada aparición de `campo`,
  -- sea cual sea la forma del nodo que la contiene (Cell con `style` propio,
  -- o la celda de un ItemRow que sólo tiene `content`/`override`). No es la
  -- simulación de grilla de la capa TS (§9.2: "no la reimplementa") — sólo
  -- junta referencias sueltas para chequear que existan.
  select array_agg(distinct (x #>> '{}')) into v_used_styles from jsonb_path_query(p_definition, '$.**.style') as x;
  if v_used_styles is not null then
    for v_v in select unnest(v_used_styles) loop
      if not (v_v = any(v_style_keys)) then
        return format('style desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  select array_agg(distinct (x #>> '{}')) into v_used_bg from jsonb_path_query(p_definition, '$.**.override.bg') as x;
  if v_used_bg is not null then
    for v_v in select unnest(v_used_bg) loop
      if not (v_v = any(v_color_keys)) then
        return format('override.bg desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  select array_agg(distinct (x #>> '{}')) into v_used_fg from jsonb_path_query(p_definition, '$.**.override.fg') as x;
  if v_used_fg is not null then
    for v_v in select unnest(v_used_fg) loop
      if not (v_v = any(v_color_keys)) then
        return format('override.fg desconocido: %s', v_v);
      end if;
    end loop;
  end if;

  -- Cubre content.variable (Content{kind:'value'}) Y hideWhen[].variable: la
  -- clave "variable" sólo aparece en esas dos formas del esquema (§3.1).
  select array_agg(distinct (x #>> '{}')) into v_used_vars from jsonb_path_query(p_definition, '$.**.variable') as x;
  if v_used_vars is not null then
    for v_v in select unnest(v_used_vars) loop
      if not (v_v = any(v_allowed_vars)) then
        return format('variable fuera del catálogo de %s: %s', p_source, v_v);
      end if;
    end loop;
  end if;

  return null;
end;
$_$;

REVOKE ALL ON FUNCTION public.validate_quote_card_definition(p_source text, p_definition jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_quote_card_definition(p_source text, p_definition jsonb) FROM anon;

-- ── quote_card_template_save_draft ──────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.quote_card_template_save_draft(p_source text, p_definition jsonb, p_label text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_source_version_id uuid DEFAULT NULL::uuid) RETURNS uuid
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

  v_err := public.validate_quote_card_definition(p_source, p_definition);
  if v_err is not null then
    raise exception '%', v_err;
  end if;

  select id into v_id
  from public.quote_card_template_versions
  where import_source = p_source and status = 'draft';

  if v_id is not null then
    update public.quote_card_template_versions
    set definition = p_definition,
        label = p_label,
        note  = p_note,
        source_version_id = coalesce(p_source_version_id, source_version_id)
    where id = v_id;
  else
    select id into v_published_id
    from public.quote_card_template_versions
    where import_source = p_source and status = 'published';

    insert into public.quote_card_template_versions
      (import_source, status, definition, label, note, source_version_id, created_by)
    values
      (p_source, 'draft', p_definition, p_label, p_note,
       coalesce(p_source_version_id, v_published_id), auth.uid())
    returning id into v_id;
  end if;

  -- Sin copia de `definition` en new_data: puede pesar hasta ~200 KB (tope de
  -- validate_quote_card_definition) y ya vive en la fila. Ver cabecera de
  -- esta migración.
  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_card_template_updated', auth.uid(), 'quote_card_template_versions', v_id,
    jsonb_build_object('op', 'save_draft', 'import_source', p_source)
  );

  return v_id;
end;
$$;

REVOKE ALL ON FUNCTION public.quote_card_template_save_draft(p_source text, p_definition jsonb, p_label text, p_note text, p_source_version_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.quote_card_template_save_draft(p_source text, p_definition jsonb, p_label text, p_note text, p_source_version_id uuid) FROM anon;

-- ── la v1 de dealer ─────────────────────────────────────────────────────────────────────────────────────────────────

INSERT INTO public.quote_card_template_versions (id, import_source, version, status, definition, label, note, source_version_id, created_by, created_at, published_by, published_at, superseded_at)
SELECT
  'cd888f70-2b95-4ae1-a4b7-109c097d0081',
  'dealer',
  1,
  'published',
  -- dealer-card-v1
  $json${"schema":1,"source":"dealer","width":960,"fontFamily":"Arial, Helvetica, sans-serif","grid":"grid","palette":{"teal":"#31869b","teal-light":"#4BACC6","pale-blue":"#daeef3","green":"#92d050","yellow":"#ffff99","orange":"#ffc000","yellow-bright":"#FFFF00","maroon":"#963634","grid":"#1a1a1a","ink":"#1a1a1a","ink-soft":"#111111","white":"#ffffff"},"columns":[{"id":"label","width":270,"label":"Concepto"},{"id":"value","width":110,"label":"Monto"},{"id":"description","width":290,"label":"Descripción"},{"id":"exchange","width":95,"label":"Tipo de cambio"},{"id":"rate","width":70,"label":"TC"},{"id":"term","width":125,"label":"Plazo"}],"styles":{"headerDate":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"left","padding":[5,10],"wrap":false},"headerCategory":{"bg":"white","fg":"ink-soft","fontSize":13,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.2,"wrap":true},"headerAdvisorLabel":{"bg":"white","fg":"ink-soft","fontSize":15,"fontWeight":700,"align":"right","padding":[5,10],"wrap":false},"headerAdvisorValue":{"bg":"white","fg":"ink-soft","fontSize":18,"fontWeight":700,"align":"center","padding":[5,10],"wrap":false},"title":{"bg":"teal","fg":"white","fontSize":24,"fontWeight":900,"align":"center","padding":[8,14],"letterSpacing":"0.01em"},"tipoCambioHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"plazosHeader":{"bg":"teal","fg":"white","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"itemLabel":{"bg":"green","fg":"ink","fontSize":17,"fontWeight":400,"align":"left","padding":[5,10]},"itemValue":{"bg":"green","fg":"ink","fontSize":16,"fontWeight":700,"align":"right","padding":[5,10],"tabularNums":true,"wrap":false},"itemDescription":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10]},"exchange":{"bg":"green","fg":"ink","fontSize":14,"fontWeight":800,"align":"center","padding":[5,10]},"term":{"bg":"green","fg":"ink","fontSize":13,"fontWeight":800,"align":"center","padding":[5,10]},"totalLabel":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[14,10]},"totalValue":{"bg":"yellow-bright","fg":"ink-soft","fontSize":19,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"totalNote":{"bg":"pale-blue","fg":"ink-soft","fontSize":14,"fontWeight":700,"align":"center","padding":[5,10],"lineHeight":1.25},"logo":{"bg":"white","fg":"ink","fontSize":14,"fontWeight":400,"align":"center","padding":[5,10]},"bobLabel":{"bg":"maroon","fg":"white","fontSize":14,"fontWeight":900,"align":"center","padding":[5,10]},"bobValue":{"bg":"maroon","fg":"white","fontSize":16,"fontWeight":900,"align":"center","padding":[5,10],"tabularNums":true},"note":{"bg":"teal","fg":"white","fontSize":12.5,"fontWeight":700,"align":"left","padding":[5,10],"lineHeight":1.35}},"lookups":{"containerTitle":{"by":"container","values":{"20":"1 VEHÍCULO CONTENEDOR DE 20 TN","40":"2 VEHÍCULOS CONTENEDOR DE 40 TN"},"default":"CONTENEDOR"}},"header":[{"id":"meta","cells":[{"span":["label","label"],"style":"headerDate","content":{"kind":"text","text":"{{date}}"}},{"span":["value","description"],"style":"headerCategory","content":{"kind":"text","text":"COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL"}},{"span":["exchange","exchange"],"style":"headerAdvisorLabel","content":{"kind":"text","text":"Asesor:"}},{"span":["rate","term"],"style":"headerAdvisorValue","content":{"kind":"text","text":"{{asesor}}"}}]},{"id":"titulo","cells":[{"span":["label","description"],"style":"title","content":{"kind":"text","text":"{{containerTitle}}"}},{"span":["exchange","rate"],"style":"tipoCambioHeader","content":{"kind":"text","text":"Tipo $ Cambio"}},{"span":["term","term"],"style":"plazosHeader","content":{"kind":"text","text":"Plazos Pagos"}}]}],"groups":[{"id":"primer-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","content":{"kind":"text","text":"2 días"}}],"rows":[{"id":"precio","hideWhen":[],"cells":{"label":{"content":{"kind":"text","text":"Precio Dealer"}},"value":{"content":{"kind":"value","variable":"dealer_price","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Costo de la compra en dealer USA"}}}},{"id":"fees","hideWhen":[{"kind":"zero","variable":"fees"}],"cells":{"label":{"content":{"kind":"text","text":"Fees y/o tax"}},"value":{"content":{"kind":"value","variable":"fees","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Tarifas del dealer USA, aprox."}}}},{"id":"transferencia-usa","hideWhen":[{"kind":"zero","variable":"transfer_usa"}],"cells":{"label":{"content":{"kind":"text","text":"Transferencia a USA"}},"value":{"content":{"kind":"value","variable":"transfer_usa","format":"usd-suffix"}},"description":{"content":{"kind":"text","text":"Comisión giro {{transfer_percent|pct0}}%"}}}}]},{"id":"segundo-pago","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"yellow"},"content":{"kind":"text","text":"Paralelo"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"yellow"},"content":{"kind":"text","text":"7 días"}}],"rows":[{"id":"grua","hideWhen":[{"kind":"zero","variable":"crane"}],"cells":{"label":{"content":{"kind":"text","text":"Grúa"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"crane","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Traslado al puerto USA"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"hybrid-export","hideWhen":[{"kind":"flagFalse","variable":"show_hybrid_export"},{"kind":"zero","variable":"hybrid_export_cost"}],"cells":{"label":{"content":{"kind":"text","text":"Export. Hybrid o Electric"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"hybrid_export_cost","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Trámite en USA"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"transporte","hideWhen":[{"kind":"zero","variable":"transport"}],"cells":{"label":{"content":{"kind":"text","text":"Transporte"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"transport","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"USA - Chile / Chile - Bolivia Cbba."},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"comision","hideWhen":[{"kind":"zero","variable":"commission"}],"cells":{"label":{"content":{"kind":"text","text":"Comisión"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"commission","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Servicio de logística"},"override":{"bg":"teal-light","fg":"ink"}}}},{"id":"documentacion","hideWhen":[{"kind":"zero","variable":"documentation"}],"cells":{"label":{"content":{"kind":"text","text":"Documentación de ingreso"},"override":{"bg":"yellow"}},"value":{"content":{"kind":"value","variable":"documentation","format":"usd-suffix"},"override":{"bg":"yellow"}},"description":{"content":{"kind":"text","text":"Facturas y documento de ingreso"},"override":{"bg":"teal-light","fg":"ink"}}}}]},{"id":"poliza","hideWhenEmpty":true,"aside":[{"span":["exchange","rate"],"rowSpan":"block","style":"exchange","override":{"bg":"orange"},"content":{"kind":"text","text":"Oficial"}},{"span":["term","term"],"rowSpan":"block","style":"term","override":{"bg":"orange"},"content":{"kind":"text","text":"4 meses (aprox.)"}}],"rows":[{"id":"nacionalizacion","hideWhen":[{"kind":"zero","variable":"nationalization"}],"cells":{"label":{"content":{"kind":"text","text":"Nacionalización"},"override":{"bg":"orange"}},"value":{"content":{"kind":"value","variable":"nationalization","format":"usd-suffix"},"override":{"bg":"orange"}},"description":{"content":{"kind":"text","text":"Póliza y gastos aduaneros"}}}}]}],"totals":{"aside":[{"span":["description","description"],"rowSpan":"block","style":"totalNote","content":{"kind":"text","text":"Todo con papeles, fuera de Aduana Nacional Cochabamba"}},{"span":["exchange","term"],"rowSpan":"block","style":"logo","content":{"kind":"logo"}}],"rows":[{"id":"usd","cells":[{"span":["label","label"],"style":"totalLabel","content":{"kind":"text","text":"TOTAL DÓLARES (APROX.):"}},{"span":["value","value"],"style":"totalValue","content":{"kind":"value","variable":"total_usd_display","format":"usd-prefix"}}]},{"id":"bob","hideWhen":[{"kind":"flagFalse","variable":"show_bob"}],"cells":[{"span":["label","label"],"style":"bobLabel","content":{"kind":"text","text":"TOTAL BOLIVIANOS:"}},{"span":["value","value"],"style":"bobValue","content":{"kind":"value","variable":"total_bob","format":"bob-prefix"}}]}]},"footer":[{"id":"disclaimer","cells":[{"span":"all","style":"note","content":{"kind":"text","text":"Nota: Esta es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."}}]}]}$json$::jsonb,
  NULL,
  'Versión inicial: réplica del bloque COMPRA DIRECTA USA de la hoja COTIZACIÓN del Excel oficial (filas 80-111).',
  NULL,
  NULL,
  now(),
  NULL,
  now(),
  NULL
WHERE NOT EXISTS (
  SELECT 1 FROM public.quote_card_template_versions WHERE import_source = 'dealer' AND version = 1
);

COMMIT;
