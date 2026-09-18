-- =============================================================================
-- 20260918170000 — Borrado por lotes: candidatos automáticos (etapa 8, última)
-- -----------------------------------------------------------------------------
-- docs/papelera-vehiculos.md §9. Los criterios producen CANDIDATOS, nunca
-- borran: `trash_bulk_candidates(p_origin)` es de sólo lectura (`STABLE`), y
-- el borrado real sigue yendo por `trash_vehicles(roots, 'bulk', …)` (etapa
-- 5), que ya sabía recibir `kind='bulk'` desde que se escribió (comentario en
-- 20260918140000): esta migración no le agrega nada, sólo arma la lista que
-- un admin confirma antes de pasársela.
--
-- LAS TRES REGLAS GENERALES DE §9, más fuertes que cualquier criterio:
--   1. Un dato faltante NUNCA habilita. `auction_end_at IS NULL` dejó al
--      vehículo fuera del CTE (no hay rama "si es null, seguir"); un
--      `current_state_id` en NULL no matchea el JOIN de U3, y así con cada
--      NULL que aparece en los criterios de abajo.
--   2. Excluido todo lo restaurado en los últimos 90 días (leído del
--      `summary` de `trash_batches`, no de una columna de la raíz: la raíz
--      restaurada no guarda memoria propia de haber estado en la papelera).
--   3. Tope de 200 raíces por lote (`c_max_roots`).
--
-- EL FILTRO DE §7, SIN OPCIÓN DE FORZARLO. Los criterios numéricos de §9 ya
-- excluyen casi todo lo que §7 marca (U5/U6 cubren pagos/reservas/finales/
-- ventas, U7 cubre embarque/DUI, C3/O4 cubren finales), pero en vez de confiar
-- en esa superposición se llama a `_trash_preview` —la MISMA fuente que usa
-- `trash_vehicles`— sobre todo lo que matcheó, una sola vez, y se descarta
-- cualquier candidato con un bloqueo o una advertencia. Es cinturón y tirantes
-- barato: una sola llamada extra, y ninguna otra parte del sistema tiene que
-- estar de acuerdo a mano con qué cuenta como "advertencia".
--
-- MÁRGENES COMO CONSTANTES, NO EN EL WHERE. `c_usa_auction_days`, etc., viven
-- declaradas al principio de la función. La UI los muestra tal cual salen en
-- `margins`: "¿por qué no me propone éste?" se contesta mirando la pantalla.
-- =============================================================================

SET search_path = '';

