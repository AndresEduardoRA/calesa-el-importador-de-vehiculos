-- =============================================================================
-- 20261002380000 — Repuestos B11: el aviso «repuestos en curso» en la papelera
-- -----------------------------------------------------------------------------
-- B11 de docs/repuestos-y-flujos.md (§7, §12; decisión #8 de §14, respondida por el
-- dueño el 2026-10-03) y docs/papelera-vehiculos.md §7. Sin tablas, sin claves, sin
-- datos: reemplaza el cuerpo de DOS funciones que están en producción,
-- `_trash_preview` y `trash_vehicles`, desde su cuerpo vigente (20260918140000,
-- comprobado byte a byte contra el catálogo de la base local antes de escribir esto),
-- cambiando sólo lo necesario. CREATE OR REPLACE conserva las ACL y repite el REVOKE
-- (CLAUDE.md, «anon siempre cerrado»).
--
-- «EN CURSO». El vehículo tiene un proyecto (`part_projects.vehicle_id`) con al menos
-- un ítem en una fase NO final (`part_states.is_final`) y fuera de stock
-- (`part_items.surplus_at IS NULL`). Derivado en cada llamada, sin bandera guardada:
-- con todos los ítems en fases finales o en stock no hay aviso ni bloqueo. No mira
-- `part_projects.closed_at`: la definición del dueño no lo pide, y un proyecto cerrado
-- puede conservar ítems en una fase no final (cerrar archiva, no exige terminar).
-- Sólo un vehículo de USA puede tener proyecto, así que sólo esa rama lo calcula.
--
-- QUÉ CAMBIA
--   1. `_trash_preview`: una advertencia nueva, `repuestos_en_curso`
--      {code, count, summary, message}. `summary` nombra hasta TRES repuestos, en el
--      orden en que se cargaron, cada uno con su fase («Parachoque (En tránsito)»), y
--      cierra con «y N más» si hay más. La descripción se corta a 60 caracteres.
--   2. `trash_vehicles`:
--        · el asesor que cae en esa advertencia recibe un mensaje que NOMBRA los
--          repuestos, en vez del genérico. Antes de esta migración ya lo rechazaba
--          (cualquier advertencia lo rechaza); sólo cambia el texto. Los demás motivos
--          conservan su mensaje exacto.
--        · en `kind = 'bulk'` el vehículo con repuestos en curso se excluye (como toda
--          advertencia) y ahora el resultado lo dice: `excluded` = [{origin, id, code,
--          label, message}]. Si el lote se queda sin ninguna raíz, el error nombra a
--          los excluidos. Las otras exclusiones (bloqueos, el resto de las
--          advertencias) siguen en silencio, como en §9.
--        · el resultado de `trash_vehicles` gana siempre la clave `excluded` (vacía
--          fuera de un lote). Es la única diferencia de forma.
--
-- POR ROL, NO POR CLAVE. Quién puede mandar a la papelera sale de `get_my_role()` en
-- toda la papelera (docs/papelera-vehiculos.md §10: sembrar claves sólo para esto
-- dejaría dos escrituras vecinas bajo dos mecanismos). Una clave nueva para esta única
-- regla rompería esa uniformidad: owner y admin confirman el aviso, el asesor no, como
-- con cualquier otra advertencia. Y el lote lo excluye para todo rol que pueda hacer
-- lotes (owner y admin; el asesor no puede hacerlos): no hay confirmación por
-- vehículo dentro de un lote, que es justamente lo que una advertencia pide.
--
-- LOS NOMBRES DE LOS REPUESTOS SALEN POR ENCIMA DE parts.project.read. Las dos
-- funciones son SECURITY DEFINER y el asesor no tiene esa clave por defecto: el
-- mensaje le muestra descripción y fase de los repuestos de un vehículo que él mismo
-- cargó, y ningún otro dato del proyecto (ni cliente, ni precio, ni costo). Es lo que
-- pidió el dueño («el mensaje nombra los repuestos») y está dicho acá para que no se
-- descubra después.
--
-- LA RED. `_trash_preview` ya está clasificada en test/sql-parity/trash-readers.ts
-- (ve-la-papelera) y esta migración no nombra ninguna tabla de la papelera nueva:
-- trash-readers, trash-policies y los tests de purga no se tocan. La sonda nueva
-- (test/sql-parity/trash-parts-probe.ts) fija lo nuevo y también lo que no cambió.
--
-- DATOS: ninguno.
-- REVERSIÓN: volver a aplicar los dos cuerpos de 20260918140000 (y su COMMENT).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."_trash_preview"("p_roots" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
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

        -- repuestos en curso (B11, docs/papelera-vehiculos.md §7): un ítem de
        -- su proyecto en una fase no final y fuera de stock. Derivado, sin
        -- bandera guardada: cuando el último ítem llega a una fase final (o a
        -- stock) el aviso desaparece solo.
        declare
          c_parts_named constant int := 3;
          v_parts_count int;
          v_parts_names text[];
          v_parts_summary text;
        begin
          select count(*), coalesce((array_agg(o.label order by o.created_at, o.id))[1:c_parts_named], '{}')
            into v_parts_count, v_parts_names
            from (
              select pi.id, pi.created_at,
                     left(btrim(pi.description), 60)
                       || case when length(btrim(pi.description)) > 60 then '…' else '' end
                       || ' (' || ps.name || ')' as label
                from public.part_projects pp
                join public.part_items pi on pi.project_id = pp.id
                join public.part_states ps on ps.id = pi.current_state_id
               where pp.vehicle_id = v_id
                 and pi.surplus_at is null
                 and not ps.is_final
            ) o;

          if v_parts_count > 0 then
            if v_parts_count > c_parts_named then
              v_parts_summary := array_to_string(v_parts_names, ', ') || ' y ' || (v_parts_count - c_parts_named) || ' más';
            elsif cardinality(v_parts_names) > 1 then
              v_parts_summary := array_to_string(v_parts_names[1:cardinality(v_parts_names) - 1], ', ')
                                 || ' y ' || v_parts_names[cardinality(v_parts_names)];
            else
              v_parts_summary := v_parts_names[1];
            end if;
            v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
              'code', 'repuestos_en_curso', 'count', v_parts_count, 'summary', v_parts_summary,
              'message', format(
                'Este vehículo tiene %s repuesto(s) en curso: %s. Su proyecto de repuestos no se esconde: mientras el vehículo esté en la papelera se ve como «Vehículo no disponible», y si se purga queda como vehículo externo.',
                v_parts_count, v_parts_summary)));
          end if;
        end;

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

