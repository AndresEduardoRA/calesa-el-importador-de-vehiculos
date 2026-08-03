-- =============================================================================
-- 20260802130002 — Alertas del módulo de logística
-- -----------------------------------------------------------------------------
-- Qué hace: 4 alertas, 1 por evento y 3 por tiempo.
--
--   | Función                                | Disparo                      | Ventana |
--   | -------------------------------------- | ---------------------------- | ------- |
--   | notify_expense_over_budget()           | trigger en vehicle_expenses  | 24 h    |
--   | notify_customs_tax_due()               | cron diario                  | 24 h    |
--   | notify_stalled_logistics_vehicles()    | cron diario                  | 72 h    |
--   | notify_shipment_eta_due()              | cron diario                  | 24 h    |
--
-- Las 4 notifican SOLO a admin/owner. Ninguna va al asesor, y es deliberado:
-- las cuatro son accionables por quien opera o paga (pagar tributos, coordinar
-- retiro, destrabar un vehículo, cortar el gasto), no por quien vende. El
-- asesor ya recibe lo suyo sin construir nada: notify_vehicle_state_change()
-- avisa al created_by del vehículo cuando no es admin/owner (§8.5 del diseño).
-- Y el costo/margen es dato sensible: logistics.margin.read es admin/owner.
--
-- ANTI-SPAM (obligatorio, mismo patrón que notify_auctions_ending_soon() y
-- notify_duplicate_lead_attempt()): antes de insertar, cada función chequea
-- que no exista ya una notificación equivalente —mismo recipient_id, mismo
-- type, mismo ref_id— dentro de su ventana. Las ventanas no son iguales
-- porque las alertas no lo son (ver la justificación en cada función).
-- Recordar que `notifications` tiene el trigger `my_notifications`, que
-- dispara push al teléfono: una alerta ruidosa acá es un teléfono sonando.
--
-- COLA DE VENCIDOS: las alertas de fecha (tributos, ETA) dejan de emitirse
-- 30 días después del vencimiento. No es un umbral de negocio configurable
-- —por eso no está en app_settings— sino el punto donde la alerta deja de ser
-- accionable: a un mes de vencido el plazo, el daño ya está hecho y esto pasó
-- de ser una alerta operativa a un problema contable. Sin ese corte, un
-- registro viejo mal cargado notifica todos los días para siempre.
--
-- Qué asume:
--   · 20260802130000 (umbrales) y 20260802130001 (valores del enum) aplicadas.
--   · 20260801120003 (customs_declarations) y 20260731090004 (shipments).
--
-- Idempotente: create or replace function + drop trigger if exists.
-- No modifica ninguna política RLS existente ni ninguna función existente.
-- =============================================================================


-- =============================================================================
-- 1. POR EVENTO — el costo real superó lo que se esperaba cobrar
-- =============================================================================
-- Se dispara al cargar/editar un gasto, que es el momento en que alguien
-- todavía puede hacer algo (frenar el gasto, renegociar, ajustar el precio de
-- venta). Es la alerta de mayor valor del módulo: costo evitado directo, no un
-- hallazgo de cierre de mes.
--
-- POR QUÉ NO LLAMA A get_vehicle_margin(), aunque calcule lo mismo
-- ---------------------------------------------------------------------------
-- get_vehicle_margin() valida has_permission('logistics.margin.read') ADENTRO
-- y hace RAISE si falla (20260731090006, y con razón: PostgREST la expone por
-- RPC al navegador). Un trigger que la llamara abortaría el INSERT del gasto
-- para cualquiera sin ese permiso. Hoy funcionaría de casualidad —
-- logistics.expense.write y logistics.margin.read coinciden en admin/owner —
-- pero el día que alguien restrinja margin.read a owner, cargar un gasto como
-- admin fallaría con "Sin permisos" y nadie ataría los dos hechos. La alerta
-- es del sistema, no de un usuario: no debe depender del permiso de quien
-- carga el gasto. Se calcula inline, que además es una query más barata (no
-- necesita el desglose external/internal).
--
-- REFERENCIA CONTRA LA QUE SE COMPARA: coalesce(venta, cotización activa).
--   · Con venta registrada → superarla significa que la operación pierde
--     plata (margin_usd < 0).
--   · Sin venta → superar lo cotizado significa que nos pasamos del
--     presupuesto (cost_variance_usd < 0).
-- Son las dos métricas que get_vehicle_margin() expone por separado, y acá se
-- unifican a propósito: para el que recibe la alerta el hecho es el mismo
-- ("la plata que esperábamos ya no está"), y el mensaje dice explícitamente
-- cuál de las dos referencias se usó para que nadie las confunda.
--
-- Si no hay ni venta ni cotización activa, no hay contra qué comparar y la
-- función no hace nada. Un vehículo sin cotizar no puede "pasarse".
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."notify_expense_over_budget"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle     public.vehicles;
  v_real_cost   numeric(14,2);
  v_sale_price  numeric(14,2);
  v_quoted      numeric(14,2);
  v_reference   numeric(14,2);
  v_ref_label   text;
  v_excess      numeric(14,2);
  v_profile     record;