CREATE OR REPLACE FUNCTION public.trash_bulk_candidates(p_origin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  -- Márgenes de docs/papelera-vehiculos.md §9 (única fuente: ver cabecera).
  c_max_roots              constant int := 200;
  c_recently_restored_days constant int := 90;
  -- USA (§9.1)
  c_usa_auction_days  constant int := 45;
  c_usa_created_days  constant int := 60;
  c_usa_quote_days    constant int := 45;
  c_usa_activity_days constant int := 45;
  c_usa_scrape_days   constant int := 30;
  -- China (§9.2)
  c_china_quote_days   constant int := 180;
  c_china_contact_days constant int := 90;
  c_china_created_days constant int := 180;
  -- Oficina (§9.3)
  c_oficina_quote_days   constant int := 90;
  c_oficina_updated_days constant int := 90;
  c_oficina_contact_days constant int := 90;

  v_role public.user_role;
  v_min_logistics_sort int;
  v_candidates jsonb := '[]'::jsonb;
  v_preview_roots jsonb;
  v_preview jsonb;
  v_allowed_ids uuid[];
  v_total int;
  v_truncated boolean;
  v_out jsonb;
  v_margins jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();
  if v_role not in ('admin', 'owner') then
    raise exception 'Solo admin/owner pueden pedir candidatos de borrado por lotes';
  end if;

  if p_origin not in ('usa', 'china', 'oficina') then
    raise exception 'origen inválido: %', p_origin;
  end if;

  if p_origin = 'usa' then
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'auction_days', c_usa_auction_days, 'created_days', c_usa_created_days,
      'quote_days', c_usa_quote_days, 'activity_days', c_usa_activity_days,
      'scrape_days', c_usa_scrape_days);

    -- U3 es por banderas, no por nombres (§9.1): la primera fase de logística
    -- ordenada por sort_order. Si no hay ninguna configurada, el criterio no
    -- puede decidir "antes de la primera fase" y sólo queda la rama is_final
    -- — regla 1 (un dato faltante nunca habilita) aplicada a la config, no
    -- sólo a la fila.
    select min(sort_order) into v_min_logistics_sort
      from public.vehicle_states where is_logistics_phase;

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'usa'
    ),
    matched as (
      select v.id, v.name, v.lot, v.platform, v.auction_end_at, v.created_at
        from public.vehicles v
        left join public.vehicle_states cs on cs.id = v.current_state_id
       where v.deleted_at is null
         and v.id not in (select id from recently_restored)
         -- U1: sin fecha, nunca candidato (isAuctionOver() con margen)
         and v.auction_end_at is not null
         and v.auction_end_at < now() - make_interval(days => c_usa_auction_days)
         -- U2
         and v.created_at < now() - make_interval(days => c_usa_created_days)
         -- U3: nunca entró a una fase de logística, y la actual es anterior a
         -- la primera fase de logística o es final. cs.id is not null exige
         -- current_state_id no nulo (regla 1).
         and cs.id is not null
         and not exists (
               select 1 from public.vehicle_state_history vsh
               join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
              where vsh.vehicle_id = v.id and vs2.is_logistics_phase)
         and ((v_min_logistics_sort is not null and cs.sort_order < v_min_logistics_sort)
              or cs.is_final)
         -- U4: sin cliente
         and v.current_lead_id is null
         and not exists (select 1 from public.vehicle_leads vl where vl.vehicle_id = v.id and vl.is_active)
         -- U5: sin plata
         and not exists (select 1 from public.vehicle_payments vp where vp.vehicle_id = v.id and vp.deleted_at is null)
         and not exists (select 1 from public.vehicle_expenses ve where ve.vehicle_id = v.id and ve.deleted_at is null)
         and not exists (select 1 from public.vehicle_reservations vr where vr.vehicle_id = v.id and vr.status in ('pending', 'confirmed'))
         and not exists (select 1 from public.sales s where s.vehicle_id = v.id and s.deleted_at is null)
         -- U6: ninguna final (cualquier estado); ninguna cotización reciente
         and not exists (select 1 from public.quotes q where q.vehicle_id = v.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.vehicle_id = v.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_usa_quote_days))
         -- U7: sin huella logística
         and not exists (select 1 from public.shipment_vehicles sv where sv.vehicle_id = v.id and sv.removed_at is null)
         and not exists (select 1 from public.customs_declaration_vehicles cdv where cdv.vehicle_id = v.id and cdv.removed_at is null)
         and not exists (select 1 from public.vehicle_documents vd where vd.vehicle_id = v.id and vd.deleted_at is null)
         -- U8: sin actividad reciente
         and not exists (select 1 from public.vehicle_follow_ups vf where vf.vehicle_id = v.id and vf.deleted_at is null and vf.happened_at > now() - make_interval(days => c_usa_activity_days))
         and not exists (select 1 from public.vehicle_interests vi where vi.vehicle_id = v.id and vi.updated_at > now() - make_interval(days => c_usa_activity_days))
         and not exists (select 1 from public.chat_messages cm where cm.vehicle_id = v.id and cm.deleted_at is null and cm.created_at > now() - make_interval(days => c_usa_activity_days))
         and coalesce(v.last_scraped_at, v.created_at) < now() - make_interval(days => c_usa_scrape_days)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'usa', 'id', m.id, 'label', m.name,
             'identity', coalesce(m.platform::text, '') || ' · ' || m.lot,
             'reason', format(
               'Subasta terminada hace %s días; cargado hace %s días. Sin cliente, pagos, cotizaciones recientes ni huella logística.',
               (current_date - m.auction_end_at::date), (current_date - m.created_at::date))
           ) order by m.created_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;

  elsif p_origin = 'china' then
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'quote_days', c_china_quote_days, 'contact_days', c_china_contact_days,
      'created_days', c_china_created_days);

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'china'
    ),
    matched as (
      select cv.id, cv.description, cv.brand, cv.created_at
        from public.catalog_vehicles cv
       where cv.deleted_at is null
         and cv.id not in (select id from recently_restored)
         -- C1: un modelo activo nunca es candidato, tenga la edad que tenga
         and cv.is_active = false
         -- C2
         and cv.is_public = false
         -- C3/C4
         and not exists (select 1 from public.quotes q where q.catalog_vehicle_id = cv.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.catalog_vehicle_id = cv.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_china_quote_days))
         -- C5
         and not exists (select 1 from public.web_contact_requests wcr where wcr.catalog_vehicle_id = cv.id and wcr.created_at > now() - make_interval(days => c_china_contact_days))
         -- C6 (updated_at NO se usa: §9.2, el recálculo masivo de precio público escribe todas las filas)
         and cv.created_at < now() - make_interval(days => c_china_created_days)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'china', 'id', m.id, 'label', m.description,
             'identity', coalesce(m.brand, ''),
             'reason', format(
               'Inactivo y fuera de la vitrina hace %s días. Sin cotizaciones ni contactos recientes.',
               (current_date - m.created_at::date))
           ) order by m.created_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;

  else -- oficina
    v_margins := jsonb_build_object(
      'max_roots', c_max_roots, 'recently_restored_days', c_recently_restored_days,
      'quote_days', c_oficina_quote_days, 'updated_days', c_oficina_updated_days,
      'contact_days', c_oficina_contact_days);

    with recently_restored as (
      select (r->>'id')::uuid as id
        from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
       where tb.status = 'restored'
         and tb.restored_at >= now() - make_interval(days => c_recently_restored_days)
         and r->>'origin' = 'oficina'
    ),
    matched as (
      select o.id, o.title, o.plate, o.vin, o.updated_at
        from public.office_vehicles o
       where o.deleted_at is null
         and o.id not in (select id from recently_restored)
         -- O1: available/reserved/sold nunca — sólo withdrawn
         and o.status = 'withdrawn'
         -- O2
         and o.is_active = false
         and o.is_public = false
         -- O3
         and o.reserved_for_lead_id is null
         and o.sold_at is null
         -- O4
         and not exists (select 1 from public.quotes q where q.office_vehicle_id = o.id and q.deleted_at is null and q.kind = 'final')
         and not exists (select 1 from public.quotes q where q.office_vehicle_id = o.id and q.deleted_at is null and q.created_at > now() - make_interval(days => c_oficina_quote_days))
         -- O5: acá sí sirve updated_at, no hay recálculo masivo que lo pise
         and o.updated_at < now() - make_interval(days => c_oficina_updated_days)
         and o.created_at < now() - make_interval(days => c_oficina_updated_days)
         -- O6
         and not exists (select 1 from public.web_contact_requests wcr where wcr.office_vehicle_id = o.id and wcr.created_at > now() - make_interval(days => c_oficina_contact_days))
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'origin', 'oficina', 'id', m.id, 'label', m.title,
             'identity', coalesce(m.plate, m.vin, ''),
             'reason', format(
               'Retirada de plaza, sin movimiento hace %s días. Sin cotizaciones ni contactos recientes.',
               (current_date - m.updated_at::date))
           ) order by m.updated_at asc), '[]'::jsonb)
      into v_candidates
      from matched m;
  end if;

  -- Filtro final de §7, SIN opción de forzarlo (ver cabecera): una sola
  -- llamada a _trash_preview sobre todo lo que matcheó, se descarta lo que
  -- tenga blockers o warnings.
  v_total := coalesce(jsonb_array_length(v_candidates), 0);
  if v_total > 0 then
    select jsonb_agg(jsonb_build_object('origin', c->>'origin', 'id', c->>'id'))
      into v_preview_roots
      from jsonb_array_elements(v_candidates) c;

    v_preview := public._trash_preview(v_preview_roots);

    select array_agg((r->>'id')::uuid)
      into v_allowed_ids
      from jsonb_array_elements(v_preview->'roots') r
     where (r->>'allowed')::boolean and jsonb_array_length(r->'warnings') = 0;

    select coalesce(jsonb_agg(t.c order by t.ord), '[]'::jsonb)
      into v_candidates
      from jsonb_array_elements(v_candidates) with ordinality as t(c, ord)
     where (t.c->>'id')::uuid = any(coalesce(v_allowed_ids, '{}'::uuid[]));
  end if;

  -- Tope de 200 raíces por lote (regla general de §9), aplicado DESPUÉS del
  -- filtro de §7: "más de 200 candidatos" cuenta candidatos de verdad.
  v_total := coalesce(jsonb_array_length(v_candidates), 0);
  v_truncated := v_total > c_max_roots;

  select coalesce(jsonb_agg(t.c order by t.ord), '[]'::jsonb)
    into v_out
    from jsonb_array_elements(v_candidates) with ordinality as t(c, ord)
   where t.ord <= c_max_roots;

  return jsonb_build_object(
    'origin', p_origin, 'generated_at', now(), 'margins', v_margins,
    'total_matched', v_total, 'truncated', v_truncated, 'candidates', v_out);
