-- =============================================================================
-- 20260803170000 — assert_not_blocked(): el guardia de bloqueo en las RPC
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Crea public.assert_not_blocked().
--   · Lo invoca como primera sentencia de 28 funciones SECURITY DEFINER que
--     mutan estado o revelan datos privilegiados en nombre de un llamante.
--
-- Ningún cuerpo cambia salvo por esa línea: las definiciones se regeneraron
-- desde pg_get_functiondef() y se les insertó `perform
-- public.assert_not_blocked();` justo después del `begin`. Todo lo demás es
-- byte a byte lo que ya había.
--
-- =============================================================================
-- EL AGUJERO
-- -----------------------------------------------------------------------------
-- `is_blocked` vive hoy en dos capas, y las RPC esquivan las dos:
--
--   1. Como predicado `NOT is_blocked` dentro de algunas políticas de INSERT
--      (p. ej. "vehicles: insertar", "vehicles: editar"). Solo protege lo que
--      pasa por RLS — y una función SECURITY DEFINER no pasa por RLS.
--   2. En requireProfile() (src/features/auth/lib/auth.ts), que redirige a
--      /bloqueado. Es del frontend: una llamada directa a
--      POST /rest/v1/rpc/<fn> con un token todavía válido no lo toca.
--
-- El token de un usuario recién bloqueado sigue siendo válido hasta que expira.
-- Medido antes de esta migración: de 76 funciones SECURITY DEFINER en `public`,
-- exactamente TRES verificaban el bloqueo del llamante — create_lead(),
-- check_lead_phone() y update_lead_phone(). Las otras 13 que mencionan
-- `is_blocked` lo hacen sobre los DESTINATARIOS de una notificación
-- (`where role in ('admin','owner') and is_active and not is_blocked`) o sobre
-- el asesor destino (transfer_lead_ownership), nunca sobre quien llama.
--
-- Consecuencia práctica: bloquear a alguien —que es la forma correcta que el
-- sistema ofrece para darlo de baja, vía set_user_blocked()— no le impedía
-- cambiar estados de vehículos, borrarlos, compartir leads, gestionar
-- devoluciones de pago ni leer las analíticas del negocio.
--
-- =============================================================================
-- POR QUÉ EL GUARDIA ES TRANSPARENTE CUANDO NO HAY USUARIO
-- -----------------------------------------------------------------------------
-- ⚠ ESTO ES DELIBERADO. NO LO "ENDUREZCAS" SIN LEER ESTO ENTERO.
--
-- assert_not_blocked() devuelve sin hacer nada si auth.uid() es NULL.
--
-- El motivo es que en esta base hay caminos legítimos SIN usuario:
--   · pg_cron ejecuta process_ended_auctions(), notify_auctions_ending_soon(),
--     notify_customs_tax_due(), notify_shipment_eta_due() y
--     notify_stalled_logistics_vehicles() sin sesión de PostgREST.
--   · Los fan-outs de notificación y get_owner_id() se invocan desde dentro de
--     otras funciones, heredando ese contexto sin usuario.
--   · Los triggers corren durante las semillas y las migraciones, que ejecutan
--     como `postgres`.
--
-- Si el guardia lanzara con auth.uid() NULL, cualquiera de esos caminos se
-- rompería en producción, en horario de cron, sin nadie mirando.
--
-- Lo que NO significa: no significa que "sin usuario" sea seguro. Significa que
-- **la comprobación de autenticación no es trabajo de este guardia**. Cada
-- función sigue haciendo la suya como hasta ahora (`if auth.uid() is null then
-- raise exception 'No autenticado'`, o el `select … into v_caller` seguido de
-- `if not found`).
--
-- Y esa comprobación propia HOY FALTA EN VARIAS. Está medido y reportado en
-- docs/rbac/README.md: `anon` ejecuta con éxito set_user_role(),
-- set_user_blocked(), get_analytics() y una decena más, porque el gate de rol
-- está escrito como `if v_role not in ('admin','owner') then raise` y para anon
-- `get_my_role()` es NULL, de modo que `NULL not in (...)` da NULL —ni verdadero
-- ni falso— y el `if` no dispara. **Eso es un agujero aparte, más grave que
-- este, y se arregla en su propia migración.** Ensanchar este guardia para
-- taparlo mezclaría los dos problemas y rompería el cron.
--
-- =============================================================================
-- LAS 28 FUNCIONES CON GUARDIA, Y POR QUÉ SOLO ESAS
-- -----------------------------------------------------------------------------
-- Criterio: la función muta estado o revela datos privilegiados EN NOMBRE de un
-- llamante identificable. Ver docs/rbac/README.md para el detalle.
--
-- EXCLUIDAS a propósito:
--
--   · Los 18 triggers (log_*, prepare_lead, set_comment_author, handle_new_user,
--     tg_*, notify_push_webhook, seed_pipeline_on_profile, …). No los invoca un
--     usuario: corren dentro de una sentencia que ya pasó por RLS o por una
--     función con guardia. Y corren sin usuario en semillas y migraciones.
--     Verificado que ningún trigger llama a ninguna de las 28.
--
--   · Los 9 predicados que usan las propias políticas RLS (get_my_role,
--     can_access_lead, can_access_contact_company, can_access_contact_person,
--     can_access_vehicle_logistics, is_event_creator, is_event_recipient,
--     is_lead_owner, owns_pipeline). Las políticas los evalúan por fila: si
--     lanzaran, un SELECT devolvería error en vez de cero filas y la aplicación
--     pasaría de degradar a tirar 500. El bloqueo tiene que denegar filas, no
--     reventar consultas. Además get_my_role() lee profiles, que es lo que el
--     guardia mismo lee: meterlo ahí es una recursión.
--
--   · Los trabajos y fan-outs sin llamante (process_ended_auctions,
--     notify_auctions_ending_soon, notify_customs_tax_due,
--     notify_shipment_eta_due, notify_stalled_logistics_vehicles,
--     notify_auction_ended, notify_vehicle_state_change,
--     notify_duplicate_lead_attempt, get_owner_id, seed_default_pipeline). No
--     hay llamante que bloquear; el guardia sería transparente igual y agregarlo
--     es ruido.
--
--   · Las lecturas de catálogo o cálculo puro, que no dependen de quién llama
--     (get_registration_open, get_vehicle_estimate, get_vehicle_margin,
--     vehicle_reservation_summary).
--
--   · get_lead_phone() y get_lead_phones(). Se invocan DESDE DENTRO de la vista
--     leads_safe (`get_lead_phone(id) AS primary_phone`), que es la fuente de
--     todos los listados de clientes. Un raise ahí convierte un enmascarado por
--     columna en un error de la consulta entera. Su gate no es el rol sino
--     lead_advisors, y los dos asserts phone_masking_without_lead_advisors miden
--     exactamente eso. Queda una fuga conocida —un asesor bloqueado con fila
--     activa en lead_advisors sigue viendo el teléfono— que se cierra revocando
--     el acceso (lead_advisors.revoked_at) o la sesión, no lanzando desde una
--     vista. Anotado en docs/rbac/README.md.
--
--   · authenticate_lead(). Es el login del portal de clientes: no tiene
--     auth.uid() por diseño. (El portal se borró en c74af7b; la función quedó
--     huérfana — también anotado.)
--
--   · create_lead(), check_lead_phone() y update_lead_phone(), que YA verifican
--     el bloqueo del llamante a mano. Se dejan como están para no tocar código
--     que ya cumple el invariante.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- El guardia
-- -----------------------------------------------------------------------------
create or replace function "public"."assert_not_blocked"()
  returns void
  language plpgsql
  stable
  security definer
  set search_path = "public"