begin
  select * into v_vehicle from public.vehicles where id = new.vehicle_id;
  if v_vehicle.id is null or v_vehicle.deleted_at is not null then
    return null;
  end if;

  -- Costo real vivo del vehículo. amount_usd ya viene convertido con el TC
  -- snapshot de cada fila (columna generada, ver 20260731090003).
  select coalesce(sum(amount_usd), 0) into v_real_cost
    from public.vehicle_expenses
   where vehicle_id = new.vehicle_id and deleted_at is null;

  -- Venta activa (mismo criterio que get_vehicle_margin()).
  select s.sale_price_usd into v_sale_price
    from public.sales s
   where s.vehicle_id = new.vehicle_id and s.deleted_at is null
   order by s.sale_date desc, s.created_at desc
   limit 1;

  -- Última cotización activa (mismo criterio que get_vehicle_estimate()).
  select q.computed_total_usd into v_quoted
    from public.quotes q
   where q.vehicle_id = new.vehicle_id and q.status = 'active'
   order by q.created_at desc
   limit 1;

  if v_sale_price is not null then
    v_reference := v_sale_price;
    v_ref_label := 'el precio de venta';
  elsif v_quoted is not null then
    v_reference := v_quoted;
    v_ref_label := 'lo cotizado al cliente';
  else
    -- Sin venta ni cotización activa no hay contra qué comparar.
    return null;
  end if;

  if v_real_cost <= v_reference then
    return null;
  end if;

  v_excess := v_real_cost - v_reference;

  -- Ventana de 24 h: una vez que el vehículo está en rojo SIGUE en rojo, y
  -- cada gasto posterior volvería a dispararla. Sin esto, un prorrateo de
  -- flete de diez vehículos o una tanda de tributos genera una avalancha por
  -- un hecho que ya se avisó. Un recordatorio por día alcanza: el hecho no
  -- cambia de un gasto al siguiente, pero sigue estando sin resolver.
  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    if not exists (
      select 1 from public.notifications
      where recipient_id = v_profile.id
        and type         = 'expense_over_budget'
        and ref_id       = v_vehicle.id
        and created_at   > now() - interval '24 hours'
    ) then
      insert into public.notifications
        (recipient_id, type, title, body, ref_table, ref_id)
      values (
        v_profile.id,
        'expense_over_budget',
        'Gasto por encima de lo previsto',
        'El costo real del vehículo "' || v_vehicle.name || '" (USD ' ||
          to_char(v_real_cost, 'FM999999990.00') || ') superó ' || v_ref_label ||
          ' (USD ' || to_char(v_reference, 'FM999999990.00') || ') por USD ' ||
          to_char(v_excess, 'FM999999990.00') || '.',
        'vehicles',
        v_vehicle.id
      );
    end if;
  end loop;

  return null;
end;
$$;


ALTER FUNCTION "public"."notify_expense_over_budget"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_expense_over_budget"() IS
'Trigger AFTER INSERT/UPDATE en vehicle_expenses: avisa a admin/owner cuando el costo real acumulado de un vehículo supera su referencia — el precio de venta si hay venta registrada, si no lo cotizado. Anti-spam de 24 h por (destinatario, tipo, vehículo). Calcula el margen inline en vez de llamar a get_vehicle_margin(), que es permission-gated y abortaría el INSERT del gasto; ver la cabecera de 20260802130002.';


