-- =============================================================================
-- 20260918130000 — Papelera, etapa 3b: los lectores de los hijos
-- -----------------------------------------------------------------------------
-- docs/papelera-vehiculos.md §11, etapa 3b. Un hijo está en la papelera porque
-- su padre lo está (§2.2): ningún hijo se escribe, lo esconde una política
-- RESTRICTIVE que mira al padre. Con esto, lo que la 3a cerró para las raíces
-- queda cerrado para los pagos, gastos, reservas, documentos, embarques y DUIs
-- que cuelgan de ellas.
--
-- QUÉ ENTRA
--   1. Una RESTRICTIVE `"<tabla>: vehículo fuera de la papelera"` en cada hijo
--      de USA con lector propio, y `"quote_reports: cotización fuera de la
--      papelera"` (la tab de moderación los lista sin pasar por la cotización).
--      Es la tabla de §2.2 tal cual:
--        vehicle_payments, vehicle_reservations, vehicle_follow_ups,
--        vehicle_expenses, vehicle_documents, vehicle_state_history,
--        shipment_vehicles, customs_declaration_vehicles, vehicle_interests
--        → vehicles;   quote_reports → quotes.
--      RESTRICTIVE por lo mismo que las raíces: se combina con AND con todas
--      las permisivas. `TO public`, como las raíces (la entrada de la 3a en
--      docs/DECISIONES.md). El `deleted_at IS NULL` del padre va explícito
--      aunque la RESTRICTIVE del padre ya lo imponga dentro del EXISTS: esta
--      política no depende de que aquélla no cambie. Todas las FK son NOT NULL
--      (la Red 3 lo fija), así que el EXISTS no esconde huérfanos por
--      accidente.
--      NO llevan política, a propósito (§2.2): `catalog_vehicle_images` y
--      `office_vehicle_images` (el refcount de §4 cuenta las filas de un
--      vehículo en la papelera: su SELECT sigue en USING (true) y la Red 3 lo
--      fija), `catalog_vehicle_files` y los hijos de `quotes` que siempre se
--      leen con el `quote_id` en la mano. `vehicle_leads` tampoco: es un
--      vínculo (§2.4), la RPC de papelera lo corta al entrar, y nadie lo lee
--      sin pasar por el vehículo.
--   2. El JOIN al padre en los notificadores de cron: `notify_customs_tax_due`
--      y `notify_shipment_eta_due` cuentan y exigen sólo vehículos vivos. Corren
--      como `postgres`, sin `auth.uid()`: el filtro es un JOIN, no depende de
--      quién llama.
--   3. Las tres RPC que escribían un hijo sin mirar al padre:
--      `delete_vehicle_document`, `delete_vehicle_expense` y
--      `set_payment_refund` rechazan, con mensaje, un hijo cuyo vehículo está
--      en la papelera. Sin esto, siendo DEFINER, escribían la fila escondida:
--      restaurar devolvería un gasto borrado o un pago devuelto que nadie vio.
--
-- QUÉ NO ENTRA (etapa 5 en adelante): ningún escritor de la papelera. Ni
-- `trash_preview`, ni `trash_vehicles`, ni UI; `delete_vehicle` y los gates de
-- China/Oficina no se tocan. Ninguna fila se marca.
--
-- QUÉ VE PRODUCCIÓN: nada en el grupo duro (§4a). La medición del 2026-09-18
-- (docs/DECISIONES.md) sólo cubrió seis de los diez hijos —
-- `scripts/papelera-etapa0-medicion.sql` no medía `vehicle_state_history`,
-- `vehicle_interests`, `vehicle_follow_ups` ni `quote_reports` — y el primer
-- intento de aplicar esta migración abortó en producción: 1 fila de
-- `vehicle_interests` y 1 de `vehicle_state_history`, ambas hoy visibles fuera
-- de la ficha del vehículo (el panel de intereses de un lead, y el gráfico de
-- avances en la cadena de logística). Se volvió a medir, se clasificó cada uno
-- de los cuatro contra dónde se lee (docs/DECISIONES.md tiene el detalle y el
-- porqué), y el bloque 4 quedó partido en dos: el grupo duro exige cero como
-- antes (financiero/operativo — /finanzas, el dashboard, logística no pueden
-- cambiar en silencio) y el grupo permisivo (§4b) avisa y sigue, porque lo que
-- esconde es un conteo chico en una pantalla secundaria, no una cifra de
-- cierre. Los seis del grupo duro siguen en 0 en producción.
--
-- CONTEO (base local tras `pnpm supabase db reset`, antes de commitear):
--   Las columnas de papelera — `total` / `deleted_at no nulo` /
--   `trash_batch_id no nulo`:
--     · catalog_vehicles: 12 / 0 / 0
--     · office_vehicles:  20 / 0 / 0
--     · quotes:           53 / 0 / 0
--     · vehicles:         70 / 4 / 4   (el legado del seed, en lotes `legacy`)
--   Las filas hijas que estas políticas esconden (hijos de un padre con
--   `deleted_at`), la consulta que se corre también en producción, partida en
--   los dos grupos del bloque 4:
--
--     select 'vehicle_payments' as hijo, count(*) from public.vehicle_payments c
--       join public.vehicles v on v.id = c.vehicle_id where v.deleted_at is not null
--     union all … (ídem por cada hijo del grupo duro, §4a)
--     union all select 'quote_reports', count(*) from public.quote_reports c
--       join public.quotes q on q.id = c.quote_id where q.deleted_at is not null
--     union all … (ídem por cada hijo del grupo permisivo, §4b)
--
--   Local: 0 en las diez tablas. Producción (re-medida tras el aborto, misma
--   fecha 2026-09-18): 0 en el grupo duro; 1 fila en `vehicle_interests` y 1 en
--   `vehicle_state_history` en el grupo permisivo (0 en `vehicle_follow_ups` y
--   en `quote_reports`) — el detalle de esas dos filas está en
--   docs/DECISIONES.md.
--   El bloque 4a corre la cuenta del grupo duro y aborta si no da cero; el 4b
--   corre la del grupo permisivo y sólo avisa. En un `db reset` corre antes
--   del seed (sobre tablas vacías), así que la cuenta local de arriba se tomó
--   aparte, con el seed cargado; en producción corre sobre los datos reales.
--
-- LA RED (docs/papelera-vehiculos.md §1.6), en test/sql-parity/:
--   Red 3 — manifest.ts + trash-policies.sql-parity.test.ts: cada RESTRICTIVE
--           de padre fijada por nombre y texto; las FK de las raíces
--           enumeradas del catálogo, cada una clasificada; y la sonda de hijos
--           (trash-children-probe.ts), que mide por comportamiento que un hijo
--           de un padre VIVO se ve exactamente igual para cada usuario del
--           seed, y que el de uno en la papelera deja de verse.
--   Red 2 — trash-readers.ts: las cinco funciones de este archivo pasan de
--           `pendiente (3b)` a `filtra`. La categoría queda vacía y el test
--           reclama cualquier pendiente de una etapa ya cerrada.
--
-- REVERSIÓN: `DROP POLICY` de las diez, y las cinco funciones vuelven a su
-- texto de remote_schema. Las redes quedan en rojo hasta volver a generar el
-- snapshot.
-- =============================================================================

