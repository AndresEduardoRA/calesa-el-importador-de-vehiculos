-- =============================================================================
-- 20260803180000 — Cierre del EXECUTE de `anon` sobre las funciones
-- -----------------------------------------------------------------------------
-- Cierra la escalada de privilegios SIN AUTENTICACIÓN medida en la sesión
-- anterior y documentada en docs/rbac/README.md. Es el vector más grave que
-- destapó la auditoría.
--
-- Qué hace, en cuatro tramos:
--   1. Crea public.assert_authenticated() y lo antepone al guardia de bloqueo
--      en las mismas 28 funciones que ya tienen assert_not_blocked().
--   2. Revoca EXECUTE a `anon` sobre TODAS las funciones de `public`, y le
--      devuelve una sola: get_registration_open().
--   3. Corrige las ALTER DEFAULT PRIVILEGES para que las funciones, tablas y
--      secuencias NUEVAS no nazcan con privilegios para `anon`.
--   4. Revoca los GRANT de tabla y de secuencia que le quedaban a `anon`.
--
-- =============================================================================
-- EL AGUJERO, EN TRES PIEZAS
-- -----------------------------------------------------------------------------
-- PIEZA 1 — el GRANT. `anon` tenía EXECUTE sobre las 88 funciones de `public`
-- (77 de ellas SECURITY DEFINER, o sea que corren como `postgres`, que tiene
-- rolbypassrls).
--
-- PIEZA 2 — el gate que no protege. get_my_role() es
-- `select role from public.profiles where id = auth.uid()`, así que sin sesión
-- devuelve NULL. Y los gates están escritos así:
--
--     if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;
--
-- En SQL, `NULL not in ('admin','owner')` NO es true: es NULL. Y un IF con
-- condición NULL **no entra en la rama**. El raise no dispara y la función sigue
-- de largo. Lo mismo con los gates de identidad (`if p_user_id = auth.uid()`) y
-- con los predicados: can_access_lead() devuelve NULL para anon, y
-- `if not can_access_lead(...) then raise` tampoco dispara — por ahí entraba
-- rotate_lead_portal_password().
--
-- Derivado sobre las 88 funciones: **26 tenían un gate de rol o de identidad
-- NULL-inseguro y ninguna defensa previa**; otras 13 lo tenían pero se salvaban
-- por un `if auth.uid() is null then raise` o un `select … into v_caller from
-- profiles … if not found then raise`.
--
-- PIEZA 3 — el privilegio por defecto. El schema trae
-- `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon`,
-- así que **cada función nueva nace con el agujero**. Sin corregir esto, la
-- Fase 5 de RBAC lo reintroduce sola.
--
-- Medido antes de esta migración (sección `anon_rpc` del baseline): de 18 RPC
-- sondeadas como `anon`, **15 se ejecutaban enteras**, entre ellas
-- set_user_role(), set_user_blocked(), update_quote_constants(),
-- rotate_lead_portal_password(), share_lead() y get_analytics(). Un POST a
-- /rest/v1/rpc/get_analytics con la clave anon y sin cabecera Authorization
-- devolvía el negocio completo, y set_user_role(<uuid>,'owner') era una escalada
-- a dueño sin autenticarse.
--
-- =============================================================================
-- POR QUÉ REVOCAR **Y ADEMÁS** BLINDAR
-- -----------------------------------------------------------------------------
-- Ninguna de las dos cosas sola alcanza:
--
--   · Solo revocar deja 26 funciones frágiles ante cualquier ruta futura que las
--     alcance sin sesión, y ante un GRANT que alguien reponga sin entender por
--     qué no estaba. El tramo 3 reduce ese riesgo pero no lo elimina.
--   · Solo blindar deja concedido un privilegio que nadie necesita, y hace
--     depender la seguridad de que cada función futura se acuerde de blindarse.
--
-- El GRANT es el contrato; el guardia es la red.
--
-- =============================================================================
-- TRAMO 1 — assert_authenticated()
-- -----------------------------------------------------------------------------
-- POR QUÉ UN GUARDIA COMPARTIDO Y NO `coalesce` EN LOS 26 GATES
--
-- Se evaluaron las tres opciones:
--
--   (a) `if auth.uid() is null then raise` al inicio de cada función. Cierra el
--       caso de anon, pero NO el del usuario autenticado sin fila en `profiles`
--       —el huérfano de 20260803150000—, que también hace NULL a get_my_role().
--   (b) Reescribir los 26 gates con `coalesce(v_role in (…), false)`. Ataca la
--       causa raíz, pero son 26 reescrituras a mano de expresiones de
--       autorización: es exactamente el tipo de cambio que introduce un bug
--       mientras arregla otro, y no deja nada que grepear.
--   (c) Un guardia compartido.
--
-- Se eligió (c) con una vuelta de tuerca que le da el alcance de (b):
-- **assert_authenticated() exige que haya llamante Y que tenga perfil.**
--
-- Eso importa porque `profiles.role` es NOT NULL. Si la función pasó el
-- guardia, entonces existe la fila y por lo tanto **get_my_role() no puede ser
-- NULL**, y los gates `not in (…)` que le siguen vuelven a ser sanos sin
-- tocarlos. Se arregla la causa raíz sin reescribir 26 expresiones.
--
-- Además queda en un solo lugar, es auditable de un vistazo
-- (`select proname from pg_proc where prosrc like '%assert_authenticated%'`) y
-- sigue el precedente de assert_not_blocked(), así que el preámbulo de dos
-- líneas se lee como una unidad.
--
-- ⚠ ORDEN: assert_authenticated() va PRIMERO. "No hay sesión" y "tu cuenta está
-- bloqueada" son respuestas distintas, y la segunda filtraría que el uid existe.
--
-- ⚠ NO ES EL MISMO CONJUNTO QUE assert_not_blocked(), aunque coincida.
-- El conjunto de esta migración se derivó por separado: son las funciones
-- SECURITY DEFINER, no-trigger, que deciden por rol o identidad del llamante y
-- que **nunca corren sin usuario**. Da 28, las mismas — no por asumirlo, sino
-- porque las 18 no-predicado del grupo vulnerable son un subconjunto de esas 28,
-- y las 10 restantes ya denegaban por su cuenta y ganan el preámbulo uniforme
-- para que el invariante no dependa del chequeo ad-hoc de cada una.
--
-- QUÉ QUEDA FUERA, Y POR QUÉ (verificado función por función)
--
--   · Los 8 predicados de RLS del grupo vulnerable: get_my_role,
--     can_access_lead, can_access_contact_company, can_access_vehicle_logistics,
--     is_event_creator, is_event_recipient, is_lead_owner, owns_pipeline. Las
--     políticas los evalúan POR FILA: si lanzaran, un SELECT devolvería error en
--     vez de cero filas y la app pasaría de degradar a tirar 500. Y get_my_role()
--     lee `profiles`, que es lo que el guardia mismo lee: meterlo ahí es una
--     recursión. Para ellos el arreglo es el REVOKE del tramo 2 — sin EXECUTE,
--     `anon` no los alcanza, y las políticas que los usan solo se evalúan sobre
--     tablas a las que `anon` ya no tiene GRANT.
--   · Los 21 triggers: corren sin usuario en semillas, migraciones y pg_cron.
--   · Los trabajos de pg_cron y los fan-outs de notificación
--     (process_ended_auctions, notify_auctions_ending_soon, notify_customs_tax_due,
--     notify_shipment_eta_due, notify_stalled_logistics_vehicles,
--     notify_auction_ended, notify_vehicle_state_change,
--     notify_duplicate_lead_attempt, get_owner_id, seed_default_pipeline).
--     **Son exactamente los que assert_not_blocked() dejó transparentes a
--     propósito**, y por el mismo motivo no reciben este guardia: lanzarían en
--     horario de cron.
--   · get_lead_phone / get_lead_phones: corren DENTRO de la vista leads_safe,
--     donde un raise convierte el enmascarado por columna en un error de la
--     consulta entera. Los cubre el REVOKE.
--   · get_registration_open: es la única de la lista blanca (ver tramo 2).
--   · check_lead_phone, create_lead, update_lead_phone: ya hacen
--     `select … into v_caller_p from profiles … if not found then raise`, que es
--     literalmente lo que hace el guardia. Se dejan como están.
-- =============================================================================