ALTER FUNCTION "public"."_trash_preview"("p_roots" "jsonb") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."_trash_preview"("p_roots" "jsonb") IS 'El cálculo real de docs/papelera-vehiculos.md §7: bloqueos, advertencias, cotizaciones que viajarían y vínculos que se cortarían, por raíz — más una huella (md5) para el control optimista de trash_vehicles (§3). Recalculado siempre adentro del escritor: la UI nunca es la fuente de verdad. Advertencia `repuestos_en_curso` (B11): el vehículo de USA tiene un proyecto con un ítem en una fase no final y fuera de stock; nombra hasta tres repuestos con su fase. Interna: sin GRANT a authenticated (el envoltorio público es trash_preview).';

REVOKE ALL ON FUNCTION "public"."_trash_preview"("jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_trash_preview"("jsonb") FROM "anon";

CREATE OR REPLACE FUNCTION "public"."trash_vehicles"(
  "p_roots" "jsonb",
  "p_kind" "text" DEFAULT 'single'::"text",
  "p_note" "text" DEFAULT NULL::"text",
  "p_confirm_warnings" boolean DEFAULT false,
  "p_expected_fingerprint" "text" DEFAULT NULL::"text"
) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  v_excluded jsonb := '[]'::jsonb;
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
      v_parts_warning jsonb := (select w from jsonb_array_elements(v_warnings) w
                                 where w->>'code' = 'repuestos_en_curso' limit 1);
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
          -- repuestos en curso (B11, §7): el mensaje nombra los repuestos, no
          -- sólo «tiene repuestos». El resto de los motivos sigue con su texto.
          if v_parts_warning is not null then
            raise exception 'Este vehículo tiene % repuesto(s) en curso: %. Un asesor no puede mandarlo a la papelera: pedile a un administrador o al dueño que lo haga.',
              v_parts_warning->>'count', v_parts_warning->>'summary';
          end if;
          raise exception 'Este vehículo tiene pagos, una cotización final, una reserva confirmada, un cliente vinculado, actividad logística o cotizaciones de otro asesor: solo admin/owner puede mandarlo a la papelera.';
        end if;
      elsif v_has_warnings then
        if p_kind = 'bulk' then
          -- Los repuestos en curso se informan: quién quedó afuera y por qué.
          -- Las demás advertencias siguen excluyendo en silencio (§9).
          if v_parts_warning is not null then
            v_excluded := v_excluded || jsonb_build_array(jsonb_build_object(
              'origin', v_origin, 'id', v_id, 'code', 'repuestos_en_curso',
              'label', (select v.name from public.vehicles v where v.id = v_id),
              'message', format(
                'Excluido del lote: tiene %s repuesto(s) en curso: %s. Un lote no confirma advertencias: mandalo a la papelera por separado, desde su ficha.',
                v_parts_warning->>'count', v_parts_warning->>'summary')));
          end if;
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
    if jsonb_array_length(v_excluded) > 0 then
      raise exception 'Ningún vehículo cumplía las condiciones para ir a la papelera. %',
        (select string_agg(coalesce(e->>'label', e->>'id') || ' — ' || (e->>'message'), ' '
                           order by coalesce(e->>'label', e->>'id'), e->>'id')
           from jsonb_array_elements(v_excluded) e);
    end if;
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
    'roots', v_final_roots, 'quote_ids', to_jsonb(v_travel_ids),
    'excluded', (select coalesce(jsonb_agg(e order by coalesce(e->>'label', e->>'id'), e->>'id'), '[]'::jsonb)
                   from jsonb_array_elements(v_excluded) e));
end;
$$;

ALTER FUNCTION "public"."trash_vehicles"("p_roots" "jsonb", "p_kind" "text", "p_note" "text", "p_confirm_warnings" boolean, "p_expected_fingerprint" "text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."trash_vehicles"("p_roots" "jsonb", "p_kind" "text", "p_note" "text", "p_confirm_warnings" boolean, "p_expected_fingerprint" "text") IS 'Manda `p_roots` a la papelera en un lote (docs/papelera-vehiculos.md §11 etapa 5). Recalcula `_trash_preview` adentro; en kind=''single'' un bloqueo o una advertencia sin confirmar frena todo con un mensaje; en kind=''bulk'' (etapa 8) las raíces bloqueadas o con advertencia se EXCLUYEN del lote (§9), nunca lo frenan: las de repuestos en curso (B11) se devuelven en `excluded` con su motivo, el resto en silencio. Permisos §10: admin/owner cualquier origen; asesor solo un USA propio, sin advertencias (los repuestos en curso incluidos: su mensaje los nombra) ni cotizaciones ajenas. No toca storage.';

REVOKE ALL ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trash_vehicles"("jsonb", "text", "text", boolean, "text") FROM "anon";

COMMIT;