SET search_path = '';

-- -----------------------------------------------------------------------------
-- 1. Las RESTRICTIVE de padre (§2.2, Red 3)
-- -----------------------------------------------------------------------------

CREATE POLICY "vehicle_payments: vehículo fuera de la papelera" ON "public"."vehicle_payments"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_payments"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "vehicle_reservations: vehículo fuera de la papelera" ON "public"."vehicle_reservations"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_reservations"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "vehicle_follow_ups: vehículo fuera de la papelera" ON "public"."vehicle_follow_ups"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_follow_ups"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "vehicle_expenses: vehículo fuera de la papelera" ON "public"."vehicle_expenses"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_expenses"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "vehicle_documents: vehículo fuera de la papelera" ON "public"."vehicle_documents"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_documents"."vehicle_id" AND "v"."deleted_at" IS NULL)));

-- Hoy su SELECT es USING (true): esta es la primera condición que tiene.
CREATE POLICY "vehicle_state_history: vehículo fuera de la papelera" ON "public"."vehicle_state_history"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_state_history"."vehicle_id" AND "v"."deleted_at" IS NULL)));

-- El vehículo sale del conteo del embarque y de la DUI; el embarque y la DUI
-- quedan con los demás.
CREATE POLICY "shipment_vehicles: vehículo fuera de la papelera" ON "public"."shipment_vehicles"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "shipment_vehicles"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "customs_declaration_vehicles: vehículo fuera de la papelera" ON "public"."customs_declaration_vehicles"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "customs_declaration_vehicles"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "vehicle_interests: vehículo fuera de la papelera" ON "public"."vehicle_interests"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."vehicles" "v"
                   WHERE "v"."id" = "vehicle_interests"."vehicle_id" AND "v"."deleted_at" IS NULL)));

