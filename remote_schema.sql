


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA "public";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."catalog_fuel_type" AS ENUM (
    'gasoline',
    'hybrid',
    'plugin_hybrid',
    'diesel',
    'electric',
    'other'
);


ALTER TYPE "public"."catalog_fuel_type" OWNER TO "postgres";


CREATE TYPE "public"."event_visibility" AS ENUM (
    'private',
    'public',
    'selected'
);


ALTER TYPE "public"."event_visibility" OWNER TO "postgres";


CREATE TYPE "public"."follow_up_status" AS ENUM (
    'pending',
    'completed',
    'cancelled'
);


ALTER TYPE "public"."follow_up_status" OWNER TO "postgres";


CREATE TYPE "public"."follow_up_type" AS ENUM (
    'meeting',
    'call',
    'whatsapp',
    'email',
    'visit',
    'note',
    'other'
);


ALTER TYPE "public"."follow_up_type" OWNER TO "postgres";


CREATE TYPE "public"."follow_up_visibility" AS ENUM (
    'private',
    'public'
);


ALTER TYPE "public"."follow_up_visibility" OWNER TO "postgres";


CREATE TYPE "public"."lead_origin" AS ENUM (
    'facebook',
    'instagram',
    'tiktok',
    'x',
    'whatsapp',
    'youtube',
    'referido',
    'paracaidista'
);


ALTER TYPE "public"."lead_origin" OWNER TO "postgres";


CREATE TYPE "public"."lead_type" AS ENUM (
    'lead',
    'prospect',
    'client'
);


ALTER TYPE "public"."lead_type" OWNER TO "postgres";


CREATE TYPE "public"."log_action" AS ENUM (
    'lead_created',
    'lead_updated',
    'lead_deleted',
    'lead_transferred',
    'lead_shared',
    'lead_unshared',
    'lead_state_changed',
    'lead_password_changed',
    'lead_viewed_profile',
    'follow_up_created',
    'follow_up_updated',
    'follow_up_deleted',
    'vehicle_created',
    'vehicle_updated',
    'vehicle_deleted',
    'vehicle_state_changed',
    'vehicle_lead_linked',
    'vehicle_lead_unlinked',
    'vehicle_payment_created',
    'vehicle_payment_updated',
    'vehicle_payment_deleted',
    'quote_created',
    'quote_viewed',
    'state_created',
    'state_updated',
    'state_deleted',
    'transition_created',
    'transition_deleted',
    'event_created',
    'event_updated',
    'event_deleted',
    'user_blocked',
    'user_unblocked',
    'user_role_changed',
    'profile_updated',
    'login',
    'logout',
    'quote_constants_updated',
    'tag_created',
    'tag_updated',
    'tag_deleted',
    'lead_tagged',
    'lead_untagged'
);


ALTER TYPE "public"."log_action" OWNER TO "postgres";


CREATE TYPE "public"."notification_type" AS ENUM (
    'auction_ended',
    'auction_ending_soon',
    'vehicle_state_changed',
    'lead_state_changed',
    'lead_inactive',
    'payment_confirmed',
    'follow_up_reminder',
    'lead_shared',
    'general'
);


ALTER TYPE "public"."notification_type" OWNER TO "postgres";


CREATE TYPE "public"."payment_method" AS ENUM (
    'cash',
    'transfer',
    'card',
    'check',
    'other'
);


ALTER TYPE "public"."payment_method" OWNER TO "postgres";


CREATE TYPE "public"."sale_status" AS ENUM (
    'FUTURE',
    'PRE_BID',
    'LIVE',
    'SOLD',
    'NO_SALE',
    'PENDING',
    'CANCELLED',
    'UNKNOWN'
);


ALTER TYPE "public"."sale_status" OWNER TO "postgres";


CREATE TYPE "public"."transmission_type" AS ENUM (
    'automatic',
    'manual',
    'cvt',
    'other'
);


ALTER TYPE "public"."transmission_type" OWNER TO "postgres";


CREATE TYPE "public"."user_role" AS ENUM (
    'owner',
    'admin',
    'advisor'
);


ALTER TYPE "public"."user_role" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_lead   public.leads;
  v_caller uuid := auth.uid();
begin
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
$$;