as $$
declare
  v_blocked boolean;
begin
  -- ⚠ TRANSPARENTE SIN USUARIO — A PROPÓSITO. Ver la cabecera de
  -- 20260803170000: pg_cron, los fan-outs de notificación y los triggers de
  -- semillas/migraciones corren sin auth.uid(), y lanzar acá los rompería a
  -- todos. La comprobación de autenticación es responsabilidad de cada función,
  -- no de este guardia.
  if "auth"."uid"() is null then
    return;
  end if;

  select "p"."is_blocked" into v_blocked
    from "public"."profiles" "p"
   where "p"."id" = "auth"."uid"();

  -- Un uid sin fila en profiles (usuario huérfano) tampoco se trata acá: no
  -- está bloqueado, simplemente no tiene perfil, y cada función ya falla por su
  -- cuenta cuando lo necesita.
  if coalesce(v_blocked, false) then
    -- 42501 = insufficient_privilege → PostgREST responde 403, no 400.
    raise exception 'Tu cuenta está bloqueada. Contacta al administrador.'
      using errcode = '42501';
  end if;
end;
$$;

comment on function "public"."assert_not_blocked"() is
  'Lanza 42501 si el llamante tiene profiles.is_blocked = true. NO HACE NADA si '
  'auth.uid() es NULL, a proposito: pg_cron, los fan-outs de notificacion y los '
  'triggers de semillas corren sin usuario. La comprobacion de autenticacion es '
  'de cada funcion, no de este guardia. Ver 20260803170000.';