create or replace function "public"."assert_authenticated"()
  returns void
  language plpgsql
  stable
  security definer
  set search_path = "public"
as $$
declare
  v_exists boolean;
begin
  -- Dos condiciones, no una. Ver la cabecera de 20260803180000:
  --   · sin auth.uid() no hay llamante — es el caso de `anon`;
  --   · con auth.uid() pero sin fila en profiles, get_my_role() devuelve NULL
  --     igual, y los gates `not in (...)` vuelven a no disparar. Exigir el
  --     perfil es lo que hace que, pasado este punto, get_my_role() NO PUEDA
  --     ser NULL (profiles.role es NOT NULL).
  if "auth"."uid"() is null then
    raise exception 'No autenticado.' using errcode = '42501';
  end if;

  select exists (
    select 1 from "public"."profiles" "p" where "p"."id" = "auth"."uid"()
  ) into v_exists;

  if not v_exists then
    raise exception 'No autenticado: el usuario no tiene perfil.'
      using errcode = '42501';
  end if;
end;
$$;

comment on function "public"."assert_authenticated"() is
  'Lanza 42501 si no hay auth.uid() o si el uid no tiene fila en profiles. Lo '
  'segundo no es un detalle: profiles.role es NOT NULL, asi que pasado este '
  'guardia get_my_role() no puede ser NULL, y los gates escritos como '
  '"if v_role not in (...) then raise" vuelven a ser sanos sin reescribirlos. '
  'Va SIEMPRE antes de assert_not_blocked(). Ver 20260803180000.';