CREATE POLICY "quote_reports: cotización fuera de la papelera" ON "public"."quote_reports"
  AS RESTRICTIVE FOR SELECT TO PUBLIC
  USING ((EXISTS (SELECT 1 FROM "public"."quotes" "q"
                   WHERE "q"."id" = "quote_reports"."quote_id" AND "q"."deleted_at" IS NULL)));

-- -----------------------------------------------------------------------------
-- 2. El JOIN al padre en los notificadores de cron (§1.2)
-- -----------------------------------------------------------------------------
-- Mismo texto que remote_schema salvo el JOIN a `vehicles` en el conteo y en
-- el EXISTS. Corren como `postgres` desde pg_cron, sin sesión: el filtro no
-- puede depender de auth.uid() ni de la RLS, y no depende — es un JOIN. Una
-- DUI o un embarque cuyos vehículos están todos en la papelera deja de
-- notificarse; uno mixto cuenta sólo los vivos.

CREATE OR REPLACE FUNCTION public.notify_customs_tax_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_warn_days int;
  v_decl      record;
  v_profile   record;
  v_days      int;
  v_title     text;
  v_body      text;
begin
  select logistics_tax_due_warn_days into v_warn_days
    from public.app_settings where id = 1;
  v_warn_days := coalesce(v_warn_days, 2);

  -- Papelera (§2.2): un vehículo en la papelera no cuenta en la DUI, y una DUI
  -- que sólo ampara vehículos de la papelera no se notifica.
  for v_decl in
    select d.id,
           d.dui_number,
           d.tax_due_date,
           (select count(*) from public.customs_declaration_vehicles cdv
              join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
             where cdv.declaration_id = d.id and cdv.removed_at is null) as vehicle_count
      from public.customs_declarations d
     where d.tax_due_date is not null
       and d.tax_due_date <= current_date + v_warn_days
       and d.tax_due_date >= current_date - 30      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.customs_declaration_vehicles cdv
           join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
          where cdv.declaration_id = d.id and cdv.removed_at is null
       )
  loop
    v_days := v_decl.tax_due_date - current_date;

    if v_days < 0 then
      v_title := 'Plazo de tributos VENCIDO';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' venció su plazo de pago de tributos hace ' || abs(v_days) ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    elsif v_days = 0 then
      v_title := 'Los tributos vencen hoy';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence hoy su plazo de pago de tributos. Ampara ' ||
                 v_decl.vehicle_count || ' vehículo(s).';
    else
      v_title := 'Tributos por vencer';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence su plazo de pago de tributos en ' || v_days ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    end if;

    -- Ventana de 24 h: sobre un plazo legal de 3 días hábiles, un recordatorio
    -- diario es exactamente la cadencia útil — más seguido es acoso, menos
    -- seguido se pierde el plazo.
    for v_profile in
      select id from public.profiles
      where role in ('admin','owner') and is_active and not is_blocked
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'customs_tax_due'
          and ref_id       = v_decl.id
          and created_at   > now() - interval '24 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id, 'customs_tax_due', v_title, v_body,
          'customs_declarations', v_decl.id
        );
      end if;
    end loop;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_shipment_eta_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_warn_days int;
  v_ship      record;
  v_profile   record;
  v_days      int;
  v_title     text;
  v_body      text;