ALTER FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."assign_creator_seq"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if new.creator_seq is null then
    -- Serializa la numeración por creador para evitar choques en concurrencia.
    -- El lock se libera automáticamente al terminar la transacción.
    perform pg_advisory_xact_lock(
      hashtext('lead_creator_seq'),
      hashtext(new.created_by::text)
    );

    select coalesce(max(creator_seq), 0) + 1
      into new.creator_seq
      from public.leads
      where created_by = new.created_by;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."assign_creator_seq"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."authenticate_lead"("p_phone" "text", "p_password" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $_$
declare
  v_lead public.leads;
begin
  select * into v_lead
  from public.leads
  where primary_phone = p_phone and deleted_at is null;

  if not found then
    -- FIX [K]: salt bcrypt válido (22 chars de base64 tras el prefijo)
    -- $2a$08$ + 22 chars = salt completo, evita timing attack
    perform crypt(p_password, '$2a$08$dummysaltfortimingatk00');
    return null;
  end if;

  if v_lead.portal_password_expires_at < now() then
    return null;
  end if;

  if v_lead.portal_password_hash = crypt(p_password, v_lead.portal_password_hash) then
    insert into public.audit_logs (action, actor_lead_id, target_table, target_id)
    values ('lead_viewed_profile', v_lead.id, 'leads', v_lead.id);
    return v_lead.id;
  end if;

  return null;
end;
$_$;


ALTER FUNCTION "public"."authenticate_lead"("p_phone" "text", "p_password" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."block_signup_when_closed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  registration_enabled boolean;
  user_exists_in_auth  boolean;
BEGIN
  -- Si el usuario YA existe en auth.users, es un login/update, no registro
  SELECT EXISTS (
    SELECT 1 FROM auth.users WHERE id = NEW.id
  ) INTO user_exists_in_auth;

  IF user_exists_in_auth THEN
    RETURN NEW;
  END IF;

  -- Es un registro nuevo — verificar si está abierto
  SELECT registration_open
  INTO registration_enabled
  FROM public.app_settings
  WHERE id = 1;

  -- NULL-safe: si no hay config, bloquear por precaución
  IF COALESCE(registration_enabled, false) = true THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'registration_closed';
END;
$$;


ALTER FUNCTION "public"."block_signup_when_closed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select public.get_my_role() in ('admin','owner')
     and exists (
       select 1 from public.contact_companies c
       where c.id = p_company_id
         and (c.visibility = 'shared' or c.owner_id = auth.uid())
     );
$$;


ALTER FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select exists (
    select 1 from public.contact_people p
    where p.id = p_person_id
      and public.can_access_contact_company(p.company_id)
  );
$$;


ALTER FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select
    (select role from public.profiles where id = auth.uid()) in ('admin', 'owner')
    or exists (
      select 1 from public.lead_advisors
      where lead_id   = p_lead_id
        and advisor_id = auth.uid()
        and revoked_at is null
    );
$$;


ALTER FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_opp        public.opportunities;
  v_stage      public.pipeline_stages;
  v_role       user_role := public.get_my_role();
  v_has_rules  boolean;
  v_allowed    boolean;
  v_new_status text;
begin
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
end; $$;


ALTER FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
begin
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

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
$$;


ALTER FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_lead_phone"("p_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    AS $$
declare
  v_caller_p public.profiles;
  v_existing public.leads;
  v_creator  public.profiles;
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;

  -- Mismos controles de permiso que create_lead
  select * into v_caller_p from public.profiles where id = auth.uid();
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  -- Normalización mínima (vacío -> inválido)
  if p_phone is null or btrim(p_phone) = '' then
    return jsonb_build_object('available', false, 'reason', 'empty');
  end if;

  -- ¿Existe un lead ACTIVO con ese teléfono principal? (misma regla que el índice único)
  select * into v_existing
  from public.leads
  where primary_phone = p_phone and deleted_at is null
  limit 1;

  if not found then
    return jsonb_build_object('available', true);
  end if;

  -- Ocupado: devolver solo lo necesario para el mensaje (sin exponer el teléfono)
  select * into v_creator from public.profiles where id = v_existing.created_by;

  return jsonb_build_object(
    'available', false,
    'reason', 'duplicate',
    'existing_lead', jsonb_build_object(
      'id',        v_existing.id,
      'full_name', v_existing.full_name,
      'type',      v_existing.type
    ),
    'creator', jsonb_build_object(
      'id',        v_creator.id,
      'full_name', v_creator.full_name
    ),
    -- true si el llamante ya tiene acceso a ese lead (puede abrirlo en vez de recrearlo)
    'is_mine', public.can_access_lead(v_existing.id)
  );
end; $$;


ALTER FUNCTION "public"."check_lead_phone"("p_phone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_res public.vehicle_reservations; v_loser record; v_pay_id uuid;
begin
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
end; $$;


ALTER FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type", "p_address" "text" DEFAULT NULL::"text", "p_age" integer DEFAULT NULL::integer, "p_notes" "text" DEFAULT NULL::"text", "p_city" "text" DEFAULT NULL::"text", "p_country" "text" DEFAULT 'Bolivia'::"text", "p_gender" "text" DEFAULT NULL::"text", "p_origin" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_caller_p public.profiles;
  v_existing public.leads;
  v_new_lead public.leads;
begin
  if v_caller is null then raise exception 'No autenticado'; end if;
  select * into v_caller_p from public.profiles where id = v_caller;
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  if p_origin is not null and p_origin not in
     ('facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista') then
    raise exception 'Origen inválido: %', p_origin;
  end if;

  select * into v_existing from public.leads
   where primary_phone = p_primary_phone and deleted_at is null limit 1;
  if found then return public.notify_duplicate_lead_attempt(v_existing.id, v_caller); end if;

  begin
    insert into public.leads
      (full_name, primary_phone, type, address, age, notes, city, country, gender, origin, created_by)
    values
      (p_full_name, p_primary_phone, p_type, p_address, p_age, p_notes, p_city, p_country, p_gender,
       p_origin::public.lead_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true,
    'lead', to_jsonb(v_new_lead) - 'portal_password_hash' - 'portal_password_expires_at');
end; $$;


ALTER FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_lead_opportunity"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_pipeline uuid; v_stage uuid; v_opp_id uuid;
begin
  select id into v_pipeline from public.pipelines
   where owner_id = new.created_by and is_default limit 1;
  if v_pipeline is null then
    v_pipeline := public.seed_default_pipeline(new.created_by);
  end if;

  select id into v_stage from public.pipeline_stages
   where pipeline_id = v_pipeline and is_initial limit 1;

  insert into public.opportunities
    (lead_id, advisor_id, pipeline_id, stage_id, status, created_by, last_activity_at)
  values (new.id, new.created_by, v_pipeline, v_stage, 'open', new.created_by, now())
  returning id into v_opp_id;

  if v_stage is not null then
    insert into public.opportunity_state_history (opportunity_id, to_state_id, changed_by, note)
    values (v_opp_id, v_stage, new.created_by, 'Oportunidad creada');
  end if;
  return null;
end; $$;


ALTER FUNCTION "public"."create_lead_opportunity"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_lead_owner_advisor"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into public.lead_advisors (
    lead_id,
    advisor_id,
    access_type
  )
  values (
    new.id,
    new.created_by,
    'owner'
  );

  return null;
end;
$$;


ALTER FUNCTION "public"."create_lead_owner_advisor"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid" DEFAULT NULL::"uuid", "p_title" "text" DEFAULT NULL::"text", "p_notes" "text" DEFAULT NULL::"text", "p_pipeline_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_pipeline uuid;
  v_stage    uuid;
  v_id       uuid;
begin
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
end; $$;


ALTER FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric DEFAULT NULL::numeric, "p_deposit_bob" numeric DEFAULT NULL::numeric, "p_method" "public"."payment_method" DEFAULT 'cash'::"public"."payment_method", "p_reference" "text" DEFAULT NULL::"text", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_caller uuid := auth.uid(); v_id uuid;
begin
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
end; $$;


ALTER FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_quote"("p_quote_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
BEGIN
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
$$;


ALTER FUNCTION "public"."delete_quote"("p_quote_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_c public.quote_comments; v_role user_role := public.get_my_role();
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  select * into v_c from public.quote_comments where id = p_comment_id;
  if not found then raise exception 'Comentario no encontrado'; end if;
  if v_c.author_id <> auth.uid() and v_role not in ('admin','owner') then
    raise exception 'Sin permiso para eliminar este comentario';
  end if;

  update public.quote_comments
     set is_deleted = true, deleted_by = auth.uid(), deleted_at = now(), body = ''
   where id = p_comment_id;
end; $$;


ALTER FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_vehicle public.vehicles; v_role user_role := public.get_my_role();
begin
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
end; $$;


ALTER FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."f_unaccent"("text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  select public.unaccent('public.unaccent'::regdictionary, $1)
$_$;


ALTER FUNCTION "public"."f_unaccent"("text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_analytics"("p_from" timestamp with time zone DEFAULT ("now"() - '30 days'::interval), "p_to" timestamp with time zone DEFAULT "now"()) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_result jsonb;
begin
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
end; $$;


ALTER FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    AS $$
DECLARE
  v_phone text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;

  SELECT primary_phone INTO v_phone
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Solo ve el número completo quien tiene acceso activo en lead_advisors
  IF EXISTS (
    SELECT 1 FROM public.lead_advisors
    WHERE lead_id    = p_lead_id
      AND advisor_id = auth.uid()
      AND revoked_at IS NULL
  ) THEN
    RETURN v_phone;
  END IF;

  -- Todos los demás (incluyendo admin y owner) reciben número enmascarado
  RETURN public.mask_phone(v_phone);
END;
$$;


ALTER FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    AS $$
DECLARE
  v_full    boolean;
  v_primary text;
  v_aux     jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;

  SELECT primary_phone INTO v_primary
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Acceso completo SOLO si está en lead_advisors activo
  v_full := EXISTS (
    SELECT 1 FROM public.lead_advisors
    WHERE lead_id    = p_lead_id
      AND advisor_id = auth.uid()
      AND revoked_at IS NULL
  );

  SELECT jsonb_agg(jsonb_build_object(
    'id',    id,
    'phone', CASE WHEN v_full THEN phone ELSE public.mask_phone(phone) END,
    'label', label
  )) INTO v_aux
  FROM public.lead_phones
  WHERE lead_id = p_lead_id;

  RETURN jsonb_build_object(
    'primary',     CASE WHEN v_full THEN v_primary ELSE public.mask_phone(v_primary) END,
    'full_access', v_full,
    'aux',         COALESCE(v_aux, '[]'::jsonb)
  );
END;
$$;


ALTER FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_role"() RETURNS "public"."user_role"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select role from public.profiles where id = auth.uid();
$$;


ALTER FUNCTION "public"."get_my_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_owner_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select id from public.profiles
  where role = 'owner' and is_active and not is_blocked
  order by created_at asc
  limit 1;
$$;


ALTER FUNCTION "public"."get_owner_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_registration_open"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select registration_open
  from public.app_settings
  where id = 1
  limit 1;
$$;


ALTER FUNCTION "public"."get_registration_open"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select jsonb_build_object(
    'quote_id',       q.id,
    'kind',           q.kind,
    'total_usd',      q.computed_total_usd,
    'total_usd_blue', q.computed_total_usd_blue,
    'total_bob',      q.computed_total_bob,
    'total_unified',  q.computed_total_unified,
    'created_at',     q.created_at
  )
  from public.quotes q
  where q.vehicle_id = p_vehicle_id and q.status = 'active'
  order by q.created_at desc
  limit 1;
$$;


ALTER FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_event_creator"("p_event_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.events
    where id = p_event_id and created_by = auth.uid()
  );
$$;


ALTER FUNCTION "public"."is_event_creator"("p_event_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.event_recipients
    where event_id = p_event_id and advisor_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.lead_advisors
    WHERE lead_id    = p_lead_id
      AND advisor_id = auth.uid()
      AND access_type = 'owner'
      AND revoked_at IS NULL
  );
$$;


ALTER FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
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
end; $$;


ALTER FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_lead_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values (
      'lead_created', new.created_by, 'leads', new.id,
      (to_jsonb(new) - 'portal_password_hash' - 'portal_password_expires_at')
    );
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values (
      'lead_updated', auth.uid(), 'leads', new.id,
      (to_jsonb(old) - 'portal_password_hash' - 'portal_password_expires_at'),
      (to_jsonb(new) - 'portal_password_hash' - 'portal_password_expires_at')
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."log_lead_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_payment_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values (
      'vehicle_payment_created', new.created_by, 'vehicle_payments', new.id,
      jsonb_build_object(
        'vehicle_id', new.vehicle_id, 'lead_id', new.lead_id,
        'amount_usd', new.amount_usd, 'amount_bob', new.amount_bob,
        'concept', new.concept
      )
    );
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values ('vehicle_payment_updated', auth.uid(), 'vehicle_payments', new.id,
            to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."log_payment_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_quote_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('quote_created', new.created_by, 'quotes', new.id, to_jsonb(new));
  elsif tg_op = 'UPDATE' and new.view_count > old.view_count then
    insert into public.audit_logs (action, actor_id, target_table, target_id)
    values ('quote_viewed', auth.uid(), 'quotes', new.id);
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."log_quote_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_tag_assignment_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('lead_tagged', auth.uid(), 'leads', new.lead_id,
            jsonb_build_object('tag_id', new.tag_id));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('lead_untagged', auth.uid(), 'leads', old.lead_id,
            jsonb_build_object('tag_id', old.tag_id));
    return old;
  end if;
  return null;
end; $$;


ALTER FUNCTION "public"."log_tag_assignment_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_tag_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('tag_created', new.owner_id, 'lead_tags', new.id, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values ('tag_updated', auth.uid(), 'lead_tags', new.id, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data)
    values ('tag_deleted', auth.uid(), 'lead_tags', old.id, to_jsonb(old));
    return old;
  end if;
  return null;
end; $$;


ALTER FUNCTION "public"."log_tag_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_vehicle_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values ('vehicle_created', new.created_by, 'vehicles', new.id, to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values ('vehicle_updated', new.updated_by, 'vehicles', new.id, to_jsonb(old), to_jsonb(new));
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."log_vehicle_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_all_notifications_read"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  update public.notifications
    set is_read = true, read_at = now()
    where recipient_id = auth.uid() and not is_read;
end;
$$;


ALTER FUNCTION "public"."mark_all_notifications_read"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  update public.notifications
    set is_read = true, read_at = now()
    where id = p_notification_id
      and recipient_id = auth.uid();
end;
$$;


ALTER FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mask_phone"("p_phone" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
declare
  v_digits text := regexp_replace(p_phone, '[^0-9]', '', 'g');
  v_show   int  := 2;
  v_masked text;
begin
  if p_phone is null then return null; end if;
  v_masked := regexp_replace(p_phone, '[0-9]', '*', 'g');
  v_masked := overlay(
    v_masked
    placing right(v_digits, v_show)
    from (length(v_masked) - v_show + 1)
    for v_show
  );
  return v_masked;
end;
$$;


ALTER FUNCTION "public"."mask_phone"("p_phone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."normalize_catalog_custom_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if new.custom_fields is null then
    new.custom_fields := '{}'::jsonb;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."normalize_catalog_custom_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle public.vehicles;
  v_profile record;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id;

  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_profile.id,
      'auction_ended',
      'Subasta terminada',
      'La subasta del vehículo "' || v_vehicle.name ||
        '" (lote ' || v_vehicle.lot || ') ha concluido. Actualiza el resultado.',
      'vehicles',
      p_vehicle_id
    );
  end loop;

  if v_vehicle.created_by is not null then
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    select
      v_vehicle.created_by,
      'auction_ended',
      'Tu subasta ha terminado',
      'La subasta del vehículo "' || v_vehicle.name ||
        '" (lote ' || v_vehicle.lot || ') terminó. Registra si fue ganada o perdida.',
      'vehicles',
      p_vehicle_id
    where not exists (
      select 1 from public.profiles
      where id = v_vehicle.created_by and role in ('admin','owner')
    );
  end if;
end;
$$;


ALTER FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_auctions_ending_soon"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle record;
  v_profile record;
begin
  for v_vehicle in
    select v.*
    from public.vehicles v
    where v.auction_end_at between now() + interval '50 minutes'
                               and now() + interval '70 minutes'
      and v.deleted_at is null
  loop
    for v_profile in
      select id from public.profiles
      where role in ('admin','owner') and is_active and not is_blocked
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type = 'auction_ending_soon'
          and ref_id = v_vehicle.id
          and created_at > now() - interval '2 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id,
          'auction_ending_soon',
          'Subasta por terminar',
          'La subasta del vehículo "' || v_vehicle.name ||
            '" termina en menos de 1 hora.',
          'vehicles',
          v_vehicle.id
        );
      end if;
    end loop;

    if v_vehicle.created_by is not null then
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_vehicle.created_by
          and type = 'auction_ending_soon'
          and ref_id = v_vehicle.id
          and created_at > now() - interval '2 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        select
          v_vehicle.created_by,
          'auction_ending_soon',
          'Tu subasta termina pronto',
          'La subasta del vehículo "' || v_vehicle.name ||
            '" termina en menos de 1 hora.',
          'vehicles',
          v_vehicle.id
        where not exists (
          select 1 from public.profiles
          where id = v_vehicle.created_by and role in ('admin','owner')
        );
      end if;
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "public"."notify_auctions_ending_soon"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_existing  public.leads;
  v_creator   public.profiles;
  v_caller_p  public.profiles;
begin
  select * into v_existing from public.leads   where id = p_existing_lead_id;
  select * into v_creator  from public.profiles where id = v_existing.created_by;
  select * into v_caller_p from public.profiles where id = p_caller;

  -- Notificar al creador original (no a uno mismo) con anti-spam de 30 min
  if v_existing.created_by is distinct from p_caller then
    if not exists (
      select 1 from public.notifications
      where recipient_id = v_existing.created_by
        and ref_table    = 'leads'
        and ref_id       = v_existing.id
        and type         = 'general'
        and created_at   > now() - interval '30 minutes'
    ) then
      insert into public.notifications
        (recipient_id, type, title, body, ref_table, ref_id)
      values (
        v_existing.created_by,
        'general',
        'Alguien intentó registrar tu lead',
        coalesce(v_caller_p.full_name, 'Un asesor')
          || ' intentó registrar un lead con el teléfono de "'
          || v_existing.full_name || '", que ya está a tu nombre.',
        'leads',
        v_existing.id
      );
    end if;
  end if;

  return jsonb_build_object(
    'success', false,
    'error',   'duplicate_lead',
    'message',
      'Este teléfono ya pertenece al lead "' || v_existing.full_name
      || '", registrado por ' || coalesce(v_creator.full_name, 'otro asesor')
      || case
           when v_creator.phone is not null then ' (tel. ' || v_creator.phone || ')'
           when v_creator.email is not null then ' (' || v_creator.email || ')'
           else ''
         end || '.',
    'existing_lead', jsonb_build_object(
      'id',        v_existing.id,
      'full_name', v_existing.full_name,
      'type',      v_existing.type
    ),
    'creator', jsonb_build_object(
      'id',        v_creator.id,
      'full_name', v_creator.full_name,
      'phone',     v_creator.phone,
      'email',     v_creator.email
    )
  );
end;
$$;


ALTER FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_res public.vehicle_reservations; v_vehicle public.vehicles; v_advisor public.profiles; v_admin record;
begin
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
end; $$;


ALTER FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle   public.vehicles;
  v_to_name   text;
  v_from_name text;
  v_profile   record;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id;
  select name into v_to_name   from public.vehicle_states where id = p_to_state_id;
  select name into v_from_name from public.vehicle_states where id = p_from_state_id;

  for v_profile in
    select id from public.profiles
    where role in ('admin','owner') and is_active and not is_blocked
  loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_profile.id,
      'vehicle_state_changed',
      'Estado de vehículo actualizado',
      'El vehículo "' || v_vehicle.name || '" pasó de "' ||
        coalesce(v_from_name, 'Sin estado') || '" a "' || v_to_name || '".',
      'vehicles',
      p_vehicle_id
    );
  end loop;

  -- Notificar al creador si es advisor
  if v_vehicle.created_by is not null then
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    select
      v_vehicle.created_by,
      'vehicle_state_changed',
      'Tu vehículo cambió de estado',
      'El vehículo "' || v_vehicle.name || '" está ahora en "' || v_to_name || '".',
      'vehicles',
      p_vehicle_id
    where not exists (
      select 1 from public.profiles
      where id = v_vehicle.created_by and role in ('admin','owner')
    );
  end if;
end;
$$;


ALTER FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select exists (
    select 1 from public.pipelines
    where id = p_pipeline_id and owner_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prepare_lead"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_password text;
begin
  v_password := upper(
    substring(
      md5(random()::text || clock_timestamp()::text)
      for 8
    )
  );

  new.portal_password_hash :=
    crypt(v_password, gen_salt('bf', 8));

  new.portal_password_expires_at :=
    now() + interval '3 days';

  return new;
end;
$$;


ALTER FUNCTION "public"."prepare_lead"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_ended_auctions"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle record;
  v_owner_id uuid := public.get_owner_id();
begin
  for v_vehicle in
    select v.*
    from public.vehicles v
    where v.auction_end_at <= now()
      and v.auction_processed_at is null          -- FIX [L]: nunca reprocesar
      and v.auction_auto_state_id is not null
      and v.deleted_at is null
  loop
    if exists (
      select 1 from public.vehicle_state_transitions
      where from_state_id = v_vehicle.current_state_id
        and to_state_id   = v_vehicle.auction_auto_state_id
    ) then
      update public.vehicles
        set current_state_id   = v_vehicle.auction_auto_state_id,
            auction_processed_at = now(),          -- FIX [L]: marcar como procesado
            updated_by           = null
        where id = v_vehicle.id;

      insert into public.vehicle_state_history
        (vehicle_id, from_state_id, to_state_id, changed_by, note)
      values (
        v_vehicle.id,
        v_vehicle.current_state_id,
        v_vehicle.auction_auto_state_id,
        v_owner_id,                                -- FIX [D]: determinístico
        'Cambio automático al vencer la subasta'
      );

      insert into public.audit_logs
        (action, actor_id, target_table, target_id, old_data, new_data)
      values (
        'vehicle_state_changed',
        null,
        'vehicles',
        v_vehicle.id,
        jsonb_build_object('state_id', v_vehicle.current_state_id),
        jsonb_build_object(
          'state_id', v_vehicle.auction_auto_state_id,
          'note', 'Automático: subasta concluida'
        )
      );

      perform public.notify_auction_ended(v_vehicle.id);
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "public"."process_ended_auctions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller_role user_role := public.get_my_role();
  v_to uuid; v_lead record; v_count int := 0;
begin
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
end; $$;


ALTER FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_res public.vehicle_reservations; v_pay_id uuid;
begin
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
end; $$;


ALTER FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_quote public.quotes; v_admin record;
begin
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
end; $$;


ALTER FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rotate_lead_portal_password"("p_lead_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_password text;
begin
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
$$;


ALTER FUNCTION "public"."rotate_lead_portal_password"("p_lead_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."lead_advisors" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "advisor_id" "uuid" NOT NULL,
    "access_type" "text" NOT NULL,
    "shared_by" "uuid",
    "acquired_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by" "uuid",
    CONSTRAINT "lead_advisors_access_type_check" CHECK (("access_type" = ANY (ARRAY['owner'::"text", 'shared'::"text", 'inactivity'::"text"])))
);


ALTER TABLE "public"."lead_advisors" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_advisors" IS 'Controla qué asesores tienen acceso a qué leads y cómo lo obtuvieron';



CREATE TABLE IF NOT EXISTS "public"."leads" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "full_name" "text" NOT NULL,
    "primary_phone" "text" NOT NULL,
    "type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type" NOT NULL,
    "address" "text",
    "age" integer,
    "notes" "text",
    "portal_password_hash" "text",
    "portal_password_expires_at" timestamp with time zone,
    "created_by" "uuid" NOT NULL,
    "last_follow_up_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "creator_seq" integer,
    "city" "text",
    "country" "text" DEFAULT 'Bolivia'::"text",
    "gender" "text",
    "origin" "public"."lead_origin",
    CONSTRAINT "leads_gender_check" CHECK ((("gender" IS NULL) OR ("gender" = ANY (ARRAY['female'::"text", 'male'::"text", 'other'::"text", 'unspecified'::"text"]))))
);


ALTER TABLE "public"."leads" OWNER TO "postgres";


COMMENT ON TABLE "public"."leads" IS 'Leads: prospectos y clientes';



COMMENT ON COLUMN "public"."leads"."primary_phone" IS 'Teléfono principal. SIEMPRE usar leads_safe o get_lead_phone() en el cliente, nunca exponer directo.';



COMMENT ON COLUMN "public"."leads"."creator_seq" IS 'Número secuencial del lead por asesor creador (created_by), por orden de creación. Estable; puede tener huecos si se borran leads.';



COMMENT ON COLUMN "public"."leads"."city" IS 'Ciudad del lead';



COMMENT ON COLUMN "public"."leads"."country" IS 'País del lead (default Bolivia)';



COMMENT ON COLUMN "public"."leads"."gender" IS 'female | male | other | unspecified';



COMMENT ON COLUMN "public"."leads"."origin" IS 'Red social de origen del lead: facebook | instagram | tiktok | x | whatsapp | youtube. NULL = sin especificar.';



CREATE OR REPLACE VIEW "public"."leads_safe" WITH ("security_invoker"='true') AS
 SELECT "id",
    "full_name",
    "public"."get_lead_phone"("id") AS "primary_phone",
    (EXISTS ( SELECT 1
           FROM "public"."lead_advisors" "la"
          WHERE (("la"."lead_id" = "l"."id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))) AS "phone_visible",
    "type",
    "address",
    "age",
    "notes",
    "created_by",
    "last_follow_up_at",
    "created_at",
    "updated_at",
    "creator_seq",
    "city",
    "country",
    "gender",
    "origin"
   FROM "public"."leads" "l"
  WHERE ("deleted_at" IS NULL);


ALTER VIEW "public"."leads_safe" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $$
  select *
  from public.leads_safe
  where p_q is not null and btrim(p_q) <> ''
    and (
      public.f_unaccent(lower("full_name"))            like '%' || public.f_unaccent(lower(p_q)) || '%'
      or public.f_unaccent(lower(coalesce("city",''))) like '%' || public.f_unaccent(lower(p_q)) || '%'
    )
  order by "full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;


ALTER FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_pipeline_id uuid;
begin
  select id into v_pipeline_id from public.pipelines
   where owner_id = p_owner_id and is_default limit 1;
  if found then return v_pipeline_id; end if;

  insert into public.pipelines (owner_id, name, description, is_default)
  values (p_owner_id, 'Embudo principal', 'Embudo por defecto', true)
  returning id into v_pipeline_id;

  insert into public.pipeline_stages
    (pipeline_id, name, color, is_initial, is_won, is_lost, sort_order)
  values
    (v_pipeline_id, 'Cotización',      '#3b82f6', true,  false, false, 1),
    (v_pipeline_id, 'Seguimiento',     '#f59e0b', false, false, false, 2),
    (v_pipeline_id, 'Confirmación',    '#8b5cf6', false, false, false, 3),
    (v_pipeline_id, 'Cerrado Ganado',  '#22c55e', false, true,  false, 4),
    (v_pipeline_id, 'Cerrado Perdido', '#ef4444', false, false, true,  5);

  return v_pipeline_id;
end; $$;


ALTER FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."seed_pipeline_on_profile"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  perform public.seed_default_pipeline(new.id);
  return new;
end; $$;


ALTER FUNCTION "public"."seed_pipeline_on_profile"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_comment_author"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  new.author_id := coalesce(new.author_id, auth.uid());
  return new;
end;
$$;


ALTER FUNCTION "public"."set_comment_author"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric DEFAULT NULL::numeric, "p_amount_bob" numeric DEFAULT NULL::numeric, "p_method" "public"."payment_method" DEFAULT NULL::"public"."payment_method", "p_reference" "text" DEFAULT NULL::"text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_pay public.vehicle_payments;
begin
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
end; $$;


ALTER FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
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
$$;


ALTER FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$declare
  v_caller_role user_role := public.get_my_role();
  v_target_role user_role;
begin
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
end;$$;


ALTER FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_user_role"("p_user_id" "uuid", "p_role" "public"."user_role") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller_role user_role := public.get_my_role();
  v_old_role    user_role;
begin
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
$$;


ALTER FUNCTION "public"."set_user_role"("p_user_id" "uuid", "p_role" "public"."user_role") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
begin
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
$$;


ALTER FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."tg_quote_favorites_count"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  if tg_op = 'INSERT' then
    update public.quotes set favorites_count = favorites_count + 1 where id = new.quote_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.quotes set favorites_count = greatest(0, favorites_count - 1) where id = old.quote_id;
    return old;
  end if;
  return null;
end; $$;


ALTER FUNCTION "public"."tg_quote_favorites_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."tg_quote_reports_apply"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_qid   uuid;
  v_count int;
begin
  v_qid := coalesce(new.quote_id, old.quote_id);

  select count(*) into v_count
  from public.quote_reports
  where quote_id = v_qid;

  -- Solo actualizar el contador. El status NO se toca.
  update public.quotes
     set reports_count = v_count
   where id = v_qid;

  if tg_op = 'INSERT' then
    -- Campos legacy: reflejan el último reporte (para mostrar en UI de admin).
    update public.quotes
       set reported_by   = new.reporter_id,
           reported_at   = now(),
           report_reason = new.reason
     where id = v_qid;
    return new;
  end if;

  return old;
end;
$$;


ALTER FUNCTION "public"."tg_quote_reports_apply"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_uid uuid := auth.uid(); v_exists boolean; v_count int;
begin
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
end; $$;


ALTER FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_lead        public.leads;
  v_target      public.profiles;
  v_old_owner   uuid;
  v_opps        int := 0;
begin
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
end; $$;


ALTER FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_lead_id uuid;
begin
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
$$;


ALTER FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_access_type text;
begin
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
$$;


ALTER FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_last_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  update public.leads
  set last_follow_up_at = new.happened_at
  where id = new.lead_id
    and (last_follow_up_at is null or new.happened_at > last_follow_up_at);
  return new;
end;
$$;


ALTER FUNCTION "public"."update_last_follow_up"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_caller      uuid      := auth.uid();
  v_caller_role user_role := public.get_my_role();
  v_lead        public.leads;
  v_conflict    public.leads;
begin
  -- 1. Autenticación básica
  if v_caller is null then
    raise exception 'No autenticado';
  end if;

  -- 2. Cargar el lead objetivo (también valida que exista y no esté borrado)
  select * into v_lead
  from public.leads
  where id = p_lead_id and deleted_at is null;

  if not found then
    raise exception 'Lead no encontrado';
  end if;

  -- 3. Permiso: owner del lead, admin, owner del sistema
  --    (mismo criterio que la política RLS de UPDATE en leads)
  if v_caller_role not in ('admin', 'owner') then
    if not exists (
      select 1 from public.lead_advisors
      where lead_id   = p_lead_id
        and advisor_id = v_caller
        and revoked_at is null
    ) then
      raise exception 'Sin acceso a este lead';
    end if;
  end if;

  -- 4. Bloqueo del usuario
  if (select coalesce(is_blocked, false) from public.profiles where id = v_caller) then
    raise exception 'Usuario bloqueado';
  end if;

  -- 5. Teléfono sin cambio → noop limpio
  if v_lead.primary_phone = p_new_phone then
    return jsonb_build_object('success', true, 'changed', false);
  end if;

  -- 6. Detección de duplicado (mismo patrón que create_lead)
  select * into v_conflict
  from public.leads
  where primary_phone = p_new_phone
    and deleted_at is null
    and id <> p_lead_id        -- excluir el propio lead
  limit 1;

  if found then
    -- Reutiliza la misma lógica de notificación al creador del lead existente
    return public.notify_duplicate_lead_attempt(v_conflict.id, v_caller);
  end if;

  -- 7. Actualizar
  begin
    update public.leads
    set primary_phone = p_new_phone
    where id = p_lead_id;
  exception
    -- Carrera: otro asesor lo insertó/actualizó entre el SELECT y el UPDATE
    when unique_violation then
      select * into v_conflict
      from public.leads
      where primary_phone = p_new_phone
        and deleted_at is null
        and id <> p_lead_id
      limit 1;

      return public.notify_duplicate_lead_attempt(v_conflict.id, v_caller);
  end;

  -- 8. El trigger trg_log_leads (log_lead_changes) ya registra el UPDATE
  --    en audit_logs automáticamente, no hace falta insert manual aquí.

  return jsonb_build_object('success', true, 'changed', true);
end;
$$;


ALTER FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare v_role user_role := public.get_my_role();
begin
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
end; $$;


ALTER FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select jsonb_build_object(
    'pending',       count(*) filter (where status = 'pending'),
    'has_confirmed', coalesce(bool_or(status = 'confirmed'), false),
    'total',         count(*)
  )
  from public.vehicle_reservations where vehicle_id = p_vehicle_id;
$$;


ALTER FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_settings" (
    "id" integer DEFAULT 1 NOT NULL,
    "registration_open" boolean DEFAULT true NOT NULL,
    "quote_commission" numeric(12,2) DEFAULT 500 NOT NULL,
    "quote_documentation" numeric(12,2) DEFAULT 700 NOT NULL,
    "quote_official_dollar" numeric(12,4) DEFAULT 6.97 NOT NULL,
    "quote_fees_percent" numeric(8,6) DEFAULT 0.13 NOT NULL,
    "quote_transfer_percent" numeric(8,6) DEFAULT 0.04 NOT NULL,
    "quote_gasoline_dp_factor" numeric(8,6) DEFAULT 0.80 NOT NULL,
    "quote_sure_percent" numeric(8,6) DEFAULT 0.02 NOT NULL,
    "quote_flete" numeric(12,2) DEFAULT 900 NOT NULL,
    "quote_gto_pto" numeric(12,2) DEFAULT 35 NOT NULL,
    "quote_gto_garage" numeric(12,2) DEFAULT 200 NOT NULL,
    "quote_utility" numeric(12,2) DEFAULT 20 NOT NULL,
    "quote_ga_percent" numeric(8,6) DEFAULT 0.10 NOT NULL,
    "quote_iva_percent" numeric(8,6) DEFAULT 0.1494 NOT NULL,
    "quote_ice_percent" numeric(8,6) DEFAULT 0.15 NOT NULL,
    "quote_policy_garage_invoice" numeric(12,2) DEFAULT 100 NOT NULL,
    "quote_policy_agencia" numeric(12,2) DEFAULT 150 NOT NULL,
    "quote_policy_gas_and_sao" numeric(12,2) DEFAULT 70 NOT NULL,
    "quote_policy_sales_invoice" numeric(12,2) DEFAULT 300 NOT NULL,
    "quote_policy_storage" numeric(12,2) DEFAULT 160 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    "quote_blue_dollar" numeric(10,4) DEFAULT 10 NOT NULL,
    "quote_hybrid_export_cost" numeric(12,2) DEFAULT 0 NOT NULL,
    "importer_profile_id" "uuid",
    "quote_china_export_docs" numeric(12,2) DEFAULT 1500 NOT NULL,
    "quote_china_crane" numeric(12,2) DEFAULT 1000 NOT NULL,
    "quote_china_logistics_commission" numeric(12,2) DEFAULT 1000 NOT NULL,
    "quote_china_entry_docs" numeric(12,2) DEFAULT 700 NOT NULL,
    "quote_china_ga_percent" numeric(8,6) DEFAULT 0 NOT NULL,
    "quote_china_iva_percent" numeric(8,6) DEFAULT 0.1494 NOT NULL,
    "quote_china_ice_percent" numeric(8,6) DEFAULT 0 NOT NULL,
    "quote_exchange_mode" "text" DEFAULT 'both'::"text" NOT NULL,
    "quote_unified_dollar" numeric(10,4) DEFAULT 6.97 NOT NULL,
    "quote_participation_guarantee_percent" numeric(8,6) DEFAULT 0.15 NOT NULL,
    "quote_show_bob" boolean DEFAULT true NOT NULL,
    "quote_special_usa_account" numeric(12,2) DEFAULT 1000 NOT NULL,
    CONSTRAINT "app_settings_exchange_mode_chk" CHECK (("quote_exchange_mode" = ANY (ARRAY['official'::"text", 'blue'::"text", 'both'::"text"]))),
    CONSTRAINT "singleton" CHECK (("id" = 1))
);


ALTER TABLE "public"."app_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."app_settings" IS 'Configuración global y constantes de cotización';



COMMENT ON COLUMN "public"."app_settings"."quote_hybrid_export_cost" IS 'Costo fijo de exportación adicional para vehículos híbridos (USD)';



COMMENT ON COLUMN "public"."app_settings"."importer_profile_id" IS '"El importador": hereda los leads de un asesor saliente. NULL -> usa owner por antigüedad.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_export_docs" IS 'China: documentos de exportación (USD). Default 1500.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_crane" IS 'China: grúa / traslado al puerto en China (USD). Default 1000.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_logistics_commission" IS 'China: comisión por servicio de logística (USD). Default 1000.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_entry_docs" IS 'China: documentos de ingreso (USD). Default 700. (Distinto de quote_documentation, que es USA.)';



COMMENT ON COLUMN "public"."app_settings"."quote_china_ga_percent" IS 'China: Gravamen Arancelario (G.A.) %. Default 0.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_iva_percent" IS 'China: IVA %. Default 0.1494.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_ice_percent" IS 'China: ICE %. Default 0.';



COMMENT ON COLUMN "public"."app_settings"."quote_exchange_mode" IS 'Modo de tipo de cambio de referencia para el frontend: official | blue | both.';



COMMENT ON COLUMN "public"."app_settings"."quote_unified_dollar" IS 'Tipo de cambio único (unificado) usado cuando el modo es unified/both.';



COMMENT ON COLUMN "public"."app_settings"."quote_participation_guarantee_percent" IS 'Porcentaje por defecto de garantía de participación (USA). Base = auction. Default 0.15.';



COMMENT ON COLUMN "public"."app_settings"."quote_show_bob" IS 'Default: mostrar u ocultar el total en bolivianos en las cotizaciones nuevas.';



COMMENT ON COLUMN "public"."app_settings"."quote_special_usa_account" IS 'Cuenta especial USA (USD). Se suma a remate + fees + transferencia USA cuando se habilita en la cotización. Default 1000. Solo aplica a import_source = usa.';



CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" bigint NOT NULL,
    "action" "public"."log_action" NOT NULL,
    "actor_id" "uuid",
    "actor_lead_id" "uuid",
    "target_table" "text",
    "target_id" "uuid",
    "old_data" "jsonb",
    "new_data" "jsonb",
    "ip_address" "inet",
    "user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_logs" IS 'Registro de auditoría inmutable de todas las acciones del sistema';



CREATE SEQUENCE IF NOT EXISTS "public"."audit_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."audit_logs_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."audit_logs_id_seq" OWNED BY "public"."audit_logs"."id";



CREATE TABLE IF NOT EXISTS "public"."catalog_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "catalog_categories_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."catalog_categories" OWNER TO "postgres";


COMMENT ON TABLE "public"."catalog_categories" IS 'Categorías del catálogo de importación China (marcas + categorías como "Vehículos medio uso"). Gestiona admin/owner; asesores solo leen.';



CREATE TABLE IF NOT EXISTS "public"."catalog_vehicle_images" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "catalog_vehicle_id" "uuid" NOT NULL,
    "url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."catalog_vehicle_images" OWNER TO "postgres";


COMMENT ON TABLE "public"."catalog_vehicle_images" IS 'Imágenes (múltiples, ordenadas) de cada vehículo del catálogo China.';



CREATE TABLE IF NOT EXISTS "public"."catalog_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "category_id" "uuid" NOT NULL,
    "model" "text",
    "description" "text" NOT NULL,
    "fob_usd" numeric(14,2),
    "purchase_price_china" numeric(14,2),
    "dimensions" "text",
    "qty_per_40hq" integer,
    "condition" "text",
    "note" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "year" integer,
    "fuel_type" "public"."catalog_fuel_type",
    "custom_fields" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "catalog_vehicles_condition_chk" CHECK ((("condition" IS NULL) OR ("condition" = ANY (ARRAY['new'::"text", 'used'::"text"])))),
    CONSTRAINT "catalog_vehicles_desc_not_empty" CHECK (("btrim"("description") <> ''::"text")),
    CONSTRAINT "catalog_vehicles_year_chk" CHECK ((("year" IS NULL) OR (("year" >= 1900) AND ("year" <= 2100))))
);


ALTER TABLE "public"."catalog_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."catalog_vehicles" IS 'Vehículos del catálogo China por categoría. "description" es el nombre largo usado al cotizar; "purchase_price_china" prellena el precio de compra.';



COMMENT ON COLUMN "public"."catalog_vehicles"."condition" IS 'new | used (nuevo | usado). NULL = sin especificar.';



COMMENT ON COLUMN "public"."catalog_vehicles"."year" IS 'Año del modelo (opcional).';



COMMENT ON COLUMN "public"."catalog_vehicles"."fuel_type" IS 'gasoline | hybrid | plugin_hybrid | diesel | electric | other.';



COMMENT ON COLUMN "public"."catalog_vehicles"."custom_fields" IS 'Campos personalizados libres { etiqueta: valor }.';



CREATE TABLE IF NOT EXISTS "public"."contact_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "contact_categories_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."contact_categories" OWNER TO "postgres";


COMMENT ON TABLE "public"."contact_categories" IS 'Áreas/roles de contacto (logística, repuestos, chapería, nacionalización, taller derivado, etc.). Catálogo gestionable por admin/owner.';



CREATE TABLE IF NOT EXISTS "public"."contact_companies" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "relation" "text",
    "city" "text",
    "country" "text" DEFAULT 'Bolivia'::"text",
    "address" "text",
    "phone" "text",
    "email" "text",
    "notes" "text",
    "visibility" "text" DEFAULT 'private'::"text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "contact_companies_name_not_empty" CHECK (("btrim"("name") <> ''::"text")),
    CONSTRAINT "contact_companies_relation_chk" CHECK ((("relation" IS NULL) OR ("relation" = ANY (ARRAY['intermediary'::"text", 'company'::"text", 'both'::"text"])))),
    CONSTRAINT "contact_companies_visibility_chk" CHECK (("visibility" = ANY (ARRAY['private'::"text", 'shared'::"text"])))
);


ALTER TABLE "public"."contact_companies" OWNER TO "postgres";


COMMENT ON TABLE "public"."contact_companies" IS 'Empresas/contactos del directorio (talleres, proveedores, intermediarios). visibility: private = solo owner_id; shared = todos los admin/owner.';



COMMENT ON COLUMN "public"."contact_companies"."relation" IS 'Relación del contacto: intermediary (intermediario) | company (parte de la empresa) | both (ambos).';



CREATE TABLE IF NOT EXISTS "public"."contact_company_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "category_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."contact_company_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."contact_people" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "company_id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "position" "text",
    "relation" "text",
    "phone" "text",
    "email" "text",
    "profile_id" "uuid",
    "notes" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "contact_people_name_not_empty" CHECK (("btrim"("full_name") <> ''::"text")),
    CONSTRAINT "contact_people_relation_chk" CHECK ((("relation" IS NULL) OR ("relation" = ANY (ARRAY['intermediary'::"text", 'company'::"text", 'both'::"text"]))))
);


ALTER TABLE "public"."contact_people" OWNER TO "postgres";


COMMENT ON TABLE "public"."contact_people" IS 'Encargados/personas de cada empresa del directorio. profile_id opcional: enlaza a un usuario auth o queda NULL si es solo un registro sin acceso.';



CREATE TABLE IF NOT EXISTS "public"."contact_person_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "person_id" "uuid" NOT NULL,
    "category_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."contact_person_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."event_recipients" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "event_id" "uuid" NOT NULL,
    "advisor_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."event_recipients" OWNER TO "postgres";


COMMENT ON TABLE "public"."event_recipients" IS 'Asesores destinatarios de un evento con visibility = selected';



CREATE TABLE IF NOT EXISTS "public"."events" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "starts_at" timestamp with time zone NOT NULL,
    "ends_at" timestamp with time zone,
    "location" "text",
    "status" "public"."follow_up_status" DEFAULT 'pending'::"public"."follow_up_status" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "visibility" "public"."event_visibility" DEFAULT 'private'::"public"."event_visibility" NOT NULL,
    CONSTRAINT "event_dates" CHECK ((("ends_at" IS NULL) OR ("ends_at" >= "starts_at")))
);


ALTER TABLE "public"."events" OWNER TO "postgres";


COMMENT ON TABLE "public"."events" IS 'Eventos del negocio (ferias, reuniones internas, etc.)';



COMMENT ON COLUMN "public"."events"."visibility" IS 'private = creador + admin/owner; public = todos los asesores; selected = asesores en event_recipients';



CREATE TABLE IF NOT EXISTS "public"."follow_ups" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "advisor_id" "uuid" NOT NULL,
    "type" "public"."follow_up_type" DEFAULT 'note'::"public"."follow_up_type" NOT NULL,
    "visibility" "public"."follow_up_visibility" DEFAULT 'private'::"public"."follow_up_visibility" NOT NULL,
    "status" "public"."follow_up_status" DEFAULT 'pending'::"public"."follow_up_status" NOT NULL,
    "summary" "text" NOT NULL,
    "detail" "text",
    "happened_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_reminder" boolean DEFAULT false NOT NULL,
    "reminder_at" timestamp with time zone,
    "reminder_sent" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "reminder_needs_date" CHECK (((NOT "is_reminder") OR ("reminder_at" IS NOT NULL)))
);


ALTER TABLE "public"."follow_ups" OWNER TO "postgres";


COMMENT ON TABLE "public"."follow_ups" IS 'Seguimientos y recordatorios de leads';



CREATE TABLE IF NOT EXISTS "public"."help_link_hidden" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "link_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."help_link_hidden" OWNER TO "postgres";


COMMENT ON TABLE "public"."help_link_hidden" IS 'Ocultamiento por-usuario de links GLOBALES. Una fila = ese usuario ocultó ese link global. Los links personales no se ocultan (se borran).';



CREATE TABLE IF NOT EXISTS "public"."help_links" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "owner_id" "uuid",
    "name" "text" NOT NULL,
    "url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "help_links_name_not_empty" CHECK (("btrim"("name") <> ''::"text")),
    CONSTRAINT "help_links_url_not_empty" CHECK (("btrim"("url") <> ''::"text"))
);


ALTER TABLE "public"."help_links" OWNER TO "postgres";