end;
$$;

ALTER FUNCTION "public"."trash_bulk_candidates"("text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_bulk_candidates"("text") IS 'Candidatos automáticos para borrado por lotes (docs/papelera-vehiculos.md §9, etapa 8): sólo lectura, nunca marca nada. Aplica los criterios numerados por origen (todos a la vez, un dato faltante nunca habilita), excluye lo restaurado en los últimos 90 días, filtra de nuevo con _trash_preview para que nada con un bloqueo o advertencia de §7 pueda colarse (sin opción de forzarlo), y corta en 200. Devuelve también los márgenes vigentes (`margins`) para que la UI los muestre tal cual. El borrado real sigue yendo por trash_vehicles(roots, ''bulk'', …). Sólo admin/owner (§10).';

REVOKE ALL ON FUNCTION "public"."trash_bulk_candidates"("text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_bulk_candidates"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_bulk_candidates"("text") TO "service_role";

-- =============================================================================
-- Guardarraíl de cabecera: de sólo lectura. Verificado localmente tras
-- `pnpm supabase db reset`, antes de commitear: correr trash_bulk_candidates
-- en los tres orígenes contra el seed no deja ninguna fila nueva con
-- deleted_at/trash_batch_id — sigue habiendo cero fuera de lo que ya
-- marcaban las etapas anteriores.
-- =============================================================================