-- Se dispara solo cuando cambia algo que puede mover el costo. Un UPDATE de
-- `notes` o `receipt_url` no re-evalúa nada. `deleted_at` sí entra: un gasto
-- borrado baja el costo real, y aunque eso nunca genera una alerta nueva
-- (v_real_cost <= v_reference corta antes), incluirlo mantiene la condición
-- del trigger describiendo "las columnas que afectan el costo" sin excepciones
-- que después haya que recordar.
DROP TRIGGER IF EXISTS "trg_expense_over_budget" ON "public"."vehicle_expenses";
CREATE TRIGGER "trg_expense_over_budget"
  AFTER INSERT OR UPDATE OF "amount", "currency", "exchange_rate_applied", "deleted_at"
  ON "public"."vehicle_expenses"
  FOR EACH ROW EXECUTE FUNCTION "public"."notify_expense_over_budget"();


-- =============================================================================
-- 2. POR TIEMPO — plazo de pago de tributos de una DUI
-- =============================================================================
-- La de mayor costo evitado de las tres por tiempo: el plazo son 3 días
-- hábiles desde la aceptación de la declaración y vencerlo cuesta multa,
-- almacenaje y la aceptación misma de la DUI (ver COMMENT de
-- customs_declarations.tax_due_date, 20260801120003).
--
-- Solo mira declaraciones con vehículos activos: una declaración cuyos
-- vehículos se quitaron todos ya no ampara nada que pueda multarse.
--
-- No existe columna "pagado" en customs_declarations —el pago es un
-- vehicle_expense, deliberadamente fuera de esa tabla— así que la función no
-- puede saber si ya se pagó. De ahí la cola de 30 días: ver la cabecera.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."notify_customs_tax_due"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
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

  for v_decl in
    select d.id,
           d.dui_number,
           d.tax_due_date,
           (select count(*) from public.customs_declaration_vehicles cdv
             where cdv.declaration_id = d.id and cdv.removed_at is null) as vehicle_count
      from public.customs_declarations d
     where d.tax_due_date is not null
       and d.tax_due_date <= current_date + v_warn_days
       and d.tax_due_date >= current_date - 30      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.customs_declaration_vehicles cdv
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
$$;


ALTER FUNCTION "public"."notify_customs_tax_due"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_customs_tax_due"() IS
'Cron diario: avisa a admin/owner de las declaraciones aduaneras con vehículos activos cuyo plazo de pago de tributos vence dentro de app_settings.logistics_tax_due_warn_days, vence hoy, o ya venció (hasta 30 días atrás). Anti-spam de 24 h por (destinatario, tipo, declaración).';


-- =============================================================================
-- 3. POR TIEMPO — vehículo trabado en una fase logística
-- =============================================================================
-- Es LA señal operativa del módulo: dice dónde se frenó la operación, sin
-- pedirle a nadie que mire el tablero.
--
-- Alcance: las mismas tres banderas ortogonales que usa el tablero de
-- operaciones (is_logistics_phase, is_active, not is_final; ver la cabecera de
-- 20260801120002). Un estado comercial, uno jubilado o uno final no se
-- "traban": no hay nada que destrabar.
--
-- Días en el estado: desde la última ENTRADA a ese estado en
-- vehicle_state_history (max(changed_at) where to_state_id = estado actual),
-- con fallback a vehicles.created_at para el vehículo que nunca pasó por
-- change_vehicle_state() porque se creó directamente ahí. Mismo criterio que
-- getOperationsBoardData en el frontend.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."notify_stalled_logistics_vehicles"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_default_days int;
  v_row          record;
  v_profile      record;