COMMENT ON TABLE "public"."help_links" IS 'Links de ayuda. owner_id NULL = link global por defecto (gestiona admin/owner). owner_id = link personal de ese usuario, mostrado encima de los globales.';



CREATE TABLE IF NOT EXISTS "public"."lead_phones" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "phone" "text" NOT NULL,
    "label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."lead_phones" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_phones" IS 'Teléfonos auxiliares del lead (sin restricción de unicidad)';



CREATE TABLE IF NOT EXISTS "public"."lead_tag_assignments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "tag_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."lead_tag_assignments" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_tag_assignments" IS 'Asignación de etiquetas personales a leads (N:M). El dueño de la etiqueta es quien la asigna.';



CREATE TABLE IF NOT EXISTS "public"."lead_tags" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text" DEFAULT '#6b7280'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "lead_tags_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."lead_tags" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_tags" IS 'Etiquetas personales de cada asesor (owner_id). Catálogo privado por usuario, con color.';



CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "recipient_id" "uuid" NOT NULL,
    "type" "public"."notification_type" DEFAULT 'general'::"public"."notification_type" NOT NULL,
    "title" "text" NOT NULL,
    "body" "text",
    "ref_table" "text",
    "ref_id" "uuid",
    "is_read" boolean DEFAULT false NOT NULL,
    "read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


COMMENT ON TABLE "public"."notifications" IS 'Notificaciones en tiempo real para usuarios internos.';



CREATE TABLE IF NOT EXISTS "public"."opportunities" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "vehicle_id" "uuid",
    "advisor_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "title" "text",
    "notes" "text",
    "last_activity_at" timestamp with time zone,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "pipeline_id" "uuid" NOT NULL,
    "stage_id" "uuid" NOT NULL,
    CONSTRAINT "opportunities_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'won'::"text", 'lost'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."opportunities" OWNER TO "postgres";


COMMENT ON TABLE "public"."opportunities" IS 'Oportunidades/negocios: un lead puede tener varias. current_state_id = etapa del embudo (lead_states).';



CREATE TABLE IF NOT EXISTS "public"."opportunity_state_history" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "opportunity_id" "uuid" NOT NULL,
    "from_state_id" "uuid",
    "to_state_id" "uuid" NOT NULL,
    "changed_by" "uuid" NOT NULL,
    "note" "text",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."opportunity_state_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pipeline_stages" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "pipeline_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "color" "text" DEFAULT '#6b7280'::"text" NOT NULL,
    "icon" "text",
    "is_initial" boolean DEFAULT false NOT NULL,
    "is_won" boolean DEFAULT false NOT NULL,
    "is_lost" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "stage_not_won_and_lost" CHECK ((NOT ("is_won" AND "is_lost")))
);


ALTER TABLE "public"."pipeline_stages" OWNER TO "postgres";


COMMENT ON TABLE "public"."pipeline_stages" IS 'Etapas de un embudo. Una etapa es final cuando is_won OR is_lost.';



CREATE TABLE IF NOT EXISTS "public"."pipeline_transitions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "pipeline_id" "uuid" NOT NULL,
    "from_stage_id" "uuid" NOT NULL,
    "to_stage_id" "uuid" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "pt_no_self_loop" CHECK (("from_stage_id" <> "to_stage_id"))
);


ALTER TABLE "public"."pipeline_transitions" OWNER TO "postgres";


COMMENT ON TABLE "public"."pipeline_transitions" IS 'Reglas opcionales por embudo. Sin filas para un embudo = transiciones libres.';



CREATE TABLE IF NOT EXISTS "public"."pipelines" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_default" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."pipelines" OWNER TO "postgres";


COMMENT ON TABLE "public"."pipelines" IS 'Embudos de oportunidades, configurables por cada usuario (owner_id).';



CREATE TABLE IF NOT EXISTS "public"."ports" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "code" "text",
    "country" "text",
    "city" "text",
    "address" "text",
    "latitude" numeric(9,6) NOT NULL,
    "longitude" numeric(9,6) NOT NULL,
    "area" "jsonb",
    "is_available" boolean DEFAULT true NOT NULL,
    "color" "text" DEFAULT '#3b82f6'::"text" NOT NULL,
    "notes" "text",
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ports_area_object" CHECK ((("area" IS NULL) OR ("jsonb_typeof"("area") = 'object'::"text"))),
    CONSTRAINT "ports_lat_range" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "ports_lng_range" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric))),
    CONSTRAINT "ports_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."ports" OWNER TO "postgres";


COMMENT ON TABLE "public"."ports" IS 'Puertos disponibles para la logística de importación. Punto (lat/lng) + zona opcional (GeoJSON en "area").';



COMMENT ON COLUMN "public"."ports"."area" IS 'Geometría GeoJSON opcional (Polygon/MultiPolygon o Feature) de la zona del puerto. Coordenadas en orden [lng, lat].';



COMMENT ON COLUMN "public"."ports"."is_available" IS 'Si el puerto está disponible para operar. Alternable por admin/owner.';



COMMENT ON COLUMN "public"."ports"."color" IS 'Color del marcador/zona en el mapa.';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "full_name" "text" NOT NULL,
    "avatar_url" "text",
    "handle" "text",
    "phone" "text",
    "role" "public"."user_role" DEFAULT 'advisor'::"public"."user_role" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "is_blocked" boolean DEFAULT false NOT NULL,
    "blocked_at" timestamp with time zone,
    "blocked_by" "uuid",
    "blocked_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "bio" "text",
    "address" "text",
    "social_fb" "text",
    "social_ig" "text",
    "social_tiktok" "text",
    "social_x" "text",
    "social_wa" "text",
    "social_yt" "text",
    "website" "text",
    CONSTRAINT "handle_format" CHECK (("handle" ~ '^[a-z0-9_-]{3,50}$'::"text"))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."profiles" IS 'Perfiles de usuarios internos (asesores, admins, dueño)';



CREATE TABLE IF NOT EXISTS "public"."push_subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "endpoint" "text" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."push_subscriptions" OWNER TO "postgres";


COMMENT ON TABLE "public"."push_subscriptions" IS 'Suscripciones Web Push por usuario para notificaciones PWA.';



CREATE TABLE IF NOT EXISTS "public"."quote_attachments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "kind" "text" DEFAULT 'other'::"text" NOT NULL,
    "storage_path" "text" NOT NULL,
    "url" "text",
    "filename" "text",
    "mime_type" "text",
    "size_bytes" bigint,
    "uploaded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "quote_attachments_kind_chk" CHECK (("kind" = ANY (ARRAY['invoice'::"text", 'other'::"text"])))
);


ALTER TABLE "public"."quote_attachments" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_attachments" IS 'Archivos adjuntos de una cotización (facturas, comprobantes). Almacenados en el bucket privado quote-files.';



CREATE TABLE IF NOT EXISTS "public"."quote_comments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "parent_id" "uuid",
    "author_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "is_deleted" boolean DEFAULT false NOT NULL,
    "deleted_by" "uuid",
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "quote_comments_body_not_empty" CHECK (("is_deleted" OR ("btrim"("body") <> ''::"text")))
);


ALTER TABLE "public"."quote_comments" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_comments" IS 'Comentarios de cotizaciones con anidamiento infinito (parent_id). Soft delete conserva el hilo.';



CREATE TABLE IF NOT EXISTS "public"."quote_favorites" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."quote_favorites" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_favorites" IS 'Favoritos de cotizaciones por usuario interno. El conteo vive en quotes.favorites_count.';



CREATE TABLE IF NOT EXISTS "public"."quote_reports" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "reporter_id" "uuid" NOT NULL,
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."quote_reports" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_reports" IS 'Reportes únicos por usuario. 3 reportes => quotes.status = invalid (vía trigger).';



CREATE TABLE IF NOT EXISTS "public"."quotes" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid",
    "lead_id" "uuid",
    "created_by" "uuid" NOT NULL,
    "auction" numeric(14,2) DEFAULT 0 NOT NULL,
    "crane" numeric(14,2) DEFAULT 0 NOT NULL,
    "transport" numeric(14,2) DEFAULT 0 NOT NULL,
    "fob_or_msrp" numeric(14,2) DEFAULT 0 NOT NULL,
    "blue_dollar" numeric(10,4) DEFAULT 0 NOT NULL,
    "official_dollar" numeric(10,4) DEFAULT 6.97 NOT NULL,
    "commission" numeric(12,2) DEFAULT 500 NOT NULL,
    "documentation" numeric(12,2) DEFAULT 700 NOT NULL,
    "fees_percent" numeric(8,6) DEFAULT 0.13 NOT NULL,
    "transfer_percent" numeric(8,6) DEFAULT 0.04 NOT NULL,
    "computed_fees" numeric(14,2),
    "computed_transfer_usa" numeric(14,2),
    "computed_cif" numeric(14,2),
    "computed_tax_ga" numeric(14,2),
    "computed_tax_iva" numeric(14,2),
    "computed_tax_ice" numeric(14,2),
    "computed_tax_total" numeric(14,2),
    "computed_policy" numeric(14,2),
    "computed_total_usd" numeric(14,2),
    "computed_total_bob" numeric(14,2),
    "computed_total_usd_blue" numeric(14,2),
    "constants_snapshot" "jsonb",
    "view_count" integer DEFAULT 0 NOT NULL,
    "last_viewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "hybrid_export_cost" numeric(12,2) DEFAULT 0 NOT NULL,
    "participation_guarantee" numeric(12,2) DEFAULT 0 NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "kind" "text" DEFAULT 'preliminary'::"text" NOT NULL,
    "reference_url" "text",
    "invoice_number" "text",
    "invoice_url" "text",
    "invoice_amount_usd" numeric(14,2),
    "invoice_date" "date",
    "reported_by" "uuid",
    "reported_at" timestamp with time zone,
    "report_reason" "text",
    "title" "text",
    "import_source" "text" DEFAULT 'usa'::"text" NOT NULL,
    "catalog_vehicle_id" "uuid",
    "china_snapshot" "jsonb",
    "unified_dollar" numeric(10,4) DEFAULT 0 NOT NULL,
    "computed_total_unified" numeric(14,2),
    "participation_guarantee_percent" numeric(8,6) DEFAULT 0.15 NOT NULL,
    "favorites_count" integer DEFAULT 0 NOT NULL,
    "reports_count" integer DEFAULT 0 NOT NULL,
    "show_participation_guarantee" boolean DEFAULT true NOT NULL,
    "show_bob" boolean DEFAULT true NOT NULL,
    "exchange_mode" "text",
    "special_usa_account_enabled" boolean,
    "special_usa_account" numeric(14,2),
    CONSTRAINT "quotes_exchange_mode_chk" CHECK ((("exchange_mode" IS NULL) OR ("exchange_mode" = ANY (ARRAY['official'::"text", 'blue'::"text", 'both'::"text"])))),
    CONSTRAINT "quotes_import_source_check" CHECK (("import_source" = ANY (ARRAY['usa'::"text", 'china'::"text"]))),
    CONSTRAINT "quotes_kind_check" CHECK (("kind" = ANY (ARRAY['preliminary'::"text", 'final'::"text"]))),
    CONSTRAINT "quotes_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'reported'::"text", 'invalid'::"text"])))
);


ALTER TABLE "public"."quotes" OWNER TO "postgres";


COMMENT ON TABLE "public"."quotes" IS 'Cotizaciones de importación de vehículos';



COMMENT ON COLUMN "public"."quotes"."hybrid_export_cost" IS 'Costo de exportación por vehículo híbrido aplicado en esta cotización (USD)';



COMMENT ON COLUMN "public"."quotes"."participation_guarantee" IS 'Monto cobrado por garantía de participación';



COMMENT ON COLUMN "public"."quotes"."status" IS 'active | reported | invalid. Los reportes ya NO invalidan automáticamente; solo admin/owner cambian el estado (set_quote_status / delete_quote).';



COMMENT ON COLUMN "public"."quotes"."kind" IS 'preliminary = preventa/aproximada; final = postventa con invoice';



COMMENT ON COLUMN "public"."quotes"."reference_url" IS 'Link del auto de referencia (ej. Copart) si no hay vehículo de inventario';



COMMENT ON COLUMN "public"."quotes"."title" IS 'Título del vehículo/cotización mostrado al exportar la imagen; independiente del vehículo vinculado';



COMMENT ON COLUMN "public"."quotes"."import_source" IS 'usa | china. Diferencia el origen/motor de la cotización. Existentes = usa.';



COMMENT ON COLUMN "public"."quotes"."catalog_vehicle_id" IS 'Vehículo del catálogo China del que se prellenó (opcional). ON DELETE SET NULL.';



COMMENT ON COLUMN "public"."quotes"."china_snapshot" IS 'Desglose completo de la cotización China (componentes, TC y totales) al momento de crearla.';



COMMENT ON COLUMN "public"."quotes"."unified_dollar" IS 'Tipo de cambio unificado snapshot al crear la cotización.';



COMMENT ON COLUMN "public"."quotes"."computed_total_unified" IS 'Total estimado en bolivianos usando el TC unificado.';



COMMENT ON COLUMN "public"."quotes"."participation_guarantee_percent" IS 'Porcentaje de garantía de participación (base = auction).';



COMMENT ON COLUMN "public"."quotes"."favorites_count" IS 'Cantidad de usuarios internos que marcaron esta cotización como favorita.';



COMMENT ON COLUMN "public"."quotes"."reports_count" IS 'Cantidad de reportes únicos. Al llegar a 3 la cotización pasa a invalid.';



COMMENT ON COLUMN "public"."quotes"."show_participation_guarantee" IS 'Controla si se muestra la garantía de participación en el export/impresión de la cotización.';



COMMENT ON COLUMN "public"."quotes"."show_bob" IS 'Si se muestra el total en bolivianos en el export/impresión de la cotización.';



COMMENT ON COLUMN "public"."quotes"."exchange_mode" IS 'Modo de cambio a mostrar: official | blue | both. NULL = usar app_settings.quote_exchange_mode.';



COMMENT ON COLUMN "public"."quotes"."special_usa_account_enabled" IS 'Cuenta especial USA activa en esta cotización. NULL = cotización previa a la feature (no aplica); false = disponible pero desactivada; true = sumada al total. Solo import_source = usa.';



COMMENT ON COLUMN "public"."quotes"."special_usa_account" IS 'Monto (USD) de la cuenta especial USA aplicado (snapshot). NULL si no aplica.';



CREATE TABLE IF NOT EXISTS "public"."sales" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "vehicle_id" "uuid",
    "advisor_id" "uuid" NOT NULL,
    "sale_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "sale_price_usd" numeric(14,2),
    "sale_price_bob" numeric(14,2),
    "notes" "text",
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."sales" OWNER TO "postgres";


COMMENT ON TABLE "public"."sales" IS 'Ventas registradas por admin/owner. Vincula el cliente (lead), el vehículo y el asesor vendedor (advisor_id). Base de la "ficha de cliente".';



CREATE TABLE IF NOT EXISTS "public"."tax_ice_brackets" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "year_offset" integer NOT NULL,
    "displacement" "text" NOT NULL,
    "ice" numeric(8,6) NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."tax_ice_brackets" OWNER TO "postgres";


COMMENT ON TABLE "public"."tax_ice_brackets" IS 'ICE según año (year_offset relativo al actual) y cilindrada. Gestionable por admin/owner.';



CREATE TABLE IF NOT EXISTS "public"."tax_vehicle_types" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "label" "text" NOT NULL,
    "ga" numeric(8,6) NOT NULL,
    "iva" numeric(8,6) NOT NULL,
    "ice" numeric(8,6),
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."tax_vehicle_types" OWNER TO "postgres";


COMMENT ON TABLE "public"."tax_vehicle_types" IS 'Impuestos por tipo de vehículo (GA, IVA, ICE). ice null = variable. Gestionable por admin/owner.';



CREATE TABLE IF NOT EXISTS "public"."transport_rates" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "route_id" "uuid" NOT NULL,
    "category" "text" NOT NULL,
    "office_price" numeric(12,2),
    "client_price" numeric(12,2),
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."transport_rates" OWNER TO "postgres";


COMMENT ON TABLE "public"."transport_rates" IS 'Tarifas de transporte por categoría de vehículo dentro de una ruta. office_price/client_price null = no disponible.';



CREATE TABLE IF NOT EXISTS "public"."transport_routes" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "origins" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "note" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."transport_routes" OWNER TO "postgres";


COMMENT ON TABLE "public"."transport_routes" IS 'Rutas de transporte con orígenes y nota. Gestionable por admin/owner.';



CREATE TABLE IF NOT EXISTS "public"."vehicle_follow_ups" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "type" "public"."follow_up_type" DEFAULT 'note'::"public"."follow_up_type" NOT NULL,
    "visibility" "public"."follow_up_visibility" DEFAULT 'private'::"public"."follow_up_visibility" NOT NULL,
    "status" "public"."follow_up_status" DEFAULT 'pending'::"public"."follow_up_status" NOT NULL,
    "summary" "text" NOT NULL,
    "detail" "text",
    "happened_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_reminder" boolean DEFAULT false NOT NULL,
    "reminder_at" timestamp with time zone,
    "reminder_sent" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "vehicle_reminder_needs_date" CHECK (((NOT "is_reminder") OR ("reminder_at" IS NOT NULL)))
);


ALTER TABLE "public"."vehicle_follow_ups" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_follow_ups" IS 'Seguimientos y recordatorios de vehículos';



CREATE TABLE IF NOT EXISTS "public"."vehicle_interests" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "advisor_id" "uuid" NOT NULL,
    "note" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vehicle_interests" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_interests" IS 'Leads interesados en un vehículo (sin vinculación activa). Historial de candidatos.';



CREATE TABLE IF NOT EXISTS "public"."vehicle_leads" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "linked_by" "uuid" NOT NULL,
    "unlinked_by" "uuid",
    "linked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "unlinked_at" timestamp with time zone,
    "notes" "text"
);


ALTER TABLE "public"."vehicle_leads" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_leads" IS 'Historial de vinculación vehículo ↔ lead/cliente';



CREATE TABLE IF NOT EXISTS "public"."vehicle_payments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "concept" "text" NOT NULL,
    "amount_usd" numeric(14,2),
    "amount_bob" numeric(14,2),
    "payment_method" "public"."payment_method" DEFAULT 'cash'::"public"."payment_method" NOT NULL,
    "payment_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "reference" "text",
    "note" "text",
    "is_confirmed" boolean DEFAULT false NOT NULL,
    "confirmed_by" "uuid",
    "confirmed_at" timestamp with time zone,
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "refund_status" "text" DEFAULT 'none'::"text" NOT NULL,
    "refund_amount_usd" numeric(14,2),
    "refund_amount_bob" numeric(14,2),
    "refund_method" "public"."payment_method",
    "refund_reference" "text",
    "refund_reason" "text",
    "refunded_by" "uuid",
    "refunded_at" timestamp with time zone,
    CONSTRAINT "payment_needs_amount" CHECK ((("amount_usd" IS NOT NULL) OR ("amount_bob" IS NOT NULL))),
    CONSTRAINT "vehicle_payments_refund_status_check" CHECK (("refund_status" = ANY (ARRAY['none'::"text", 'pending'::"text", 'partial'::"text", 'refunded'::"text", 'forfeited'::"text"])))
);


ALTER TABLE "public"."vehicle_payments" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_payments" IS 'Registro de pagos y cuotas por vehículo/cliente';



COMMENT ON COLUMN "public"."vehicle_payments"."refund_status" IS 'none | pending (solicitada) | partial | refunded | forfeited (retenido)';



CREATE TABLE IF NOT EXISTS "public"."vehicle_reservations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "advisor_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "deposit_amount_usd" numeric(14,2),
    "deposit_amount_bob" numeric(14,2),
    "deposit_method" "public"."payment_method",
    "deposit_reference" "text",
    "deposit_paid_at" timestamp with time zone,
    "deposit_payment_id" "uuid",
    "notes" "text",
    "created_by" "uuid" NOT NULL,
    "confirmed_by" "uuid",
    "confirmed_at" timestamp with time zone,
    "released_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "win_reported_by" "uuid",
    "win_reported_at" timestamp with time zone,
    CONSTRAINT "vehicle_reservations_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'confirmed'::"text", 'released'::"text", 'lost'::"text"])))
);


ALTER TABLE "public"."vehicle_reservations" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_reservations" IS 'Reservas en competencia por vehículo. status: pending | confirmed (ganador) | released (liberada) | lost (no ganó). El anticipo lo registra el asesor; admin/owner confirma.';



CREATE TABLE IF NOT EXISTS "public"."vehicle_state_history" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "from_state_id" "uuid",
    "to_state_id" "uuid" NOT NULL,
    "changed_by" "uuid",
    "note" "text",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vehicle_state_history" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_state_history" IS 'Historial de cambios de estado de cada vehículo';



CREATE TABLE IF NOT EXISTS "public"."vehicle_state_transitions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "from_state_id" "uuid" NOT NULL,
    "to_state_id" "uuid" NOT NULL,
    "allowed_roles" "public"."user_role"[],
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "no_self_loop" CHECK (("from_state_id" <> "to_state_id"))
);


ALTER TABLE "public"."vehicle_state_transitions" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_state_transitions" IS 'Transiciones permitidas entre estados de vehículo';



CREATE TABLE IF NOT EXISTS "public"."vehicle_states" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "color" "text" DEFAULT '#6b7280'::"text" NOT NULL,
    "icon" "text",
    "is_initial" boolean DEFAULT false NOT NULL,
    "is_final" boolean DEFAULT false NOT NULL,
    "allowed_roles" "public"."user_role"[] DEFAULT ARRAY['owner'::"public"."user_role"] NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vehicle_states" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_states" IS 'Estados del ciclo de vida de vehículos, configurables por el dueño';



CREATE TABLE IF NOT EXISTS "public"."vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lot" "text" NOT NULL,
    "name" "text" NOT NULL,
    "year" integer,
    "transmission" "public"."transmission_type",
    "color" "text",
    "location" "text",
    "auction_note" "text",
    "image_url" "text",
    "auction_date" "date",
    "auction_end_at" timestamp with time zone,
    "auction_auto_state_id" "uuid",
    "auction_processed_at" timestamp with time zone,
    "current_state_id" "uuid",
    "current_lead_id" "uuid",
    "created_by" "uuid" NOT NULL,
    "updated_by" "uuid",
    "deleted_at" timestamp with time zone,
    "deleted_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "image_url_2" "text",
    "image_url_3" "text",
    "image_url_4" "text",
    "image_url_5" "text",
    "mileage" integer,
    "source_url" "text",
    "engine_type" "text",
    "drivetrain" "text",
    "fuel_type" "text",
    "title_code" "text",
    "run_and_drive" boolean,
    "primary_damage" "text",
    "secondary_damage" "text",
    "estimated_retail_value" numeric(14,2),
    "cylinders" "text",
    "has_key" boolean,
    "vehicle_type" "text",
    "body_style" "text",
    "buy_now_price" numeric(14,2),
    "port_id" "uuid",
    "sale_status" "public"."sale_status" DEFAULT 'UNKNOWN'::"public"."sale_status" NOT NULL,
    "sale_flags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "yard_time_zone" "text",
    "auction_instant_utc" timestamp with time zone,
    "auction_end_utc" timestamp with time zone,
    "last_scraped_at" timestamp with time zone,
    "vin" "text",
    CONSTRAINT "vehicles_mileage_chk" CHECK ((("mileage" IS NULL) OR ("mileage" >= 0))),
    CONSTRAINT "vehicles_sale_flags_check" CHECK (("sale_flags" <@ ARRAY['BUY_NOW'::"text", 'PRE_BID_OPEN'::"text", 'HAS_RESERVE'::"text", 'PURE_SALE'::"text"]))
);


ALTER TABLE "public"."vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicles" IS 'Inventario de vehículos importados';



COMMENT ON COLUMN "public"."vehicles"."auction_end_at" IS 'Fecha y hora exacta del fin de la subasta. Monitorada por cron job.';



COMMENT ON COLUMN "public"."vehicles"."auction_auto_state_id" IS 'Estado al que pasar automáticamente cuando auction_end_at llegue. Opcional.';



COMMENT ON COLUMN "public"."vehicles"."auction_processed_at" IS 'Timestamp en que el cron procesó el fin de esta subasta. Evita reprocesamiento.';



COMMENT ON COLUMN "public"."vehicles"."source_url" IS 'Link del listado de origen (ej. Copart)';



COMMENT ON COLUMN "public"."vehicles"."engine_type" IS 'Engine description, e.g. "3.5L V-6 DOHC VVT"';



COMMENT ON COLUMN "public"."vehicles"."drivetrain" IS 'Drive type, e.g. "AWD", "FWD", "RWD", "4WD"';



COMMENT ON COLUMN "public"."vehicles"."fuel_type" IS 'Fuel type, e.g. "Gasoline", "Hybrid", "Electric"';



COMMENT ON COLUMN "public"."vehicles"."title_code" IS 'Auction title code / document type, e.g. "SC", "BILL OF SALE"';



COMMENT ON COLUMN "public"."vehicles"."run_and_drive" IS 'Whether the vehicle runs and drives per auction listing';



COMMENT ON COLUMN "public"."vehicles"."port_id" IS 'Puerto asociado al vehículo (opcional). FK a public.ports; ON DELETE SET NULL.';



COMMENT ON COLUMN "public"."vehicles"."sale_status" IS 'Estado del ciclo de venta de Copart (uno solo): FUTURE, PRE_BID, LIVE, SOLD, NO_SALE, PENDING, CANCELLED, UNKNOWN';



