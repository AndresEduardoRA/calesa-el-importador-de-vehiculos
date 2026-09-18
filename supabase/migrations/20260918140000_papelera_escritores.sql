-- =============================================================================
-- 20260918140000 — Escritores de la papelera de vehículos
-- -----------------------------------------------------------------------------
-- Etapa 5 de docs/papelera-vehiculos.md §11. Las etapas 3a/3b ya hicieron que
-- todo lector filtre `deleted_at`; esta migración agrega el primer camino para
-- ESCRIBIRLO. Antes de esta migración, ninguna fila de China/Oficina/
-- cotizaciones puede tener `deleted_at IS NOT NULL` (nada lo escribe todavía).
-- Después: cuatro RPC `SECURITY DEFINER` (la única puerta posible — §0.1, la
-- política RESTRICTIVE de SELECT deja la fila nueva fuera de su propio SELECT
-- si se intenta un UPDATE con el cliente de sesión, 42501).
--
-- QUÉ ENTRA:
--   1. `_trash_traveling_quote_ids(roots)` — SQL, la regla de la ancla propia
--      (§2.1): qué cotizaciones viajarían con un conjunto de raíces, en una
--      sola definición que usan tanto la vista previa como el marcado real.
--   2. `_trash_preview(roots)` — el cálculo real de bloqueos/advertencias/
--      cotizaciones/vínculos por raíz (§7), con huella para concurrencia
--      optimista (§3). Recalculado siempre adentro de `trash_vehicles`: la UI
--      nunca es la fuente de verdad de los permisos.
--   3. `trash_preview(roots)` — envoltorio público de (2), solo lectura.
--   4. `trash_vehicles(roots, kind, note, confirm_warnings, expected_fingerprint)`
--      — el escritor. Crea el lote, corta vínculos (§2.4), marca las cuatro
--      raíces y las cotizaciones que viajan, sin tocar storage (§4).
--   5. `trash_restore_preview(batch_id)` / `trash_restore(batch_id, roots)` —
--      conflictos al restaurar (§8) y el restaurador real, exacto y
--      dos-veces-inofensivo (§3).
--   6. `delete_vehicle` se reescribe como un lote de una raíz sobre (4): sus
--      llamadores (`src/features/vehiculos/actions/actions.ts`) no cambian.
--   7. Muere el bloqueo duro de `vehicle_leads` activo dentro de
--      `delete_vehicle` (ahora lo corta y anota como cualquier otro vínculo).
--   8. `quotes_reject_trashed_anchor` — trigger BEFORE INSERT/UPDATE OF
--      vehicle_id, catalog_vehicle_id, office_vehicle_id: rechaza anclar una
--      cotización nueva (o una existente que gana un ancla) a un vehículo en
--      la papelera. Sin esto, un link viejo `?catalog_vehicle_id=…` seguía
--      pudiendo crear una cotización sobre un vehículo escondido (hallazgo de
--      la etapa 3a). `SECURITY DEFINER`: sin eso no vería la fila trashed para
--      poder rechazarla (la RESTRICTIVE de SELECT se la esconde igual que a
--      cualquiera).
--
-- QUÉ NO ENTRA (a propósito, etapas 6/7/8):
--   Nada de esto adopta el legado de USA (etapa 6). Nada purga — ni de filas
--   ni de storage (etapa 7): `trash_batches.status` nunca pasa a 'purged' acá.
--   `trash_bulk_candidates` (selección automática para borrado por lotes) no
--   existe todavía (etapa 8); `trash_vehicles` ya sabe recibir `kind='bulk'` y
--   excluir advertencias sin pedir confirmación (§9), listo para cuando la UI
--   de lotes llegue, pero nada arma esas listas todavía.
--
-- STORAGE: ni esta migración ni las RPC que define tocan `storage.objects` ni
-- las tablas de imágenes/archivos. Ver §4.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. _trash_traveling_quote_ids — regla de la ancla propia (§2.1), en un lugar
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._trash_traveling_quote_ids(p_roots jsonb)
 RETURNS TABLE(quote_id uuid)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  with cand_usa as (
    select (elem->>'id')::uuid as id from jsonb_array_elements(p_roots) elem where elem->>'origin' = 'usa'
  ), cand_china as (
    select (elem->>'id')::uuid as id from jsonb_array_elements(p_roots) elem where elem->>'origin' = 'china'
  ), cand_oficina as (
    select (elem->>'id')::uuid as id from jsonb_array_elements(p_roots) elem where elem->>'origin' = 'oficina'
  )
  select q.id
    from public.quotes q
   where q.deleted_at is null
     and q.trash_batch_id is null
     and (
       (q.import_source = 'usa'
          and q.vehicle_id in (select id from cand_usa))
       or
       (q.import_source = 'office'
          and q.office_vehicle_id in (select id from cand_oficina))
       or
       (q.import_source = 'china'
          and (q.catalog_vehicle_id in (select id from cand_china)
               or q.office_vehicle_id in (select id from cand_oficina))
          and not exists (
            select 1 from public.catalog_vehicles cv
             where cv.id = q.catalog_vehicle_id
               and cv.deleted_at is null
               and cv.id not in (select id from cand_china)
            union all
            select 1 from public.office_vehicles ov
             where ov.id = q.office_vehicle_id
               and ov.deleted_at is null
               and ov.id not in (select id from cand_oficina)
          ))
     );
$$;