-- -----------------------------------------------------------------------------
-- Las 28 funciones. Cuerpos idénticos salvo la línea del guardia.
-- -----------------------------------------------------------------------------
-- -----------------------------------------------------------------------------
-- Usuarios y permisos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_user_role(p_user_id uuid, p_role user_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller_role user_role := public.get_my_role();
  v_old_role    user_role;
begin
  perform public.assert_not_blocked();
  select role into v_old_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if p_user_id = auth.uid() then raise exception 'No puedes cambiar tu propio rol'; end if;
  if v_caller_role = 'admin' and (v_old_role = 'owner' or p_role = 'owner') then
    raise exception 'Un admin no puede asignar ni quitar el rol owner';
  end if;
  if v_caller_role not in ('admin', 'owner') then raise exception 'Sin permisos'; end if;

  update public.profiles set role = p_role where id = p_user_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('user_role_changed', auth.uid(), 'profiles', p_user_id,
          jsonb_build_object('role', v_old_role), jsonb_build_object('role', p_role));
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_user_blocked(p_user_id uuid, p_blocked boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$declare
  v_caller_role user_role := public.get_my_role();
  v_target_role user_role;
begin
  perform public.assert_not_blocked();
  select role into v_target_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if p_user_id = auth.uid() then raise exception 'No puedes bloquearte a ti mismo'; end if;
  if v_caller_role = 'admin' and v_target_role = 'owner' then
    raise exception 'Un admin no puede bloquear al dueño';
  end if;
  if v_caller_role not in ('admin', 'owner') then raise exception 'Sin permisos'; end if;

  update public.profiles
  set is_blocked     = p_blocked,
      blocked_at     = case when p_blocked then now() else null end,
      blocked_by     = case when p_blocked then auth.uid() else null end,
      blocked_reason = case when p_blocked then p_reason else null end
  where id = p_user_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    (case when p_blocked then 'user_blocked' else 'user_unblocked' end)::log_action,
    auth.uid(), 'profiles', p_user_id,
    jsonb_build_object('reason', p_reason, 'blocked', p_blocked)
  );
end;$function$;

-- -----------------------------------------------------------------------------
-- Vehiculos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.change_vehicle_state(p_vehicle_id uuid, p_to_state_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
  v_missing       text;
begin
  perform public.assert_not_blocked();
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if v_vehicle.current_state_id is not null then
    select * into v_transition
      from public.vehicle_state_transitions
      where from_state_id = v_vehicle.current_state_id and to_state_id = p_to_state_id;
    if not found then
      raise exception 'Transición no permitida entre esos estados';
    end if;
    v_allowed_roles := coalesce(v_transition.allowed_roles, v_dest.allowed_roles);
  else
    if not v_dest.is_initial then
      raise exception 'Este estado no puede ser el estado inicial del vehículo';
    end if;
    v_allowed_roles := v_dest.allowed_roles;
  end if;

  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles
  if v_caller_role not in ('owner', 'admin') then
    if not (v_caller_role = any(v_allowed_roles)) then
      raise exception 'Tu rol no tiene permiso para esta transición';
    end if;
  end if;

  -- Requisitos documentales bloqueantes del estado destino.
  -- CAMBIO 20260801120001: se agrega "and vd.deleted_at is null". Un documento
  -- borrado (suave) no puede seguir habilitando una transición.
  select string_agg(dt.name, ', ' order by dt.name)
    into v_missing
    from public.vehicle_state_requirements req
    join public.document_types dt on dt.id = req.document_type_id
   where req.state_id = p_to_state_id
     and req.is_blocking
     and not exists (
       select 1 from public.vehicle_documents vd
        where vd.vehicle_id = p_vehicle_id
          and vd.document_type_id = req.document_type_id
          and vd.status = 'approved'
          and vd.deleted_at is null
     );
  if v_missing is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing;
  end if;

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;

  insert into public.vehicle_state_history
    (vehicle_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'vehicle_state_changed', auth.uid(), 'vehicles', p_vehicle_id,
    jsonb_build_object('state_id', v_vehicle.current_state_id),
    jsonb_build_object('state_id', p_to_state_id, 'note', p_note)
  );

  perform public.notify_vehicle_state_change(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_vehicle(p_vehicle_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_vehicle public.vehicles; v_role user_role := public.get_my_role();
begin
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;

  select * into v_vehicle from public.vehicles
   where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  if v_role not in ('owner','admin') and v_vehicle.created_by <> auth.uid() then
    raise exception 'Sin permiso para eliminar este vehículo';
  end if;

  if exists (select 1 from public.vehicle_leads where vehicle_id = p_vehicle_id and is_active) then
    raise exception 'El vehículo tiene un cliente vinculado; desvincúlalo primero';
  end if;

  update public.vehicles
     set deleted_at=now(), deleted_by=auth.uid(), updated_by=auth.uid()
   where id = p_vehicle_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
  values ('vehicle_deleted', auth.uid(), 'vehicles', p_vehicle_id, to_jsonb(v_vehicle));
end; $function$;

CREATE OR REPLACE FUNCTION public.link_vehicle_to_lead(p_vehicle_id uuid, p_lead_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo admin/owner puede vincular un vehículo a un cliente';
  end if;

  update public.vehicle_leads
  set is_active = false, unlinked_at = now(), unlinked_by = auth.uid()
  where vehicle_id = p_vehicle_id and is_active = true;

  insert into public.vehicle_leads (vehicle_id, lead_id, is_active, linked_by, notes)
  values (p_vehicle_id, p_lead_id, true, auth.uid(), p_notes)
  on conflict (vehicle_id, lead_id) do update
    set is_active=true, linked_by=auth.uid(), linked_at=now(),
        unlinked_at=null, unlinked_by=null,
        notes=coalesce(p_notes, public.vehicle_leads.notes);

  update public.vehicles set current_lead_id = p_lead_id where id = p_vehicle_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('vehicle_lead_linked', auth.uid(), 'vehicles', p_vehicle_id,
          jsonb_build_object('lead_id', p_lead_id));
end; $function$;

CREATE OR REPLACE FUNCTION public.unlink_vehicle_from_lead(p_vehicle_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_lead_id uuid;
begin
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin', 'owner') then
    raise exception 'Solo admin/owner puede desvincular vehículos de clientes';
  end if;

  select lead_id into v_lead_id from public.vehicle_leads
  where vehicle_id = p_vehicle_id and is_active = true;
  if not found then raise exception 'El vehículo no tiene lead activo'; end if;

  update public.vehicle_leads
  set is_active = false, unlinked_at = now(), unlinked_by = auth.uid(),
      notes = coalesce(p_notes, notes)
  where vehicle_id = p_vehicle_id and is_active = true;

  update public.vehicles set current_lead_id = null where id = p_vehicle_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('vehicle_lead_unlinked', auth.uid(), 'vehicles', p_vehicle_id,
          jsonb_build_object('lead_id', v_lead_id));
end;
$function$;

-- -----------------------------------------------------------------------------
-- Reservas y pagos
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_reservation(p_vehicle_id uuid, p_lead_id uuid, p_deposit_usd numeric DEFAULT NULL::numeric, p_deposit_bob numeric DEFAULT NULL::numeric, p_method payment_method DEFAULT 'cash'::payment_method, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_caller uuid := auth.uid(); v_id uuid;
begin
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;
  if not public.can_access_lead(p_lead_id) then raise exception 'Sin acceso a este lead'; end if;
  if exists (select 1 from public.vehicle_reservations
             where vehicle_id = p_vehicle_id and status = 'confirmed') then
    raise exception 'El vehículo ya tiene una reserva confirmada';
  end if;

  begin
    insert into public.vehicle_reservations
      (vehicle_id, lead_id, advisor_id, deposit_amount_usd, deposit_amount_bob,
       deposit_method, deposit_reference, deposit_paid_at, notes, created_by)
    values
      (p_vehicle_id, p_lead_id, v_caller, p_deposit_usd, p_deposit_bob,
       p_method, p_reference,
       case when p_deposit_usd is not null or p_deposit_bob is not null then now() end,
       p_notes, v_caller)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Este cliente ya tiene una reserva pendiente para este vehículo';
  end;

  return v_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.confirm_reservation(p_reservation_id uuid, p_create_payment boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_res public.vehicle_reservations; v_loser record; v_pay_id uuid;
begin
  perform public.assert_not_blocked();
  if public.get_my_role() <> 'owner' then
    raise exception 'Solo el owner puede confirmar la reserva ganadora';
  end if;

  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if v_res.status <> 'pending' then raise exception 'La reserva no está pendiente'; end if;

  for v_loser in
    select * from public.vehicle_reservations
    where vehicle_id = v_res.vehicle_id and status = 'pending' and id <> p_reservation_id
  loop
    if v_loser.deposit_amount_usd is not null or v_loser.deposit_amount_bob is not null then
      insert into public.vehicle_payments
        (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
         reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
      values
        (v_loser.vehicle_id, v_loser.lead_id, 'Anticipo de reserva (no ganada)',
         v_loser.deposit_amount_usd, v_loser.deposit_amount_bob,
         coalesce(v_loser.deposit_method,'cash'), v_loser.deposit_reference,
         true, auth.uid(), now(), v_loser.advisor_id, 'pending')
      returning id into v_pay_id;
      update public.vehicle_reservations
         set status='lost', released_at=now(), deposit_payment_id=v_pay_id where id = v_loser.id;
    else
      update public.vehicle_reservations
         set status='lost', released_at=now() where id = v_loser.id;
    end if;
  end loop;

  update public.vehicle_reservations
     set status='confirmed', confirmed_by=auth.uid(), confirmed_at=now()
   where id = p_reservation_id;

  perform public.link_vehicle_to_lead(v_res.vehicle_id, v_res.lead_id, 'Reserva confirmada');

  if p_create_payment
     and (v_res.deposit_amount_usd is not null or v_res.deposit_amount_bob is not null) then
    insert into public.vehicle_payments
      (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
       reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
    values
      (v_res.vehicle_id, v_res.lead_id, 'Anticipo de reserva',
       v_res.deposit_amount_usd, v_res.deposit_amount_bob,
       coalesce(v_res.deposit_method,'cash'), v_res.deposit_reference,
       true, auth.uid(), now(), v_res.advisor_id, 'none')
    returning id into v_pay_id;
    update public.vehicle_reservations set deposit_payment_id = v_pay_id where id = p_reservation_id;
  end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.release_reservation(p_reservation_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_res public.vehicle_reservations; v_pay_id uuid;
begin
  perform public.assert_not_blocked();
  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if public.get_my_role() not in ('admin','owner') and v_res.advisor_id <> auth.uid() then
    raise exception 'Sin permiso para liberar esta reserva';
  end if;
  if v_res.status <> 'pending' then raise exception 'Solo se puede liberar una reserva pendiente'; end if;

  if (v_res.deposit_amount_usd is not null or v_res.deposit_amount_bob is not null)
     and v_res.deposit_payment_id is null then
    insert into public.vehicle_payments
      (vehicle_id, lead_id, concept, amount_usd, amount_bob, payment_method,
       reference, is_confirmed, confirmed_by, confirmed_at, created_by, refund_status)
    values
      (v_res.vehicle_id, v_res.lead_id, 'Anticipo de reserva (liberada)',
       v_res.deposit_amount_usd, v_res.deposit_amount_bob,
       coalesce(v_res.deposit_method,'cash'), v_res.deposit_reference,
       true, auth.uid(), now(), v_res.advisor_id, 'pending')
    returning id into v_pay_id;
  end if;

  update public.vehicle_reservations
     set status='released', released_at=now(),
         notes=coalesce(p_notes, notes),
         deposit_payment_id=coalesce(v_pay_id, deposit_payment_id)
   where id = p_reservation_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.notify_reservation_win(p_reservation_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_res public.vehicle_reservations; v_vehicle public.vehicles; v_advisor public.profiles; v_admin record;
begin
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_res from public.vehicle_reservations where id = p_reservation_id;
  if not found then raise exception 'Reserva no encontrada'; end if;
  if v_res.advisor_id <> auth.uid() and public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo el asesor de la reserva puede reportar que ganó';
  end if;
  if v_res.status <> 'pending' then raise exception 'La reserva no está pendiente'; end if;

  update public.vehicle_reservations
     set win_reported_by = auth.uid(), win_reported_at = now()
   where id = p_reservation_id;

  select * into v_vehicle from public.vehicles where id = v_res.vehicle_id;
  select * into v_advisor from public.profiles where id = auth.uid();

  for v_admin in
    select id from public.profiles where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_admin.id, 'general', 'Reserva reportada como ganada',
      coalesce(v_advisor.full_name,'Un asesor')
        || ' reporta que ganó la reserva del vehículo "' || coalesce(v_vehicle.name,'') 
        || '". Confírmala para vincular al cliente.' || coalesce(' Nota: ' || p_note, ''),
      'vehicles', v_res.vehicle_id);
  end loop;
end; $function$;

CREATE OR REPLACE FUNCTION public.set_payment_refund(p_payment_id uuid, p_refund_status text, p_amount_usd numeric DEFAULT NULL::numeric, p_amount_bob numeric DEFAULT NULL::numeric, p_method payment_method DEFAULT NULL::payment_method, p_reference text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_pay public.vehicle_payments;
begin
  perform public.assert_not_blocked();
  if public.get_my_role() not in ('admin','owner') then
    raise exception 'Solo admin/owner puede gestionar devoluciones';
  end if;
  if p_refund_status not in ('none','pending','partial','refunded','forfeited') then
    raise exception 'Estado de devolución inválido: %', p_refund_status;
  end if;

  select * into v_pay from public.vehicle_payments where id = p_payment_id and deleted_at is null;
  if not found then raise exception 'Pago no encontrado'; end if;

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
-- Leads
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.share_lead(p_lead_id uuid, p_advisor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
begin
  perform public.assert_not_blocked();
  if v_caller_role not in ('admin', 'owner') then
    if not exists (
      select 1 from public.lead_advisors
      where lead_id = p_lead_id and advisor_id = v_caller
        and access_type = 'owner' and revoked_at is null
    ) then
      raise exception 'Solo el dueño del lead puede compartirlo';
    end if;
  end if;

  if p_advisor_id = v_caller then
    raise exception 'No puedes compartirte el lead a ti mismo';
  end if;

  insert into public.lead_advisors (lead_id, advisor_id, access_type, shared_by)
  values (p_lead_id, p_advisor_id, 'shared', v_caller)
  on conflict (lead_id, advisor_id) do update
    set revoked_at = null, access_type = 'shared', shared_by = v_caller;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_shared', v_caller, 'leads', p_lead_id,
          jsonb_build_object('shared_with', p_advisor_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.unshare_lead(p_lead_id uuid, p_advisor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_access_type text;
begin
  perform public.assert_not_blocked();
  select access_type into v_access_type
  from public.lead_advisors
  where lead_id = p_lead_id and advisor_id = p_advisor_id and revoked_at is null;

  if not found then raise exception 'El asesor no tiene acceso activo a este lead'; end if;

  if v_access_type = 'inactivity' then
    raise exception 'No se puede revocar un acceso obtenido por inactividad';
  end if;

  if v_caller_role not in ('admin', 'owner') then
    if not exists (
      select 1 from public.lead_advisors
      where lead_id = p_lead_id and advisor_id = v_caller
        and access_type = 'owner' and revoked_at is null
    ) then
      raise exception 'Sin permiso para revocar acceso a este lead';
    end if;
  end if;

  update public.lead_advisors
  set revoked_at = now(), revoked_by = v_caller
  where lead_id = p_lead_id and advisor_id = p_advisor_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_unshared', v_caller, 'leads', p_lead_id,
          jsonb_build_object('unshared_from', p_advisor_id));
end;
$function$;

CREATE OR REPLACE FUNCTION public.transfer_lead_ownership(p_lead_id uuid, p_to_advisor_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_lead        public.leads;
  v_target      public.profiles;
  v_old_owner   uuid;
  v_opps        int := 0;
begin
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;

  select * into v_lead from public.leads
   where id = p_lead_id and deleted_at is null;
  if not found then raise exception 'Lead no encontrado'; end if;

  -- Permiso: dueño actual del lead, o admin/owner del sistema
  if v_caller_role not in ('admin','owner') then
    if not exists (
      select 1 from public.lead_advisors
      where lead_id = p_lead_id and advisor_id = v_caller
        and access_type = 'owner' and revoked_at is null
    ) then
      raise exception 'Solo el dueño del lead o un admin/owner puede transferir la propiedad';
    end if;
  end if;

  -- Validar asesor destino
  select * into v_target from public.profiles where id = p_to_advisor_id;
  if not found then raise exception 'Asesor destino no encontrado'; end if;
  if coalesce(v_target.is_blocked, false) then raise exception 'El asesor destino está bloqueado'; end if;
  if not v_target.is_active then raise exception 'El asesor destino no está activo'; end if;
  if v_target.role not in ('advisor','admin','owner') then
    raise exception 'El destino no es un asesor válido';
  end if;

  -- Dueño actual (defensivo: podría no existir en datos inconsistentes)
  select advisor_id into v_old_owner from public.lead_advisors
   where lead_id = p_lead_id and access_type = 'owner' and revoked_at is null
   limit 1;

  if v_old_owner = p_to_advisor_id then
    raise exception 'El asesor destino ya es el dueño de este lead';
  end if;

  -- Degradar al dueño saliente a 'shared' (conserva acceso)
  if v_old_owner is not null then
    update public.lead_advisors
       set access_type = 'shared', shared_by = v_caller, revoked_at = null
     where lead_id = p_lead_id and advisor_id = v_old_owner;
  end if;

  -- Promover al nuevo dueño (reactiva si tenía acceso por shared/inactivity)
  insert into public.lead_advisors (lead_id, advisor_id, access_type)
  values (p_lead_id, p_to_advisor_id, 'owner')
  on conflict (lead_id, advisor_id) do update
    set access_type = 'owner', revoked_at = null, shared_by = null, acquired_at = now();

  -- Reasignar las oportunidades del dueño saliente al nuevo dueño
  if v_old_owner is not null then
    update public.opportunities
       set advisor_id = p_to_advisor_id
     where lead_id = p_lead_id
       and advisor_id = v_old_owner
       and deleted_at is null;
    get diagnostics v_opps = row_count;
  end if;

  -- Auditoría
  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('lead_transferred', v_caller, 'leads', p_lead_id,
          jsonb_build_object('from_advisor', v_old_owner),
          jsonb_build_object('to_advisor', p_to_advisor_id));

  -- Avisar al nuevo dueño (si no es quien ejecuta la acción)
  if p_to_advisor_id is distinct from v_caller then
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (p_to_advisor_id, 'lead_shared', 'Te transfirieron un lead',
            'Ahora eres el dueño del lead "' || v_lead.full_name || '".',
            'leads', p_lead_id);
  end if;

  return jsonb_build_object(
    'success',                  true,
    'lead_id',                  p_lead_id,
    'previous_owner',           v_old_owner,
    'new_owner',                p_to_advisor_id,
    'opportunities_reassigned', v_opps
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.acquire_inactive_lead(p_lead_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_lead   public.leads;
  v_caller uuid := auth.uid();
begin
  perform public.assert_not_blocked();
  select * into v_lead from public.leads
  where id = p_lead_id and deleted_at is null;
  if not found then raise exception 'Lead no encontrado'; end if;

  if v_lead.last_follow_up_at is not null
     and v_lead.last_follow_up_at > now() - interval '3 months' then
    raise exception 'El lead tiene actividad reciente y no está disponible';
  end if;

  if v_lead.created_by = v_caller then
    raise exception 'Eres el creador original de este lead';
  end if;

  if exists (
    select 1 from public.lead_advisors
    where lead_id = p_lead_id and advisor_id = v_caller and revoked_at is null
  ) then
    raise exception 'Ya tienes acceso activo a este lead';
  end if;

  insert into public.lead_advisors (lead_id, advisor_id, access_type)
  values (p_lead_id, v_caller, 'inactivity')
  on conflict (lead_id, advisor_id) do update
    set access_type = 'inactivity', revoked_at = null, acquired_at = now();

  insert into public.audit_logs (action, actor_id, target_table, target_id)
  values ('lead_transferred', v_caller, 'leads', p_lead_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.reassign_advisor(p_advisor_id uuid, p_to_advisor_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller_role user_role := public.get_my_role();
  v_to uuid; v_lead record; v_count int := 0;
begin
  perform public.assert_not_blocked();
  if v_caller_role not in ('owner','admin') then raise exception 'Sin permisos'; end if;

  v_to := coalesce(p_to_advisor_id,
                   (select importer_profile_id from public.app_settings where id=1),
                   public.get_owner_id());
  if v_to is null then raise exception 'Define app_settings.importer_profile_id'; end if;
  if v_to = p_advisor_id then raise exception 'Saliente y destino no pueden coincidir'; end if;

  -- Traspasar propiedad de leads (no toca leads.created_by)
  for v_lead in
    select lead_id from public.lead_advisors
    where advisor_id=p_advisor_id and access_type='owner' and revoked_at is null
  loop
    insert into public.lead_advisors (lead_id, advisor_id, access_type)
    values (v_lead.lead_id, v_to, 'owner')
    on conflict (lead_id, advisor_id) do update
      set access_type='owner', revoked_at=null, acquired_at=now();

    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('lead_transferred', auth.uid(), 'leads', v_lead.lead_id,
            jsonb_build_object('from_advisor', p_advisor_id, 'to_advisor', v_to));
    v_count := v_count + 1;
  end loop;

  -- Reasignar oportunidades del saliente al importador
  update public.opportunities set advisor_id = v_to
   where advisor_id = p_advisor_id and deleted_at is null;

  -- Revocar todo acceso activo restante del saliente
  update public.lead_advisors set revoked_at=now(), revoked_by=auth.uid()
   where advisor_id=p_advisor_id and revoked_at is null;

  return jsonb_build_object('success', true, 'leads_transferred', v_count, 'importer_id', v_to);
end; $function$;

CREATE OR REPLACE FUNCTION public.rotate_lead_portal_password(p_lead_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_password text;
begin
  perform public.assert_not_blocked();
  if not public.can_access_lead(p_lead_id) then
    raise exception 'Sin acceso a este lead';
  end if;

  v_password := upper(substring(md5(random()::text || clock_timestamp()::text) for 8));

  update public.leads
  set portal_password_hash       = crypt(v_password, gen_salt('bf', 8)),
      portal_password_expires_at = now() + interval '3 days'
  where id = p_lead_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id)
  values ('lead_password_changed', auth.uid(), 'leads', p_lead_id);

  return v_password;
end;
$function$;

-- -----------------------------------------------------------------------------
-- Cotizaciones
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_quote(p_quote_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
BEGIN
  perform public.assert_not_blocked();
  SELECT created_by INTO v_owner FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_quote_status(p_quote_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
  perform public.assert_not_blocked();
  select role into v_role from profiles where id = v_uid;
  if v_role not in ('owner', 'admin') then
    raise exception 'sin permiso para cambiar estado de cotización';
  end if;
  if p_status not in ('active', 'invalid') then
    raise exception 'estado inválido: %', p_status;
  end if;
  update quotes set status = p_status, updated_at = now() where id = p_quote_id;
  if not found then raise exception 'cotización no encontrada'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_quote_comment(p_comment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_c public.quote_comments; v_role user_role := public.get_my_role();
begin
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_c from public.quote_comments where id = p_comment_id;
  if not found then raise exception 'Comentario no encontrado'; end if;
  if v_c.author_id <> auth.uid() and v_role not in ('admin','owner') then
    raise exception 'Sin permiso para eliminar este comentario';
  end if;

  update public.quote_comments
     set is_deleted = true, deleted_by = auth.uid(), deleted_at = now(), body = ''
   where id = p_comment_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.report_quote(p_quote_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_quote public.quotes; v_admin record;
begin
  perform public.assert_not_blocked();
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_quote from public.quotes where id = p_quote_id;
  if not found then raise exception 'Cotización no encontrada'; end if;

  begin
    insert into public.quote_reports (quote_id, reporter_id, reason)
    values (p_quote_id, auth.uid(), p_reason);
  exception when unique_violation then
    raise exception 'Ya reportaste esta cotización';
  end;

  for v_admin in
    select id from public.profiles where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_admin.id, 'general', 'Cotización reportada',
            coalesce('Motivo: ' || p_reason, 'Una cotización fue reportada.'), 'quotes', p_quote_id);
  end loop;

  if v_quote.created_by is distinct from auth.uid()
     and not exists (select 1 from public.profiles
                     where id = v_quote.created_by and role in ('admin','owner')) then
    insert into public.notifications (recipient_id, type, title, body, ref_table, ref_id)
    values (v_quote.created_by, 'general', 'Tu cotización fue reportada',
            coalesce('Motivo: ' || p_reason, 'Tu cotización fue reportada y será revisada.'),
            'quotes', p_quote_id);
  end if;
end; $function$;

CREATE OR REPLACE FUNCTION public.toggle_quote_favorite(p_quote_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_uid uuid := auth.uid(); v_exists boolean; v_count int;
begin
  perform public.assert_not_blocked();
  if v_uid is null then raise exception 'No autenticado'; end if;
  if not exists (select 1 from public.quotes where id = p_quote_id) then
    raise exception 'Cotización no encontrada';
  end if;

  select exists(select 1 from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid)
    into v_exists;

  if v_exists then
    delete from public.quote_favorites where quote_id = p_quote_id and user_id = v_uid;
  else
    insert into public.quote_favorites (quote_id, user_id) values (p_quote_id, v_uid)
    on conflict (quote_id, user_id) do nothing;
  end if;

  select favorites_count into v_count from public.quotes where id = p_quote_id;
  return jsonb_build_object('favorited', not v_exists, 'count', coalesce(v_count, 0));
end; $function$;

CREATE OR REPLACE FUNCTION public.update_quote_constants(p_constants jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  if p_constants ? 'quote_exchange_mode'
     and (p_constants->>'quote_exchange_mode') not in ('official','blue','unified','both') then
    raise exception 'Modo de cambio inválido: %', p_constants->>'quote_exchange_mode';
  end if;

  update public.app_settings set
    quote_commission                 = coalesce((p_constants->>'quote_commission')::numeric,                 quote_commission),
    quote_documentation              = coalesce((p_constants->>'quote_documentation')::numeric,              quote_documentation),
    quote_hybrid_export_cost         = coalesce((p_constants->>'quote_hybrid_export_cost')::numeric,         quote_hybrid_export_cost),
    quote_official_dollar            = coalesce((p_constants->>'quote_official_dollar')::numeric,            quote_official_dollar),
    quote_blue_dollar                = coalesce((p_constants->>'quote_blue_dollar')::numeric,                quote_blue_dollar),
    quote_unified_dollar             = coalesce((p_constants->>'quote_unified_dollar')::numeric,             quote_unified_dollar),
    quote_exchange_mode              = coalesce(p_constants->>'quote_exchange_mode',                         quote_exchange_mode),
    quote_show_bob                   = coalesce((p_constants->>'quote_show_bob')::boolean,                    quote_show_bob),
    quote_participation_guarantee_percent = coalesce((p_constants->>'quote_participation_guarantee_percent')::numeric, quote_participation_guarantee_percent),
    quote_fees_percent               = coalesce((p_constants->>'quote_fees_percent')::numeric,               quote_fees_percent),
    quote_transfer_percent           = coalesce((p_constants->>'quote_transfer_percent')::numeric,           quote_transfer_percent),
    quote_gasoline_dp_factor         = coalesce((p_constants->>'quote_gasoline_dp_factor')::numeric,         quote_gasoline_dp_factor),
    quote_sure_percent               = coalesce((p_constants->>'quote_sure_percent')::numeric,               quote_sure_percent),
    quote_flete                      = coalesce((p_constants->>'quote_flete')::numeric,                      quote_flete),
    quote_gto_pto                    = coalesce((p_constants->>'quote_gto_pto')::numeric,                    quote_gto_pto),
    quote_gto_garage                 = coalesce((p_constants->>'quote_gto_garage')::numeric,                 quote_gto_garage),
    quote_utility                    = coalesce((p_constants->>'quote_utility')::numeric,                    quote_utility),
    quote_ga_percent                 = coalesce((p_constants->>'quote_ga_percent')::numeric,                 quote_ga_percent),
    quote_iva_percent                = coalesce((p_constants->>'quote_iva_percent')::numeric,                quote_iva_percent),
    quote_ice_percent                = coalesce((p_constants->>'quote_ice_percent')::numeric,                quote_ice_percent),
    quote_policy_garage_invoice      = coalesce((p_constants->>'quote_policy_garage_invoice')::numeric,      quote_policy_garage_invoice),
    quote_policy_agencia             = coalesce((p_constants->>'quote_policy_agencia')::numeric,             quote_policy_agencia),
    quote_policy_gas_and_sao         = coalesce((p_constants->>'quote_policy_gas_and_sao')::numeric,         quote_policy_gas_and_sao),
    quote_policy_sales_invoice       = coalesce((p_constants->>'quote_policy_sales_invoice')::numeric,       quote_policy_sales_invoice),
    quote_policy_storage             = coalesce((p_constants->>'quote_policy_storage')::numeric,             quote_policy_storage),
    quote_special_usa_account        = coalesce((p_constants->>'quote_special_usa_account')::numeric,        quote_special_usa_account),
    quote_china_export_docs          = coalesce((p_constants->>'quote_china_export_docs')::numeric,          quote_china_export_docs),
    quote_china_crane                = coalesce((p_constants->>'quote_china_crane')::numeric,                quote_china_crane),
    quote_china_logistics_commission = coalesce((p_constants->>'quote_china_logistics_commission')::numeric, quote_china_logistics_commission),
    quote_china_entry_docs           = coalesce((p_constants->>'quote_china_entry_docs')::numeric,           quote_china_entry_docs),
    quote_china_ga_percent           = coalesce((p_constants->>'quote_china_ga_percent')::numeric,           quote_china_ga_percent),
    quote_china_iva_percent          = coalesce((p_constants->>'quote_china_iva_percent')::numeric,          quote_china_iva_percent),
    quote_china_ice_percent          = coalesce((p_constants->>'quote_china_ice_percent')::numeric,          quote_china_ice_percent),
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values ('quote_constants_updated', auth.uid(), 'app_settings', p_constants);
end; $function$;

-- -----------------------------------------------------------------------------
-- Oportunidades
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_opportunity(p_lead_id uuid, p_vehicle_id uuid DEFAULT NULL::uuid, p_title text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_pipeline_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller   uuid := auth.uid();
  v_pipeline uuid;
  v_stage    uuid;
  v_id       uuid;
begin
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;
  if not public.can_access_lead(p_lead_id) then raise exception 'Sin acceso a este lead'; end if;

  if p_pipeline_id is not null then
    if not exists (select 1 from public.pipelines
                   where id = p_pipeline_id and owner_id = v_caller) then
      raise exception 'El embudo no te pertenece';
    end if;
    v_pipeline := p_pipeline_id;
  else
    select id into v_pipeline from public.pipelines
     where owner_id = v_caller and is_default limit 1;
    if v_pipeline is null then
      v_pipeline := public.seed_default_pipeline(v_caller);
    end if;
  end if;

  select id into v_stage from public.pipeline_stages
   where pipeline_id = v_pipeline and is_initial limit 1;
  if v_stage is null then
    select id into v_stage from public.pipeline_stages
     where pipeline_id = v_pipeline order by sort_order limit 1;
  end if;

  insert into public.opportunities
    (lead_id, vehicle_id, advisor_id, pipeline_id, stage_id, status, title, notes, created_by, last_activity_at)
  values
    (p_lead_id, p_vehicle_id, v_caller, v_pipeline, v_stage, 'open', p_title, p_notes, v_caller, now())
  returning id into v_id;

  if v_stage is not null then
    insert into public.opportunity_state_history (opportunity_id, to_state_id, changed_by, note)
    values (v_id, v_stage, v_caller, 'Oportunidad creada');
  end if;
  return v_id;
end; $function$;

CREATE OR REPLACE FUNCTION public.change_opportunity_stage(p_opportunity_id uuid, p_to_stage_id uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_opp        public.opportunities;
  v_stage      public.pipeline_stages;
  v_role       user_role := public.get_my_role();
  v_has_rules  boolean;
  v_allowed    boolean;
  v_new_status text;
begin
  perform public.assert_not_blocked();
  select * into v_opp from public.opportunities
   where id = p_opportunity_id and deleted_at is null;
  if not found then raise exception 'Oportunidad no encontrada'; end if;

  if v_role not in ('admin','owner') and v_opp.advisor_id <> auth.uid() then
    raise exception 'Solo el dueño de la oportunidad puede moverla';
  end if;

  select * into v_stage from public.pipeline_stages
   where id = p_to_stage_id and pipeline_id = v_opp.pipeline_id;
  if not found then raise exception 'La etapa no pertenece al embudo de la oportunidad'; end if;

  -- Reglas de transición (libres si el embudo no tiene ninguna)
  if v_opp.stage_id is not null and v_opp.stage_id <> p_to_stage_id then
    select exists (select 1 from public.pipeline_transitions
                   where pipeline_id = v_opp.pipeline_id) into v_has_rules;
    if v_has_rules then
      select exists (select 1 from public.pipeline_transitions
                     where pipeline_id   = v_opp.pipeline_id
                       and from_stage_id = v_opp.stage_id
                       and to_stage_id   = p_to_stage_id) into v_allowed;
      if not v_allowed then raise exception 'Transición no permitida en este embudo'; end if;
    end if;
  end if;

  v_new_status := case when v_stage.is_won  then 'won'
                       when v_stage.is_lost then 'lost'
                       else 'open' end;

  update public.opportunities
     set stage_id = p_to_stage_id, status = v_new_status, last_activity_at = now()
   where id = p_opportunity_id;

  insert into public.opportunity_state_history
    (opportunity_id, from_state_id, to_state_id, changed_by, note)
  values (p_opportunity_id, v_opp.stage_id, p_to_stage_id, auth.uid(), p_note);

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('lead_state_changed', auth.uid(), 'opportunities', p_opportunity_id,
          jsonb_build_object('stage_id', v_opp.stage_id, 'status', v_opp.status),
          jsonb_build_object('stage_id', p_to_stage_id, 'status', v_new_status, 'note', p_note));
end; $function$;

-- -----------------------------------------------------------------------------
-- Notificaciones
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  perform public.assert_not_blocked();
  update public.notifications
    set is_read = true, read_at = now()
    where id = p_notification_id
      and recipient_id = auth.uid();
end;
$function$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  perform public.assert_not_blocked();
  update public.notifications
    set is_read = true, read_at = now()
    where recipient_id = auth.uid() and not is_read;
end;
$function$;

-- -----------------------------------------------------------------------------
-- Lectura privilegiada
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_analytics(p_from timestamp with time zone DEFAULT (now() - '30 days'::interval), p_to timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_result jsonb;
begin
  perform public.assert_not_blocked();
  if public.get_my_role() <> 'owner' then raise exception 'Acceso denegado'; end if;

  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'leads', (select jsonb_build_object(
        'total', count(*),
        'prospects', count(*) filter (where type='prospect'),
        'clients', count(*) filter (where type='client'),
        'new', count(*) filter (where created_at between p_from and p_to))
      from public.leads where deleted_at is null),
    'opportunities', (select jsonb_build_object(
        'total', count(*),
        'open', count(*) filter (where status='open'),
        'won',  count(*) filter (where status='won'),
        'lost', count(*) filter (where status='lost'),
        'new',  count(*) filter (where created_at between p_from and p_to))
      from public.opportunities where deleted_at is null),
    'opportunities_by_stage', (select coalesce(jsonb_agg(jsonb_build_object(
        'stage_name', x.name, 'color', x.color, 'count', x.count)
        order by x.ord), '[]'::jsonb)
      from (select ps.name,
                   min(ps.color)      as color,
                   min(ps.sort_order) as ord,
                   count(o.id)::int   as count
            from public.pipeline_stages ps
            join public.opportunities o
              on o.stage_id = ps.id and o.deleted_at is null
            group by ps.name) x),
    'vehicles', (select jsonb_build_object(
        'total', count(*),
        'with_lead', count(*) filter (where current_lead_id is not null),
        'new', count(*) filter (where created_at between p_from and p_to))
      from public.vehicles where deleted_at is null),
    'vehicles_by_state', (select coalesce(jsonb_agg(jsonb_build_object(
        'state_id', x.id, 'state_name', x.name, 'color', x.color, 'count', x.count)
        order by x.sort_order), '[]'::jsonb)
      from (select vs.id, vs.name, vs.color, vs.sort_order, count(v.id)::int as count
            from public.vehicle_states vs
            left join public.vehicles v on v.current_state_id=vs.id and v.deleted_at is null
            group by vs.id, vs.name, vs.color, vs.sort_order) x),
    'payments', (select jsonb_build_object(
        'count', count(*),
        'total_usd', coalesce(sum(amount_usd),0),
        'total_bob', coalesce(sum(amount_bob),0),
        'confirmed', count(*) filter (where is_confirmed),
        'pending', count(*) filter (where not is_confirmed))
      from public.vehicle_payments
      where deleted_at is null and payment_date between p_from::date and p_to::date),
    'follow_ups', (select jsonb_build_object(
        'total', count(*),
        'period', count(*) filter (where created_at between p_from and p_to),
        'pending_reminders', count(*) filter (where is_reminder and not reminder_sent and reminder_at > now()))
      from public.follow_ups where deleted_at is null),
    'quotes', (select jsonb_build_object(
        'total', count(*),
        'period', count(*) filter (where created_at between p_from and p_to))
      from public.quotes),
    'advisors', (select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name,
        'leads_total', (select count(*) from public.lead_advisors la where la.advisor_id=p.id and la.revoked_at is null),
        'follow_ups_period', (select count(*) from public.follow_ups f
          where f.advisor_id=p.id and f.deleted_at is null and f.created_at between p_from and p_to),
        'payments_period', (select count(*) from public.vehicle_payments vp
          where vp.created_by=p.id and vp.deleted_at is null and vp.payment_date between p_from::date and p_to::date)))
      from public.profiles p where p.role='advisor' and p.is_active and not p.is_blocked)
  ) into v_result;
  return v_result;
end; $function$;

-- =============================================================================
-- ALCANCE: lo que esta migración NO toca
--
--   · El agujero de `anon` sobre las RPC (gate de rol NULL-inseguro). Es más
--     grave que este y va en su propia migración, con su propia verificación.
--   · get_lead_phone()/get_lead_phones() dentro de leads_safe (ver arriba).
--   · "profiles: owner editar" y "profiles: owner eliminar".
--   · El GRANT ALL … TO anon de las 56 tablas restantes de public.
-- =============================================================================