COMMENT ON COLUMN "public"."vehicles"."sale_flags" IS 'Modalidades de venta de Copart que pueden coexistir: BUY_NOW, PRE_BID_OPEN, HAS_RESERVE, PURE_SALE';



COMMENT ON COLUMN "public"."vehicles"."vin" IS 'VIN / número de chasis del vehículo (opcional). Texto libre, sin restricción de unicidad.';



ALTER TABLE ONLY "public"."audit_logs" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."audit_logs_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_vehicle_images"
    ADD CONSTRAINT "catalog_vehicle_images_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_categories"
    ADD CONSTRAINT "contact_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."contact_categories"
    ADD CONSTRAINT "contact_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_companies"
    ADD CONSTRAINT "contact_companies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_company_categories"
    ADD CONSTRAINT "contact_company_categories_key" UNIQUE ("company_id", "category_id");



ALTER TABLE ONLY "public"."contact_company_categories"
    ADD CONSTRAINT "contact_company_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_people"
    ADD CONSTRAINT "contact_people_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_person_categories"
    ADD CONSTRAINT "contact_person_categories_key" UNIQUE ("person_id", "category_id");



ALTER TABLE ONLY "public"."contact_person_categories"
    ADD CONSTRAINT "contact_person_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_event_advisor_key" UNIQUE ("event_id", "advisor_id");



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."follow_ups"
    ADD CONSTRAINT "follow_ups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_uniq" UNIQUE ("link_id", "user_id");



ALTER TABLE ONLY "public"."help_links"
    ADD CONSTRAINT "help_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_lead_id_advisor_id_key" UNIQUE ("lead_id", "advisor_id");



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_phones"
    ADD CONSTRAINT "lead_phones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_lead_tag_key" UNIQUE ("lead_id", "tag_id");



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_tags"
    ADD CONSTRAINT "lead_tags_owner_name_key" UNIQUE ("owner_id", "name");



ALTER TABLE ONLY "public"."lead_tags"
    ADD CONSTRAINT "lead_tags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pipeline_stages"
    ADD CONSTRAINT "pipeline_stages_pipeline_id_name_key" UNIQUE ("pipeline_id", "name");



ALTER TABLE ONLY "public"."pipeline_stages"
    ADD CONSTRAINT "pipeline_stages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_pipeline_id_from_stage_id_to_stage_id_key" UNIQUE ("pipeline_id", "from_stage_id", "to_stage_id");



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pipelines"
    ADD CONSTRAINT "pipelines_owner_id_name_key" UNIQUE ("owner_id", "name");



ALTER TABLE ONLY "public"."pipelines"
    ADD CONSTRAINT "pipelines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."ports"
    ADD CONSTRAINT "ports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_handle_key" UNIQUE ("handle");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_user_endpoint_key" UNIQUE ("user_id", "endpoint");



ALTER TABLE ONLY "public"."quote_attachments"
    ADD CONSTRAINT "quote_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_quote_id_user_id_key" UNIQUE ("quote_id", "user_id");



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_quote_id_reporter_id_key" UNIQUE ("quote_id", "reporter_id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_ice_brackets"
    ADD CONSTRAINT "tax_ice_brackets_key" UNIQUE ("year_offset", "displacement");



ALTER TABLE ONLY "public"."tax_ice_brackets"
    ADD CONSTRAINT "tax_ice_brackets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_vehicle_types"
    ADD CONSTRAINT "tax_vehicle_types_label_key" UNIQUE ("label");



ALTER TABLE ONLY "public"."tax_vehicle_types"
    ADD CONSTRAINT "tax_vehicle_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transport_rates"
    ADD CONSTRAINT "transport_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transport_rates"
    ADD CONSTRAINT "transport_rates_route_category_key" UNIQUE ("route_id", "category");



ALTER TABLE ONLY "public"."transport_routes"
    ADD CONSTRAINT "transport_routes_key_key" UNIQUE ("key");



ALTER TABLE ONLY "public"."transport_routes"
    ADD CONSTRAINT "transport_routes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_follow_ups"
    ADD CONSTRAINT "vehicle_follow_ups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_interests"
    ADD CONSTRAINT "vehicle_interests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_interests"
    ADD CONSTRAINT "vehicle_interests_vehicle_id_lead_id_key" UNIQUE ("vehicle_id", "lead_id");



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_vehicle_id_lead_id_key" UNIQUE ("vehicle_id", "lead_id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_state_history"
    ADD CONSTRAINT "vehicle_state_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_state_transitions"
    ADD CONSTRAINT "vehicle_state_transitions_from_state_id_to_state_id_key" UNIQUE ("from_state_id", "to_state_id");



ALTER TABLE ONLY "public"."vehicle_state_transitions"
    ADD CONSTRAINT "vehicle_state_transitions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_states"
    ADD CONSTRAINT "vehicle_states_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."vehicle_states"
    ADD CONSTRAINT "vehicle_states_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id");



CREATE INDEX "idx_audit_action" ON "public"."audit_logs" USING "btree" ("action");



CREATE INDEX "idx_audit_actor" ON "public"."audit_logs" USING "btree" ("actor_id");



CREATE INDEX "idx_audit_created" ON "public"."audit_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_audit_target" ON "public"."audit_logs" USING "btree" ("target_table", "target_id");



CREATE INDEX "idx_catalog_vehicles_active" ON "public"."catalog_vehicles" USING "btree" ("is_active");



CREATE INDEX "idx_catalog_vehicles_category" ON "public"."catalog_vehicles" USING "btree" ("category_id");



CREATE INDEX "idx_ccc_category" ON "public"."contact_company_categories" USING "btree" ("category_id");



CREATE INDEX "idx_ccc_company" ON "public"."contact_company_categories" USING "btree" ("company_id");



CREATE INDEX "idx_contact_companies_owner" ON "public"."contact_companies" USING "btree" ("owner_id");



CREATE INDEX "idx_contact_companies_visibility" ON "public"."contact_companies" USING "btree" ("visibility");



CREATE INDEX "idx_contact_people_company" ON "public"."contact_people" USING "btree" ("company_id");



CREATE INDEX "idx_contact_people_profile" ON "public"."contact_people" USING "btree" ("profile_id");



CREATE INDEX "idx_cpc_category" ON "public"."contact_person_categories" USING "btree" ("category_id");



CREATE INDEX "idx_cpc_person" ON "public"."contact_person_categories" USING "btree" ("person_id");



CREATE INDEX "idx_cvi_vehicle" ON "public"."catalog_vehicle_images" USING "btree" ("catalog_vehicle_id", "sort_order");



CREATE INDEX "idx_event_recipients_advisor" ON "public"."event_recipients" USING "btree" ("advisor_id");



CREATE INDEX "idx_event_recipients_event" ON "public"."event_recipients" USING "btree" ("event_id");



CREATE INDEX "idx_events_active" ON "public"."events" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_events_created" ON "public"."events" USING "btree" ("created_by");



CREATE INDEX "idx_events_starts" ON "public"."events" USING "btree" ("starts_at");



CREATE INDEX "idx_fu_active" ON "public"."follow_ups" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_fu_advisor" ON "public"."follow_ups" USING "btree" ("advisor_id");



CREATE INDEX "idx_fu_happened" ON "public"."follow_ups" USING "btree" ("happened_at" DESC);



CREATE INDEX "idx_fu_lead" ON "public"."follow_ups" USING "btree" ("lead_id");



CREATE INDEX "idx_fu_reminder" ON "public"."follow_ups" USING "btree" ("reminder_at") WHERE ("is_reminder" AND (NOT "reminder_sent"));



CREATE INDEX "idx_help_links_global" ON "public"."help_links" USING "btree" ("sort_order") WHERE ("owner_id" IS NULL);



CREATE INDEX "idx_help_links_owner" ON "public"."help_links" USING "btree" ("owner_id", "sort_order");



CREATE INDEX "idx_hlh_user" ON "public"."help_link_hidden" USING "btree" ("user_id");



CREATE INDEX "idx_la_active" ON "public"."lead_advisors" USING "btree" ("lead_id", "advisor_id") WHERE ("revoked_at" IS NULL);



CREATE INDEX "idx_la_advisor" ON "public"."lead_advisors" USING "btree" ("advisor_id");



CREATE INDEX "idx_la_lead" ON "public"."lead_advisors" USING "btree" ("lead_id");



CREATE INDEX "idx_leads_active" ON "public"."leads" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_leads_city_trgm" ON "public"."leads" USING "gin" ("public"."f_unaccent"("lower"(COALESCE("city", ''::"text"))) "extensions"."gin_trgm_ops") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_leads_created" ON "public"."leads" USING "btree" ("created_by");



CREATE UNIQUE INDEX "idx_leads_creator_seq" ON "public"."leads" USING "btree" ("created_by", "creator_seq");



CREATE INDEX "idx_leads_inactivity" ON "public"."leads" USING "btree" ("last_follow_up_at");



CREATE INDEX "idx_leads_name_trgm" ON "public"."leads" USING "gin" ("public"."f_unaccent"("lower"("full_name")) "extensions"."gin_trgm_ops") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "idx_leads_primary_phone_active" ON "public"."leads" USING "btree" ("primary_phone") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_leads_type" ON "public"."leads" USING "btree" ("type");



CREATE INDEX "idx_lta_tag" ON "public"."lead_tag_assignments" USING "btree" ("tag_id");



CREATE INDEX "idx_notif_created" ON "public"."notifications" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_notif_recipient" ON "public"."notifications" USING "btree" ("recipient_id");



CREATE INDEX "idx_notif_unread" ON "public"."notifications" USING "btree" ("recipient_id", "is_read") WHERE (NOT "is_read");



CREATE INDEX "idx_opp_active" ON "public"."opportunities" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_opp_advisor" ON "public"."opportunities" USING "btree" ("advisor_id");



CREATE INDEX "idx_opp_lead" ON "public"."opportunities" USING "btree" ("lead_id");



CREATE INDEX "idx_opp_pipeline" ON "public"."opportunities" USING "btree" ("pipeline_id");



CREATE INDEX "idx_opp_stage" ON "public"."opportunities" USING "btree" ("stage_id");



CREATE INDEX "idx_opp_status" ON "public"."opportunities" USING "btree" ("status");



CREATE INDEX "idx_opp_vehicle" ON "public"."opportunities" USING "btree" ("vehicle_id");



CREATE INDEX "idx_osh_opp" ON "public"."opportunity_state_history" USING "btree" ("opportunity_id");



CREATE INDEX "idx_pay_active" ON "public"."vehicle_payments" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_pay_date" ON "public"."vehicle_payments" USING "btree" ("payment_date" DESC);



CREATE INDEX "idx_pay_lead" ON "public"."vehicle_payments" USING "btree" ("lead_id");



CREATE INDEX "idx_pay_refund_pending" ON "public"."vehicle_payments" USING "btree" ("vehicle_id") WHERE ("refund_status" = 'pending'::"text");



CREATE INDEX "idx_pay_vehicle" ON "public"."vehicle_payments" USING "btree" ("vehicle_id");



CREATE UNIQUE INDEX "idx_pipelines_one_default" ON "public"."pipelines" USING "btree" ("owner_id") WHERE "is_default";



CREATE INDEX "idx_pipelines_owner" ON "public"."pipelines" USING "btree" ("owner_id");



CREATE INDEX "idx_ports_available" ON "public"."ports" USING "btree" ("is_available");



CREATE INDEX "idx_ports_created" ON "public"."ports" USING "btree" ("created_by");



CREATE INDEX "idx_profiles_active" ON "public"."profiles" USING "btree" ("is_active", "is_blocked");



CREATE INDEX "idx_profiles_handle" ON "public"."profiles" USING "btree" ("handle");



CREATE INDEX "idx_profiles_role" ON "public"."profiles" USING "btree" ("role");



CREATE INDEX "idx_pt_pipeline" ON "public"."pipeline_transitions" USING "btree" ("pipeline_id");



CREATE INDEX "idx_push_subscriptions_user_id" ON "public"."push_subscriptions" USING "btree" ("user_id");



CREATE INDEX "idx_qcom_parent" ON "public"."quote_comments" USING "btree" ("parent_id");



CREATE INDEX "idx_qcom_quote" ON "public"."quote_comments" USING "btree" ("quote_id");



CREATE INDEX "idx_qfav_quote" ON "public"."quote_favorites" USING "btree" ("quote_id");



CREATE INDEX "idx_qfav_user" ON "public"."quote_favorites" USING "btree" ("user_id");



CREATE INDEX "idx_qrep_quote" ON "public"."quote_reports" USING "btree" ("quote_id");



CREATE INDEX "idx_quote_attachments_quote" ON "public"."quote_attachments" USING "btree" ("quote_id");



CREATE INDEX "idx_quotes_catalog" ON "public"."quotes" USING "btree" ("catalog_vehicle_id");



CREATE INDEX "idx_quotes_created" ON "public"."quotes" USING "btree" ("created_by");



CREATE INDEX "idx_quotes_import_source" ON "public"."quotes" USING "btree" ("import_source");



CREATE INDEX "idx_quotes_lead" ON "public"."quotes" USING "btree" ("lead_id");



CREATE INDEX "idx_quotes_status" ON "public"."quotes" USING "btree" ("status");



CREATE INDEX "idx_quotes_vehicle" ON "public"."quotes" USING "btree" ("vehicle_id");



CREATE INDEX "idx_sales_active" ON "public"."sales" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_sales_advisor" ON "public"."sales" USING "btree" ("advisor_id");



CREATE INDEX "idx_sales_lead" ON "public"."sales" USING "btree" ("lead_id");



CREATE INDEX "idx_sales_vehicle" ON "public"."sales" USING "btree" ("vehicle_id");



CREATE UNIQUE INDEX "idx_stages_one_initial" ON "public"."pipeline_stages" USING "btree" ("pipeline_id") WHERE "is_initial";



CREATE INDEX "idx_stages_pipeline" ON "public"."pipeline_stages" USING "btree" ("pipeline_id", "sort_order");



CREATE INDEX "idx_transport_rates_route" ON "public"."transport_rates" USING "btree" ("route_id");



CREATE UNIQUE INDEX "idx_vehicle_leads_one_active" ON "public"."vehicle_leads" USING "btree" ("vehicle_id") WHERE ("is_active" = true);



CREATE INDEX "idx_vehicles_active" ON "public"."vehicles" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_auction_end" ON "public"."vehicles" USING "btree" ("auction_end_at") WHERE (("auction_end_at" IS NOT NULL) AND ("auction_processed_at" IS NULL) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_vehicles_created" ON "public"."vehicles" USING "btree" ("created_by");



CREATE INDEX "idx_vehicles_lead" ON "public"."vehicles" USING "btree" ("current_lead_id");



CREATE INDEX "idx_vehicles_lot" ON "public"."vehicles" USING "btree" ("lot");



CREATE UNIQUE INDEX "idx_vehicles_lot_active" ON "public"."vehicles" USING "btree" ("lot") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_port" ON "public"."vehicles" USING "btree" ("port_id");



CREATE INDEX "idx_vehicles_sale_flags" ON "public"."vehicles" USING "gin" ("sale_flags");



CREATE INDEX "idx_vehicles_state" ON "public"."vehicles" USING "btree" ("current_state_id");



CREATE INDEX "idx_vehicles_status_instant" ON "public"."vehicles" USING "btree" ("sale_status", "auction_instant_utc");



CREATE INDEX "idx_vfu_active" ON "public"."vehicle_follow_ups" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vfu_created" ON "public"."vehicle_follow_ups" USING "btree" ("created_by");



CREATE INDEX "idx_vfu_reminder" ON "public"."vehicle_follow_ups" USING "btree" ("reminder_at") WHERE ("is_reminder" AND (NOT "reminder_sent"));



CREATE INDEX "idx_vfu_vehicle" ON "public"."vehicle_follow_ups" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vi_advisor" ON "public"."vehicle_interests" USING "btree" ("advisor_id");



CREATE INDEX "idx_vi_lead" ON "public"."vehicle_interests" USING "btree" ("lead_id");



CREATE INDEX "idx_vi_vehicle" ON "public"."vehicle_interests" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vl_lead" ON "public"."vehicle_leads" USING "btree" ("lead_id");



CREATE INDEX "idx_vl_vehicle" ON "public"."vehicle_leads" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vr_advisor" ON "public"."vehicle_reservations" USING "btree" ("advisor_id");



CREATE INDEX "idx_vr_lead" ON "public"."vehicle_reservations" USING "btree" ("lead_id");



CREATE UNIQUE INDEX "idx_vr_one_confirmed" ON "public"."vehicle_reservations" USING "btree" ("vehicle_id") WHERE ("status" = 'confirmed'::"text");



CREATE UNIQUE INDEX "idx_vr_one_pending_per_lead" ON "public"."vehicle_reservations" USING "btree" ("vehicle_id", "lead_id") WHERE ("status" = 'pending'::"text");



CREATE INDEX "idx_vr_status" ON "public"."vehicle_reservations" USING "btree" ("status");



CREATE INDEX "idx_vr_vehicle" ON "public"."vehicle_reservations" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vsh_changed" ON "public"."vehicle_state_history" USING "btree" ("changed_at" DESC);



CREATE INDEX "idx_vsh_vehicle" ON "public"."vehicle_state_history" USING "btree" ("vehicle_id");



CREATE OR REPLACE TRIGGER "my_notifications" AFTER INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "supabase_functions"."http_request"('https://cli-el-importador-de-vehiculos.vercel.app/api/push/webhook', 'POST', '{"Content-type":"application/json","x-push-secret":"a78d000c8637b197b69a95cdd3a23b37ec81de9eacb81ed4cdc4fd0cc5c1483e"}', '{}', '5000');



CREATE OR REPLACE TRIGGER "trg_app_settings_upd" BEFORE UPDATE ON "public"."app_settings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_assign_creator_seq" BEFORE INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."assign_creator_seq"();



CREATE OR REPLACE TRIGGER "trg_catalog_categories_upd" BEFORE UPDATE ON "public"."catalog_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_catalog_custom_fields_default" BEFORE INSERT OR UPDATE ON "public"."catalog_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."normalize_catalog_custom_fields"();



CREATE OR REPLACE TRIGGER "trg_catalog_vehicles_upd" BEFORE UPDATE ON "public"."catalog_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_categories_upd" BEFORE UPDATE ON "public"."contact_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_companies_upd" BEFORE UPDATE ON "public"."contact_companies" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_people_upd" BEFORE UPDATE ON "public"."contact_people" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_create_lead_opportunity" AFTER INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."create_lead_opportunity"();



CREATE OR REPLACE TRIGGER "trg_create_lead_owner_advisor" AFTER INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."create_lead_owner_advisor"();



CREATE OR REPLACE TRIGGER "trg_events_upd" BEFORE UPDATE ON "public"."events" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_follow_up_inserted" AFTER INSERT ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."update_last_follow_up"();



CREATE OR REPLACE TRIGGER "trg_follow_ups_upd" BEFORE UPDATE ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_help_links_upd" BEFORE UPDATE ON "public"."help_links" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_lead_tags_upd" BEFORE UPDATE ON "public"."lead_tags" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_leads_upd" BEFORE UPDATE ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_log_leads" AFTER INSERT OR UPDATE ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."log_lead_changes"();



CREATE OR REPLACE TRIGGER "trg_log_payments" AFTER INSERT OR UPDATE ON "public"."vehicle_payments" FOR EACH ROW EXECUTE FUNCTION "public"."log_payment_changes"();



CREATE OR REPLACE TRIGGER "trg_log_quotes" AFTER INSERT OR UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."log_quote_changes"();



CREATE OR REPLACE TRIGGER "trg_log_tag_assignments" AFTER INSERT OR DELETE ON "public"."lead_tag_assignments" FOR EACH ROW EXECUTE FUNCTION "public"."log_tag_assignment_changes"();



CREATE OR REPLACE TRIGGER "trg_log_tags" AFTER INSERT OR DELETE OR UPDATE ON "public"."lead_tags" FOR EACH ROW EXECUTE FUNCTION "public"."log_tag_changes"();



CREATE OR REPLACE TRIGGER "trg_log_vehicles" AFTER INSERT OR UPDATE ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."log_vehicle_changes"();



CREATE OR REPLACE TRIGGER "trg_opportunities_upd" BEFORE UPDATE ON "public"."opportunities" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_payments_upd" BEFORE UPDATE ON "public"."vehicle_payments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_pipeline_stages_upd" BEFORE UPDATE ON "public"."pipeline_stages" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_pipelines_upd" BEFORE UPDATE ON "public"."pipelines" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_ports_upd" BEFORE UPDATE ON "public"."ports" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_prepare_lead" BEFORE INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."prepare_lead"();



CREATE OR REPLACE TRIGGER "trg_profiles_upd" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_qcom_set_author" BEFORE INSERT ON "public"."quote_comments" FOR EACH ROW EXECUTE FUNCTION "public"."set_comment_author"();



CREATE OR REPLACE TRIGGER "trg_qcom_upd" BEFORE UPDATE ON "public"."quote_comments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_qfav_count" AFTER INSERT OR DELETE ON "public"."quote_favorites" FOR EACH ROW EXECUTE FUNCTION "public"."tg_quote_favorites_count"();



CREATE OR REPLACE TRIGGER "trg_qrep_apply" AFTER INSERT OR DELETE ON "public"."quote_reports" FOR EACH ROW EXECUTE FUNCTION "public"."tg_quote_reports_apply"();



CREATE OR REPLACE TRIGGER "trg_quotes_upd" BEFORE UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_sales_upd" BEFORE UPDATE ON "public"."sales" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_seed_pipeline_on_profile" AFTER INSERT ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."seed_pipeline_on_profile"();