begin
  select logistics_stale_days_default into v_default_days
    from public.app_settings where id = 1;
  v_default_days := coalesce(v_default_days, 15);

  for v_row in
    select v.id,
           v.name,
           vs.name as state_name,
           coalesce(vs.stale_after_days, v_default_days) as threshold,
           extract(day from now() - coalesce(
             (select max(h.changed_at)
                from public.vehicle_state_history h
               where h.vehicle_id = v.id
                 and h.to_state_id = v.current_state_id),
             v.created_at
           ))::int as days_in_state
      from public.vehicles v
      join public.vehicle_states vs on vs.id = v.current_state_id
     where v.deleted_at is null
       and vs.is_logistics_phase
       and vs.is_active
       and not vs.is_final
       -- 0 = opt-out explícito de este estado (ver COMMENT de la columna).
       and coalesce(vs.stale_after_days, v_default_days) > 0
  loop
    continue when v_row.days_in_state <= v_row.threshold;

    -- Ventana de 72 h, la más larga de las cuatro y a propósito: un vehículo
    -- trabado está, por definición, sin cambios. Recordarlo todos los días es
    -- el caso de manual de la alerta que la gente aprende a ignorar — y de
    -- paso enterraría a las otras tres. Cada 3 días sigue siendo visible sin
    -- volverse ruido.
    for v_profile in
      select id from public.profiles
      where role in ('admin','owner') and is_active and not is_blocked
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'vehicle_stalled'
          and ref_id       = v_row.id
          and created_at   > now() - interval '72 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id,
          'vehicle_stalled',
          'Vehículo trabado',
          'El vehículo "' || v_row.name || '" lleva ' || v_row.days_in_state ||
            ' días en "' || v_row.state_name || '" (límite: ' ||
            v_row.threshold || ').',
          'vehicles',
          v_row.id
        );
      end if;
    end loop;
  end loop;
end;
$$;


ALTER FUNCTION "public"."notify_stalled_logistics_vehicles"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_stalled_logistics_vehicles"() IS
'Cron diario: avisa a admin/owner de los vehículos que llevan más días en su fase logística actual que vehicle_states.stale_after_days (o app_settings.logistics_stale_days_default si es NULL; 0 = no alertar por ese estado). Solo mira estados con is_logistics_phase, is_active y not is_final. Anti-spam de 72 h por (destinatario, tipo, vehículo).';


-- =============================================================================
-- 4. POR TIEMPO — embarque por llegar (o llegado y sin marcar)
-- =============================================================================
-- Anticipa almacenaje en destino y da tiempo a coordinar el retiro. Solo mira
-- embarques con vehículos activos y en estado 'planned'/'in_transit': si ya
-- está 'arrived' o 'closed' no hay nada que anticipar.
--
-- Cuando la ETA ya pasó y el embarque sigue sin marcarse como arribado, la
-- alerta cambia de tono: o el barco se demoró (hay que reprogramar) o llegó y
-- nadie lo registró (el dato está podrido). Las dos cosas hay que mirarlas.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."notify_shipment_eta_due"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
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

  for v_ship in
    select s.id,
           s.reference,
           s.eta,
           (select count(*) from public.shipment_vehicles sv
             where sv.shipment_id = s.id and sv.removed_at is null) as vehicle_count
      from public.shipments s
     where s.eta is not null
       and s.status in ('planned', 'in_transit')
       and s.eta <= now() + (v_warn_days || ' days')::interval
       and s.eta >= now() - interval '30 days'      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.shipment_vehicles sv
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
$$;


ALTER FUNCTION "public"."notify_shipment_eta_due"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_shipment_eta_due"() IS
'Cron diario: avisa a admin/owner de los embarques con vehículos activos, en estado planned/in_transit, cuya ETA cae dentro de app_settings.logistics_eta_warn_days o ya pasó (hasta 30 días atrás). Anti-spam de 24 h por (destinatario, tipo, embarque).';


-- -----------------------------------------------------------------------------
-- Grants — mismo criterio que las notify_* existentes.
-- -----------------------------------------------------------------------------
GRANT ALL ON FUNCTION "public"."notify_expense_over_budget"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_expense_over_budget"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_expense_over_budget"() TO "service_role";

GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "service_role";

GRANT ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() TO "service_role";

GRANT ALL ON FUNCTION "public"."notify_shipment_eta_due"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_shipment_eta_due"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_shipment_eta_due"() TO "service_role";


-- -----------------------------------------------------------------------------
-- Índices de apoyo
-- -----------------------------------------------------------------------------
-- El anti-spam corre una vez por (destinatario × entidad) en cada pasada del
-- cron: con 3 admins y 50 embarques son 150 EXISTS por noche sobre
-- `notifications`, que es la tabla que más crece del proyecto. Este índice
-- parcial cubre exactamente ese acceso y nada más.
CREATE INDEX IF NOT EXISTS "idx_notifications_antispam"
  ON "public"."notifications" USING "btree" ("recipient_id", "type", "ref_id", "created_at" DESC);