begin
  select logistics_eta_warn_days into v_warn_days
    from public.app_settings where id = 1;
  v_warn_days := coalesce(v_warn_days, 3);

  -- Papelera (§2.2): un vehículo en la papelera no cuenta en el embarque, y un
  -- embarque que sólo consolida vehículos de la papelera no se notifica.
  for v_ship in
    select s.id,
           s.reference,
           s.eta,
           (select count(*) from public.shipment_vehicles sv
              join public.vehicles v on v.id = sv.vehicle_id and v.deleted_at is null
             where sv.shipment_id = s.id and sv.removed_at is null) as vehicle_count
      from public.shipments s
     where s.eta is not null
       and s.status in ('planned', 'in_transit')
       and s.eta <= now() + (v_warn_days || ' days')::interval
       and s.eta >= now() - interval '30 days'      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.shipment_vehicles sv
           join public.vehicles v on v.id = sv.vehicle_id and v.deleted_at is null
          where sv.shipment_id = s.id and sv.removed_at is null
       )
  loop
    v_days := (v_ship.eta::date - current_date);

    if v_days < 0 then
      v_title := 'Embarque con llegada vencida';
      v_body  := 'El embarque ' || coalesce(v_ship.reference, 'sin referencia') ||
                 ' tenía llegada estimada hace ' || abs(v_days) ||
                 ' día(s) y sigue sin marcarse como arribado. Consolida ' ||
                 v_ship.vehicle_count || ' vehículo(s).';
    else
      v_title := 'Embarque por llegar';
      v_body  := 'El embarque ' || coalesce(v_ship.reference, 'sin referencia') ||
                 ' llega en ' || v_days || ' día(s). Consolida ' ||
                 v_ship.vehicle_count || ' vehículo(s).';
    end if;

    -- Ventana de 24 h: la ETA se mueve y el estado del embarque cambia de un
    -- día para el otro; un recordatorio diario acompaña esa cadencia.
    for v_profile in
      select id from public.profiles
      where role in ('admin','owner') and is_active and not is_blocked
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'shipment_eta_due'
          and ref_id       = v_ship.id
          and created_at   > now() - interval '24 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id, 'shipment_eta_due', v_title, v_body,
          'shipments', v_ship.id
        );
      end if;
    end loop;
  end loop;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. Las RPC que escribían un hijo sin mirar al padre
-- -----------------------------------------------------------------------------
-- Son DEFINER: la RESTRICTIVE de arriba no las toca, y sin el chequeo
-- escribirían la fila escondida. Un hijo de un vehículo en la papelera viaja
-- con él y vuelve exacto al restaurar (§2.2): borrarlo o devolverlo suelto
-- haría que el restaurar devuelva algo distinto de lo que se llevó. El
-- rechazo va después del chequeo de permiso (no le cuenta nada a quien no
-- puede escribir) y antes del «no encontrado» (que sería falso: el hijo
-- existe). Mismo texto que la 3a para el mismo caso: «ya no existe o está en
-- la papelera».