CREATE OR REPLACE TRIGGER "trg_tax_ice_brackets_upd" BEFORE UPDATE ON "public"."tax_ice_brackets" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_tax_vehicle_types_upd" BEFORE UPDATE ON "public"."tax_vehicle_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_transport_rates_upd" BEFORE UPDATE ON "public"."transport_rates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_transport_routes_upd" BEFORE UPDATE ON "public"."transport_routes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicle_states_upd" BEFORE UPDATE ON "public"."vehicle_states" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicles_upd" BEFORE UPDATE ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vfu_upd" BEFORE UPDATE ON "public"."vehicle_follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vi_upd" BEFORE UPDATE ON "public"."vehicle_interests" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vr_upd" BEFORE UPDATE ON "public"."vehicle_reservations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_importer_profile_id_fkey" FOREIGN KEY ("importer_profile_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_actor_lead_id_fkey" FOREIGN KEY ("actor_lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_vehicle_images"
    ADD CONSTRAINT "catalog_vehicle_images_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."contact_categories"
    ADD CONSTRAINT "contact_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."contact_companies"
    ADD CONSTRAINT "contact_companies_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_companies"
    ADD CONSTRAINT "contact_companies_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."contact_company_categories"
    ADD CONSTRAINT "contact_company_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."contact_categories"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_company_categories"
    ADD CONSTRAINT "contact_company_categories_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."contact_companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_people"
    ADD CONSTRAINT "contact_people_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "public"."contact_companies"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_people"
    ADD CONSTRAINT "contact_people_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."contact_person_categories"
    ADD CONSTRAINT "contact_person_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."contact_categories"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_person_categories"
    ADD CONSTRAINT "contact_person_categories_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "public"."contact_people"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."follow_ups"
    ADD CONSTRAINT "follow_ups_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."follow_ups"
    ADD CONSTRAINT "follow_ups_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "public"."help_links"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."help_links"
    ADD CONSTRAINT "help_links_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."help_links"
    ADD CONSTRAINT "help_links_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_shared_by_fkey" FOREIGN KEY ("shared_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_phones"
    ADD CONSTRAINT "lead_phones_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."lead_tags"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tags"
    ADD CONSTRAINT "lead_tags_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_pipeline_id_fkey" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "public"."pipeline_stages"("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id");



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_from_stage_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."pipeline_stages"("id");



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunities"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_to_stage_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."pipeline_stages"("id");



ALTER TABLE ONLY "public"."pipeline_stages"
    ADD CONSTRAINT "pipeline_stages_pipeline_id_fkey" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_from_stage_id_fkey" FOREIGN KEY ("from_stage_id") REFERENCES "public"."pipeline_stages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_pipeline_id_fkey" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pipeline_transitions"
    ADD CONSTRAINT "pipeline_transitions_to_stage_id_fkey" FOREIGN KEY ("to_stage_id") REFERENCES "public"."pipeline_stages"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pipelines"
    ADD CONSTRAINT "pipelines_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ports"
    ADD CONSTRAINT "ports_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."ports"
    ADD CONSTRAINT "ports_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_blocked_by_fkey" FOREIGN KEY ("blocked_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_attachments"
    ADD CONSTRAINT "quote_attachments_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_attachments"
    ADD CONSTRAINT "quote_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."quote_comments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tax_ice_brackets"
    ADD CONSTRAINT "tax_ice_brackets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tax_ice_brackets"
    ADD CONSTRAINT "tax_ice_brackets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tax_vehicle_types"
    ADD CONSTRAINT "tax_vehicle_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tax_vehicle_types"
    ADD CONSTRAINT "tax_vehicle_types_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transport_rates"
    ADD CONSTRAINT "transport_rates_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "public"."transport_routes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."transport_routes"
    ADD CONSTRAINT "transport_routes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transport_routes"
    ADD CONSTRAINT "transport_routes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_follow_ups"
    ADD CONSTRAINT "vehicle_follow_ups_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_follow_ups"
    ADD CONSTRAINT "vehicle_follow_ups_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_interests"
    ADD CONSTRAINT "vehicle_interests_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_interests"
    ADD CONSTRAINT "vehicle_interests_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_interests"
    ADD CONSTRAINT "vehicle_interests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_linked_by_fkey" FOREIGN KEY ("linked_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_unlinked_by_fkey" FOREIGN KEY ("unlinked_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_leads"
    ADD CONSTRAINT "vehicle_leads_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_refunded_by_fkey" FOREIGN KEY ("refunded_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_payments"
    ADD CONSTRAINT "vehicle_payments_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_deposit_payment_id_fkey" FOREIGN KEY ("deposit_payment_id") REFERENCES "public"."vehicle_payments"("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_reservations"
    ADD CONSTRAINT "vehicle_reservations_win_reported_by_fkey" FOREIGN KEY ("win_reported_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_state_history"
    ADD CONSTRAINT "vehicle_state_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_state_history"
    ADD CONSTRAINT "vehicle_state_history_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."vehicle_states"("id");



ALTER TABLE ONLY "public"."vehicle_state_history"
    ADD CONSTRAINT "vehicle_state_history_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."vehicle_states"("id");



ALTER TABLE ONLY "public"."vehicle_state_history"
    ADD CONSTRAINT "vehicle_state_history_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_state_transitions"
    ADD CONSTRAINT "vehicle_state_transitions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_state_transitions"
    ADD CONSTRAINT "vehicle_state_transitions_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_state_transitions"
    ADD CONSTRAINT "vehicle_state_transitions_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_states"
    ADD CONSTRAINT "vehicle_states_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicle_states"
    ADD CONSTRAINT "vehicle_states_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_auction_auto_state_fk" FOREIGN KEY ("auction_auto_state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_current_lead_fk" FOREIGN KEY ("current_lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_current_state_fk" FOREIGN KEY ("current_state_id") REFERENCES "public"."vehicle_states"("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_port_id_fkey" FOREIGN KEY ("port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicles"
    ADD CONSTRAINT "vehicles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE "public"."app_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "app_settings: leer autenticado" ON "public"."app_settings" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "app_settings: owner editar" ON "public"."app_settings" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_logs: admin lee no-owner" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = 'admin'::"public"."user_role") AND (("actor_id" IS NULL) OR (NOT (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "audit_logs"."actor_id") AND ("p"."role" = 'owner'::"public"."user_role"))))))));



CREATE POLICY "audit_logs: nadie inserta directo" ON "public"."audit_logs" FOR INSERT TO "authenticated" WITH CHECK (false);



CREATE POLICY "audit_logs: solo owner lee" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."catalog_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_categories: admin/owner gestionar" ON "public"."catalog_categories" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_categories: leer autenticado" ON "public"."catalog_categories" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."catalog_vehicle_images" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_vehicle_images: admin/owner gestionar" ON "public"."catalog_vehicle_images" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_vehicle_images: leer autenticado" ON "public"."catalog_vehicle_images" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."catalog_vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_vehicles: admin/owner gestionar" ON "public"."catalog_vehicles" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_vehicles: leer autenticado" ON "public"."catalog_vehicles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "ccc: acceso" ON "public"."contact_company_categories" TO "authenticated" USING ("public"."can_access_contact_company"("company_id")) WITH CHECK ("public"."can_access_contact_company"("company_id"));



ALTER TABLE "public"."contact_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "contact_categories: admin/owner" ON "public"."contact_categories" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



ALTER TABLE "public"."contact_companies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "contact_companies: editar" ON "public"."contact_companies" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (("visibility" = 'shared'::"text") OR ("owner_id" = "auth"."uid"())))) WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (("visibility" = 'shared'::"text") OR ("owner_id" = "auth"."uid"()))));



CREATE POLICY "contact_companies: eliminar" ON "public"."contact_companies" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (("visibility" = 'shared'::"text") OR ("owner_id" = "auth"."uid"()))));



CREATE POLICY "contact_companies: insertar" ON "public"."contact_companies" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("owner_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"())), false))));



CREATE POLICY "contact_companies: leer" ON "public"."contact_companies" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (("visibility" = 'shared'::"text") OR ("owner_id" = "auth"."uid"()))));



ALTER TABLE "public"."contact_company_categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."contact_people" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "contact_people: acceso" ON "public"."contact_people" TO "authenticated" USING ("public"."can_access_contact_company"("company_id")) WITH CHECK ("public"."can_access_contact_company"("company_id"));



ALTER TABLE "public"."contact_person_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "cpc: acceso" ON "public"."contact_person_categories" TO "authenticated" USING ("public"."can_access_contact_person"("person_id")) WITH CHECK ("public"."can_access_contact_person"("person_id"));



ALTER TABLE "public"."event_recipients" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "event_recipients: eliminar" ON "public"."event_recipients" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."is_event_creator"("event_id")));



CREATE POLICY "event_recipients: insertar" ON "public"."event_recipients" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."is_event_creator"("event_id")));



CREATE POLICY "event_recipients: leer" ON "public"."event_recipients" FOR SELECT TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."is_event_creator"("event_id")));



ALTER TABLE "public"."events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "events: editar" ON "public"."events" FOR UPDATE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "events: eliminar" ON "public"."events" FOR DELETE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "events: insertar" ON "public"."events" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"()) AND (NOT ( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"())))));



CREATE POLICY "events: leer" ON "public"."events" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("visibility" = 'public'::"public"."event_visibility") OR (("visibility" = 'selected'::"public"."event_visibility") AND "public"."is_event_recipient"("id")))));



ALTER TABLE "public"."follow_ups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "follow_ups: editar" ON "public"."follow_ups" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))))) WITH CHECK ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "follow_ups: eliminar" ON "public"."follow_ups" FOR DELETE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "follow_ups: insertar" ON "public"."follow_ups" FOR INSERT TO "authenticated" WITH CHECK (("public"."can_access_lead"("lead_id") AND ("advisor_id" = "auth"."uid"())));



CREATE POLICY "follow_ups: leer" ON "public"."follow_ups" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND "public"."can_access_lead"("lead_id") AND (("advisor_id" = "auth"."uid"()) OR ("visibility" = 'public'::"public"."follow_up_visibility") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



ALTER TABLE "public"."help_link_hidden" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "help_link_hidden: gestionar propios" ON "public"."help_link_hidden" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."help_links" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "help_links: editar" ON "public"."help_links" FOR UPDATE TO "authenticated" USING (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"()))) WITH CHECK (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: eliminar" ON "public"."help_links" FOR DELETE TO "authenticated" USING (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: insertar" ON "public"."help_links" FOR INSERT TO "authenticated" WITH CHECK (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: leer" ON "public"."help_links" FOR SELECT TO "authenticated" USING ((("owner_id" IS NULL) OR ("owner_id" = "auth"."uid"())));



ALTER TABLE "public"."lead_advisors" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_advisors: admin/owner gestionar" ON "public"."lead_advisors" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "lead_advisors: leer" ON "public"."lead_advisors" FOR SELECT TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."is_lead_owner"("lead_id")));



ALTER TABLE "public"."lead_phones" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_phones: editar con acceso" ON "public"."lead_phones" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR (EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_phones"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL))))));



CREATE POLICY "lead_phones: eliminar admin/owner" ON "public"."lead_phones" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "lead_phones: insertar con acceso" ON "public"."lead_phones" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR (EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_phones"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL))))));



CREATE POLICY "lead_phones: leer con acceso activo" ON "public"."lead_phones" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_phones"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))));



ALTER TABLE "public"."lead_tag_assignments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_tag_assignments: eliminar" ON "public"."lead_tag_assignments" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_tags" "t"
  WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))));



CREATE POLICY "lead_tag_assignments: insertar" ON "public"."lead_tag_assignments" FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."lead_tags" "t"
  WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))) AND "public"."can_access_lead"("lead_id")));



CREATE POLICY "lead_tag_assignments: leer" ON "public"."lead_tag_assignments" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_tags" "t"
  WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))));



ALTER TABLE "public"."lead_tags" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_tags: editar propias" ON "public"."lead_tags" FOR UPDATE TO "authenticated" USING (("owner_id" = "auth"."uid"())) WITH CHECK (("owner_id" = "auth"."uid"()));



CREATE POLICY "lead_tags: eliminar propias" ON "public"."lead_tags" FOR DELETE TO "authenticated" USING (("owner_id" = "auth"."uid"()));



CREATE POLICY "lead_tags: insertar propias" ON "public"."lead_tags" FOR INSERT TO "authenticated" WITH CHECK ((("owner_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."role" = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (COALESCE("p"."is_blocked", false) = false))))));



CREATE POLICY "lead_tags: leer propias" ON "public"."lead_tags" FOR SELECT TO "authenticated" USING (("owner_id" = "auth"."uid"()));



ALTER TABLE "public"."leads" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "leads: admin/owner eliminar" ON "public"."leads" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "leads: editar" ON "public"."leads" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_lead"("id"))));



CREATE POLICY "leads: insertar" ON "public"."leads" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."role" = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (COALESCE("p"."is_blocked", false) = false))))));



CREATE POLICY "leads: leer" ON "public"."leads" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_lead"("id"))));



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "notifications: leer propias" ON "public"."notifications" FOR SELECT TO "authenticated" USING (("recipient_id" = "auth"."uid"()));



CREATE POLICY "notifications: no insert directo" ON "public"."notifications" FOR INSERT TO "authenticated" WITH CHECK (false);



CREATE POLICY "notifications: no update directo" ON "public"."notifications" FOR UPDATE TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."opportunities" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "opportunities: editar" ON "public"."opportunities" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())))) WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "opportunities: eliminar" ON "public"."opportunities" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "opportunities: insertar" ON "public"."opportunities" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_access_lead"("lead_id")));



CREATE POLICY "opportunities: leer" ON "public"."opportunities" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id"))));



ALTER TABLE "public"."opportunity_state_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "osh: leer" ON "public"."opportunity_state_history" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."opportunities" "o"
  WHERE (("o"."id" = "opportunity_state_history"."opportunity_id") AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."can_access_lead"("o"."lead_id"))))));



CREATE POLICY "osh: no insert directo" ON "public"."opportunity_state_history" FOR INSERT TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."pipeline_stages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pipeline_stages: dueño gestionar" ON "public"."pipeline_stages" TO "authenticated" USING ("public"."owns_pipeline"("pipeline_id")) WITH CHECK ("public"."owns_pipeline"("pipeline_id"));



CREATE POLICY "pipeline_stages: leer autenticado" ON "public"."pipeline_stages" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."pipeline_transitions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pipeline_transitions: dueño gestionar" ON "public"."pipeline_transitions" TO "authenticated" USING ("public"."owns_pipeline"("pipeline_id")) WITH CHECK ("public"."owns_pipeline"("pipeline_id"));



CREATE POLICY "pipeline_transitions: leer autenticado" ON "public"."pipeline_transitions" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."pipelines" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pipelines: dueño editar" ON "public"."pipelines" FOR UPDATE TO "authenticated" USING (("owner_id" = "auth"."uid"())) WITH CHECK (("owner_id" = "auth"."uid"()));



CREATE POLICY "pipelines: dueño eliminar" ON "public"."pipelines" FOR DELETE TO "authenticated" USING (("owner_id" = "auth"."uid"()));