ALTER FUNCTION "public"."_trash_traveling_quote_ids"("jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."_trash_traveling_quote_ids"("jsonb") IS 'Qué cotizaciones viajarían con un conjunto de raíces candidatas (todavía no marcadas): tiene un ancla propia entre las raíces y, hecho el lote, no le queda ninguna otra ancla propia viva (docs/papelera-vehiculos.md §2.1). Usada por _trash_preview (vista previa) y trash_vehicles (marcado real): una sola definición. Interna: sin GRANT a authenticated.';

REVOKE ALL ON FUNCTION "public"."_trash_traveling_quote_ids"("jsonb") FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 2. _trash_preview — el cálculo real de §7, por raíz
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._trash_preview(p_roots jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_roots jsonb;
  v_elem jsonb;
  v_origin text;
  v_id uuid;
  v_root_obj jsonb;
  v_out jsonb := '[]'::jsonb;
  v_exists boolean;
  v_already_trashed boolean;
  v_blockers jsonb;
  v_warnings jsonb;
  v_quotes jsonb;
  v_links jsonb;
  v_allowed boolean;
  v_travel_ids uuid[];
begin
  -- dedupe por (origin,id), preservando el primero
  select coalesce(jsonb_agg(d.elem), '[]'::jsonb) into v_roots
    from (
      select distinct on (elem->>'origin', elem->>'id') elem
        from jsonb_array_elements(p_roots) elem
       order by elem->>'origin', elem->>'id'
    ) d;

  select coalesce(array_agg(quote_id), '{}') into v_travel_ids
    from public._trash_traveling_quote_ids(v_roots);

  for v_elem in select * from jsonb_array_elements(v_roots)
  loop
    v_origin := v_elem->>'origin';
    v_id := (v_elem->>'id')::uuid;
    v_blockers := '[]'::jsonb;
    v_warnings := '[]'::jsonb;
    v_quotes := '[]'::jsonb;
    v_links := '[]'::jsonb;
    -- se resetean en CADA vuelta: si no, una raíz inexistente hereda el
    -- v_exists/v_already_trashed de la vuelta anterior (SELECT INTO sobre
    -- cero filas no toca la variable, la deja con lo que tenía)
    v_exists := false;
    v_already_trashed := false;

    if v_origin = 'usa' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.vehicles where id = v_id;
    elsif v_origin = 'china' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.catalog_vehicles where id = v_id;
    elsif v_origin = 'oficina' then
      select true, (deleted_at is not null) into v_exists, v_already_trashed
        from public.office_vehicles where id = v_id;
    else
      v_exists := false;
    end if;

    if not coalesce(v_exists, false) then
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'code', 'no_encontrado', 'message', 'No se encontró ese vehículo.'));
    elsif v_already_trashed then
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'code', 'ya_en_papelera', 'message', 'Ya está en la papelera.'));
    else
      -- cotizaciones atribuidas a esta raíz, entre las que viajarían
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'kind', q.kind, 'status', q.status,
               'lead_id', q.lead_id, 'import_source', q.import_source,
               'has_invoice', exists(select 1 from public.quote_invoices qi where qi.quote_id = q.id)
             )), '[]'::jsonb)
        into v_quotes
        from public.quotes q
       where q.id = any(v_travel_ids)
         and ((v_origin = 'usa' and q.vehicle_id = v_id)
              or (v_origin = 'china' and q.catalog_vehicle_id = v_id)
              or (v_origin = 'oficina' and q.office_vehicle_id = v_id));

      -- BLOQUEO DURO: comprobante emitido (incluso anulado)
      if exists (select 1 from jsonb_array_elements(v_quotes) qq where (qq->>'has_invoice')::boolean) then
        v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
          'code', 'comprobante_emitido',
          'message', 'Una cotización de este vehículo ya tiene un comprobante emitido. No se puede mandar a la papelera.'));
      end if;

      -- ADVERTENCIA: final activa (venta) — cuenta y clientes distintos
      declare
        v_final_count int;
        v_final_leads int;
      begin
        select count(*), count(distinct qq->>'lead_id')
          into v_final_count, v_final_leads
          from jsonb_array_elements(v_quotes) qq
         where qq->>'kind' = 'final' and qq->>'status' = 'active';
        if v_final_count > 0 then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'final_activa', 'count', v_final_count, 'distinct_leads', v_final_leads,
            'message', format(
              'Este vehículo tiene %s venta(s) registrada(s) (cotización final) para %s cliente(s) distinto(s). Durante 30 días sale de Finanzas y de la ficha del cliente; después se borra definitivamente.',
              v_final_count, v_final_leads)));
        end if;
      end;

      if v_origin = 'usa' then
        if exists (select 1 from public.sales where vehicle_id = v_id and deleted_at is null) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'venta_registrada', 'message', 'Este vehículo tiene una venta registrada (tabla de ventas). La cobranza pendiente puede subir mientras esté en la papelera.'));
        end if;

        declare v_pay_count int;
        begin
          select count(*) into v_pay_count from public.vehicle_payments where vehicle_id = v_id and deleted_at is null;
          if v_pay_count > 0 then
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'pagos_vivos', 'count', v_pay_count,
              'message', format('Este vehículo tiene %s pago(s) registrado(s). Salen de /finanzas durante 30 días.', v_pay_count)));
          end if;
        end;

        if exists (select 1 from public.vehicle_reservations where vehicle_id = v_id and status = 'confirmed') then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'reserva_confirmada', 'message', 'Este vehículo tiene una reserva confirmada.'));
        end if;

        if exists (select 1 from public.shipment_vehicles where vehicle_id = v_id and removed_at is null) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'embarque_activo', 'message', 'Este vehículo está en un embarque activo.'));
        end if;

        if exists (select 1 from public.customs_declaration_vehicles where vehicle_id = v_id and removed_at is null) then
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'code', 'dui_activa', 'message', 'Este vehículo está amparado por una DUI activa.'));
        end if;

        -- vínculos que se cortarían
        if exists (select 1 from public.vehicle_leads where vehicle_id = v_id and is_active) then
          v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'vehicle_leads'));
        end if;
      elsif v_origin = 'oficina' then
        if exists (select 1 from public.office_vehicles where id = v_id and reserved_for_lead_id is not null) then
          v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'reserved_for_lead_id'));
        end if;
      end if;

      if exists (select 1 from public.opportunities where vehicle_id = v_id and deleted_at is null) then
        v_links := v_links || jsonb_build_array(jsonb_build_object('kind', 'opportunities'));
      end if;
    end if;

    v_allowed := jsonb_array_length(v_blockers) = 0;

    v_root_obj := jsonb_build_object(
      'origin', v_origin, 'id', v_id, 'exists', coalesce(v_exists, false),
      'allowed', v_allowed, 'blockers', v_blockers, 'warnings', v_warnings,
      'quotes', v_quotes, 'links', v_links);

    v_out := v_out || jsonb_build_array(v_root_obj);
  end loop;

  return jsonb_build_object('roots', v_out, 'fingerprint', md5(v_out::text));