-- -----------------------------------------------------------------------------
-- Las 28 funciones. Cuerpos idénticos salvo la línea nueva del guardia,
-- insertada justo encima de la de assert_not_blocked().
-- -----------------------------------------------------------------------------
-- --------------------------------------------------------------------------
-- Usuarios y permisos
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_user_role(p_user_id uuid, p_role user_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller_role user_role := public.get_my_role();
  v_old_role    user_role;
begin
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Vehiculos
-- --------------------------------------------------------------------------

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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Reservas y pagos
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_reservation(p_vehicle_id uuid, p_lead_id uuid, p_deposit_usd numeric DEFAULT NULL::numeric, p_deposit_bob numeric DEFAULT NULL::numeric, p_method payment_method DEFAULT 'cash'::payment_method, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_caller uuid := auth.uid(); v_id uuid;
begin
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Leads
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.share_lead(p_lead_id uuid, p_advisor_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Cotizaciones
-- --------------------------------------------------------------------------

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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Oportunidades
-- --------------------------------------------------------------------------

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
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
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

-- --------------------------------------------------------------------------
-- Notificaciones
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
begin
  perform public.assert_authenticated();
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
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  update public.notifications
    set is_read = true, read_at = now()
    where recipient_id = auth.uid() and not is_read;
end;
$function$;

-- --------------------------------------------------------------------------
-- Lectura privilegiada
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_analytics(p_from timestamp with time zone DEFAULT (now() - '30 days'::interval), p_to timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_result jsonb;
begin
  perform public.assert_authenticated();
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
-- TRAMO 2 — REVOKE EXECUTE a `anon`, con una sola excepción
-- -----------------------------------------------------------------------------
-- LA LISTA BLANCA, Y CÓMO SE DERIVÓ
--
-- Se buscaron en el frontend las llamadas RPC que ocurren ANTES de autenticarse.
-- De los 53 puntos con `.rpc(` en `src/`, **exactamente uno** corre sin sesión:
--
--   src/app/(auth)/auth/login/page.tsx → supabase.rpc('get_registration_open')
--
-- Es un Server Component que primero hace `auth.getUser()` y **redirige a
-- /dashboard si hay usuario**: cuando llega a la RPC, por construcción no hay
-- sesión, así que corre como `anon`. Alimenta el bloque "Registros nuevos
-- cerrados" del formulario de acceso. **Revocarle el EXECUTE rompe el login.**
--
-- Todos los demás `.rpc(` viven en `queries/` ('server-only') y `actions/`
-- ('use server'), bajo rutas que cuelgan de (dashboard)/layout.tsx o
-- (editor)/layout.tsx, que llaman a requireProfile().
--
-- Lo que NO necesita EXECUTE aunque lo parezca:
--   · handle_new_user() y block_signup_when_closed(). Son triggers de
--     auth.users, y quien inserta ahí es GoTrue como `supabase_auth_admin`, no
--     `anon`. Además PostgreSQL comprueba el EXECUTE de una función de trigger
--     al CREATE TRIGGER, no cada vez que dispara.
--   · Los flujos de login/registro/OAuth: van a GoTrue (/auth/v1/…), no a
--     PostgREST.
--
-- authenticate_lead(): era el login del portal de clientes, que se borró entero
-- en c74af7b junto con /cliente. Hoy no la llama ni un `.ts` ni otra función:
-- está HUÉRFANA. Se le revoca el EXECUTE como a todas. No se elimina en esta
-- migración — ver la nota de alcance al final.
--
-- ⚠ HAY QUE REVOCAR A `PUBLIC`, NO SOLO A `anon`. Es el detalle que hace que
-- este tramo funcione o no haga absolutamente nada.
--
-- PostgreSQL concede `EXECUTE` a **PUBLIC** por defecto en toda función nueva, y
-- `anon` es parte de PUBLIC. En esta base, 88 de las 89 funciones de `public`
-- tienen el término `=X/postgres` en su ACL, que es precisamente ese grant a
-- PUBLIC. Un `REVOKE … FROM anon` quita el término `anon=X/postgres` y deja el
-- de PUBLIC intacto: `has_function_privilege('anon', …, 'EXECUTE')` sigue dando
-- true y no se cierra nada. Medido: tras revocar solo a `anon`, las 89 seguían
-- siendo ejecutables por `anon`.
--
-- Se revoca a los dos: a PUBLIC (que es lo que cierra el agujero) y a `anon`
-- (para que no quede un término explícito huérfano en la ACL).
--
-- QUIÉN PIERDE ACCESO AL REVOCAR A PUBLIC, verificado uno por uno:
--   · `authenticated` tiene grant explícito en 88 de 89 → no pierde nada.
--   · `service_role` tiene grant explícito en las 89 → no pierde nada.
--   · `postgres` es el dueño → no pierde nada. pg_cron corre sus 5 jobs
--     `username = postgres`, así que los trabajos programados tampoco.
--   · `supabase_auth_admin` dispara los triggers de auth.users, pero PostgreSQL
--     comprueba el EXECUTE de una función de trigger al CREATE TRIGGER, no en
--     cada disparo.
--   · La única excepción es notify_duplicate_lead_attempt(), cuya ACL es
--     `{=X/postgres, postgres=X/postgres, service_role=X/postgres}`: **no tiene
--     término para `authenticated`**, así que hoy la alcanza solo por PUBLIC. No
--     la llama ningún `.rpc()` del frontend —solo create_lead() por dentro, que
--     corre como postgres— pero se le concede a `authenticated` de forma
--     explícita para no cambiar de refilón lo que un autenticado podía hacer.
--     (Que reciba `p_caller` por parámetro, y por lo tanto sea suplantable, es
--     un problema aparte y anotado.)
revoke execute on all functions in schema "public" from public;
revoke execute on all routines  in schema "public" from public;
revoke execute on all functions in schema "public" from "anon";
revoke execute on all routines  in schema "public" from "anon";

grant execute on function "public"."get_registration_open"() to "anon";
grant execute on function "public"."notify_duplicate_lead_attempt"("uuid", "uuid")
  to "authenticated";

comment on function "public"."get_registration_open"() is
  'UNICA funcion de public con EXECUTE para anon. La consulta la pagina de '
  'login (src/app/(auth)/auth/login/page.tsx) antes de que exista sesion, para '
  'saber si mostrar el alta. Si se le revoca el EXECUTE, el login se rompe. '
  'Ver 20260803180000.';

-- =============================================================================
-- TRAMO 3 — las ALTER DEFAULT PRIVILEGES
-- -----------------------------------------------------------------------------
-- Sin esto el arreglo tiene fecha de vencimiento: el schema trae
-- `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS/TABLES/
-- SEQUENCES TO anon`, así que **cada objeto nuevo nace con el agujero** y la
-- Fase 5 de RBAC lo reintroduciría sola.
--
-- Las default privileges se guardan POR ROL QUE CREA. En esta base hay dos
-- entradas para el schema `public`: una de `postgres` y otra de
-- `supabase_admin`. **Las migraciones y las semillas corren como `postgres`**
-- (los dueños de las 88 funciones y de las 57 tablas son `postgres`), así que la
-- que gobierna lo que este proyecto crea es la de `postgres`, y es la que se
-- corrige acá. La de `supabase_admin` gobierna objetos internos de Supabase, no
-- es de `postgres` alterarla, y de hecho `postgres` no es miembro de
-- `supabase_admin`.
-- ⚠ También acá hay que revocar a PUBLIC. Medido: con el default acl de
-- `postgres` en `{postgres=X, authenticated=X, service_role=X}` —o sea, sin
-- término para PUBLIC— una función creada en `public` igual nace con
-- `=X/postgres`. Es que ALTER DEFAULT PRIVILEGES no reemplaza el default
-- interno de PostgreSQL (EXECUTE a PUBLIC en funciones): hay que revocarlo
-- explícitamente para que quede registrado en negativo.
--
-- Para TABLES y SEQUENCES no hace falta: el default interno de PostgreSQL no le
-- concede nada a PUBLIC. Verificado creando una tabla de sonda, que nace con
-- `{postgres=…, authenticated=…, service_role=…}` y sin término de PUBLIC.
alter default privileges for role "postgres" in schema "public"
  revoke execute on functions from public;
alter default privileges for role "postgres" in schema "public"
  revoke execute on functions from "anon";
alter default privileges for role "postgres" in schema "public"
  revoke all on tables from "anon";
alter default privileges for role "postgres" in schema "public"
  revoke all on sequences from "anon";

-- `authenticated` y `service_role` conservan sus default privileges: los
-- necesitan, y RLS sigue siendo su candado.

-- =============================================================================
-- TRAMO 4 — los GRANT de tabla y de secuencia que le quedaban a `anon`
-- -----------------------------------------------------------------------------
-- 20260803150000 y 20260803160000 revocaron los de `profiles`, `vehicles`,
-- `vehicle_states` y `vehicle_state_transitions` — las cuatro tablas que tenían
-- una política que alcanzaba a `anon`. Quedaban **55 tablas (y vistas) con
-- GRANT ALL a `anon` y CERO políticas que lo respaldaran**.
--
-- Es inofensivo mientras RLS deniegue por defecto, pero:
--   · **TRUNCATE no está sujeto a RLS en absoluto.** Ahí el GRANT es el único
--     control que existe.
--   · Una política nueva `TO public` —el error que ya apareció tres veces en
--     este mismo bloque de migraciones— lo reabre entero.
--
-- VERIFICADO ANTES DE APLICAR: `authenticated` tiene GRANT propios sobre las 59
-- tablas y vistas de `public`, y **no es miembro de `anon`** (el único miembro
-- de `anon` es `authenticator`, que hace SET ROLE). Revocarle a `anon` no le
-- quita nada a `authenticated`.
revoke all on all tables    in schema "public" from "anon";
revoke all on all sequences in schema "public" from "anon";

-- =============================================================================
-- LO QUE ESTA MIGRACIÓN NO TOCA, Y POR QUÉ
--
--   · El schema `storage`. `anon` conserva sus GRANT y las dos políticas
--     `TO public` que tiene ahí (`avatars_select_public`, `catalog_select_public`)
--     son deliberadas: sirven los dos buckets marcados `public = true`, que es
--     de donde salen los avatares y las imágenes del catálogo. Tocarlo rompe
--     imágenes visibles.
--   · authenticate_lead(). Se le revoca el EXECUTE, pero no se elimina: borrar
--     una función es irreversible desde el schema y merece confirmarse aparte.
--   · Los gates `not in (…)` de las 26 funciones no se reescribieron con
--     coalesce; assert_authenticated() los vuelve sanos por construcción. Ver la
--     cabecera.
--   · "profiles: owner editar" y "profiles: owner eliminar".
--   · Las default privileges de `supabase_admin`.
-- =============================================================================