CREATE POLICY "pipelines: dueño insertar" ON "public"."pipelines" FOR INSERT TO "authenticated" WITH CHECK ((("owner_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."role" = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (COALESCE("p"."is_blocked", false) = false))))));



CREATE POLICY "pipelines: leer autenticado" ON "public"."pipelines" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."ports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ports: admin/owner gestionar" ON "public"."ports" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "ports: leer autenticado" ON "public"."ports" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles: admin editar" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = 'admin'::"public"."user_role") AND ("id" <> "auth"."uid"()) AND ("role" <> 'owner'::"public"."user_role"))) WITH CHECK (("role" <> 'owner'::"public"."user_role"));



CREATE POLICY "profiles: anon leer (página /asesores)" ON "public"."profiles" FOR SELECT USING (true);



CREATE POLICY "profiles: editar propio" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("id" = "auth"."uid"())) WITH CHECK ((("id" = "auth"."uid"()) AND ("role" = ( SELECT "profiles_1"."role"
   FROM "public"."profiles" "profiles_1"
  WHERE ("profiles_1"."id" = "auth"."uid"()))) AND ("is_blocked" = ( SELECT "profiles_1"."is_blocked"
   FROM "public"."profiles" "profiles_1"
  WHERE ("profiles_1"."id" = "auth"."uid"())))));



CREATE POLICY "profiles: insert trigger" ON "public"."profiles" FOR INSERT WITH CHECK (true);



CREATE POLICY "profiles: leer todos autenticado" ON "public"."profiles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "profiles: owner editar" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



CREATE POLICY "profiles: owner eliminar" ON "public"."profiles" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "push_subscriptions: gestionar propias" ON "public"."push_subscriptions" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "push_subscriptions: service role lee todas" ON "public"."push_subscriptions" FOR SELECT TO "service_role" USING (true);



ALTER TABLE "public"."quote_attachments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_attachments: editar admin/owner" ON "public"."quote_attachments" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_attachments: eliminar admin/owner" ON "public"."quote_attachments" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_attachments: leer" ON "public"."quote_attachments" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "quote_attachments: subir autenticado" ON "public"."quote_attachments" FOR INSERT TO "authenticated" WITH CHECK ((("uploaded_by" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"())), false))));



ALTER TABLE "public"."quote_comments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_comments: editar" ON "public"."quote_comments" FOR UPDATE TO "authenticated" USING ((("author_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))) WITH CHECK ((("author_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "quote_comments: eliminar" ON "public"."quote_comments" FOR DELETE TO "authenticated" USING ((("author_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "quote_comments: insertar" ON "public"."quote_comments" FOR INSERT TO "authenticated" WITH CHECK ((("author_id" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."role" = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (COALESCE("p"."is_blocked", false) = false))))));



CREATE POLICY "quote_comments: leer" ON "public"."quote_comments" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."quote_favorites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_favorites: eliminar propias" ON "public"."quote_favorites" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "quote_favorites: insertar propias" ON "public"."quote_favorites" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "quote_favorites: leer propias" ON "public"."quote_favorites" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."quote_reports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_reports: eliminar admin/owner" ON "public"."quote_reports" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_reports: insertar propio" ON "public"."quote_reports" FOR INSERT TO "authenticated" WITH CHECK ((("reporter_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"())), false))));



CREATE POLICY "quote_reports: leer" ON "public"."quote_reports" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("reporter_id" = "auth"."uid"())));



ALTER TABLE "public"."quotes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quotes: editar" ON "public"."quotes" FOR UPDATE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "quotes: insertar" ON "public"."quotes" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "quotes: leer" ON "public"."quotes" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales: editar" ON "public"."sales" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "sales: eliminar" ON "public"."sales" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "sales: insertar" ON "public"."sales" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "sales: leer" ON "public"."sales" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id"))));



ALTER TABLE "public"."tax_ice_brackets" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_ice_brackets: gestionar" ON "public"."tax_ice_brackets" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "tax_ice_brackets: leer" ON "public"."tax_ice_brackets" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."tax_vehicle_types" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_vehicle_types: gestionar" ON "public"."tax_vehicle_types" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "tax_vehicle_types: leer" ON "public"."tax_vehicle_types" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."transport_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "transport_rates: gestionar" ON "public"."transport_rates" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "transport_rates: leer" ON "public"."transport_rates" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."transport_routes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "transport_routes: gestionar" ON "public"."transport_routes" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "transport_routes: leer" ON "public"."transport_routes" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."vehicle_follow_ups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_follow_ups: editar" ON "public"."vehicle_follow_ups" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



CREATE POLICY "vehicle_follow_ups: eliminar" ON "public"."vehicle_follow_ups" FOR DELETE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_follow_ups: insertar" ON "public"."vehicle_follow_ups" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vehicle_follow_ups: leer" ON "public"."vehicle_follow_ups" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("visibility" = 'public'::"public"."follow_up_visibility") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



ALTER TABLE "public"."vehicle_interests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_interests: editar" ON "public"."vehicle_interests" FOR UPDATE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_interests: eliminar" ON "public"."vehicle_interests" FOR DELETE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_interests: insertar" ON "public"."vehicle_interests" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_access_lead"("lead_id")));



CREATE POLICY "vehicle_interests: leer" ON "public"."vehicle_interests" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id")));



ALTER TABLE "public"."vehicle_leads" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_leads: admin/owner gestionar" ON "public"."vehicle_leads" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "vehicle_leads: leer" ON "public"."vehicle_leads" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."can_access_lead"("lead_id")));



ALTER TABLE "public"."vehicle_payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_payments: editar solo owner" ON "public"."vehicle_payments" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."get_my_role"() = 'owner'::"public"."user_role"))) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



CREATE POLICY "vehicle_payments: eliminar solo owner" ON "public"."vehicle_payments" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



CREATE POLICY "vehicle_payments: insertar solo owner" ON "public"."vehicle_payments" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = 'owner'::"public"."user_role") AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vehicle_payments: leer" ON "public"."vehicle_payments" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."can_access_lead"("lead_id"))));



ALTER TABLE "public"."vehicle_reservations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vehicle_state_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_state_history: leer autenticado" ON "public"."vehicle_state_history" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "vehicle_state_history: no insert directo" ON "public"."vehicle_state_history" FOR INSERT TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."vehicle_state_transitions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_state_transitions: leer todos" ON "public"."vehicle_state_transitions" FOR SELECT USING (true);



CREATE POLICY "vehicle_state_transitions: owner CRUD" ON "public"."vehicle_state_transitions" TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."vehicle_states" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_states: leer todos" ON "public"."vehicle_states" FOR SELECT USING (true);



CREATE POLICY "vehicle_states: owner CRUD" ON "public"."vehicle_states" TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicles: editar" ON "public"."vehicles" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (NOT ( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))))) WITH CHECK ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicles: insertar" ON "public"."vehicles" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (NOT ( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vehicles: lectura pública" ON "public"."vehicles" FOR SELECT USING (("deleted_at" IS NULL));



CREATE POLICY "vehicles: owner eliminar" ON "public"."vehicles" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



CREATE POLICY "vr: editar" ON "public"."vehicle_reservations" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "vr: eliminar" ON "public"."vehicle_reservations" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "vr: insertar" ON "public"."vehicle_reservations" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_access_lead"("lead_id")));



CREATE POLICY "vr: leer" ON "public"."vehicle_reservations" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id")));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."quote_comments";









GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";








































































































































































































































































GRANT ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."assign_creator_seq"() TO "anon";
GRANT ALL ON FUNCTION "public"."assign_creator_seq"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."assign_creator_seq"() TO "service_role";



GRANT ALL ON FUNCTION "public"."authenticate_lead"("p_phone" "text", "p_password" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."authenticate_lead"("p_phone" "text", "p_password" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."authenticate_lead"("p_phone" "text", "p_password" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."block_signup_when_closed"() TO "anon";
GRANT ALL ON FUNCTION "public"."block_signup_when_closed"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."block_signup_when_closed"() TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_lead_opportunity"() TO "anon";
GRANT ALL ON FUNCTION "public"."create_lead_opportunity"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead_opportunity"() TO "service_role";



GRANT ALL ON FUNCTION "public"."create_lead_owner_advisor"() TO "anon";
GRANT ALL ON FUNCTION "public"."create_lead_owner_advisor"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead_owner_advisor"() TO "service_role";



GRANT ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."f_unaccent"("text") TO "anon";
GRANT ALL ON FUNCTION "public"."f_unaccent"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."f_unaccent"("text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_my_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_owner_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_owner_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_owner_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_registration_open"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."log_lead_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_lead_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_lead_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_payment_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_payment_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_payment_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_quote_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_quote_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_quote_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_tag_assignment_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_tag_assignment_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_tag_assignment_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_tag_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_tag_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_tag_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_vehicle_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_vehicle_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_vehicle_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_all_notifications_read"() TO "anon";
GRANT ALL ON FUNCTION "public"."mark_all_notifications_read"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_all_notifications_read"() TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() TO "anon";
GRANT ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_auctions_ending_soon"() TO "anon";
GRANT ALL ON FUNCTION "public"."notify_auctions_ending_soon"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_auctions_ending_soon"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."prepare_lead"() TO "anon";
GRANT ALL ON FUNCTION "public"."prepare_lead"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prepare_lead"() TO "service_role";



GRANT ALL ON FUNCTION "public"."process_ended_auctions"() TO "anon";
GRANT ALL ON FUNCTION "public"."process_ended_auctions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_ended_auctions"() TO "service_role";



GRANT ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."rotate_lead_portal_password"("p_lead_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."rotate_lead_portal_password"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rotate_lead_portal_password"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."lead_advisors" TO "anon";
GRANT ALL ON TABLE "public"."lead_advisors" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_advisors" TO "service_role";



GRANT ALL ON TABLE "public"."leads" TO "anon";
GRANT ALL ON TABLE "public"."leads" TO "authenticated";
GRANT ALL ON TABLE "public"."leads" TO "service_role";



GRANT ALL ON TABLE "public"."leads_safe" TO "anon";
GRANT ALL ON TABLE "public"."leads_safe" TO "authenticated";
GRANT ALL ON TABLE "public"."leads_safe" TO "service_role";



GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."seed_pipeline_on_profile"() TO "anon";
GRANT ALL ON FUNCTION "public"."seed_pipeline_on_profile"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_pipeline_on_profile"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_comment_author"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_comment_author"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_comment_author"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_user_role"("p_user_id" "uuid", "p_role" "public"."user_role") TO "anon";
GRANT ALL ON FUNCTION "public"."set_user_role"("p_user_id" "uuid", "p_role" "public"."user_role") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_user_role"("p_user_id" "uuid", "p_role" "public"."user_role") TO "service_role";



GRANT ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."tg_quote_favorites_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."tg_quote_favorites_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."tg_quote_favorites_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."tg_quote_reports_apply"() TO "anon";
GRANT ALL ON FUNCTION "public"."tg_quote_reports_apply"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."tg_quote_reports_apply"() TO "service_role";



GRANT ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."unaccent"("text") TO "postgres";
GRANT ALL ON FUNCTION "public"."unaccent"("text") TO "anon";
GRANT ALL ON FUNCTION "public"."unaccent"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unaccent"("text") TO "service_role";



GRANT ALL ON FUNCTION "public"."unaccent"("regdictionary", "text") TO "postgres";
GRANT ALL ON FUNCTION "public"."unaccent"("regdictionary", "text") TO "anon";
GRANT ALL ON FUNCTION "public"."unaccent"("regdictionary", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unaccent"("regdictionary", "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."unaccent_init"("internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."unaccent_init"("internal") TO "anon";
GRANT ALL ON FUNCTION "public"."unaccent_init"("internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unaccent_init"("internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."unaccent_lexize"("internal", "internal", "internal", "internal") TO "postgres";
GRANT ALL ON FUNCTION "public"."unaccent_lexize"("internal", "internal", "internal", "internal") TO "anon";
GRANT ALL ON FUNCTION "public"."unaccent_lexize"("internal", "internal", "internal", "internal") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unaccent_lexize"("internal", "internal", "internal", "internal") TO "service_role";



GRANT ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_last_follow_up"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_last_follow_up"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_last_follow_up"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") TO "service_role";
























GRANT ALL ON TABLE "public"."app_settings" TO "anon";
GRANT ALL ON TABLE "public"."app_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."app_settings" TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_categories" TO "anon";
GRANT ALL ON TABLE "public"."catalog_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_categories" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_vehicle_images" TO "anon";
GRANT ALL ON TABLE "public"."catalog_vehicle_images" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_vehicle_images" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_vehicles" TO "anon";
GRANT ALL ON TABLE "public"."catalog_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."contact_categories" TO "anon";
GRANT ALL ON TABLE "public"."contact_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_categories" TO "service_role";



GRANT ALL ON TABLE "public"."contact_companies" TO "anon";
GRANT ALL ON TABLE "public"."contact_companies" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_companies" TO "service_role";



GRANT ALL ON TABLE "public"."contact_company_categories" TO "anon";
GRANT ALL ON TABLE "public"."contact_company_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_company_categories" TO "service_role";



GRANT ALL ON TABLE "public"."contact_people" TO "anon";
GRANT ALL ON TABLE "public"."contact_people" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_people" TO "service_role";



GRANT ALL ON TABLE "public"."contact_person_categories" TO "anon";
GRANT ALL ON TABLE "public"."contact_person_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_person_categories" TO "service_role";



GRANT ALL ON TABLE "public"."event_recipients" TO "anon";
GRANT ALL ON TABLE "public"."event_recipients" TO "authenticated";
GRANT ALL ON TABLE "public"."event_recipients" TO "service_role";



GRANT ALL ON TABLE "public"."events" TO "anon";
GRANT ALL ON TABLE "public"."events" TO "authenticated";
GRANT ALL ON TABLE "public"."events" TO "service_role";



GRANT ALL ON TABLE "public"."follow_ups" TO "anon";
GRANT ALL ON TABLE "public"."follow_ups" TO "authenticated";
GRANT ALL ON TABLE "public"."follow_ups" TO "service_role";



GRANT ALL ON TABLE "public"."help_link_hidden" TO "anon";
GRANT ALL ON TABLE "public"."help_link_hidden" TO "authenticated";
GRANT ALL ON TABLE "public"."help_link_hidden" TO "service_role";



GRANT ALL ON TABLE "public"."help_links" TO "anon";
GRANT ALL ON TABLE "public"."help_links" TO "authenticated";
GRANT ALL ON TABLE "public"."help_links" TO "service_role";



GRANT ALL ON TABLE "public"."lead_phones" TO "anon";
GRANT ALL ON TABLE "public"."lead_phones" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_phones" TO "service_role";



GRANT ALL ON TABLE "public"."lead_tag_assignments" TO "anon";
GRANT ALL ON TABLE "public"."lead_tag_assignments" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_tag_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."lead_tags" TO "anon";
GRANT ALL ON TABLE "public"."lead_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_tags" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."opportunities" TO "anon";
GRANT ALL ON TABLE "public"."opportunities" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunities" TO "service_role";



GRANT ALL ON TABLE "public"."opportunity_state_history" TO "anon";
GRANT ALL ON TABLE "public"."opportunity_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunity_state_history" TO "service_role";



GRANT ALL ON TABLE "public"."pipeline_stages" TO "anon";
GRANT ALL ON TABLE "public"."pipeline_stages" TO "authenticated";
GRANT ALL ON TABLE "public"."pipeline_stages" TO "service_role";



GRANT ALL ON TABLE "public"."pipeline_transitions" TO "anon";
GRANT ALL ON TABLE "public"."pipeline_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."pipeline_transitions" TO "service_role";



GRANT ALL ON TABLE "public"."pipelines" TO "anon";
GRANT ALL ON TABLE "public"."pipelines" TO "authenticated";
GRANT ALL ON TABLE "public"."pipelines" TO "service_role";



GRANT ALL ON TABLE "public"."ports" TO "anon";
GRANT ALL ON TABLE "public"."ports" TO "authenticated";
GRANT ALL ON TABLE "public"."ports" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."push_subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "service_role";



GRANT ALL ON TABLE "public"."quote_attachments" TO "anon";
GRANT ALL ON TABLE "public"."quote_attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_attachments" TO "service_role";



GRANT ALL ON TABLE "public"."quote_comments" TO "anon";
GRANT ALL ON TABLE "public"."quote_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_comments" TO "service_role";



GRANT ALL ON TABLE "public"."quote_favorites" TO "anon";
GRANT ALL ON TABLE "public"."quote_favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_favorites" TO "service_role";



GRANT ALL ON TABLE "public"."quote_reports" TO "anon";
GRANT ALL ON TABLE "public"."quote_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_reports" TO "service_role";



GRANT ALL ON TABLE "public"."quotes" TO "anon";
GRANT ALL ON TABLE "public"."quotes" TO "authenticated";
GRANT ALL ON TABLE "public"."quotes" TO "service_role";



GRANT ALL ON TABLE "public"."sales" TO "anon";
GRANT ALL ON TABLE "public"."sales" TO "authenticated";
GRANT ALL ON TABLE "public"."sales" TO "service_role";



GRANT ALL ON TABLE "public"."tax_ice_brackets" TO "anon";
GRANT ALL ON TABLE "public"."tax_ice_brackets" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_ice_brackets" TO "service_role";



GRANT ALL ON TABLE "public"."tax_vehicle_types" TO "anon";
GRANT ALL ON TABLE "public"."tax_vehicle_types" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_vehicle_types" TO "service_role";



GRANT ALL ON TABLE "public"."transport_rates" TO "anon";
GRANT ALL ON TABLE "public"."transport_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."transport_rates" TO "service_role";



GRANT ALL ON TABLE "public"."transport_routes" TO "anon";
GRANT ALL ON TABLE "public"."transport_routes" TO "authenticated";
GRANT ALL ON TABLE "public"."transport_routes" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_follow_ups" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_follow_ups" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_follow_ups" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_interests" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_interests" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_interests" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_leads" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_leads" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_leads" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_payments" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_payments" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_reservations" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_reservations" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_reservations" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_state_history" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_history" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_state_transitions" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_state_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_transitions" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_states" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_states" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_states" TO "service_role";



GRANT ALL ON TABLE "public"."vehicles" TO "anon";
GRANT ALL ON TABLE "public"."vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicles" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































drop trigger if exists "trg_app_settings_upd" on "public"."app_settings";

drop trigger if exists "trg_catalog_categories_upd" on "public"."catalog_categories";

drop trigger if exists "trg_catalog_custom_fields_default" on "public"."catalog_vehicles";

drop trigger if exists "trg_catalog_vehicles_upd" on "public"."catalog_vehicles";

drop trigger if exists "trg_contact_categories_upd" on "public"."contact_categories";

drop trigger if exists "trg_contact_companies_upd" on "public"."contact_companies";

drop trigger if exists "trg_contact_people_upd" on "public"."contact_people";

drop trigger if exists "trg_events_upd" on "public"."events";

drop trigger if exists "trg_follow_up_inserted" on "public"."follow_ups";

drop trigger if exists "trg_follow_ups_upd" on "public"."follow_ups";

drop trigger if exists "trg_help_links_upd" on "public"."help_links";

drop trigger if exists "trg_log_tag_assignments" on "public"."lead_tag_assignments";

drop trigger if exists "trg_lead_tags_upd" on "public"."lead_tags";

drop trigger if exists "trg_log_tags" on "public"."lead_tags";

drop trigger if exists "trg_assign_creator_seq" on "public"."leads";

drop trigger if exists "trg_create_lead_opportunity" on "public"."leads";

drop trigger if exists "trg_create_lead_owner_advisor" on "public"."leads";

drop trigger if exists "trg_leads_upd" on "public"."leads";

drop trigger if exists "trg_log_leads" on "public"."leads";

drop trigger if exists "trg_prepare_lead" on "public"."leads";

drop trigger if exists "trg_opportunities_upd" on "public"."opportunities";

drop trigger if exists "trg_pipeline_stages_upd" on "public"."pipeline_stages";

drop trigger if exists "trg_pipelines_upd" on "public"."pipelines";

drop trigger if exists "trg_ports_upd" on "public"."ports";

drop trigger if exists "trg_profiles_upd" on "public"."profiles";

drop trigger if exists "trg_seed_pipeline_on_profile" on "public"."profiles";

drop trigger if exists "trg_qcom_set_author" on "public"."quote_comments";

drop trigger if exists "trg_qcom_upd" on "public"."quote_comments";

drop trigger if exists "trg_qfav_count" on "public"."quote_favorites";

drop trigger if exists "trg_qrep_apply" on "public"."quote_reports";

drop trigger if exists "trg_log_quotes" on "public"."quotes";

drop trigger if exists "trg_quotes_upd" on "public"."quotes";

drop trigger if exists "trg_sales_upd" on "public"."sales";

drop trigger if exists "trg_tax_ice_brackets_upd" on "public"."tax_ice_brackets";

drop trigger if exists "trg_tax_vehicle_types_upd" on "public"."tax_vehicle_types";

drop trigger if exists "trg_transport_rates_upd" on "public"."transport_rates";

drop trigger if exists "trg_transport_routes_upd" on "public"."transport_routes";

drop trigger if exists "trg_vfu_upd" on "public"."vehicle_follow_ups";

drop trigger if exists "trg_vi_upd" on "public"."vehicle_interests";

drop trigger if exists "trg_log_payments" on "public"."vehicle_payments";

drop trigger if exists "trg_payments_upd" on "public"."vehicle_payments";

drop trigger if exists "trg_vr_upd" on "public"."vehicle_reservations";

drop trigger if exists "trg_vehicle_states_upd" on "public"."vehicle_states";

drop trigger if exists "trg_log_vehicles" on "public"."vehicles";

drop trigger if exists "trg_vehicles_upd" on "public"."vehicles";

drop policy "app_settings: owner editar" on "public"."app_settings";

drop policy "audit_logs: admin lee no-owner" on "public"."audit_logs";

drop policy "audit_logs: solo owner lee" on "public"."audit_logs";

drop policy "catalog_categories: admin/owner gestionar" on "public"."catalog_categories";

drop policy "catalog_vehicle_images: admin/owner gestionar" on "public"."catalog_vehicle_images";

drop policy "catalog_vehicles: admin/owner gestionar" on "public"."catalog_vehicles";

drop policy "contact_categories: admin/owner" on "public"."contact_categories";

drop policy "contact_companies: editar" on "public"."contact_companies";

drop policy "contact_companies: eliminar" on "public"."contact_companies";

drop policy "contact_companies: insertar" on "public"."contact_companies";

drop policy "contact_companies: leer" on "public"."contact_companies";

drop policy "ccc: acceso" on "public"."contact_company_categories";

drop policy "contact_people: acceso" on "public"."contact_people";

drop policy "cpc: acceso" on "public"."contact_person_categories";

drop policy "event_recipients: eliminar" on "public"."event_recipients";

drop policy "event_recipients: insertar" on "public"."event_recipients";

drop policy "event_recipients: leer" on "public"."event_recipients";

drop policy "events: editar" on "public"."events";

drop policy "events: eliminar" on "public"."events";

drop policy "events: insertar" on "public"."events";

drop policy "events: leer" on "public"."events";

drop policy "follow_ups: editar" on "public"."follow_ups";

drop policy "follow_ups: eliminar" on "public"."follow_ups";

drop policy "follow_ups: insertar" on "public"."follow_ups";

drop policy "follow_ups: leer" on "public"."follow_ups";

drop policy "help_links: editar" on "public"."help_links";

drop policy "help_links: eliminar" on "public"."help_links";

drop policy "help_links: insertar" on "public"."help_links";

drop policy "lead_advisors: admin/owner gestionar" on "public"."lead_advisors";

drop policy "lead_advisors: leer" on "public"."lead_advisors";

drop policy "lead_phones: editar con acceso" on "public"."lead_phones";

drop policy "lead_phones: eliminar admin/owner" on "public"."lead_phones";

drop policy "lead_phones: insertar con acceso" on "public"."lead_phones";

drop policy "lead_phones: leer con acceso activo" on "public"."lead_phones";

drop policy "lead_tag_assignments: eliminar" on "public"."lead_tag_assignments";

drop policy "lead_tag_assignments: insertar" on "public"."lead_tag_assignments";

drop policy "lead_tag_assignments: leer" on "public"."lead_tag_assignments";

drop policy "lead_tags: insertar propias" on "public"."lead_tags";

drop policy "leads: admin/owner eliminar" on "public"."leads";

drop policy "leads: editar" on "public"."leads";

drop policy "leads: insertar" on "public"."leads";

drop policy "leads: leer" on "public"."leads";

drop policy "opportunities: editar" on "public"."opportunities";

drop policy "opportunities: eliminar" on "public"."opportunities";

drop policy "opportunities: insertar" on "public"."opportunities";

drop policy "opportunities: leer" on "public"."opportunities";

drop policy "osh: leer" on "public"."opportunity_state_history";

drop policy "pipeline_stages: dueño gestionar" on "public"."pipeline_stages";

drop policy "pipeline_transitions: dueño gestionar" on "public"."pipeline_transitions";

drop policy "pipelines: dueño insertar" on "public"."pipelines";

drop policy "ports: admin/owner gestionar" on "public"."ports";

drop policy "profiles: admin editar" on "public"."profiles";

drop policy "profiles: editar propio" on "public"."profiles";

drop policy "profiles: owner editar" on "public"."profiles";

drop policy "profiles: owner eliminar" on "public"."profiles";

drop policy "quote_attachments: editar admin/owner" on "public"."quote_attachments";

drop policy "quote_attachments: eliminar admin/owner" on "public"."quote_attachments";

drop policy "quote_attachments: subir autenticado" on "public"."quote_attachments";

drop policy "quote_comments: editar" on "public"."quote_comments";

drop policy "quote_comments: eliminar" on "public"."quote_comments";

drop policy "quote_comments: insertar" on "public"."quote_comments";

drop policy "quote_reports: eliminar admin/owner" on "public"."quote_reports";

drop policy "quote_reports: insertar propio" on "public"."quote_reports";

drop policy "quote_reports: leer" on "public"."quote_reports";

drop policy "quotes: editar" on "public"."quotes";

drop policy "quotes: insertar" on "public"."quotes";

drop policy "sales: editar" on "public"."sales";

drop policy "sales: eliminar" on "public"."sales";

drop policy "sales: insertar" on "public"."sales";

drop policy "sales: leer" on "public"."sales";

drop policy "tax_ice_brackets: gestionar" on "public"."tax_ice_brackets";

drop policy "tax_vehicle_types: gestionar" on "public"."tax_vehicle_types";

drop policy "transport_rates: gestionar" on "public"."transport_rates";

drop policy "transport_routes: gestionar" on "public"."transport_routes";

drop policy "vehicle_follow_ups: editar" on "public"."vehicle_follow_ups";

drop policy "vehicle_follow_ups: eliminar" on "public"."vehicle_follow_ups";

drop policy "vehicle_follow_ups: insertar" on "public"."vehicle_follow_ups";

drop policy "vehicle_follow_ups: leer" on "public"."vehicle_follow_ups";

drop policy "vehicle_interests: editar" on "public"."vehicle_interests";

drop policy "vehicle_interests: eliminar" on "public"."vehicle_interests";

drop policy "vehicle_interests: insertar" on "public"."vehicle_interests";

drop policy "vehicle_interests: leer" on "public"."vehicle_interests";

drop policy "vehicle_leads: admin/owner gestionar" on "public"."vehicle_leads";

drop policy "vehicle_leads: leer" on "public"."vehicle_leads";

drop policy "vehicle_payments: editar solo owner" on "public"."vehicle_payments";

drop policy "vehicle_payments: eliminar solo owner" on "public"."vehicle_payments";

drop policy "vehicle_payments: insertar solo owner" on "public"."vehicle_payments";

drop policy "vehicle_payments: leer" on "public"."vehicle_payments";

drop policy "vr: editar" on "public"."vehicle_reservations";

drop policy "vr: eliminar" on "public"."vehicle_reservations";

drop policy "vr: insertar" on "public"."vehicle_reservations";

drop policy "vr: leer" on "public"."vehicle_reservations";

drop policy "vehicle_state_transitions: owner CRUD" on "public"."vehicle_state_transitions";

drop policy "vehicle_states: owner CRUD" on "public"."vehicle_states";

drop policy "vehicles: editar" on "public"."vehicles";

drop policy "vehicles: insertar" on "public"."vehicles";

drop policy "vehicles: owner eliminar" on "public"."vehicles";

alter table "public"."app_settings" drop constraint "app_settings_importer_profile_id_fkey";

alter table "public"."app_settings" drop constraint "app_settings_updated_by_fkey";

alter table "public"."audit_logs" drop constraint "audit_logs_actor_id_fkey";

alter table "public"."audit_logs" drop constraint "audit_logs_actor_lead_id_fkey";

alter table "public"."catalog_categories" drop constraint "catalog_categories_created_by_fkey";

alter table "public"."catalog_categories" drop constraint "catalog_categories_updated_by_fkey";

alter table "public"."catalog_vehicle_images" drop constraint "catalog_vehicle_images_catalog_vehicle_id_fkey";

alter table "public"."catalog_vehicles" drop constraint "catalog_vehicles_category_id_fkey";

alter table "public"."catalog_vehicles" drop constraint "catalog_vehicles_created_by_fkey";

alter table "public"."catalog_vehicles" drop constraint "catalog_vehicles_updated_by_fkey";

alter table "public"."contact_categories" drop constraint "contact_categories_created_by_fkey";

alter table "public"."contact_companies" drop constraint "contact_companies_owner_id_fkey";

alter table "public"."contact_companies" drop constraint "contact_companies_updated_by_fkey";

alter table "public"."contact_company_categories" drop constraint "contact_company_categories_category_id_fkey";

alter table "public"."contact_company_categories" drop constraint "contact_company_categories_company_id_fkey";

alter table "public"."contact_people" drop constraint "contact_people_company_id_fkey";

alter table "public"."contact_people" drop constraint "contact_people_profile_id_fkey";

alter table "public"."contact_person_categories" drop constraint "contact_person_categories_category_id_fkey";

alter table "public"."contact_person_categories" drop constraint "contact_person_categories_person_id_fkey";

alter table "public"."event_recipients" drop constraint "event_recipients_advisor_id_fkey";

alter table "public"."event_recipients" drop constraint "event_recipients_event_id_fkey";

alter table "public"."events" drop constraint "events_created_by_fkey";

alter table "public"."events" drop constraint "events_updated_by_fkey";

alter table "public"."follow_ups" drop constraint "follow_ups_advisor_id_fkey";

alter table "public"."follow_ups" drop constraint "follow_ups_lead_id_fkey";

alter table "public"."help_link_hidden" drop constraint "help_link_hidden_link_id_fkey";

alter table "public"."help_link_hidden" drop constraint "help_link_hidden_user_id_fkey";

alter table "public"."help_links" drop constraint "help_links_created_by_fkey";

alter table "public"."help_links" drop constraint "help_links_owner_id_fkey";

alter table "public"."lead_advisors" drop constraint "lead_advisors_advisor_id_fkey";

alter table "public"."lead_advisors" drop constraint "lead_advisors_lead_id_fkey";

alter table "public"."lead_advisors" drop constraint "lead_advisors_revoked_by_fkey";

alter table "public"."lead_advisors" drop constraint "lead_advisors_shared_by_fkey";

alter table "public"."lead_phones" drop constraint "lead_phones_lead_id_fkey";

alter table "public"."lead_tag_assignments" drop constraint "lead_tag_assignments_lead_id_fkey";

alter table "public"."lead_tag_assignments" drop constraint "lead_tag_assignments_tag_id_fkey";

alter table "public"."lead_tags" drop constraint "lead_tags_owner_id_fkey";

alter table "public"."leads" drop constraint "leads_created_by_fkey";

alter table "public"."notifications" drop constraint "notifications_recipient_id_fkey";

alter table "public"."opportunities" drop constraint "opportunities_advisor_id_fkey";

alter table "public"."opportunities" drop constraint "opportunities_created_by_fkey";

alter table "public"."opportunities" drop constraint "opportunities_lead_id_fkey";

alter table "public"."opportunities" drop constraint "opportunities_pipeline_id_fkey";

alter table "public"."opportunities" drop constraint "opportunities_stage_id_fkey";

alter table "public"."opportunities" drop constraint "opportunities_vehicle_id_fkey";

alter table "public"."opportunity_state_history" drop constraint "opportunity_state_history_changed_by_fkey";

alter table "public"."opportunity_state_history" drop constraint "opportunity_state_history_from_stage_id_fkey";

alter table "public"."opportunity_state_history" drop constraint "opportunity_state_history_opportunity_id_fkey";

alter table "public"."opportunity_state_history" drop constraint "opportunity_state_history_to_stage_id_fkey";

alter table "public"."pipeline_stages" drop constraint "pipeline_stages_pipeline_id_fkey";

alter table "public"."pipeline_transitions" drop constraint "pipeline_transitions_created_by_fkey";

alter table "public"."pipeline_transitions" drop constraint "pipeline_transitions_from_stage_id_fkey";

alter table "public"."pipeline_transitions" drop constraint "pipeline_transitions_pipeline_id_fkey";

alter table "public"."pipeline_transitions" drop constraint "pipeline_transitions_to_stage_id_fkey";

alter table "public"."pipelines" drop constraint "pipelines_owner_id_fkey";

alter table "public"."ports" drop constraint "ports_created_by_fkey";

alter table "public"."ports" drop constraint "ports_updated_by_fkey";

alter table "public"."profiles" drop constraint "profiles_blocked_by_fkey";

alter table "public"."push_subscriptions" drop constraint "push_subscriptions_user_id_fkey";

alter table "public"."quote_attachments" drop constraint "quote_attachments_quote_id_fkey";

alter table "public"."quote_attachments" drop constraint "quote_attachments_uploaded_by_fkey";

alter table "public"."quote_comments" drop constraint "quote_comments_author_id_fkey";

alter table "public"."quote_comments" drop constraint "quote_comments_deleted_by_fkey";

alter table "public"."quote_comments" drop constraint "quote_comments_parent_id_fkey";

alter table "public"."quote_comments" drop constraint "quote_comments_quote_id_fkey";

alter table "public"."quote_favorites" drop constraint "quote_favorites_quote_id_fkey";

alter table "public"."quote_favorites" drop constraint "quote_favorites_user_id_fkey";

alter table "public"."quote_reports" drop constraint "quote_reports_quote_id_fkey";

alter table "public"."quote_reports" drop constraint "quote_reports_reporter_id_fkey";

alter table "public"."quotes" drop constraint "quotes_catalog_vehicle_id_fkey";

alter table "public"."quotes" drop constraint "quotes_created_by_fkey";

alter table "public"."quotes" drop constraint "quotes_lead_id_fkey";

alter table "public"."quotes" drop constraint "quotes_reported_by_fkey";

alter table "public"."quotes" drop constraint "quotes_vehicle_id_fkey";

alter table "public"."sales" drop constraint "sales_advisor_id_fkey";

alter table "public"."sales" drop constraint "sales_created_by_fkey";

alter table "public"."sales" drop constraint "sales_lead_id_fkey";

alter table "public"."sales" drop constraint "sales_vehicle_id_fkey";

alter table "public"."tax_ice_brackets" drop constraint "tax_ice_brackets_created_by_fkey";

alter table "public"."tax_ice_brackets" drop constraint "tax_ice_brackets_updated_by_fkey";

alter table "public"."tax_vehicle_types" drop constraint "tax_vehicle_types_created_by_fkey";

alter table "public"."tax_vehicle_types" drop constraint "tax_vehicle_types_updated_by_fkey";

alter table "public"."transport_rates" drop constraint "transport_rates_route_id_fkey";

alter table "public"."transport_routes" drop constraint "transport_routes_created_by_fkey";

alter table "public"."transport_routes" drop constraint "transport_routes_updated_by_fkey";

alter table "public"."vehicle_follow_ups" drop constraint "vehicle_follow_ups_created_by_fkey";

alter table "public"."vehicle_follow_ups" drop constraint "vehicle_follow_ups_vehicle_id_fkey";

alter table "public"."vehicle_interests" drop constraint "vehicle_interests_advisor_id_fkey";

alter table "public"."vehicle_interests" drop constraint "vehicle_interests_lead_id_fkey";

alter table "public"."vehicle_interests" drop constraint "vehicle_interests_vehicle_id_fkey";

alter table "public"."vehicle_leads" drop constraint "vehicle_leads_lead_id_fkey";

alter table "public"."vehicle_leads" drop constraint "vehicle_leads_linked_by_fkey";

alter table "public"."vehicle_leads" drop constraint "vehicle_leads_unlinked_by_fkey";

alter table "public"."vehicle_leads" drop constraint "vehicle_leads_vehicle_id_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_confirmed_by_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_created_by_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_lead_id_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_refunded_by_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_updated_by_fkey";

alter table "public"."vehicle_payments" drop constraint "vehicle_payments_vehicle_id_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_advisor_id_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_confirmed_by_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_created_by_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_deposit_payment_id_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_lead_id_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_vehicle_id_fkey";

alter table "public"."vehicle_reservations" drop constraint "vehicle_reservations_win_reported_by_fkey";

alter table "public"."vehicle_state_history" drop constraint "vehicle_state_history_changed_by_fkey";

alter table "public"."vehicle_state_history" drop constraint "vehicle_state_history_from_state_id_fkey";

alter table "public"."vehicle_state_history" drop constraint "vehicle_state_history_to_state_id_fkey";

alter table "public"."vehicle_state_history" drop constraint "vehicle_state_history_vehicle_id_fkey";

alter table "public"."vehicle_state_transitions" drop constraint "vehicle_state_transitions_created_by_fkey";

alter table "public"."vehicle_state_transitions" drop constraint "vehicle_state_transitions_from_state_id_fkey";

alter table "public"."vehicle_state_transitions" drop constraint "vehicle_state_transitions_to_state_id_fkey";

alter table "public"."vehicle_states" drop constraint "vehicle_states_created_by_fkey";

alter table "public"."vehicle_states" drop constraint "vehicle_states_updated_by_fkey";

alter table "public"."vehicles" drop constraint "vehicles_auction_auto_state_fk";

alter table "public"."vehicles" drop constraint "vehicles_created_by_fkey";

alter table "public"."vehicles" drop constraint "vehicles_current_lead_fk";

alter table "public"."vehicles" drop constraint "vehicles_current_state_fk";

alter table "public"."vehicles" drop constraint "vehicles_deleted_by_fkey";

alter table "public"."vehicles" drop constraint "vehicles_port_id_fkey";

alter table "public"."vehicles" drop constraint "vehicles_updated_by_fkey";

drop function if exists "public"."create_lead"(p_full_name text, p_primary_phone text, p_type lead_type, p_address text, p_age integer, p_notes text, p_city text, p_country text, p_gender text, p_origin text);

drop function if exists "public"."create_reservation"(p_vehicle_id uuid, p_lead_id uuid, p_deposit_usd numeric, p_deposit_bob numeric, p_method payment_method, p_reference text, p_notes text);

drop function if exists "public"."set_payment_refund"(p_payment_id uuid, p_refund_status text, p_amount_usd numeric, p_amount_bob numeric, p_method payment_method, p_reference text, p_reason text);

drop function if exists "public"."set_user_role"(p_user_id uuid, p_role user_role);

drop view if exists "public"."leads_safe";

drop index if exists "public"."idx_leads_city_trgm";

drop index if exists "public"."idx_leads_name_trgm";

alter table "public"."audit_logs" alter column "action" set data type public.log_action using "action"::text::public.log_action;

alter table "public"."audit_logs" alter column "id" set default nextval('public.audit_logs_id_seq'::regclass);

alter table "public"."catalog_categories" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."catalog_vehicle_images" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."catalog_vehicles" alter column "fuel_type" set data type public.catalog_fuel_type using "fuel_type"::text::public.catalog_fuel_type;

alter table "public"."catalog_vehicles" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."contact_categories" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."contact_companies" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."contact_company_categories" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."contact_people" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."contact_person_categories" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."event_recipients" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."events" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."events" alter column "status" set default 'pending'::public.follow_up_status;

alter table "public"."events" alter column "status" set data type public.follow_up_status using "status"::text::public.follow_up_status;

alter table "public"."events" alter column "visibility" set default 'private'::public.event_visibility;

alter table "public"."events" alter column "visibility" set data type public.event_visibility using "visibility"::text::public.event_visibility;

alter table "public"."follow_ups" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."follow_ups" alter column "status" set default 'pending'::public.follow_up_status;

alter table "public"."follow_ups" alter column "status" set data type public.follow_up_status using "status"::text::public.follow_up_status;

alter table "public"."follow_ups" alter column "type" set default 'note'::public.follow_up_type;

alter table "public"."follow_ups" alter column "type" set data type public.follow_up_type using "type"::text::public.follow_up_type;

alter table "public"."follow_ups" alter column "visibility" set default 'private'::public.follow_up_visibility;

alter table "public"."follow_ups" alter column "visibility" set data type public.follow_up_visibility using "visibility"::text::public.follow_up_visibility;

alter table "public"."help_link_hidden" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."help_links" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."lead_advisors" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."lead_phones" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."lead_tag_assignments" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."lead_tags" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."leads" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."leads" alter column "origin" set data type public.lead_origin using "origin"::text::public.lead_origin;

alter table "public"."leads" alter column "type" set default 'lead'::public.lead_type;

alter table "public"."leads" alter column "type" set data type public.lead_type using "type"::text::public.lead_type;

alter table "public"."notifications" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."notifications" alter column "type" set default 'general'::public.notification_type;

alter table "public"."notifications" alter column "type" set data type public.notification_type using "type"::text::public.notification_type;

alter table "public"."opportunities" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."opportunity_state_history" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."pipeline_stages" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."pipeline_transitions" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."pipelines" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."ports" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."profiles" alter column "role" set default 'advisor'::public.user_role;

alter table "public"."profiles" alter column "role" set data type public.user_role using "role"::text::public.user_role;

alter table "public"."quote_attachments" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."quote_comments" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."quote_favorites" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."quote_reports" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."quotes" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."sales" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."tax_ice_brackets" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."tax_vehicle_types" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."transport_rates" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."transport_routes" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_follow_ups" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_follow_ups" alter column "status" set default 'pending'::public.follow_up_status;

alter table "public"."vehicle_follow_ups" alter column "status" set data type public.follow_up_status using "status"::text::public.follow_up_status;

alter table "public"."vehicle_follow_ups" alter column "type" set default 'note'::public.follow_up_type;

alter table "public"."vehicle_follow_ups" alter column "type" set data type public.follow_up_type using "type"::text::public.follow_up_type;

alter table "public"."vehicle_follow_ups" alter column "visibility" set default 'private'::public.follow_up_visibility;

alter table "public"."vehicle_follow_ups" alter column "visibility" set data type public.follow_up_visibility using "visibility"::text::public.follow_up_visibility;

alter table "public"."vehicle_interests" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_leads" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_payments" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_payments" alter column "payment_method" set default 'cash'::public.payment_method;

alter table "public"."vehicle_payments" alter column "payment_method" set data type public.payment_method using "payment_method"::text::public.payment_method;

alter table "public"."vehicle_payments" alter column "refund_method" set data type public.payment_method using "refund_method"::text::public.payment_method;

alter table "public"."vehicle_reservations" alter column "deposit_method" set data type public.payment_method using "deposit_method"::text::public.payment_method;

alter table "public"."vehicle_reservations" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_state_history" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_state_transitions" alter column "allowed_roles" set data type public.user_role[] using "allowed_roles"::public.user_role[];

alter table "public"."vehicle_state_transitions" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicle_states" alter column "allowed_roles" set default ARRAY['owner'::public.user_role];

alter table "public"."vehicle_states" alter column "allowed_roles" set data type public.user_role[] using "allowed_roles"::public.user_role[];

alter table "public"."vehicle_states" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicles" alter column "id" set default extensions.uuid_generate_v4();

alter table "public"."vehicles" alter column "sale_status" set default 'UNKNOWN'::public.sale_status;

alter table "public"."vehicles" alter column "sale_status" set data type public.sale_status using "sale_status"::text::public.sale_status;

alter table "public"."vehicles" alter column "transmission" set data type public.transmission_type using "transmission"::text::public.transmission_type;

CREATE INDEX idx_leads_city_trgm ON public.leads USING gin (public.f_unaccent(lower(COALESCE(city, ''::text))) extensions.gin_trgm_ops) WHERE (deleted_at IS NULL);

CREATE INDEX idx_leads_name_trgm ON public.leads USING gin (public.f_unaccent(lower(full_name)) extensions.gin_trgm_ops) WHERE (deleted_at IS NULL);

alter table "public"."app_settings" add constraint "app_settings_importer_profile_id_fkey" FOREIGN KEY (importer_profile_id) REFERENCES public.profiles(id) not valid;

alter table "public"."app_settings" validate constraint "app_settings_importer_profile_id_fkey";

alter table "public"."app_settings" add constraint "app_settings_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."app_settings" validate constraint "app_settings_updated_by_fkey";

alter table "public"."audit_logs" add constraint "audit_logs_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES public.profiles(id) not valid;

alter table "public"."audit_logs" validate constraint "audit_logs_actor_id_fkey";

alter table "public"."audit_logs" add constraint "audit_logs_actor_lead_id_fkey" FOREIGN KEY (actor_lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."audit_logs" validate constraint "audit_logs_actor_lead_id_fkey";

alter table "public"."catalog_categories" add constraint "catalog_categories_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."catalog_categories" validate constraint "catalog_categories_created_by_fkey";

alter table "public"."catalog_categories" add constraint "catalog_categories_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."catalog_categories" validate constraint "catalog_categories_updated_by_fkey";

alter table "public"."catalog_vehicle_images" add constraint "catalog_vehicle_images_catalog_vehicle_id_fkey" FOREIGN KEY (catalog_vehicle_id) REFERENCES public.catalog_vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."catalog_vehicle_images" validate constraint "catalog_vehicle_images_catalog_vehicle_id_fkey";

alter table "public"."catalog_vehicles" add constraint "catalog_vehicles_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.catalog_categories(id) ON DELETE RESTRICT not valid;

alter table "public"."catalog_vehicles" validate constraint "catalog_vehicles_category_id_fkey";

alter table "public"."catalog_vehicles" add constraint "catalog_vehicles_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."catalog_vehicles" validate constraint "catalog_vehicles_created_by_fkey";

alter table "public"."catalog_vehicles" add constraint "catalog_vehicles_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."catalog_vehicles" validate constraint "catalog_vehicles_updated_by_fkey";

alter table "public"."contact_categories" add constraint "contact_categories_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."contact_categories" validate constraint "contact_categories_created_by_fkey";

alter table "public"."contact_companies" add constraint "contact_companies_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."contact_companies" validate constraint "contact_companies_owner_id_fkey";

alter table "public"."contact_companies" add constraint "contact_companies_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."contact_companies" validate constraint "contact_companies_updated_by_fkey";

alter table "public"."contact_company_categories" add constraint "contact_company_categories_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.contact_categories(id) ON DELETE CASCADE not valid;

alter table "public"."contact_company_categories" validate constraint "contact_company_categories_category_id_fkey";

alter table "public"."contact_company_categories" add constraint "contact_company_categories_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.contact_companies(id) ON DELETE CASCADE not valid;

alter table "public"."contact_company_categories" validate constraint "contact_company_categories_company_id_fkey";

alter table "public"."contact_people" add constraint "contact_people_company_id_fkey" FOREIGN KEY (company_id) REFERENCES public.contact_companies(id) ON DELETE CASCADE not valid;

alter table "public"."contact_people" validate constraint "contact_people_company_id_fkey";

alter table "public"."contact_people" add constraint "contact_people_profile_id_fkey" FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."contact_people" validate constraint "contact_people_profile_id_fkey";

alter table "public"."contact_person_categories" add constraint "contact_person_categories_category_id_fkey" FOREIGN KEY (category_id) REFERENCES public.contact_categories(id) ON DELETE CASCADE not valid;

alter table "public"."contact_person_categories" validate constraint "contact_person_categories_category_id_fkey";

alter table "public"."contact_person_categories" add constraint "contact_person_categories_person_id_fkey" FOREIGN KEY (person_id) REFERENCES public.contact_people(id) ON DELETE CASCADE not valid;

alter table "public"."contact_person_categories" validate constraint "contact_person_categories_person_id_fkey";

alter table "public"."event_recipients" add constraint "event_recipients_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."event_recipients" validate constraint "event_recipients_advisor_id_fkey";

alter table "public"."event_recipients" add constraint "event_recipients_event_id_fkey" FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE not valid;

alter table "public"."event_recipients" validate constraint "event_recipients_event_id_fkey";

alter table "public"."events" add constraint "events_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."events" validate constraint "events_created_by_fkey";

alter table "public"."events" add constraint "events_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."events" validate constraint "events_updated_by_fkey";

alter table "public"."follow_ups" add constraint "follow_ups_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) not valid;

alter table "public"."follow_ups" validate constraint "follow_ups_advisor_id_fkey";

alter table "public"."follow_ups" add constraint "follow_ups_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."follow_ups" validate constraint "follow_ups_lead_id_fkey";

alter table "public"."help_link_hidden" add constraint "help_link_hidden_link_id_fkey" FOREIGN KEY (link_id) REFERENCES public.help_links(id) ON DELETE CASCADE not valid;

alter table "public"."help_link_hidden" validate constraint "help_link_hidden_link_id_fkey";

alter table "public"."help_link_hidden" add constraint "help_link_hidden_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."help_link_hidden" validate constraint "help_link_hidden_user_id_fkey";

alter table "public"."help_links" add constraint "help_links_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."help_links" validate constraint "help_links_created_by_fkey";

alter table "public"."help_links" add constraint "help_links_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."help_links" validate constraint "help_links_owner_id_fkey";

alter table "public"."lead_advisors" add constraint "lead_advisors_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."lead_advisors" validate constraint "lead_advisors_advisor_id_fkey";

alter table "public"."lead_advisors" add constraint "lead_advisors_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."lead_advisors" validate constraint "lead_advisors_lead_id_fkey";

alter table "public"."lead_advisors" add constraint "lead_advisors_revoked_by_fkey" FOREIGN KEY (revoked_by) REFERENCES public.profiles(id) not valid;

alter table "public"."lead_advisors" validate constraint "lead_advisors_revoked_by_fkey";

alter table "public"."lead_advisors" add constraint "lead_advisors_shared_by_fkey" FOREIGN KEY (shared_by) REFERENCES public.profiles(id) not valid;

alter table "public"."lead_advisors" validate constraint "lead_advisors_shared_by_fkey";

alter table "public"."lead_phones" add constraint "lead_phones_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."lead_phones" validate constraint "lead_phones_lead_id_fkey";

alter table "public"."lead_tag_assignments" add constraint "lead_tag_assignments_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."lead_tag_assignments" validate constraint "lead_tag_assignments_lead_id_fkey";

alter table "public"."lead_tag_assignments" add constraint "lead_tag_assignments_tag_id_fkey" FOREIGN KEY (tag_id) REFERENCES public.lead_tags(id) ON DELETE CASCADE not valid;

alter table "public"."lead_tag_assignments" validate constraint "lead_tag_assignments_tag_id_fkey";

alter table "public"."lead_tags" add constraint "lead_tags_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."lead_tags" validate constraint "lead_tags_owner_id_fkey";

alter table "public"."leads" add constraint "leads_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."leads" validate constraint "leads_created_by_fkey";

alter table "public"."notifications" add constraint "notifications_recipient_id_fkey" FOREIGN KEY (recipient_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."notifications" validate constraint "notifications_recipient_id_fkey";

alter table "public"."opportunities" add constraint "opportunities_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) not valid;

alter table "public"."opportunities" validate constraint "opportunities_advisor_id_fkey";

alter table "public"."opportunities" add constraint "opportunities_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."opportunities" validate constraint "opportunities_created_by_fkey";

alter table "public"."opportunities" add constraint "opportunities_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."opportunities" validate constraint "opportunities_lead_id_fkey";

alter table "public"."opportunities" add constraint "opportunities_pipeline_id_fkey" FOREIGN KEY (pipeline_id) REFERENCES public.pipelines(id) not valid;

alter table "public"."opportunities" validate constraint "opportunities_pipeline_id_fkey";

alter table "public"."opportunities" add constraint "opportunities_stage_id_fkey" FOREIGN KEY (stage_id) REFERENCES public.pipeline_stages(id) not valid;

alter table "public"."opportunities" validate constraint "opportunities_stage_id_fkey";

alter table "public"."opportunities" add constraint "opportunities_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) not valid;

alter table "public"."opportunities" validate constraint "opportunities_vehicle_id_fkey";

alter table "public"."opportunity_state_history" add constraint "opportunity_state_history_changed_by_fkey" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) not valid;

alter table "public"."opportunity_state_history" validate constraint "opportunity_state_history_changed_by_fkey";

alter table "public"."opportunity_state_history" add constraint "opportunity_state_history_from_stage_id_fkey" FOREIGN KEY (from_state_id) REFERENCES public.pipeline_stages(id) not valid;

alter table "public"."opportunity_state_history" validate constraint "opportunity_state_history_from_stage_id_fkey";

alter table "public"."opportunity_state_history" add constraint "opportunity_state_history_opportunity_id_fkey" FOREIGN KEY (opportunity_id) REFERENCES public.opportunities(id) ON DELETE CASCADE not valid;

alter table "public"."opportunity_state_history" validate constraint "opportunity_state_history_opportunity_id_fkey";

alter table "public"."opportunity_state_history" add constraint "opportunity_state_history_to_stage_id_fkey" FOREIGN KEY (to_state_id) REFERENCES public.pipeline_stages(id) not valid;

alter table "public"."opportunity_state_history" validate constraint "opportunity_state_history_to_stage_id_fkey";

alter table "public"."pipeline_stages" add constraint "pipeline_stages_pipeline_id_fkey" FOREIGN KEY (pipeline_id) REFERENCES public.pipelines(id) ON DELETE CASCADE not valid;

alter table "public"."pipeline_stages" validate constraint "pipeline_stages_pipeline_id_fkey";

alter table "public"."pipeline_transitions" add constraint "pipeline_transitions_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."pipeline_transitions" validate constraint "pipeline_transitions_created_by_fkey";

alter table "public"."pipeline_transitions" add constraint "pipeline_transitions_from_stage_id_fkey" FOREIGN KEY (from_stage_id) REFERENCES public.pipeline_stages(id) ON DELETE CASCADE not valid;

alter table "public"."pipeline_transitions" validate constraint "pipeline_transitions_from_stage_id_fkey";

alter table "public"."pipeline_transitions" add constraint "pipeline_transitions_pipeline_id_fkey" FOREIGN KEY (pipeline_id) REFERENCES public.pipelines(id) ON DELETE CASCADE not valid;

alter table "public"."pipeline_transitions" validate constraint "pipeline_transitions_pipeline_id_fkey";

alter table "public"."pipeline_transitions" add constraint "pipeline_transitions_to_stage_id_fkey" FOREIGN KEY (to_stage_id) REFERENCES public.pipeline_stages(id) ON DELETE CASCADE not valid;

alter table "public"."pipeline_transitions" validate constraint "pipeline_transitions_to_stage_id_fkey";

alter table "public"."pipelines" add constraint "pipelines_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."pipelines" validate constraint "pipelines_owner_id_fkey";

alter table "public"."ports" add constraint "ports_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."ports" validate constraint "ports_created_by_fkey";

alter table "public"."ports" add constraint "ports_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."ports" validate constraint "ports_updated_by_fkey";

alter table "public"."profiles" add constraint "profiles_blocked_by_fkey" FOREIGN KEY (blocked_by) REFERENCES public.profiles(id) not valid;

alter table "public"."profiles" validate constraint "profiles_blocked_by_fkey";

alter table "public"."push_subscriptions" add constraint "push_subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."push_subscriptions" validate constraint "push_subscriptions_user_id_fkey";

alter table "public"."quote_attachments" add constraint "quote_attachments_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE not valid;

alter table "public"."quote_attachments" validate constraint "quote_attachments_quote_id_fkey";

alter table "public"."quote_attachments" add constraint "quote_attachments_uploaded_by_fkey" FOREIGN KEY (uploaded_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."quote_attachments" validate constraint "quote_attachments_uploaded_by_fkey";

alter table "public"."quote_comments" add constraint "quote_comments_author_id_fkey" FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."quote_comments" validate constraint "quote_comments_author_id_fkey";

alter table "public"."quote_comments" add constraint "quote_comments_deleted_by_fkey" FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) not valid;

alter table "public"."quote_comments" validate constraint "quote_comments_deleted_by_fkey";

alter table "public"."quote_comments" add constraint "quote_comments_parent_id_fkey" FOREIGN KEY (parent_id) REFERENCES public.quote_comments(id) ON DELETE CASCADE not valid;

alter table "public"."quote_comments" validate constraint "quote_comments_parent_id_fkey";

alter table "public"."quote_comments" add constraint "quote_comments_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE not valid;

alter table "public"."quote_comments" validate constraint "quote_comments_quote_id_fkey";

alter table "public"."quote_favorites" add constraint "quote_favorites_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE not valid;

alter table "public"."quote_favorites" validate constraint "quote_favorites_quote_id_fkey";

alter table "public"."quote_favorites" add constraint "quote_favorites_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."quote_favorites" validate constraint "quote_favorites_user_id_fkey";

alter table "public"."quote_reports" add constraint "quote_reports_quote_id_fkey" FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE not valid;

alter table "public"."quote_reports" validate constraint "quote_reports_quote_id_fkey";

alter table "public"."quote_reports" add constraint "quote_reports_reporter_id_fkey" FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."quote_reports" validate constraint "quote_reports_reporter_id_fkey";

alter table "public"."quotes" add constraint "quotes_catalog_vehicle_id_fkey" FOREIGN KEY (catalog_vehicle_id) REFERENCES public.catalog_vehicles(id) ON DELETE SET NULL not valid;

alter table "public"."quotes" validate constraint "quotes_catalog_vehicle_id_fkey";

alter table "public"."quotes" add constraint "quotes_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."quotes" validate constraint "quotes_created_by_fkey";

alter table "public"."quotes" add constraint "quotes_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."quotes" validate constraint "quotes_lead_id_fkey";

alter table "public"."quotes" add constraint "quotes_reported_by_fkey" FOREIGN KEY (reported_by) REFERENCES public.profiles(id) not valid;

alter table "public"."quotes" validate constraint "quotes_reported_by_fkey";

alter table "public"."quotes" add constraint "quotes_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) not valid;

alter table "public"."quotes" validate constraint "quotes_vehicle_id_fkey";

alter table "public"."sales" add constraint "sales_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) not valid;

alter table "public"."sales" validate constraint "sales_advisor_id_fkey";

alter table "public"."sales" add constraint "sales_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."sales" validate constraint "sales_created_by_fkey";

alter table "public"."sales" add constraint "sales_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."sales" validate constraint "sales_lead_id_fkey";

alter table "public"."sales" add constraint "sales_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE SET NULL not valid;

alter table "public"."sales" validate constraint "sales_vehicle_id_fkey";

alter table "public"."tax_ice_brackets" add constraint "tax_ice_brackets_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."tax_ice_brackets" validate constraint "tax_ice_brackets_created_by_fkey";

alter table "public"."tax_ice_brackets" add constraint "tax_ice_brackets_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."tax_ice_brackets" validate constraint "tax_ice_brackets_updated_by_fkey";

alter table "public"."tax_vehicle_types" add constraint "tax_vehicle_types_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."tax_vehicle_types" validate constraint "tax_vehicle_types_created_by_fkey";

alter table "public"."tax_vehicle_types" add constraint "tax_vehicle_types_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."tax_vehicle_types" validate constraint "tax_vehicle_types_updated_by_fkey";

alter table "public"."transport_rates" add constraint "transport_rates_route_id_fkey" FOREIGN KEY (route_id) REFERENCES public.transport_routes(id) ON DELETE CASCADE not valid;

alter table "public"."transport_rates" validate constraint "transport_rates_route_id_fkey";

alter table "public"."transport_routes" add constraint "transport_routes_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."transport_routes" validate constraint "transport_routes_created_by_fkey";

alter table "public"."transport_routes" add constraint "transport_routes_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL not valid;

alter table "public"."transport_routes" validate constraint "transport_routes_updated_by_fkey";

alter table "public"."vehicle_follow_ups" add constraint "vehicle_follow_ups_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_follow_ups" validate constraint "vehicle_follow_ups_created_by_fkey";

alter table "public"."vehicle_follow_ups" add constraint "vehicle_follow_ups_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_follow_ups" validate constraint "vehicle_follow_ups_vehicle_id_fkey";

alter table "public"."vehicle_interests" add constraint "vehicle_interests_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_interests" validate constraint "vehicle_interests_advisor_id_fkey";

alter table "public"."vehicle_interests" add constraint "vehicle_interests_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_interests" validate constraint "vehicle_interests_lead_id_fkey";

alter table "public"."vehicle_interests" add constraint "vehicle_interests_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_interests" validate constraint "vehicle_interests_vehicle_id_fkey";

alter table "public"."vehicle_leads" add constraint "vehicle_leads_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."vehicle_leads" validate constraint "vehicle_leads_lead_id_fkey";

alter table "public"."vehicle_leads" add constraint "vehicle_leads_linked_by_fkey" FOREIGN KEY (linked_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_leads" validate constraint "vehicle_leads_linked_by_fkey";

alter table "public"."vehicle_leads" add constraint "vehicle_leads_unlinked_by_fkey" FOREIGN KEY (unlinked_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_leads" validate constraint "vehicle_leads_unlinked_by_fkey";

alter table "public"."vehicle_leads" add constraint "vehicle_leads_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_leads" validate constraint "vehicle_leads_vehicle_id_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_confirmed_by_fkey" FOREIGN KEY (confirmed_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_confirmed_by_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_created_by_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_lead_id_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_refunded_by_fkey" FOREIGN KEY (refunded_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_refunded_by_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_updated_by_fkey";

alter table "public"."vehicle_payments" add constraint "vehicle_payments_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_payments" validate constraint "vehicle_payments_vehicle_id_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_advisor_id_fkey" FOREIGN KEY (advisor_id) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_advisor_id_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_confirmed_by_fkey" FOREIGN KEY (confirmed_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_confirmed_by_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_created_by_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_deposit_payment_id_fkey" FOREIGN KEY (deposit_payment_id) REFERENCES public.vehicle_payments(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_deposit_payment_id_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_lead_id_fkey" FOREIGN KEY (lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_lead_id_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_vehicle_id_fkey";

alter table "public"."vehicle_reservations" add constraint "vehicle_reservations_win_reported_by_fkey" FOREIGN KEY (win_reported_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_reservations" validate constraint "vehicle_reservations_win_reported_by_fkey";

alter table "public"."vehicle_state_history" add constraint "vehicle_state_history_changed_by_fkey" FOREIGN KEY (changed_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_state_history" validate constraint "vehicle_state_history_changed_by_fkey";

alter table "public"."vehicle_state_history" add constraint "vehicle_state_history_from_state_id_fkey" FOREIGN KEY (from_state_id) REFERENCES public.vehicle_states(id) not valid;

alter table "public"."vehicle_state_history" validate constraint "vehicle_state_history_from_state_id_fkey";

alter table "public"."vehicle_state_history" add constraint "vehicle_state_history_to_state_id_fkey" FOREIGN KEY (to_state_id) REFERENCES public.vehicle_states(id) not valid;

alter table "public"."vehicle_state_history" validate constraint "vehicle_state_history_to_state_id_fkey";

alter table "public"."vehicle_state_history" add constraint "vehicle_state_history_vehicle_id_fkey" FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_state_history" validate constraint "vehicle_state_history_vehicle_id_fkey";

alter table "public"."vehicle_state_transitions" add constraint "vehicle_state_transitions_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_state_transitions" validate constraint "vehicle_state_transitions_created_by_fkey";

alter table "public"."vehicle_state_transitions" add constraint "vehicle_state_transitions_from_state_id_fkey" FOREIGN KEY (from_state_id) REFERENCES public.vehicle_states(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_state_transitions" validate constraint "vehicle_state_transitions_from_state_id_fkey";

alter table "public"."vehicle_state_transitions" add constraint "vehicle_state_transitions_to_state_id_fkey" FOREIGN KEY (to_state_id) REFERENCES public.vehicle_states(id) ON DELETE CASCADE not valid;

alter table "public"."vehicle_state_transitions" validate constraint "vehicle_state_transitions_to_state_id_fkey";

alter table "public"."vehicle_states" add constraint "vehicle_states_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_states" validate constraint "vehicle_states_created_by_fkey";

alter table "public"."vehicle_states" add constraint "vehicle_states_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicle_states" validate constraint "vehicle_states_updated_by_fkey";

alter table "public"."vehicles" add constraint "vehicles_auction_auto_state_fk" FOREIGN KEY (auction_auto_state_id) REFERENCES public.vehicle_states(id) ON DELETE RESTRICT not valid;

alter table "public"."vehicles" validate constraint "vehicles_auction_auto_state_fk";

alter table "public"."vehicles" add constraint "vehicles_created_by_fkey" FOREIGN KEY (created_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicles" validate constraint "vehicles_created_by_fkey";

alter table "public"."vehicles" add constraint "vehicles_current_lead_fk" FOREIGN KEY (current_lead_id) REFERENCES public.leads(id) not valid;

alter table "public"."vehicles" validate constraint "vehicles_current_lead_fk";

alter table "public"."vehicles" add constraint "vehicles_current_state_fk" FOREIGN KEY (current_state_id) REFERENCES public.vehicle_states(id) not valid;

alter table "public"."vehicles" validate constraint "vehicles_current_state_fk";

alter table "public"."vehicles" add constraint "vehicles_deleted_by_fkey" FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicles" validate constraint "vehicles_deleted_by_fkey";

alter table "public"."vehicles" add constraint "vehicles_port_id_fkey" FOREIGN KEY (port_id) REFERENCES public.ports(id) ON DELETE SET NULL not valid;

alter table "public"."vehicles" validate constraint "vehicles_port_id_fkey";

alter table "public"."vehicles" add constraint "vehicles_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES public.profiles(id) not valid;

alter table "public"."vehicles" validate constraint "vehicles_updated_by_fkey";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.create_lead(p_full_name text, p_primary_phone text, p_type public.lead_type DEFAULT 'lead'::public.lead_type, p_address text DEFAULT NULL::text, p_age integer DEFAULT NULL::integer, p_notes text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_country text DEFAULT 'Bolivia'::text, p_gender text DEFAULT NULL::text, p_origin text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller   uuid := auth.uid();
  v_caller_p public.profiles;
  v_existing public.leads;
  v_new_lead public.leads;
begin
  if v_caller is null then raise exception 'No autenticado'; end if;
  select * into v_caller_p from public.profiles where id = v_caller;
  if not found then raise exception 'Perfil no encontrado'; end if;
  if coalesce(v_caller_p.is_blocked, false) then raise exception 'Usuario bloqueado'; end if;
  if v_caller_p.role not in ('advisor','admin','owner') then raise exception 'Sin permisos'; end if;

  if p_origin is not null and p_origin not in
     ('facebook','instagram','tiktok','x','whatsapp','youtube','referido','paracaidista') then
    raise exception 'Origen inválido: %', p_origin;
  end if;

  select * into v_existing from public.leads
   where primary_phone = p_primary_phone and deleted_at is null limit 1;
  if found then return public.notify_duplicate_lead_attempt(v_existing.id, v_caller); end if;

  begin
    insert into public.leads
      (full_name, primary_phone, type, address, age, notes, city, country, gender, origin, created_by)
    values
      (p_full_name, p_primary_phone, p_type, p_address, p_age, p_notes, p_city, p_country, p_gender,
       p_origin::public.lead_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true,
    'lead', to_jsonb(v_new_lead) - 'portal_password_hash' - 'portal_password_expires_at');
end; $function$
;

CREATE OR REPLACE FUNCTION public.create_reservation(p_vehicle_id uuid, p_lead_id uuid, p_deposit_usd numeric DEFAULT NULL::numeric, p_deposit_bob numeric DEFAULT NULL::numeric, p_method public.payment_method DEFAULT 'cash'::public.payment_method, p_reference text DEFAULT NULL::text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_caller uuid := auth.uid(); v_id uuid;
begin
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
end; $function$
;

CREATE OR REPLACE FUNCTION public.set_payment_refund(p_payment_id uuid, p_refund_status text, p_amount_usd numeric DEFAULT NULL::numeric, p_amount_bob numeric DEFAULT NULL::numeric, p_method public.payment_method DEFAULT NULL::public.payment_method, p_reference text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare v_pay public.vehicle_payments;
begin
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
end; $function$
;

CREATE OR REPLACE FUNCTION public.set_user_role(p_user_id uuid, p_role public.user_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_caller_role user_role := public.get_my_role();
  v_old_role    user_role;
begin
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
$function$
;

CREATE OR REPLACE FUNCTION public.get_my_role()
 RETURNS public.user_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  select role from public.profiles where id = auth.uid();
$function$
;

create or replace view "public"."leads_safe" as  SELECT id,
    full_name,
    public.get_lead_phone(id) AS primary_phone,
    (EXISTS ( SELECT 1
           FROM public.lead_advisors la
          WHERE ((la.lead_id = l.id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL)))) AS phone_visible,
    type,
    address,
    age,
    notes,
    created_by,
    last_follow_up_at,
    created_at,
    updated_at,
    creator_seq,
    city,
    country,
    gender,
    origin
   FROM public.leads l
  WHERE (deleted_at IS NULL);


CREATE OR REPLACE FUNCTION public.search_leads(p_q text, p_limit integer DEFAULT 20)
 RETURNS SETOF public.leads_safe
 LANGUAGE sql
 STABLE
AS $function$
  select *
  from public.leads_safe
  where p_q is not null and btrim(p_q) <> ''
    and (
      public.f_unaccent(lower("full_name"))            like '%' || public.f_unaccent(lower(p_q)) || '%'
      or public.f_unaccent(lower(coalesce("city",''))) like '%' || public.f_unaccent(lower(p_q)) || '%'
    )
  order by "full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$function$
;


  create policy "app_settings: owner editar"
  on "public"."app_settings"
  as permissive
  for update
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role))
with check ((public.get_my_role() = 'owner'::public.user_role));



  create policy "audit_logs: admin lee no-owner"
  on "public"."audit_logs"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = 'admin'::public.user_role) AND ((actor_id IS NULL) OR (NOT (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = audit_logs.actor_id) AND (p.role = 'owner'::public.user_role))))))));



  create policy "audit_logs: solo owner lee"
  on "public"."audit_logs"
  as permissive
  for select
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role));



  create policy "catalog_categories: admin/owner gestionar"
  on "public"."catalog_categories"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "catalog_vehicle_images: admin/owner gestionar"
  on "public"."catalog_vehicle_images"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "catalog_vehicles: admin/owner gestionar"
  on "public"."catalog_vehicles"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "contact_categories: admin/owner"
  on "public"."contact_categories"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "contact_companies: editar"
  on "public"."contact_companies"
  as permissive
  for update
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))))
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));



  create policy "contact_companies: eliminar"
  on "public"."contact_companies"
  as permissive
  for delete
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));



  create policy "contact_companies: insertar"
  on "public"."contact_companies"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND (owner_id = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())), false))));



  create policy "contact_companies: leer"
  on "public"."contact_companies"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND ((visibility = 'shared'::text) OR (owner_id = auth.uid()))));



  create policy "ccc: acceso"
  on "public"."contact_company_categories"
  as permissive
  for all
  to authenticated