end;
$$;

ALTER FUNCTION "public"."_trash_preview"("jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."_trash_preview"("jsonb") IS 'El cálculo real de docs/papelera-vehiculos.md §7: bloqueos, advertencias, cotizaciones que viajarían y vínculos que se cortarían, por raíz — más una huella (md5) para el control optimista de trash_vehicles (§3). Recalculado siempre adentro del escritor: la UI nunca es la fuente de verdad. Interna: sin GRANT a authenticated (el envoltorio público es trash_preview).';

REVOKE ALL ON FUNCTION "public"."_trash_preview"("jsonb") FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 3. trash_preview — envoltorio público, solo lectura
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trash_preview(p_roots jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  return public._trash_preview(p_roots);
end;
$$;

ALTER FUNCTION "public"."trash_preview"("jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_preview"("jsonb") IS 'Vista previa pública de mandar `p_roots` (jsonb `[{"origin":"usa"|"china"|"oficina","id":"…"}]`) a la papelera: `{ roots: [{origin,id,exists,allowed,blockers,warnings,quotes,links}], fingerprint }` (docs/papelera-vehiculos.md §7). Solo lectura; no marca nada. trash_vehicles recalcula esto mismo adentro antes de escribir.';

REVOKE ALL ON FUNCTION "public"."trash_preview"("jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_preview"("jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_preview"("jsonb") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. trash_vehicles — el escritor
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trash_vehicles(
  p_roots jsonb,
  p_kind text DEFAULT 'single',
  p_note text DEFAULT NULL,
  p_confirm_warnings boolean DEFAULT false,
  p_expected_fingerprint text DEFAULT NULL
) RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_role public.user_role;
  v_preview jsonb;
  v_root jsonb;
  v_final_roots jsonb := '[]'::jsonb;
  v_batch_id uuid;
  v_purge_after timestamptz := now() + interval '30 days';
  v_now timestamptz := now();
  v_links jsonb := '[]'::jsonb;
  v_root_count int;
  v_usa_ids uuid[] := '{}';
  v_china_ids uuid[] := '{}';
  v_oficina_ids uuid[] := '{}';
  v_travel_ids uuid[];
  v_summary_roots jsonb := '[]'::jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();

  if p_kind not in ('single', 'bulk') then
    raise exception 'kind inválido: %', p_kind;
  end if;

  v_root_count := coalesce(jsonb_array_length(p_roots), 0);
  if v_root_count = 0 then
    raise exception 'Nada para mandar a la papelera';
  end if;
  if p_kind = 'single' and v_root_count <> 1 then
    raise exception 'kind=single admite exactamente una raíz';
  end if;
  if v_root_count > 200 then
    raise exception 'Máximo 200 vehículos por lote';
  end if;

  if v_role = 'advisor' then
    if p_kind <> 'single' then
      raise exception 'Un asesor no puede hacer borrado por lotes';
    end if;
  elsif v_role not in ('admin', 'owner') then
    raise exception 'Sin permiso para mandar vehículos a la papelera';
  end if;

  -- Recalcula SIEMPRE la vista previa real: la UI no es la fuente de verdad
  -- de los permisos (docs/papelera-vehiculos.md §3, §7).
  v_preview := public._trash_preview(p_roots);

  if p_expected_fingerprint is not null and p_expected_fingerprint <> (v_preview->>'fingerprint') then
    raise exception 'Cambió algo desde que abriste la confirmación. Volvé a revisar antes de mandar a la papelera.';
  end if;

  for v_root in select * from jsonb_array_elements(v_preview->'roots')
  loop
    declare
      v_origin text := v_root->>'origin';
      v_id uuid := (v_root->>'id')::uuid;
      v_allowed boolean := (v_root->>'allowed')::boolean;
      v_blockers jsonb := v_root->'blockers';
      v_warnings jsonb := v_root->'warnings';
      v_has_warnings boolean := jsonb_array_length(v_warnings) > 0;
      v_owner uuid;
      v_has_foreign_quote boolean;
    begin
      if not v_allowed then
        if p_kind = 'bulk' then
          continue; -- un bloqueo excluye del lote, sin frenar el resto (§9)
        end if;
        raise exception '%', (v_blockers->0->>'message');
      end if;

      if v_role = 'advisor' then
        if v_origin <> 'usa' then
          raise exception 'Un asesor solo puede mandar a la papelera vehículos de USA';
        end if;
        select created_by into v_owner from public.vehicles where id = v_id;
        if v_owner is distinct from auth.uid() then
          raise exception 'Solo podés mandar a la papelera vehículos que cargaste vos';
        end if;
        select exists(
          select 1 from public.quotes q
           where q.vehicle_id = v_id and q.deleted_at is null and q.created_by <> auth.uid()
        ) into v_has_foreign_quote;
        if v_has_warnings or v_has_foreign_quote then
          raise exception 'Este vehículo tiene pagos, una cotización final, una reserva confirmada, un cliente vinculado, actividad logística o cotizaciones de otro asesor: solo admin/owner puede mandarlo a la papelera.';
        end if;
      elsif v_has_warnings then
        if p_kind = 'bulk' then
          continue; -- las advertencias siempre excluyen del lote (§7, §9)
        end if;
        if not p_confirm_warnings then
          raise exception 'Este vehículo tiene actividad real que se va a esconder por 30 días (%). Confirmá para mandarlo a la papelera igual.',
            (select string_agg(w->>'message', ' ') from jsonb_array_elements(v_warnings) w);
        end if;
      end if;

      v_final_roots := v_final_roots || jsonb_build_array(v_root);
    end;
  end loop;

  if jsonb_array_length(v_final_roots) = 0 then
    raise exception 'Ningún vehículo cumplía las condiciones para ir a la papelera';
  end if;

  insert into public.trash_batches (kind, note, created_by, purge_after)
  values (p_kind, p_note, auth.uid(), v_purge_after)
  returning id into v_batch_id;

  for v_root in select * from jsonb_array_elements(v_final_roots)
  loop
    declare
      v_origin text := v_root->>'origin';
      v_id uuid := (v_root->>'id')::uuid;
      v_locked_id uuid;
      v_old public.vehicles;
      v_old_c public.catalog_vehicles;
      v_old_o public.office_vehicles;
      v_lead_id uuid;
      v_opp_id uuid;
    begin
      if v_origin = 'usa' then
        select id into v_locked_id from public.vehicles where id = v_id and deleted_at is null for update;
        if v_locked_id is null then
          raise exception 'Ese vehículo de USA ya está en la papelera (lo mandó otra persona recién). Volvé a intentar.';
        end if;
        select * into v_old from public.vehicles where id = v_id;

        -- corta el vínculo con el lead, igual que unlink_vehicle_from_lead,
        -- y lo anota para intentar rehacerlo al restaurar (§2.4, §8.3)
        select lead_id into v_lead_id from public.vehicle_leads where vehicle_id = v_id and is_active = true;
        if v_lead_id is not null then
          update public.vehicle_leads
             set is_active = false, unlinked_at = v_now, unlinked_by = auth.uid()
           where vehicle_id = v_id and is_active = true;
          insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
          values ('vehicle_lead_unlinked', auth.uid(), 'vehicles', v_id,
                  jsonb_build_object('lead_id', v_lead_id, 'via', 'papelera', 'batch_id', v_batch_id));
          v_links := v_links || jsonb_build_array(jsonb_build_object(
            'kind', 'vehicle_leads', 'origin', 'usa', 'root_id', v_id, 'lead_id', v_lead_id));
        end if;

        update public.vehicles
           set deleted_at = v_now, deleted_by = auth.uid(), trash_batch_id = v_batch_id,
               current_lead_id = null, updated_by = auth.uid()
         where id = v_id;

        insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
        values ('vehicle_deleted', auth.uid(), 'vehicles', v_id,
                jsonb_build_object('batch_id', v_batch_id, 'lot', v_old.lot, 'vin', v_old.vin, 'name', v_old.name));

        v_summary_roots := v_summary_roots || jsonb_build_array(jsonb_build_object(
          'origin', 'usa', 'id', v_id, 'label', v_old.name,
          'identity', coalesce(v_old.platform::text, '') || ' · ' || v_old.lot,
          'quotes_count', jsonb_array_length(v_root->'quotes')));

        v_usa_ids := v_usa_ids || v_id;
      elsif v_origin = 'china' then
        select id into v_locked_id from public.catalog_vehicles where id = v_id and deleted_at is null for update;
        if v_locked_id is null then
          raise exception 'Ese vehículo de China ya está en la papelera (lo mandó otra persona recién). Volvé a intentar.';
        end if;
        select * into v_old_c from public.catalog_vehicles where id = v_id;

        update public.catalog_vehicles
           set deleted_at = v_now, deleted_by = auth.uid(), trash_batch_id = v_batch_id, updated_by = auth.uid()
         where id = v_id;

        insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
        values ('vehicle_deleted', auth.uid(), 'catalog_vehicles', v_id,
                jsonb_build_object('batch_id', v_batch_id, 'description', v_old_c.description, 'brand', v_old_c.brand));

        v_summary_roots := v_summary_roots || jsonb_build_array(jsonb_build_object(
          'origin', 'china', 'id', v_id, 'label', v_old_c.description,
          'identity', coalesce(v_old_c.brand, ''), 'quotes_count', jsonb_array_length(v_root->'quotes')));

        v_china_ids := v_china_ids || v_id;
      elsif v_origin = 'oficina' then
        select id into v_locked_id from public.office_vehicles where id = v_id and deleted_at is null for update;
        if v_locked_id is null then
          raise exception 'Esa unidad de Oficina ya está en la papelera (la mandó otra persona recién). Volvé a intentar.';
        end if;
        select * into v_old_o from public.office_vehicles where id = v_id;

        if v_old_o.reserved_for_lead_id is not null then
          v_links := v_links || jsonb_build_array(jsonb_build_object(
            'kind', 'reserved_for_lead_id', 'origin', 'oficina', 'root_id', v_id, 'lead_id', v_old_o.reserved_for_lead_id));
        end if;

        update public.office_vehicles
           set deleted_at = v_now, deleted_by = auth.uid(), trash_batch_id = v_batch_id,
               reserved_for_lead_id = null, updated_by = auth.uid()
         where id = v_id;

        insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
        values ('vehicle_deleted', auth.uid(), 'office_vehicles', v_id,
                jsonb_build_object('batch_id', v_batch_id, 'title', v_old_o.title, 'plate', v_old_o.plate, 'vin', v_old_o.vin));

        v_summary_roots := v_summary_roots || jsonb_build_array(jsonb_build_object(
          'origin', 'oficina', 'id', v_id, 'label', v_old_o.title,
          'identity', coalesce(v_old_o.plate, v_old_o.vin, ''), 'quotes_count', jsonb_array_length(v_root->'quotes')));

        v_oficina_ids := v_oficina_ids || v_id;
      end if;

      -- opportunities.vehicle_id: NO ACTION, se corta igual (§2.4). Una por
      -- cada oportunidad (puede haber más de una apuntando al mismo
      -- vehículo), para poder rehacer cada una por su propio id al restaurar.
      for v_opp_id in select id from public.opportunities where vehicle_id = v_id and deleted_at is null
      loop
        v_links := v_links || jsonb_build_array(jsonb_build_object(
          'kind', 'opportunities', 'origin', v_origin, 'root_id', v_id, 'opportunity_id', v_opp_id));
      end loop;
      update public.opportunities set vehicle_id = null where vehicle_id = v_id and deleted_at is null;
    end;
  end loop;

  -- cotizaciones que viajan (regla de la ancla, §2.1) — recalculada contra las
  -- raíces efectivamente marcadas, ya que en 'bulk' pueden ser menos que las pedidas
  select coalesce(array_agg(quote_id), '{}') into v_travel_ids
    from public._trash_traveling_quote_ids(v_final_roots);

  update public.quotes
     set deleted_at = v_now, deleted_by = auth.uid(), trash_batch_id = v_batch_id
   where id = any(v_travel_ids);

  -- summary: identidad legible de cada raíz (§3) — lo único de lo que
  -- depende /vehiculos/papelera para mostrar contenido, porque la RLS
  -- esconde las filas trashed hasta al admin que las mandó (§0.1): no hay
  -- forma de "volver a consultar" el vehículo para pintarlo en la lista.
  update public.trash_batches
     set links = v_links,
         summary = jsonb_build_object('roots', v_summary_roots)
   where id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id, 'kind', p_kind, 'purge_after', v_purge_after,
    'roots', v_final_roots, 'quote_ids', to_jsonb(v_travel_ids));
end;
$$;

ALTER FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") IS 'Manda `p_roots` a la papelera en un lote (docs/papelera-vehiculos.md §11 etapa 5). Recalcula `_trash_preview` adentro; en kind=''single'' un bloqueo o una advertencia sin confirmar frena todo con un mensaje; en kind=''bulk'' (etapa 8) las raíces bloqueadas o con advertencia se EXCLUYEN del lote en silencio (§9), nunca lo frenan. Permisos §10: admin/owner cualquier origen; asesor solo un USA propio, sin advertencias ni cotizaciones ajenas. No toca storage.';

REVOKE ALL ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. delete_vehicle — pasa a ser un lote de una raíz (§11 etapa 5)
-- -----------------------------------------------------------------------------
-- MISMA firma que antes (un solo `p_vehicle_id uuid`): un parámetro nuevo,
-- aunque tenga DEFAULT, crea una función SOBRECARGADA aparte en Postgres — no
-- "reemplaza" la de un argumento, la deja viva al lado (comprobado local: dos
-- filas para delete_vehicle en pg_proc). CREATE OR REPLACE sólo reemplaza
-- cuando la firma es idéntica. Con un único argumento, y sin forma de pasar
-- `p_confirm_warnings`, este wrapper nunca puede pasar una advertencia sin
-- confirmar (§7 las exige admin/owner explícito): el único llamador de hoy
-- (`vehiculos/actions/actions.ts`) sigue andando igual que antes, y el flujo
-- con vista previa + confirmación explícita para casos con advertencias es
-- `trash_preview`/`trash_vehicles` directo, que es a lo que la UI de la
-- etapa 5 migra el botón «Eliminar» de los tres orígenes.

-- DROP primero: el retorno cambia de void a jsonb, y CREATE OR REPLACE no
-- puede cambiar el tipo de retorno de una función existente (42P13).
DROP FUNCTION IF EXISTS public.delete_vehicle(uuid);

CREATE FUNCTION public.delete_vehicle(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  return public.trash_vehicles(
    jsonb_build_array(jsonb_build_object('origin', 'usa', 'id', p_vehicle_id)),
    'single', null, false, null);
end;
$$;

ALTER FUNCTION "public"."delete_vehicle"("uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."delete_vehicle"("uuid") IS 'Etapa 5: deja de ser un borrado suave directo y pasa a ser un lote de una raíz sobre trash_vehicles (docs/papelera-vehiculos.md §11). Ya no rechaza un vehículo con cliente vinculado: lo corta y lo anota, como cualquier otro vínculo (§2.4) — antes de esta migración `delete_vehicle` exigía desvincular primero. Sin advertencias confirmables (misma firma que antes): si el vehículo tiene actividad real, falla igual que trash_vehicles sin confirmar — el flujo con confirmación explícita es trash_preview/trash_vehicles directo.';

REVOKE ALL ON FUNCTION "public"."delete_vehicle"("uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_vehicle"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. trash_restore_preview — conflictos al restaurar (§8)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trash_restore_preview(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_batch public.trash_batches;
  v_role public.user_role;
  v_roots jsonb := '[]'::jsonb;
  v_links_out jsonb := '[]'::jsonb;
  v_quotes_elsewhere jsonb;
  v_link jsonb;
  r record;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();

  select * into v_batch from public.trash_batches where id = p_batch_id;
  if not found then
    raise exception 'Lote no encontrado';
  end if;
  if v_role not in ('admin', 'owner') and v_batch.created_by is distinct from auth.uid() then
    raise exception 'No podés ver este lote';
  end if;

  for r in select v.id, 'usa'::text as origin, v.platform, v.lot, v.vin, v.name as label
             from public.vehicles v where v.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label,
      'conflict', case when exists (
          select 1 from public.vehicles v2
           where v2.id <> r.id and v2.deleted_at is null and v2.platform = r.platform and v2.lot = r.lot
        ) then jsonb_build_object('blocking', true, 'reason', 'Ya hay otro vehículo vivo con esa plataforma y lote. Este no se puede restaurar; el resto del lote sí.')
        else null end,
      'advisory', case when exists (
          select 1 from public.vehicles v2 where v2.id <> r.id and v2.deleted_at is null and v2.vin is not null and v2.vin = r.vin
        ) then 'Hay otro vehículo vivo con el mismo VIN.' else null end));
  end loop;

  for r in select c.id, 'china'::text as origin, c.description as label
             from public.catalog_vehicles c where c.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label, 'conflict', null,
      'advisory', case when exists (
          select 1 from public.catalog_vehicles c2 where c2.id <> r.id and c2.deleted_at is null and c2.description = r.label
        ) then 'Hay otro modelo vivo con la misma descripción.' else null end));
  end loop;

  for r in select o.id, 'oficina'::text as origin, o.title as label, o.plate, o.vin
             from public.office_vehicles o where o.trash_batch_id = p_batch_id
  loop
    v_roots := v_roots || jsonb_build_array(jsonb_build_object(
      'origin', r.origin, 'id', r.id, 'label', r.label,
      'conflict', case when exists (
          select 1 from public.office_vehicles o2
           where o2.id <> r.id and o2.deleted_at is null
             and ((r.plate is not null and o2.plate = r.plate) or (r.vin is not null and o2.vin = r.vin))
        ) then jsonb_build_object('blocking', true, 'reason', 'Ya hay otra unidad viva con esa placa o VIN. Esta no se puede restaurar; el resto del lote sí.')
        else null end,
      'advisory', null));
  end loop;

  for v_link in select * from jsonb_array_elements(coalesce(v_batch.links, '[]'::jsonb))
  loop
    declare
      v_kind text := v_link->>'kind';
      v_origin text := v_link->>'origin';
      v_root_id uuid := nullif(v_link->>'root_id', '')::uuid;
      v_lead_id uuid := nullif(v_link->>'lead_id', '')::uuid;
      v_opp_id uuid := nullif(v_link->>'opportunity_id', '')::uuid;
      v_will boolean := false;
      v_reason text := null;
    begin
      if v_kind = 'vehicle_leads' then
        if v_lead_id is null or exists (select 1 from public.leads where id = v_lead_id and deleted_at is not null) then
          v_reason := 'El cliente fue borrado; no se puede rehacer el vínculo.';
        elsif exists (select 1 from public.vehicle_leads where vehicle_id = v_root_id and is_active) then
          v_reason := 'El vehículo ya tiene otro cliente vinculado.';
        else
          v_will := true;
        end if;
      elsif v_kind = 'reserved_for_lead_id' then
        if v_lead_id is null or exists (select 1 from public.leads where id = v_lead_id and deleted_at is not null) then
          v_reason := 'El cliente fue borrado; no se puede rehacer la reserva.';
        elsif exists (select 1 from public.office_vehicles where id = v_root_id and (status in ('sold','reserved'))) then
          v_reason := 'La unidad ya se vendió o se reservó a otro.';
        else
          v_will := true;
        end if;
      elsif v_kind = 'opportunities' then
        if not exists (select 1 from public.opportunities where id = v_opp_id and deleted_at is null) then
          v_reason := 'La oportunidad se borró.';
        elsif exists (select 1 from public.opportunities where id = v_opp_id and vehicle_id is not null) then
          v_reason := 'Le asignaron otro vehículo mientras tanto.';
        else
          v_will := true;
        end if;
      end if;

      v_links_out := v_links_out || jsonb_build_array(jsonb_build_object(
        'kind', v_kind, 'origin', v_origin, 'root_id', v_root_id, 'lead_id', v_lead_id,
        'opportunity_id', v_opp_id, 'will_relink', v_will, 'reason', v_reason));
    end;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('quote_id', q.id, 'other_batch_id', q.trash_batch_id)), '[]'::jsonb)
    into v_quotes_elsewhere
    from public.quotes q
   where q.trash_batch_id is not null and q.trash_batch_id <> p_batch_id
     and ((q.vehicle_id in (select id from public.vehicles where trash_batch_id = p_batch_id))
          or (q.catalog_vehicle_id in (select id from public.catalog_vehicles where trash_batch_id = p_batch_id))
          or (q.office_vehicle_id in (select id from public.office_vehicles where trash_batch_id = p_batch_id)));

  return jsonb_build_object(
    'batch', jsonb_build_object(
      'id', v_batch.id, 'kind', v_batch.kind, 'status', v_batch.status,
      'created_at', v_batch.created_at, 'purge_after', v_batch.purge_after,
      'note', v_batch.note),
    'roots', v_roots, 'links', v_links_out, 'quotes_elsewhere', v_quotes_elsewhere);
end;
$$;

ALTER FUNCTION "public"."trash_restore_preview"("uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_restore_preview"("uuid") IS 'Vista previa de restaurar un lote (docs/papelera-vehiculos.md §8): conflictos de identidad (placa/VIN/lote reusado, bloqueantes por raíz — el resto del lote no se frena), advisories no bloqueantes, qué vínculos con el lead se van a poder rehacer y por qué no si no, y qué cotizaciones del vehículo quedaron en OTRO lote (§8.4).';

REVOKE ALL ON FUNCTION "public"."trash_restore_preview"("uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_restore_preview"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_restore_preview"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. trash_restore — el restaurador real, exacto y dos-veces-inofensivo (§3)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trash_restore(
  p_batch_id uuid,
  p_roots jsonb DEFAULT NULL
) RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_batch public.trash_batches;
  v_role public.user_role;
  v_preview jsonb;
  v_root jsonb;
  v_want_ids uuid[];
  v_restored_usa uuid[] := '{}';
  v_restored_china uuid[] := '{}';
  v_restored_oficina uuid[] := '{}';
  v_skipped jsonb := '[]'::jsonb;
  v_now timestamptz := now();
  v_link jsonb;
  v_remaining int;
  v_actor uuid := auth.uid();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  v_role := public.get_my_role();

  select * into v_batch from public.trash_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Lote no encontrado';
  end if;
  if v_role not in ('admin', 'owner') and v_batch.created_by is distinct from auth.uid() then
    raise exception 'No podés restaurar este lote';
  end if;

  if v_batch.status = 'purged' then
    raise exception 'Este lote se purgó el %; no queda nada para restaurar', to_char(v_batch.purged_at, 'DD/MM/YYYY');
  end if;
  if v_batch.status = 'restored' then
    return jsonb_build_object('restored', 0, 'alreadyRestored', true);
  end if;

  if p_roots is not null then
    select array_agg((elem->>'id')::uuid) into v_want_ids from jsonb_array_elements(p_roots) elem;
  end if;

  v_preview := public.trash_restore_preview(p_batch_id);

  for v_root in select * from jsonb_array_elements(v_preview->'roots')
  loop
    declare
      v_origin text := v_root->>'origin';
      v_id uuid := (v_root->>'id')::uuid;
      v_blocking boolean := coalesce(((v_root->'conflict')->>'blocking')::boolean, false);
    begin
      if v_want_ids is not null and not (v_id = any(v_want_ids)) then
        continue; -- restauración parcial: no pedido, sigue en la papelera
      end if;

      if v_blocking then
        v_skipped := v_skipped || jsonb_build_array(jsonb_build_object(
          'origin', v_origin, 'id', v_id, 'reason', (v_root->'conflict')->>'reason'));
        continue;
      end if;

      if v_origin = 'usa' then
        update public.vehicles
           set deleted_at = null, deleted_by = null, trash_batch_id = null,
               updated_at = v_now, updated_by = v_actor
         where id = v_id and trash_batch_id = p_batch_id;
        v_restored_usa := v_restored_usa || v_id;
        insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
        values ('vehicle_restored', v_actor, 'vehicles', v_id, jsonb_build_object('batch_id', p_batch_id));
      elsif v_origin = 'china' then
        update public.catalog_vehicles
           set deleted_at = null, deleted_by = null, trash_batch_id = null,
               updated_at = v_now, updated_by = v_actor
         where id = v_id and trash_batch_id = p_batch_id;
        v_restored_china := v_restored_china || v_id;
        insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
        values ('vehicle_restored', v_actor, 'catalog_vehicles', v_id, jsonb_build_object('batch_id', p_batch_id));
      elsif v_origin = 'oficina' then
        update public.office_vehicles
           set deleted_at = null, deleted_by = null, trash_batch_id = null,
               updated_at = v_now, updated_by = v_actor
         where id = v_id and trash_batch_id = p_batch_id;
        v_restored_oficina := v_restored_oficina || v_id;
        insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
        values ('vehicle_restored', v_actor, 'office_vehicles', v_id, jsonb_build_object('batch_id', p_batch_id));
      end if;
    end;
  end loop;

  -- cotizaciones: se restauran las que tienen al menos un ancla propia entre
  -- lo efectivamente restaurado ahora (§3: "ni menos" — todo lo que el lote
  -- marcó y nada más; una restauración parcial no trae lo anclado solo a lo
  -- que sigue en la papelera)
  update public.quotes q
     set deleted_at = null, deleted_by = null, trash_batch_id = null
   where q.trash_batch_id = p_batch_id
     and ((q.import_source = 'usa' and q.vehicle_id = any(v_restored_usa))
          or (q.import_source = 'office' and q.office_vehicle_id = any(v_restored_oficina))
          or (q.import_source = 'china' and (q.catalog_vehicle_id = any(v_restored_china)
                                              or q.office_vehicle_id = any(v_restored_oficina))));

  -- vínculos: rehacer los que trash_restore_preview marcó como will_relink,
  -- y sólo para raíces efectivamente restauradas ahora
  for v_link in select * from jsonb_array_elements(v_preview->'links') l
                 where (l->>'will_relink')::boolean
  loop
    declare
      v_kind text := v_link->>'kind';
      v_root_id uuid := (v_link->>'root_id')::uuid;
      v_lead_id uuid := (v_link->>'lead_id')::uuid;
      v_opp_id uuid := nullif(v_link->>'opportunity_id', '')::uuid;
    begin
      if not (v_root_id = any(v_restored_usa) or v_root_id = any(v_restored_oficina)) then
        continue;
      end if;
      if v_kind = 'vehicle_leads' then
        insert into public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, notes)
        values (v_root_id, v_lead_id, true, v_actor, 'Rehecho al restaurar de la papelera')
        on conflict (vehicle_id, lead_id) do update
          set is_active = true, linked_by = v_actor, linked_at = v_now, unlinked_at = null, unlinked_by = null;
        update public.vehicles set current_lead_id = v_lead_id where id = v_root_id;
      elsif v_kind = 'reserved_for_lead_id' then
        update public.office_vehicles set reserved_for_lead_id = v_lead_id where id = v_root_id;
      elsif v_kind = 'opportunities' then
        -- §8.3: se rehace sólo si el lugar (vehicle_id de ESA oportunidad)
        -- sigue libre — si alguien le asignó otro vehículo mientras tanto,
        -- trash_restore_preview ya lo marcó will_relink=false y no llega acá.
        update public.opportunities
           set vehicle_id = v_root_id
         where id = v_opp_id and vehicle_id is null and deleted_at is null;
      end if;
    end;
  end loop;

  select count(*) into v_remaining
    from (
      select id from public.vehicles where trash_batch_id = p_batch_id
      union all select id from public.catalog_vehicles where trash_batch_id = p_batch_id
      union all select id from public.office_vehicles where trash_batch_id = p_batch_id
    ) rest;

  if v_remaining = 0 then
    update public.trash_batches
       set status = 'restored', restored_at = v_now, restored_by = v_actor
     where id = p_batch_id;
  end if;

  return jsonb_build_object(
    'restored', coalesce(array_length(v_restored_usa, 1), 0) +
                coalesce(array_length(v_restored_china, 1), 0) +
                coalesce(array_length(v_restored_oficina, 1), 0),
    'restored_usa', to_jsonb(v_restored_usa), 'restored_china', to_jsonb(v_restored_china),
    'restored_oficina', to_jsonb(v_restored_oficina), 'skipped', v_skipped,
    'fully_restored', v_remaining = 0);
end;
$$;

ALTER FUNCTION "public"."trash_restore"("uuid", "jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_restore"("uuid", "jsonb") IS 'Restaura un lote entero (p_roots NULL) o algunas raíces (§3). `status=restored` → no-op {restored:0,alreadyRestored:true} (doble clic inofensivo); `status=purged` → error legible; `for update` serializa dos restauraciones concurrentes. Una raíz con conflicto de identidad (§8.1) se salta y queda en el lote; el resto se restaura igual. No toca storage.';

REVOKE ALL ON FUNCTION "public"."trash_restore"("uuid", "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."trash_restore"("uuid", "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."trash_restore"("uuid", "jsonb") TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. quotes_reject_trashed_anchor — el lado de los escritores del hallazgo de
--    la etapa 3a: un link viejo ?catalog_vehicle_id=/?office_vehicle_id= no
--    podía publicar nada (RLS), pero SÍ podía crear una cotización nueva
--    anclada a un vehículo de la papelera (INSERT no lo comprueba).
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.quotes_reject_trashed_anchor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  -- Transparente sin usuario, a propósito (mismo criterio que
  -- assert_not_blocked, 20260803170000): el seed y una futura migración de
  -- adopción del legado (etapa 6) insertan/tocan cotizaciones de vehículos
  -- que YA estaban en la papelera antes de que este mecanismo existiera —
  -- eso es historia real, no un usuario anclando una cotización nueva a
  -- través de un link viejo. auth.uid() IS NULL es exactamente esa señal.
  if auth.uid() is null then
    return new;
  end if;

  if new.vehicle_id is not null
     and exists (select 1 from public.vehicles where id = new.vehicle_id and deleted_at is not null) then
    raise exception 'Ese vehículo está en la papelera; no se puede cotizar.';
  end if;
  if new.catalog_vehicle_id is not null
     and exists (select 1 from public.catalog_vehicles where id = new.catalog_vehicle_id and deleted_at is not null) then
    raise exception 'Ese modelo está en la papelera; no se puede cotizar.';
  end if;
  if new.office_vehicle_id is not null
     and exists (select 1 from public.office_vehicles where id = new.office_vehicle_id and deleted_at is not null) then
    raise exception 'Esa unidad está en la papelera; no se puede cotizar.';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."quotes_reject_trashed_anchor"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."quotes_reject_trashed_anchor"() IS 'Rechaza crear o re-anclar una cotización a un vehículo/modelo/unidad que está en la papelera (docs/papelera-vehiculos.md §11 etapa 5, hallazgo de la 3a: un link viejo ?catalog_vehicle_id=/?office_vehicle_id= seguía pudiendo crear una cotización nueva). SECURITY DEFINER: sin eso la RESTRICTIVE de SELECT de la raíz le escondería la fila y nunca podría rechazarla. auth.uid() IS NULL (seed, migraciones, la futura adopción del legado) pasa sin chequeo: es historia, no una acción nueva.';

CREATE OR REPLACE TRIGGER "trg_quotes_reject_trashed_anchor"
  BEFORE INSERT OR UPDATE OF vehicle_id, catalog_vehicle_id, office_vehicle_id ON "public"."quotes"
  FOR EACH ROW EXECUTE FUNCTION public.quotes_reject_trashed_anchor();

REVOKE ALL ON FUNCTION "public"."quotes_reject_trashed_anchor"() FROM PUBLIC;

-- =============================================================================
-- Guardarraíl de cabecera: nada de esto adopta el legado (etapa 6) ni purga
-- (etapa 7). Verificado localmente tras `pnpm supabase db reset`, antes de
-- commitear: cero filas nuevas con trash_batch_id fuera de los 4 lotes
-- `legacy` que ya traía el seed (docs §0.1), y trash_batches.status nunca
-- llega a 'purged' porque ninguna función de esta migración lo escribe.
-- =============================================================================