CREATE OR REPLACE FUNCTION public.delete_vehicle_document(p_document_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'Sin permiso para eliminar este documento';
  end if;

  if exists (select 1 from public.vehicle_documents d
               join public.vehicles v on v.id = d.vehicle_id
              where d.id = p_document_id and v.deleted_at is not null) then
    raise exception 'El vehículo de este documento ya no existe o está en la papelera.';
  end if;

  update public.vehicle_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'Documento no encontrado';
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_vehicle_expense(p_vehicle_id uuid, p_expense_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.expense.write') then
    raise exception 'Sin permiso para eliminar este gasto';
  end if;

  if exists (select 1 from public.vehicles v
              where v.id = p_vehicle_id and v.deleted_at is not null) then
    raise exception 'El vehículo de este gasto ya no existe o está en la papelera.';
  end if;

  update public.vehicle_expenses
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_expense_id and vehicle_id = p_vehicle_id and deleted_at is null;

  if not found then
    raise exception 'Gasto no encontrado';
  end if;
end;
$function$;

-- El `deleted_at is null` del SELECT es el borrado suave propio del pago, no
-- la papelera: por eso la Red 2 la tenía `pendiente` y no `filtra`. La
-- papelera es la del vehículo, y se mira aparte.
CREATE OR REPLACE FUNCTION public.set_payment_refund(p_payment_id uuid, p_refund_status text, p_amount_usd numeric DEFAULT NULL::numeric, p_amount_bob numeric DEFAULT NULL::numeric, p_method public.payment_method DEFAULT NULL::public.payment_method, p_reference text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pay public.vehicle_payments;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo admin/owner puede gestionar devoluciones';
  end if;
  if p_refund_status not in ('none','pending','partial','refunded','forfeited') then
    raise exception 'Estado de devolución inválido: %', p_refund_status;
  end if;

  select * into v_pay from public.vehicle_payments where id = p_payment_id and deleted_at is null;
  if not found then raise exception 'Pago no encontrado'; end if;

  if not exists (select 1 from public.vehicles v
                  where v.id = v_pay.vehicle_id and v.deleted_at is null) then
    raise exception 'El vehículo de este pago ya no existe o está en la papelera.';
  end if;

  update public.vehicle_payments set
    refund_status     = p_refund_status,
    refund_amount_usd = case when p_refund_status='refunded' then coalesce(p_amount_usd, amount_usd)
                             when p_refund_status='partial'  then p_amount_usd else null end,
    refund_amount_bob = case when p_refund_status='refunded' then coalesce(p_amount_bob, amount_bob)
                             when p_refund_status='partial'  then p_amount_bob else null end,
    refund_method     = case when p_refund_status in ('partial','refunded','forfeited') then p_method    else null end,
    refund_reference  = case when p_refund_status in ('partial','refunded','forfeited') then p_reference else null end,
    refund_reason     = p_reason,
    refunded_by       = case when p_refund_status in ('partial','refunded','forfeited') then auth.uid() else null end,
    refunded_at       = case when p_refund_status in ('partial','refunded','forfeited') then now()      else null end,
    updated_by        = auth.uid()
  where id = p_payment_id;
end; $function$;

-- -----------------------------------------------------------------------------
-- 4. Los invariantes, exigidos y no sólo contados
-- -----------------------------------------------------------------------------
-- "Sin vehículos invisibles" (§11), igual que en la 3a: ningún escritor
-- existe todavía, así que una fila marcada en China, Oficina o cotizaciones
-- la escribió algo por fuera del diseño. Esto aborta siempre — no depende de
-- la clasificación de abajo.

DO $$
DECLARE
  v_catalog bigint;
  v_office  bigint;
  v_quotes  bigint;
BEGIN
  SELECT count(*) INTO v_catalog FROM public.catalog_vehicles
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;
  SELECT count(*) INTO v_office FROM public.office_vehicles
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;
  SELECT count(*) INTO v_quotes FROM public.quotes
   WHERE deleted_at IS NOT NULL OR trash_batch_id IS NOT NULL;

  IF v_catalog + v_office + v_quotes <> 0 THEN
    RAISE EXCEPTION
      'Papelera 3b: hay filas marcadas sin que exista escritor (catalog_vehicles %, office_vehicles %, quotes %). Revisar antes de aplicar.',
      v_catalog, v_office, v_quotes;
  END IF;
END
$$;

-- 4a. Grupo duro — aborta. `/finanzas`, el dashboard y logística leen estos
-- seis directamente (pagos, gastos, reservas y documentos entran a costos y
-- estado documental; embarques y DUIs a la cadena y aduana): esconder una
-- fila existente cambiaría una cifra de cierre en silencio. La premisa es la
-- medición de producción del 2026-09-18: cero hijos bajo un padre borrado en
-- estos seis. Si en la base donde corre da otra cosa, no se aplica a ciegas —
-- se vuelve a medir y se decide.

DO $$
DECLARE
  v_hidden text;
BEGIN
  SELECT string_agg(format('%s %s', hijo, n), ', ' ORDER BY hijo) INTO v_hidden
    FROM (
      SELECT 'vehicle_payments' AS hijo, count(*) AS n FROM public.vehicle_payments c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'vehicle_expenses', count(*) FROM public.vehicle_expenses c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'vehicle_reservations', count(*) FROM public.vehicle_reservations c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'vehicle_documents', count(*) FROM public.vehicle_documents c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'shipment_vehicles', count(*) FROM public.shipment_vehicles c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'customs_declaration_vehicles', count(*) FROM public.customs_declaration_vehicles c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
    ) h
   WHERE h.n > 0;

  IF v_hidden IS NOT NULL THEN
    RAISE EXCEPTION
      'Papelera 3b: estas políticas esconderían filas que hoy se ven en /finanzas, el dashboard o logística (%). La medición de producción del 2026-09-18 dio cero y la etapa se aprobó sobre esa premisa: volver a medir y decidir antes de aplicar.',
      v_hidden;
  END IF;
END
$$;

-- 4b. Grupo permisivo — avisa y sigue. Estos cuatro sí se leen fuera de la
-- ficha del vehículo, pero en una pantalla secundaria y con un cambio chico,
-- no una cifra de cierre: `vehicle_interests` en el panel de intereses de la
-- ficha del LEAD (hoy una fila de un vehículo en la papelera se ve como
-- "Vehículo eliminado"; con esta política, la fila entera desaparece del
-- listado y de su contador); `vehicle_state_history` en el gráfico de avances
-- en la cadena de logística (una transición de un vehículo ya en la papelera
-- deja de sumar al mes en que ocurrió); `vehicle_follow_ups` y `quote_reports`
-- no tienen hoy ningún lector que no filtre ya por el padre vivo. El motivo
-- de que esto sea RAISE NOTICE y no RAISE EXCEPTION — a diferencia del grupo
-- de arriba — está en docs/DECISIONES.md (entrada del 2026-09-18): la
-- medición original sólo cubría el grupo duro, y estos cuatro nunca se
-- midieron hasta el aborto en producción.

DO $$
DECLARE
  v_hidden text;
BEGIN
  SELECT string_agg(format('%s %s', hijo, n), ', ' ORDER BY hijo) INTO v_hidden
    FROM (
      SELECT 'vehicle_state_history' AS hijo, count(*) AS n FROM public.vehicle_state_history c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'vehicle_interests', count(*) FROM public.vehicle_interests c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'vehicle_follow_ups', count(*) FROM public.vehicle_follow_ups c
        JOIN public.vehicles v ON v.id = c.vehicle_id WHERE v.deleted_at IS NOT NULL
      UNION ALL SELECT 'quote_reports', count(*) FROM public.quote_reports c
        JOIN public.quotes q ON q.id = c.quote_id WHERE q.deleted_at IS NOT NULL
    ) h
   WHERE h.n > 0;

  IF v_hidden IS NOT NULL THEN
    RAISE NOTICE
      'Papelera 3b: estas políticas van a esconder filas que hoy se ven fuera de la ficha del vehículo (%). Grupo permisivo — se aplica igual; el detalle de qué pantalla cambia está en docs/DECISIONES.md.',
      v_hidden;
  END IF;
END
$$;