using (public.can_access_contact_company(company_id))
with check (public.can_access_contact_company(company_id));



  create policy "contact_people: acceso"
  on "public"."contact_people"
  as permissive
  for all
  to authenticated
using (public.can_access_contact_company(company_id))
with check (public.can_access_contact_company(company_id));



  create policy "cpc: acceso"
  on "public"."contact_person_categories"
  as permissive
  for all
  to authenticated
using (public.can_access_contact_person(person_id))
with check (public.can_access_contact_person(person_id));



  create policy "event_recipients: eliminar"
  on "public"."event_recipients"
  as permissive
  for delete
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.is_event_creator(event_id)));



  create policy "event_recipients: insertar"
  on "public"."event_recipients"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.is_event_creator(event_id)));



  create policy "event_recipients: leer"
  on "public"."event_recipients"
  as permissive
  for select
  to authenticated
using (((advisor_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.is_event_creator(event_id)));



  create policy "events: editar"
  on "public"."events"
  as permissive
  for update
  to authenticated
using (((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "events: eliminar"
  on "public"."events"
  as permissive
  for delete
  to authenticated
using (((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "events: insertar"
  on "public"."events"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (created_by = auth.uid()) AND (NOT ( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())))));



  create policy "events: leer"
  on "public"."events"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (visibility = 'public'::public.event_visibility) OR ((visibility = 'selected'::public.event_visibility) AND public.is_event_recipient(id)))));



  create policy "follow_ups: editar"
  on "public"."follow_ups"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND ((advisor_id = auth.uid()) OR public.is_lead_owner(lead_id) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))))
with check (((advisor_id = auth.uid()) OR public.is_lead_owner(lead_id) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "follow_ups: eliminar"
  on "public"."follow_ups"
  as permissive
  for delete
  to authenticated
using (((advisor_id = auth.uid()) OR public.is_lead_owner(lead_id) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "follow_ups: insertar"
  on "public"."follow_ups"
  as permissive
  for insert
  to authenticated
with check ((public.can_access_lead(lead_id) AND (advisor_id = auth.uid())));



  create policy "follow_ups: leer"
  on "public"."follow_ups"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND public.can_access_lead(lead_id) AND ((advisor_id = auth.uid()) OR (visibility = 'public'::public.follow_up_visibility) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))));



  create policy "help_links: editar"
  on "public"."help_links"
  as permissive
  for update
  to authenticated
using ((((owner_id IS NULL) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))) OR (owner_id = auth.uid())))
with check ((((owner_id IS NULL) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))) OR (owner_id = auth.uid())));



  create policy "help_links: eliminar"
  on "public"."help_links"
  as permissive
  for delete
  to authenticated
using ((((owner_id IS NULL) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))) OR (owner_id = auth.uid())));



  create policy "help_links: insertar"
  on "public"."help_links"
  as permissive
  for insert
  to authenticated
with check ((((owner_id IS NULL) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))) OR (owner_id = auth.uid())));



  create policy "lead_advisors: admin/owner gestionar"
  on "public"."lead_advisors"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "lead_advisors: leer"
  on "public"."lead_advisors"
  as permissive
  for select
  to authenticated
using (((advisor_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.is_lead_owner(lead_id)));



  create policy "lead_phones: editar con acceso"
  on "public"."lead_phones"
  as permissive
  for update
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (EXISTS ( SELECT 1
   FROM public.lead_advisors la
  WHERE ((la.lead_id = lead_phones.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL))))));



  create policy "lead_phones: eliminar admin/owner"
  on "public"."lead_phones"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "lead_phones: insertar con acceso"
  on "public"."lead_phones"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (EXISTS ( SELECT 1
   FROM public.lead_advisors la
  WHERE ((la.lead_id = lead_phones.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL))))));



  create policy "lead_phones: leer con acceso activo"
  on "public"."lead_phones"
  as permissive
  for select
  to authenticated
using ((EXISTS ( SELECT 1
   FROM public.lead_advisors la
  WHERE ((la.lead_id = lead_phones.lead_id) AND (la.advisor_id = auth.uid()) AND (la.revoked_at IS NULL)))));



  create policy "lead_tag_assignments: eliminar"
  on "public"."lead_tag_assignments"
  as permissive
  for delete
  to authenticated
using ((EXISTS ( SELECT 1
   FROM public.lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))));



  create policy "lead_tag_assignments: insertar"
  on "public"."lead_tag_assignments"
  as permissive
  for insert
  to authenticated
with check (((EXISTS ( SELECT 1
   FROM public.lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))) AND public.can_access_lead(lead_id)));



  create policy "lead_tag_assignments: leer"
  on "public"."lead_tag_assignments"
  as permissive
  for select
  to authenticated
using ((EXISTS ( SELECT 1
   FROM public.lead_tags t
  WHERE ((t.id = lead_tag_assignments.tag_id) AND (t.owner_id = auth.uid())))));



  create policy "lead_tags: insertar propias"
  on "public"."lead_tags"
  as permissive
  for insert
  to authenticated
with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (COALESCE(p.is_blocked, false) = false))))));



  create policy "leads: admin/owner eliminar"
  on "public"."leads"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "leads: editar"
  on "public"."leads"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (created_by = auth.uid()) OR public.can_access_lead(id))));



  create policy "leads: insertar"
  on "public"."leads"
  as permissive
  for insert
  to authenticated
with check (((created_by = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (COALESCE(p.is_blocked, false) = false))))));



  create policy "leads: leer"
  on "public"."leads"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (created_by = auth.uid()) OR public.can_access_lead(id))));



  create policy "opportunities: editar"
  on "public"."opportunities"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid()))))
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid())));



  create policy "opportunities: eliminar"
  on "public"."opportunities"
  as permissive
  for delete
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid())));



  create policy "opportunities: insertar"
  on "public"."opportunities"
  as permissive
  for insert
  to authenticated
with check (((advisor_id = auth.uid()) AND public.can_access_lead(lead_id)));



  create policy "opportunities: leer"
  on "public"."opportunities"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid()) OR public.can_access_lead(lead_id))));



  create policy "osh: leer"
  on "public"."opportunity_state_history"
  as permissive
  for select
  to authenticated
using ((EXISTS ( SELECT 1
   FROM public.opportunities o
  WHERE ((o.id = opportunity_state_history.opportunity_id) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.can_access_lead(o.lead_id))))));



  create policy "pipeline_stages: dueño gestionar"
  on "public"."pipeline_stages"
  as permissive
  for all
  to authenticated
using (public.owns_pipeline(pipeline_id))
with check (public.owns_pipeline(pipeline_id));



  create policy "pipeline_transitions: dueño gestionar"
  on "public"."pipeline_transitions"
  as permissive
  for all
  to authenticated
using (public.owns_pipeline(pipeline_id))
with check (public.owns_pipeline(pipeline_id));



  create policy "pipelines: dueño insertar"
  on "public"."pipelines"
  as permissive
  for insert
  to authenticated
with check (((owner_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (COALESCE(p.is_blocked, false) = false))))));



  create policy "ports: admin/owner gestionar"
  on "public"."ports"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "profiles: admin editar"
  on "public"."profiles"
  as permissive
  for update
  to authenticated
using (((public.get_my_role() = 'admin'::public.user_role) AND (id <> auth.uid()) AND (role <> 'owner'::public.user_role)))
with check ((role <> 'owner'::public.user_role));



  create policy "profiles: editar propio"
  on "public"."profiles"
  as permissive
  for update
  to authenticated
using ((id = auth.uid()))
with check (((id = auth.uid()) AND (role = ( SELECT profiles_1.role
   FROM public.profiles profiles_1
  WHERE (profiles_1.id = auth.uid()))) AND (is_blocked = ( SELECT profiles_1.is_blocked
   FROM public.profiles profiles_1
  WHERE (profiles_1.id = auth.uid())))));



  create policy "profiles: owner editar"
  on "public"."profiles"
  as permissive
  for update
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role));



  create policy "profiles: owner eliminar"
  on "public"."profiles"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role));



  create policy "quote_attachments: editar admin/owner"
  on "public"."quote_attachments"
  as permissive
  for update
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "quote_attachments: eliminar admin/owner"
  on "public"."quote_attachments"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "quote_attachments: subir autenticado"
  on "public"."quote_attachments"
  as permissive
  for insert
  to authenticated
with check (((uploaded_by = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())), false))));



  create policy "quote_comments: editar"
  on "public"."quote_comments"
  as permissive
  for update
  to authenticated
using (((author_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((author_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_comments: eliminar"
  on "public"."quote_comments"
  as permissive
  for delete
  to authenticated
using (((author_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_comments: insertar"
  on "public"."quote_comments"
  as permissive
  for insert
  to authenticated
with check (((author_id = auth.uid()) AND (EXISTS ( SELECT 1
   FROM public.profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (COALESCE(p.is_blocked, false) = false))))));



  create policy "quote_reports: eliminar admin/owner"
  on "public"."quote_reports"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "quote_reports: insertar propio"
  on "public"."quote_reports"
  as permissive
  for insert
  to authenticated
with check (((reporter_id = auth.uid()) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())), false))));



  create policy "quote_reports: leer"
  on "public"."quote_reports"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (reporter_id = auth.uid())));



  create policy "quotes: editar"
  on "public"."quotes"
  as permissive
  for update
  to authenticated
using (((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quotes: insertar"
  on "public"."quotes"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (created_by = auth.uid())));



  create policy "sales: editar"
  on "public"."sales"
  as permissive
  for update
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "sales: eliminar"
  on "public"."sales"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "sales: insertar"
  on "public"."sales"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) AND (created_by = auth.uid())));



  create policy "sales: leer"
  on "public"."sales"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid()) OR public.can_access_lead(lead_id))));



  create policy "tax_ice_brackets: gestionar"
  on "public"."tax_ice_brackets"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "tax_vehicle_types: gestionar"
  on "public"."tax_vehicle_types"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "transport_rates: gestionar"
  on "public"."transport_rates"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "transport_routes: gestionar"
  on "public"."transport_routes"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "vehicle_follow_ups: editar"
  on "public"."vehicle_follow_ups"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))));



  create policy "vehicle_follow_ups: eliminar"
  on "public"."vehicle_follow_ups"
  as permissive
  for delete
  to authenticated
using (((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "vehicle_follow_ups: insertar"
  on "public"."vehicle_follow_ups"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (created_by = auth.uid())));



  create policy "vehicle_follow_ups: leer"
  on "public"."vehicle_follow_ups"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((created_by = auth.uid()) OR (visibility = 'public'::public.follow_up_visibility) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))));



  create policy "vehicle_interests: editar"
  on "public"."vehicle_interests"
  as permissive
  for update
  to authenticated
using (((advisor_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "vehicle_interests: eliminar"
  on "public"."vehicle_interests"
  as permissive
  for delete
  to authenticated
using (((advisor_id = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "vehicle_interests: insertar"
  on "public"."vehicle_interests"
  as permissive
  for insert
  to authenticated
with check (((advisor_id = auth.uid()) AND public.can_access_lead(lead_id)));



  create policy "vehicle_interests: leer"
  on "public"."vehicle_interests"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid()) OR public.can_access_lead(lead_id)));



  create policy "vehicle_leads: admin/owner gestionar"
  on "public"."vehicle_leads"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))
with check ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])));



  create policy "vehicle_leads: leer"
  on "public"."vehicle_leads"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.can_access_lead(lead_id)));



  create policy "vehicle_payments: editar solo owner"
  on "public"."vehicle_payments"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND (public.get_my_role() = 'owner'::public.user_role)))
with check ((public.get_my_role() = 'owner'::public.user_role));



  create policy "vehicle_payments: eliminar solo owner"
  on "public"."vehicle_payments"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role));



  create policy "vehicle_payments: insertar solo owner"
  on "public"."vehicle_payments"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = 'owner'::public.user_role) AND (created_by = auth.uid())));



  create policy "vehicle_payments: leer"
  on "public"."vehicle_payments"
  as permissive
  for select
  to authenticated
using (((deleted_at IS NULL) AND ((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR public.can_access_lead(lead_id))));



  create policy "vr: editar"
  on "public"."vehicle_reservations"
  as permissive
  for update
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid())));



  create policy "vr: eliminar"
  on "public"."vehicle_reservations"
  as permissive
  for delete
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid())));



  create policy "vr: insertar"
  on "public"."vehicle_reservations"
  as permissive
  for insert
  to authenticated
with check (((advisor_id = auth.uid()) AND public.can_access_lead(lead_id)));



  create policy "vr: leer"
  on "public"."vehicle_reservations"
  as permissive
  for select
  to authenticated
using (((public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])) OR (advisor_id = auth.uid()) OR public.can_access_lead(lead_id)));



  create policy "vehicle_state_transitions: owner CRUD"
  on "public"."vehicle_state_transitions"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role))
with check ((public.get_my_role() = 'owner'::public.user_role));



  create policy "vehicle_states: owner CRUD"
  on "public"."vehicle_states"
  as permissive
  for all
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role))
with check ((public.get_my_role() = 'owner'::public.user_role));



  create policy "vehicles: editar"
  on "public"."vehicles"
  as permissive
  for update
  to authenticated
using (((deleted_at IS NULL) AND (NOT ( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid()))) AND ((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))))
with check (((created_by = auth.uid()) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "vehicles: insertar"
  on "public"."vehicles"
  as permissive
  for insert
  to authenticated
with check (((public.get_my_role() = ANY (ARRAY['advisor'::public.user_role, 'admin'::public.user_role, 'owner'::public.user_role])) AND (NOT ( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid()))) AND (created_by = auth.uid())));



  create policy "vehicles: owner eliminar"
  on "public"."vehicles"
  as permissive
  for delete
  to authenticated
using ((public.get_my_role() = 'owner'::public.user_role));


CREATE TRIGGER trg_app_settings_upd BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_catalog_categories_upd BEFORE UPDATE ON public.catalog_categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_catalog_custom_fields_default BEFORE INSERT OR UPDATE ON public.catalog_vehicles FOR EACH ROW EXECUTE FUNCTION public.normalize_catalog_custom_fields();

CREATE TRIGGER trg_catalog_vehicles_upd BEFORE UPDATE ON public.catalog_vehicles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_contact_categories_upd BEFORE UPDATE ON public.contact_categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_contact_companies_upd BEFORE UPDATE ON public.contact_companies FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_contact_people_upd BEFORE UPDATE ON public.contact_people FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_events_upd BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_follow_up_inserted AFTER INSERT ON public.follow_ups FOR EACH ROW EXECUTE FUNCTION public.update_last_follow_up();

CREATE TRIGGER trg_follow_ups_upd BEFORE UPDATE ON public.follow_ups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_help_links_upd BEFORE UPDATE ON public.help_links FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_log_tag_assignments AFTER INSERT OR DELETE ON public.lead_tag_assignments FOR EACH ROW EXECUTE FUNCTION public.log_tag_assignment_changes();

CREATE TRIGGER trg_lead_tags_upd BEFORE UPDATE ON public.lead_tags FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_log_tags AFTER INSERT OR DELETE OR UPDATE ON public.lead_tags FOR EACH ROW EXECUTE FUNCTION public.log_tag_changes();

CREATE TRIGGER trg_assign_creator_seq BEFORE INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.assign_creator_seq();

CREATE TRIGGER trg_create_lead_opportunity AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.create_lead_opportunity();

CREATE TRIGGER trg_create_lead_owner_advisor AFTER INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.create_lead_owner_advisor();

CREATE TRIGGER trg_leads_upd BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_log_leads AFTER INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.log_lead_changes();

CREATE TRIGGER trg_prepare_lead BEFORE INSERT ON public.leads FOR EACH ROW EXECUTE FUNCTION public.prepare_lead();

CREATE TRIGGER trg_opportunities_upd BEFORE UPDATE ON public.opportunities FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_pipeline_stages_upd BEFORE UPDATE ON public.pipeline_stages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_pipelines_upd BEFORE UPDATE ON public.pipelines FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_ports_upd BEFORE UPDATE ON public.ports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_profiles_upd BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_seed_pipeline_on_profile AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.seed_pipeline_on_profile();

CREATE TRIGGER trg_qcom_set_author BEFORE INSERT ON public.quote_comments FOR EACH ROW EXECUTE FUNCTION public.set_comment_author();

CREATE TRIGGER trg_qcom_upd BEFORE UPDATE ON public.quote_comments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_qfav_count AFTER INSERT OR DELETE ON public.quote_favorites FOR EACH ROW EXECUTE FUNCTION public.tg_quote_favorites_count();

CREATE TRIGGER trg_qrep_apply AFTER INSERT OR DELETE ON public.quote_reports FOR EACH ROW EXECUTE FUNCTION public.tg_quote_reports_apply();

CREATE TRIGGER trg_log_quotes AFTER INSERT OR UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.log_quote_changes();

CREATE TRIGGER trg_quotes_upd BEFORE UPDATE ON public.quotes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_sales_upd BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tax_ice_brackets_upd BEFORE UPDATE ON public.tax_ice_brackets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_tax_vehicle_types_upd BEFORE UPDATE ON public.tax_vehicle_types FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_transport_rates_upd BEFORE UPDATE ON public.transport_rates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_transport_routes_upd BEFORE UPDATE ON public.transport_routes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_vfu_upd BEFORE UPDATE ON public.vehicle_follow_ups FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_vi_upd BEFORE UPDATE ON public.vehicle_interests FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_log_payments AFTER INSERT OR UPDATE ON public.vehicle_payments FOR EACH ROW EXECUTE FUNCTION public.log_payment_changes();

CREATE TRIGGER trg_payments_upd BEFORE UPDATE ON public.vehicle_payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_vr_upd BEFORE UPDATE ON public.vehicle_reservations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_vehicle_states_upd BEFORE UPDATE ON public.vehicle_states FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_log_vehicles AFTER INSERT OR UPDATE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.log_vehicle_changes();

CREATE TRIGGER trg_vehicles_upd BEFORE UPDATE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_block_signup_when_closed BEFORE INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.block_signup_when_closed();

CREATE TRIGGER trg_on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


  create policy "avatar_delete_own"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "avatar_insert_own"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "avatar_select_public"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'avatars'::text));



  create policy "avatar_update_own"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "catalog_delete_admin"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_insert_admin"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_read_public"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'catalog'::text));



  create policy "catalog_update_admin"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_files_delete_admin"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'quote-files'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_files_insert_auth"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'quote-files'::text) AND (NOT COALESCE(( SELECT profiles.is_blocked
   FROM public.profiles
  WHERE (profiles.id = auth.uid())), false))));



  create policy "quote_files_select_auth"
  on "storage"."objects"
  as permissive
  for select
  to authenticated
using ((bucket_id = 'quote-files'::text));



  create policy "quote_files_update_admin"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'quote-files'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



