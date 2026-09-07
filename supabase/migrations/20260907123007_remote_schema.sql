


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



CREATE SCHEMA IF NOT EXISTS "web";


ALTER SCHEMA "web" OWNER TO "postgres";


COMMENT ON SCHEMA "web" IS 'Superficie pública de solo lectura para elimportadordevehiculos.com. Solo vistas, ninguna tabla. Corren como postgres (security_invoker = false), así que su cláusula WHERE es la única frontera de seguridad: NUNCA agregar acá una columna de costo, margen, precio mínimo o dato de lead. Las tablas y RPC que la alimentan viven en public.';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA "public";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."auction_platform" AS ENUM (
    'copart',
    'iaai'
);


ALTER TYPE "public"."auction_platform" OWNER TO "postgres";


CREATE TYPE "public"."catalog_body_style" AS ENUM (
    'auto',
    'crossover',
    'vagoneta',
    'vagoneta_grande',
    'camioneta',
    'camioneta_grande',
    'camion',
    'tracto_camion',
    'utv',
    'atv',
    'motocicleta'
);


ALTER TYPE "public"."catalog_body_style" OWNER TO "postgres";


CREATE TYPE "public"."catalog_drivetrain" AS ENUM (
    'delantera',
    'trasera',
    'awd',
    '4x4',
    '6x6',
    'otra'
);


ALTER TYPE "public"."catalog_drivetrain" OWNER TO "postgres";


CREATE TYPE "public"."catalog_fuel_type" AS ENUM (
    'gasoline',
    'hybrid',
    'plugin_hybrid',
    'diesel',
    'electric',
    'other',
    'gnv',
    'glp',
    'hidrogeno'
);


ALTER TYPE "public"."catalog_fuel_type" OWNER TO "postgres";


CREATE TYPE "public"."event_visibility" AS ENUM (
    'private',
    'public',
    'selected'
);


ALTER TYPE "public"."event_visibility" OWNER TO "postgres";


CREATE TYPE "public"."follow_up_detail_format" AS ENUM (
    'text',
    'html'
);


ALTER TYPE "public"."follow_up_detail_format" OWNER TO "postgres";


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
    'lead_untagged',
    'role_created',
    'role_updated',
    'role_deleted',
    'role_permissions_changed',
    'user_role_granted',
    'user_role_revoked',
    'visited_ttl_updated',
    'web_contact_assigned',
    'web_contact_confirmed',
    'web_contact_expired',
    'portal_access_granted',
    'portal_access_revoked',
    'portal_login'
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
    'general',
    'expense_over_budget',
    'customs_tax_due',
    'vehicle_stalled',
    'shipment_eta_due',
    'web_contact_assigned',
    'web_contact_expiring',
    'web_contact_lost'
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
    'other',
    'robotizada',
    'secuencial'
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
    SET "search_path" TO 'public'
    AS $$
declare
  -- Techo por asesor en una ventana móvil de 24 h. No frena a quien reclama un
  -- lead dormido de verdad (es una acción rara, de a una); sí frena el barrido:
  -- 60 leads pasan de un minuto a 12 días, dejando 60 notificaciones y 60
  -- filas de auditoría por el camino. Mismo criterio que el anti-spam de 30
  -- minutos de notify_duplicate_lead_attempt(): una constante en el cuerpo, no
  -- una tabla de configuración.
  c_max_per_day   constant integer := 5;
  v_lead          public.leads;
  v_caller        uuid := auth.uid();
  v_caller_name   text;
  v_last_activity timestamptz;
  v_recent        integer;
  v_previous      uuid[];
  v_recipient     uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  select * into v_lead from public.leads
  where id = p_lead_id and deleted_at is null;
  if not found then raise exception 'Lead no encontrado'; end if;

  if v_lead.created_by = v_caller then
    raise exception 'Eres el creador original de este lead';
  end if;

  if exists (
    select 1 from public.lead_advisors
    where lead_id = p_lead_id and advisor_id = v_caller and revoked_at is null
  ) then
    raise exception 'Ya tienes acceso activo a este lead';
  end if;

  -- ── La regla de los 3 meses, verificada del lado del servidor ─────────────
  -- Contra follow_ups (la fuente), no contra la columna denormalizada. Y sin
  -- seguimientos la referencia es leads.created_at: "nunca tuvo actividad" no
  -- es lo mismo que "está dormido", y un lead recién creado no se toca.
  select max(happened_at) into v_last_activity
  from public.follow_ups
  where lead_id = p_lead_id and deleted_at is null;

  if coalesce(v_last_activity, v_lead.created_at) > now() - interval '3 months' then
    if v_last_activity is null then
      -- Mensaje propio: "actividad reciente" sobre un lead que no tuvo NINGUNA
      -- actividad manda al asesor a buscar un seguimiento que no existe.
      raise exception 'El lead se creó hace menos de 3 meses y no está disponible';
    end if;
    raise exception 'El lead tiene actividad reciente y no está disponible';
  end if;

  -- ── Freno de volumen ──────────────────────────────────────────────────────
  -- Se cuenta sobre lead_advisors, que es la fuente de verdad de lo adquirido,
  -- en vez de sobre audit_logs (donde 'lead_transferred' también lo escriben
  -- las transferencias reales).
  select count(*) into v_recent
  from public.lead_advisors
  where advisor_id  = v_caller
    and access_type = 'inactivity'
    and revoked_at is null
    and acquired_at > now() - interval '24 hours';

  if v_recent >= c_max_per_day then
    raise exception
      'Alcanzaste el límite de % leads adquiridos por inactividad en 24 horas. Pedile el lead a su asesor o a un administrador.',
      c_max_per_day;
  end if;

  -- Quiénes dejan de tenerlo en exclusiva — se calcula ANTES de insertar la
  -- fila del llamante, para no incluirlo a él.
  select coalesce(array_agg(distinct s.a), '{}'::uuid[])
    into v_previous
    from (
      select v_lead.created_by as a
      union
      select la.advisor_id
        from public.lead_advisors la
       where la.lead_id = p_lead_id and la.revoked_at is null
    ) s
   where s.a is not null and s.a <> v_caller;

  insert into public.lead_advisors (lead_id, advisor_id, access_type)
  values (p_lead_id, v_caller, 'inactivity')
  on conflict (lead_id, advisor_id) do update
    set access_type = 'inactivity', revoked_at = null, acquired_at = now();

  -- ── Rastro ────────────────────────────────────────────────────────────────
  -- 'lead_transferred' ya existía; new_data es lo que distingue una
  -- adquisición por inactividad de una transferencia deliberada, sin tener que
  -- agregarle un valor al enum log_action.
  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values ('lead_transferred', v_caller, 'leads', p_lead_id,
          jsonb_build_object(
            'reason',                'inactivity',
            'previous_advisors',     to_jsonb(v_previous),
            'inactive_since',        v_last_activity,
            'lead_created_at',       v_lead.created_at,
            'acquisitions_last_24h', v_recent + 1
          ));

  -- ── Aviso, por el mismo canal que el resto del repo ───────────────────────
  -- type='general' es el precedente de notify_duplicate_lead_attempt() para un
  -- aviso de lead sin tipo propio. El cuerpo NO lleva el teléfono del lead.
  select full_name into v_caller_name from public.profiles where id = v_caller;

  foreach v_recipient in array v_previous loop
    insert into public.notifications
      (recipient_id, type, title, body, ref_table, ref_id)
    values (
      v_recipient,
      'general',
      'Te tomaron un lead por inactividad',
      coalesce(v_caller_name, 'Otro asesor')
        || ' adquirió el lead "' || v_lead.full_name || '" por falta de seguimiento'
        || case
             when v_last_activity is null
               then ' desde que se creó (' || to_char(v_lead.created_at, 'DD/MM/YYYY') || ').'
             else ' desde el ' || to_char(v_last_activity, 'DD/MM/YYYY') || '.'
           end,
      'leads',
      p_lead_id
    );
  end loop;
end;
$$;


ALTER FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") IS 'Le da acceso al llamante sobre un lead dormido (sin seguimiento vigente en 3 meses, contados contra follow_ups y, si no hay ninguno, contra leads.created_at). Escribe lead_advisors con access_type=inactivity, deja rastro en audit_logs (lead_transferred + new_data.reason=inactivity) y notifica a todos los que lo tenian (creador + asesores vigentes).

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Cae del lado bueno: opera sobre UNA fila que el llamante nombro por id y no devuelve ningun conjunto. Es DEFINER porque tiene que escribir lead_advisors sobre un lead que la RLS del llamante todavia le esconde — ese es justamente el trabajo. Lo que NO puede hacer, y por eso los guardarrailes: pasar inadvertida (notifica y audita) ni correr en volumen (techo de 5 por asesor en 24 h). Un intento rechazado por el techo no deja rastro: el raise aborta la transaccion y con ella cualquier insert; el rastro son las 5 que si entraron.';



CREATE OR REPLACE FUNCTION "public"."assert_authenticated"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."assert_authenticated"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."assert_authenticated"() IS 'Lanza 42501 si no hay auth.uid() o si el uid no tiene fila en profiles. Lo segundo no es un detalle: profiles.role es NOT NULL, asi que pasado este guardia get_my_role() no puede ser NULL, y los gates escritos como "if v_role not in (...) then raise" vuelven a ser sanos sin reescribirlos. Va SIEMPRE antes de assert_not_blocked(). Ver 20260803180000.';



CREATE OR REPLACE FUNCTION "public"."assert_not_blocked"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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


ALTER FUNCTION "public"."assert_not_blocked"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."assert_not_blocked"() IS 'Lanza 42501 si el llamante tiene profiles.is_blocked = true. NO HACE NADA si auth.uid() es NULL, a proposito: pg_cron, los fan-outs de notificacion y los triggers de semillas corren sin usuario. La comprobacion de autenticacion es de cada funcion, no de este guardia. Ver 20260803170000. ADVERTENCIA (20260904110000): el texto exacto que lanza es carga estructural, no redaccion libre -- conversation-actions.ts#BLOCKED_MESSAGE lo compara con === y la asercion CHAT-6 de leak-guardrails-smoke.sql lo compara tambien, textualmente. Cambiarlo sin actualizar esos dos lugares rompe la desambiguacion en silencio.';



CREATE OR REPLACE FUNCTION "public"."assign_creator_seq"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.contact_people p
    where p.id = p_person_id
      and public.can_access_contact_company(p.company_id)
  );
$$;


ALTER FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_event"("p_event_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    join public.events e
      on e.id = m.event_id
    join public.profiles sp
      on sp.id = m.sender_id
    where m.event_id = p_event_id
      and m.deleted_at is null
      and e.deleted_at is null
      and (
        e.created_by = m.sender_id
        or sp.role = any (array['admin', 'owner']::public.user_role[])
        or e.visibility = 'public'
        or (
          e.visibility = 'selected'
          and exists (
            select 1 from public.event_recipients er
            where er.event_id = e.id and er.advisor_id = m.sender_id
          )
        )
      )
  );
$$;


ALTER FUNCTION "public"."can_access_event"("p_event_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_access_event"("p_event_id" "uuid") IS '¿El usuario actual alcanza este evento por el chat? Rama extra de
  "events: leer" para que un evento posteado en una conversacion sea legible
  por sus miembros sin importar su visibility/event_recipients -- esos dos
  siguen gobernando la agenda personal (ver la vista events_agenda,
  20260904080000), no la ficha del chat.
  ENDURECIDA (incidente 2026-09-04): ya no alcanza con que EXISTA una ficha.
  Se exige ademas que EL REMITENTE alcanzara el evento por reglas propias --
  las mismas cuatro de can_see_event_directly, evaluadas sobre m.sender_id.
  Sin eso, cualquiera plantaba una ficha en un grupo propio apuntando a un
  event_id arbitrario (la FK no pasa por RLS) y se autoconcedia lectura.
  Este chequeo al LEER es el que hace la propiedad retroactiva y revocable;
  el WITH CHECK de "chat_messages: insertar" es su par al escribir.
  DEFINER porque cruza cuatro tablas con RLS propia.';



CREATE OR REPLACE FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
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


CREATE OR REPLACE FUNCTION "public"."can_access_task"("p_task_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from public.chat_messages m
    join public.chat_conversation_members cm
      on cm.conversation_id = m.conversation_id
     and cm.member_id = auth.uid()
    join public.tasks t
      on t.id = m.task_id
    where m.task_id = p_task_id
      and m.deleted_at is null
      and t.deleted_at is null
      and t.created_by = m.sender_id
  );
$$;


ALTER FUNCTION "public"."can_access_task"("p_task_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_access_task"("p_task_id" "uuid") IS '¿El usuario actual alcanza esta tarea por el chat? tasks no tiene
  conversation_id propio -- su alcance es "puedo ver el mensaje que la lleva",
  y eso cruza tres tablas con RLS propia, asi que va DEFINER (mismo criterio y
  mismo nombre que can_access_lead / can_access_vehicle_logistics). Lo usan la
  policy de SELECT y la de UPDATE de tasks, con el MISMO alcance en las dos: si
  la de UPDATE fuera mas angosta, cualquier miembro del grupo veria el boton
  "Marcar hecho" de la ficha y se comeria un error crudo de Postgres al
  tocarlo.
  ENDURECIDA (incidente 2026-09-04): se exige que la tarea la haya creado EL
  REMITENTE de la ficha. Sin eso, cualquiera plantaba una ficha apuntando a un
  task_id arbitrario y se autoconcedia lectura Y ESCRITURA -- el indice unico
  parcial de task_id limitaba el alcance a las tareas sin ficha viva, pero no
  cerraba nada.
  Sin rama admin/owner del remitente, a proposito: "tasks: leer" tampoco la
  tiene (el titulo de la tarea precarga el texto de un mensaje directo), y
  admitirla aca la reintroduciria por la puerta de atras.
  CORRECCION al texto anterior de este COMMENT, que decia que "ampliar el
  UPDATE es seguro porque los GRANT de columna dejan created_by y deleted_at
  fuera de lo escribible": cierto pero incompleto -- assignee_id TAMBIEN
  otorga permisos (es rama de "tasks: leer") y estaba en ese GRANT. Se le
  quito en 20260904090000.';



CREATE OR REPLACE FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    public.has_permission('logistics.read.all')
    or exists (
      select 1 from public.vehicle_leads vl
      where vl.vehicle_id = p_vehicle_id
        and vl.is_active
        and public.can_access_lead(vl.lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.current_lead_id is not null
        and public.can_access_lead(v.current_lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.created_by = auth.uid()
    );
$$;


ALTER FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") IS '¿El usuario actual puede VER la logística de este vehículo? Sí con la clave logistics.read.all (alcance total, hoy owner y admin); si no, un advisor lo ve cuando el vehículo está vinculado a un lead suyo (vehicle_leads activo o vehicles.current_lead_id) o cuando él mismo lo registró (vehicles.created_by). SECURITY DEFINER porque cruza vehicle_leads/vehicles, que tienen RLS propia.

Es el SEGUNDO punto de swap del RBAC (§3.1): la fachada has_permission() no tiene contexto de fila, así que el alcance por vehículo se decide acá y no en una política. Desde la Fase 2 el atajo de alcance total también pasa por la fachada, en vez de comparar el enum a mano.

Devuelve false, no excepción, para un llamante sin sesión: se evalúa por fila dentro de políticas RLS.';



CREATE OR REPLACE FUNCTION "public"."can_see_event_directly"("p_event_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from public.events e
    where e.id = p_event_id
      and e.deleted_at is null
      and (
        e.created_by = auth.uid()
        or public.get_my_role() = any (array['admin', 'owner']::public.user_role[])
        or e.visibility = 'public'
        or (e.visibility = 'selected' and public.is_event_recipient(e.id))
      )
  );
$$;


ALTER FUNCTION "public"."can_see_event_directly"("p_event_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_see_event_directly"("p_event_id" "uuid") IS '¿El usuario actual alcanza este evento SIN contar las fichas del chat? Son
  las cuatro ramas originales de "events: leer" (creador / admin-owner /
  public / selected+destinatario), a proposito SIN la quinta
  (can_access_event): es el gate de "chat_messages: insertar", y admitir ahi
  la rama derivada de la ficha permitiria encadenar el permiso -- A reenvia a
  B, B reenvia a C -- y borrar la ficha original dejaria de revocar nada.
  Duplica las ramas de la policy en vez de que la policy llame a este helper,
  y eso esta medido, no supuesto: al reves cuesta 6,4x. Ver la cabecera del
  archivo.';



CREATE OR REPLACE FUNCTION "public"."can_see_lead_directly"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead_id and l.deleted_at is null
  ) and public.can_access_lead(p_lead_id);
$$;


ALTER FUNCTION "public"."can_see_lead_directly"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_see_lead_directly"("p_lead_id" "uuid") IS '¿El remitente puede referenciar este lead? A diferencia de vehicle/quote,
  leads SÍ tiene scope real: exige can_access_lead(p_lead_id) (admin/owner, o
  lead_advisors vigente) -- la MISMA función que usa "leads: leer", sin
  duplicar sus ramas ni tocarla. Sin mitad (C) a propósito: ser miembro de la
  conversación donde se posteó esta ficha NUNCA da acceso al lead -- quien no
  tenga su propio can_access_lead ve la tarjeta inerte para siempre, incluso
  si el remitente sigue teniendo acceso. Es más estricto que event/task,
  deliberadamente: "el alcance de lectura de un lead es SUYO, no del chat".';



CREATE OR REPLACE FUNCTION "public"."can_see_quote_directly"("p_quote_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.quotes q
    where q.id = p_quote_id
  );
$$;


ALTER FUNCTION "public"."can_see_quote_directly"("p_quote_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_see_quote_directly"("p_quote_id" "uuid") IS '¿El remitente puede referenciar esta cotización? "quotes: leer" es
  USING (true) -- lectura abierta a cualquier autenticado, sin scope y sin
  borrado suave (quotes no tiene deleted_at; se borra físico vía
  delete_quote()). El único gate acá es existencia; la propia FK de
  chat_messages.quote_id ya la garantiza al insertar, esta función solo hace
  explícito el mismo idioma (A) que las otras dos.';



CREATE OR REPLACE FUNCTION "public"."can_see_task_directly"("p_task_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from public.tasks t
    where t.id = p_task_id
      and t.deleted_at is null
      and t.created_by = auth.uid()
  );
$$;


ALTER FUNCTION "public"."can_see_task_directly"("p_task_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_see_task_directly"("p_task_id" "uuid") IS '¿El usuario actual alcanza esta tarea SIN contar la ficha del chat? Solo
  created_by, deliberadamente mas angosto que "tasks: leer": la rama
  assignee_id de esa policy NO sirve como gate porque assignee_id es
  escribible por authenticated (GRANT de columna de 20260904010000), asi que
  seria un predicado forjable -- quien alcanza la tarea solo por el chat se
  autoasigna y abre el gate. created_by no esta en ese GRANT.';



CREATE OR REPLACE FUNCTION "public"."can_see_vehicle_directly"("p_vehicle_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.vehicles v
    where v.id = p_vehicle_id and v.deleted_at is null
  );
$$;


ALTER FUNCTION "public"."can_see_vehicle_directly"("p_vehicle_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_see_vehicle_directly"("p_vehicle_id" "uuid") IS '¿El remitente puede referenciar este vehículo? "vehicles: leer todos
  autenticado" es USING (deleted_at IS NULL), sin ningún scope por asesor --
  cualquier autenticado ve cualquier vehículo no borrado. El único gate real
  acá es existencia + no borrado; no hace falta nada más, y por eso NO hay
  can_access_vehicle (C): referenciarlo en un chat no habilita a nadie a ver
  algo que no pudiera ya ver abriendo /vehiculos.';



CREATE OR REPLACE FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    exists (
      select 1 from public.leads
      where id = p_lead_id and created_by = auth.uid()
    )
    or exists (
      select 1 from public.lead_advisors
      where lead_id    = p_lead_id
        and advisor_id = auth.uid()
        and revoked_at is null
    );
$$;


ALTER FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") IS 'Predicado de ESCRITURA sobre un lead: creador (leads.created_by) o asesor
  con acceso vigente en lead_advisors (revoked_at is null). El rol NUNCA
  entra — a diferencia de can_access_lead() (lectura), que sí bypassea
  admin/owner. Son predicados hermanos que se bifurcan a propósito: mismo
  chequeo de lead_advisors, uno con bypass de rol y otro sin él. No editar
  can_access_lead() para "cerrarla": eso le quitaría también la lectura a
  admin/owner, que conservan.';



CREATE OR REPLACE FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'auto'              THEN 'Auto'
    WHEN 'crossover'         THEN 'Crossover'
    WHEN 'vagoneta'          THEN 'Vagoneta'
    WHEN 'vagoneta_grande'   THEN 'Vagoneta grande'
    WHEN 'camioneta'         THEN 'Camioneta'
    WHEN 'camioneta_grande'  THEN 'Camioneta grande'
    WHEN 'camion'            THEN 'Camión'
    WHEN 'tracto_camion'     THEN 'Tracto camión'
    WHEN 'utv'               THEN 'UTV'
    WHEN 'atv'               THEN 'ATV'
    WHEN 'motocicleta'       THEN 'Motocicleta'
    ELSE p_value::text
  END;
$$;


ALTER FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") IS 'Label en español de catalog_body_style. Debe reflejar CATALOG_BODY_STYLE_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts. La reusa web.vehiculos_china para "carroceria" Y "tipo": catalog_vehicles no tiene una columna de tipo de vehículo separada de la carrocería (a diferencia de vehicles.vehicle_type en USA), así que ambas salen con el mismo valor a propósito.';



CREATE OR REPLACE FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'delantera' THEN 'Delantera'
    WHEN 'trasera'   THEN 'Trasera'
    WHEN 'awd'       THEN 'AWD'
    WHEN '4x4'       THEN '4x4'
    WHEN '6x6'       THEN '6x6'
    WHEN 'otra'      THEN 'Otra'
    ELSE p_value::text
  END;
$$;


ALTER FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") IS 'Label en español de catalog_drivetrain. Debe reflejar CATALOG_DRIVETRAIN_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts.';



CREATE OR REPLACE FUNCTION "public"."catalog_vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'catalog_vehicles',
      concat_ws('-', new.model, new.year::text, left(new.description, 40))
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."catalog_vehicles_set_public_slug"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
$$;


ALTER FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS 'Cambia el estado de un vehículo validando, en orden: vehículo vivo, estado destino existente, estado destino activo (is_active), transición permitida, rol del caller (vehicle_state_transitions.allowed_roles con fallback a vehicle_states.allowed_roles; owner y admin siempre pueden) y requisitos documentales bloqueantes de vehicle_state_requirements (solo cuentan documentos approved y NO borrados). Escribe vehicle_state_history + audit_logs y notifica.';



CREATE OR REPLACE FUNCTION "public"."chat_unread_total"() RETURNS integer
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(SUM(unread.unread_count), 0)::integer
  FROM public.chat_conversation_members cm
  JOIN LATERAL (
    SELECT count(*) AS unread_count
    FROM public.chat_messages m
    WHERE m.conversation_id = cm.conversation_id
      AND m.deleted_at IS NULL
      AND m.sender_id <> auth.uid()
      AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)
  ) unread ON true
  WHERE cm.member_id = auth.uid();
$$;


ALTER FUNCTION "public"."chat_unread_total"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."chat_unread_total"() IS 'Total de mensajes no leídos de auth.uid() en todas sus conversaciones, en
  una sola fila -- para el badge del sidebar, que se lee en cada página del
  dashboard. Mismo criterio de no-leído que chat_conversation_summaries
  (20260904040000), pero sin sus otras tres LATERAL (contraparte, último
  mensaje, membresía): el badge no las necesita. SECURITY INVOKER: la RLS de
  chat_conversation_members/chat_messages sigue aplicando tal cual.';



CREATE OR REPLACE FUNCTION "public"."check_lead_phone"("p_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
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

  select * into v_creator from public.profiles where id = v_existing.created_by;

  -- ── Ocupado, y el lead está FUERA del alcance del llamante ────────────────
  -- Lo máximo defendible: que el teléfono ya está tomado y a quién pedírselo.
  -- Ni el id, ni el nombre, ni el tipo del lead.
  --
  -- Por qué el nombre del ASESOR sí se queda: `profiles` es SELECT USING(true),
  -- así que el nombre no es dato nuevo — cualquier autenticado ya lo lee. Lo
  -- que esta rama revela es la ASOCIACIÓN teléfono → asesor, y se acepta a
  -- cambio de que el flujo cierre: sin eso el asesor sabe que el número está
  -- tomado y no tiene a quién pedírselo.
  --
  -- Residuo aceptado y que no se puede quitar sin romper la función: confirmar
  -- que un teléfono está registrado. Es inseparable de prevenir duplicados.
  if not public.can_access_lead(v_existing.id) then
    return jsonb_build_object(
      'available', false,
      'reason',    'duplicate',
      'is_mine',   false,
      'creator',   jsonb_build_object('full_name', v_creator.full_name)
    );
  end if;

  -- ── Ocupado y el llamante ya tiene acceso (o es admin/owner) ──────────────
  -- Payload completo: nada de esto es dato que no pueda leer de `leads_safe`.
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
    'is_mine', true
  );
end; $$;


ALTER FUNCTION "public"."check_lead_phone"("p_phone" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."check_lead_phone"("p_phone" "text") IS 'Responde si un telefono ya esta tomado por un lead activo, para que el formulario de alta no cree duplicados.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Esta funcion cae del lado bueno porque decide UN permiso (¿puedo usar este telefono?) sobre una fila que el llamante nombro — el telefono lo escribio el. Es DEFINER porque tiene que mirar leads que la RLS del llamante le esconde; por eso mismo su payload esta acotado por can_access_lead(): para un lead fuera de alcance devuelve solo que el numero esta tomado y el nombre del asesor a cargo, nunca el id, el nombre ni el tipo del lead. Residuo aceptado: confirma la EXISTENCIA de un registro con ese numero, que es exactamente el trabajo que justifica la funcion.';



CREATE OR REPLACE FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_r  public.web_contact_requests%rowtype;
  v_me uuid := auth.uid();
begin
  select * into v_r from public.web_contact_requests where ref_code = upper(btrim(p_ref_code));
  if not found then
    raise exception 'No existe una solicitud con el código %.', p_ref_code using errcode = 'P0002';
  end if;

  if v_r.advisor_id is distinct from v_me
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Esa solicitud es de otro asesor.' using errcode = '42501';
  end if;

  if v_r.status = 'contacted' then
    return v_r.id;  -- idempotente: tocar dos veces «Contacté» no es un error
  end if;

  update public.web_contact_requests
     set status = 'contacted', contacted_at = now(), contacted_by = v_me, contact_signal = 'manual'
   where id = v_r.id;

  update public.web_advisor_queue
     set contacted_total = contacted_total + 1
   where advisor_id = v_r.advisor_id;

  insert into public.audit_logs ("action","actor_id","target_table","target_id","new_data")
  values ('web_contact_confirmed', v_me, 'web_contact_requests', v_r.id,
          jsonb_build_object('ref_code', v_r.ref_code, 'signal', 'manual'));

  return v_r.id;
end;
$$;


ALTER FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") IS 'Señal (a): el asesor toca «Contacté» en la notificación. Idempotente. Un admin u owner puede confirmar por otro (pasa cuando el asesor atendió desde el celular y no entró al CRM).';



CREATE OR REPLACE FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_quote  public.quotes;
  v_office public.office_vehicles;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  select * into v_quote from public.quotes where id = p_quote_id;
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

  -- (5f) adelanta el CHECK quotes_final_requires_vehicle (:6394) con un
  -- mensaje legible en vez del error crudo de constraint. import_source sólo
  -- tiene tres valores posibles (quotes_import_source_check, :6395).
  if v_quote.import_source = 'usa' and v_quote.vehicle_id is null then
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
  -- igual; los dos se sobrescriben a 'sold'.
  if v_quote.office_vehicle_id is not null then
    select * into v_office from public.office_vehicles where id = v_quote.office_vehicle_id;
    if not found then
      raise exception 'El vehículo vinculado ya no existe.';
    end if;

    if v_office.status = 'sold' then
      raise exception 'Este vehículo ya figura vendido en el catálogo.';
    end if;
  end if;

  -- (5b) ya existe otra final+active para el mismo vehículo físico. Sólo
  -- aplica con unidad física (vehicle_id u office_vehicle_id): dos finales
  -- sobre el mismo catalog_vehicle_id (China modelo) son ventas legítimas
  -- (sold-vehicles.ts:18-25). Las preventas hermanas no se tocan, sólo se
  -- bloquea esta conversión.
  if v_quote.vehicle_id is not null or v_quote.office_vehicle_id is not null then
    if exists (
      select 1 from public.quotes
      where id <> p_quote_id
        and kind = 'final'
        and status = 'active'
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


ALTER FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") IS 'Pasa una cotización de preliminary a final y, si tiene office_vehicle_id, marca esa unidad como sold. SECURITY DEFINER porque "office_vehicles: admin/owner gestionar" excluye a un asesor de escribir esa tabla (no por la trampa de deleted_at de docs/PLAN.md: las SELECT de quotes y office_vehicles son USING (true)) y por atomicidad entre las dos tablas. Gate: autor o admin/owner, calco de delete_quote. No toca vehicles (USA) ni catalog_vehicles (China modelo) ni ninguna fase de logística — decisión registrada en docs/DECISIONES.md, entrada 2026-08-29.';



CREATE OR REPLACE FUNCTION "public"."create_chat_conversation"("p_kind" "text", "p_name" "text", "p_member_ids" "uuid"[], "p_is_everyone" boolean DEFAULT false) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_other uuid;
  v_all_members uuid[];
  v_conversation_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_kind not in ('group', 'direct') then
    raise exception 'kind invalido: %', p_kind;
  end if;

  if p_kind = 'direct' and coalesce(p_is_everyone, false) then
    raise exception 'Una conversacion directa no puede marcarse como Equipo completo';
  end if;

  if p_kind = 'direct' then
    if array_length(p_member_ids, 1) is distinct from 1 then
      raise exception 'Una conversacion directa necesita exactamente un destinatario';
    end if;

    v_other := p_member_ids[1];
    if v_other = v_me then
      raise exception 'No podes iniciar una conversacion directa con vos mismo';
    end if;

    -- Serializa contra el mismo par mientras dure la transaccion.
    perform pg_advisory_xact_lock(
      hashtextextended(
        least(v_me, v_other)::text || '|' || greatest(v_me, v_other)::text,
        0
      )
    );

    select cm1.conversation_id into v_conversation_id
      from public.chat_conversation_members cm1
      join public.chat_conversation_members cm2
        on cm2.conversation_id = cm1.conversation_id
       and cm2.member_id = v_other
      join public.chat_conversations c on c.id = cm1.conversation_id
     where cm1.member_id = v_me
       and c.kind = 'direct'
     limit 1;

    if v_conversation_id is not null then
      return v_conversation_id;
    end if;

    v_all_members := array[v_me, v_other];
  else
    if p_name is null or btrim(p_name) = '' then
      raise exception 'Un grupo necesita nombre';
    end if;

    select array_agg(distinct m) into v_all_members
      from unnest(coalesce(p_member_ids, array[]::uuid[]) || array[v_me]) as m;
  end if;

  begin
    insert into public.chat_conversations (kind, name, is_everyone, created_by)
    values (
      p_kind,
      case when p_kind = 'direct' then null else p_name end,
      coalesce(p_is_everyone, false),
      v_me
    )
    returning id into v_conversation_id;
  exception when unique_violation then
    raise exception 'Ya existe la conversacion de Equipo completo' using errcode = '23505';
  end;

  insert into public.chat_conversation_members (conversation_id, member_id)
  select v_conversation_id, m from unnest(v_all_members) as m;

  return v_conversation_id;
end;
$$;


ALTER FUNCTION "public"."create_chat_conversation"("p_kind" "text", "p_name" "text", "p_member_ids" "uuid"[], "p_is_everyone" boolean) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."create_chat_conversation"("p_kind" "text", "p_name" "text", "p_member_ids" "uuid"[], "p_is_everyone" boolean) IS 'Crea una conversacion y siembra su membresia en una transaccion. SECURITY
  INVOKER a proposito (ver cabecera del archivo): no hace nada que el
  llamante no pudiera hacer ya con dos INSERT sueltos, asi que corre con sus
  mismos permisos -- created_by, el gate de rol de is_everyone y is_blocked
  los sigue exigiendo la RLS existente, no esta funcion. Para kind = direct,
  dedupea el par (en los dos sentidos) bajo un advisory lock transaccional y
  devuelve la conversacion existente en vez de fallar. Para is_everyone =
  true, traduce el 23505 crudo del indice unico parcial en un mensaje claro.
  El creador siempre queda como miembro, este o no en p_member_ids.';



CREATE OR REPLACE FUNCTION "public"."create_chat_event"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_location" "text", "p_selected_member_ids" "uuid"[]) RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_is_everyone boolean;
  v_member_ids uuid[];   -- miembros de la conversación, sin v_me
  v_selected uuid[];     -- p_selected_member_ids validado, sin v_me
  v_all_selected boolean;
  v_visibility public.event_visibility;
  v_event_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.is_chat_member(p_conversation_id) then
    raise exception 'No sos miembro de esta conversación.';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'El evento necesita un título.';
  end if;

  if p_starts_at is null then
    raise exception 'La fecha de inicio es obligatoria.';
  end if;

  select c.is_everyone into v_is_everyone
    from public.chat_conversations c
   where c.id = p_conversation_id;

  select array_agg(cm.member_id) into v_member_ids
    from public.chat_conversation_members cm
   where cm.conversation_id = p_conversation_id
     and cm.member_id <> v_me;

  select array_agg(distinct m) into v_selected
    from unnest(coalesce(p_selected_member_ids, array[]::uuid[])) as m
   where m <> v_me;

  if v_selected is not null and exists (
    select 1 from unnest(v_selected) as m
     where not (m = any (coalesce(v_member_ids, array[]::uuid[])))
  ) then
    raise exception 'Uno de los destinatarios seleccionados no es miembro de esta conversación.';
  end if;

  -- Misma forma que resolveChatEventVisibility() en TS -- ver el comentario
  -- de cabecera sobre por qué no se puede confiar en un p_visibility del
  -- cliente en su lugar.
  v_all_selected := coalesce(array_length(v_member_ids, 1), 0) > 0
    and not exists (
      select 1 from unnest(v_member_ids) as m
       where not (m = any (coalesce(v_selected, array[]::uuid[])))
    );

  v_visibility := case
    when v_is_everyone and v_all_selected then 'public'
    when coalesce(array_length(v_selected, 1), 0) = 0 then 'private'
    else 'selected'
  end;

  insert into public.events (
    title, description, starts_at, ends_at, location, visibility, created_by
  )
  values (
    btrim(p_title), p_description, p_starts_at, p_ends_at, p_location,
    v_visibility, v_me
  )
  returning id into v_event_id;

  if v_visibility = 'selected' then
    insert into public.event_recipients (event_id, advisor_id)
    select v_event_id, m from unnest(v_selected) as m;
  end if;

  insert into public.chat_messages (conversation_id, sender_id, kind, event_id)
  values (p_conversation_id, v_me, 'event', v_event_id);

  return v_event_id;
end;
$$;


ALTER FUNCTION "public"."create_chat_event"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_location" "text", "p_selected_member_ids" "uuid"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."create_chat_event"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_location" "text", "p_selected_member_ids" "uuid"[]) IS 'Crea un evento de agenda + (si corresponde) sus event_recipients + la
  ficha en chat_messages, en una transacción. SECURITY INVOKER a propósito
  (ver cabecera del archivo). visibility se recalcula acá siempre a partir
  de is_everyone real + la cobertura de miembros, nunca se recibe como
  parámetro del llamante -- es dato sensible a permisos.';



CREATE OR REPLACE FUNCTION "public"."create_chat_task"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_due_at" timestamp with time zone, "p_assignee_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_assignee uuid;
  v_task_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.is_chat_member(p_conversation_id) then
    raise exception 'No sos miembro de esta conversación.';
  end if;

  if p_title is null or btrim(p_title) = '' then
    raise exception 'La tarea necesita un título.';
  end if;

  v_assignee := coalesce(p_assignee_id, v_me);

  if v_assignee <> v_me and not exists (
    select 1 from public.chat_conversation_members cm
     where cm.conversation_id = p_conversation_id
       and cm.member_id = v_assignee
  ) then
    raise exception 'El responsable tiene que ser miembro de esta conversación.';
  end if;

  insert into public.tasks (title, description, due_at, assignee_id, created_by)
  values (btrim(p_title), p_description, p_due_at, v_assignee, v_me)
  returning id into v_task_id;

  insert into public.chat_messages (conversation_id, sender_id, kind, task_id)
  values (p_conversation_id, v_me, 'task', v_task_id);

  return v_task_id;
end;
$$;


ALTER FUNCTION "public"."create_chat_task"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_due_at" timestamp with time zone, "p_assignee_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."create_chat_task"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_due_at" timestamp with time zone, "p_assignee_id" "uuid") IS 'Crea una tarea + su ficha en chat_messages, en una transacción. SECURITY
  INVOKER (mismo motivo que create_chat_event). Valida que el responsable
  sea miembro de la conversación (o el propio creador, "Solo yo") -- cierra
  la fuga anotada en DECISIONES.md sobre tasks.assignee_id, para el único
  punto de escritura de tasks que existe hoy.';



CREATE OR REPLACE FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type", "p_address" "text" DEFAULT NULL::"text", "p_age" integer DEFAULT NULL::integer, "p_notes" "text" DEFAULT NULL::"text", "p_city" "text" DEFAULT NULL::"text", "p_country" "text" DEFAULT 'Bolivia'::"text", "p_gender" "text" DEFAULT NULL::"text", "p_origin" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  if p_origin is not null and not exists (
    select 1 from public.lead_origins where key = p_origin and is_active = true
  ) then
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
       p_origin, v_caller)
    returning * into v_new_lead;
  exception when unique_violation then
    select * into v_existing from public.leads
     where primary_phone = p_primary_phone and deleted_at is null limit 1;
    return public.notify_duplicate_lead_attempt(v_existing.id, v_caller);
  end;

  return jsonb_build_object('success', true, 'lead', to_jsonb(v_new_lead));
end; $$;


ALTER FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_lead_opportunity"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller   uuid := auth.uid();
  v_pipeline uuid;
  v_stage    uuid;
  v_id       uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_caller is null then raise exception 'No autenticado'; end if;
  if not public.can_write_lead(p_lead_id) then raise exception 'Sin acceso a este lead'; end if;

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
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_chat_message"("p_message_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.chat_messages m
     where m.id = p_message_id
       and m.deleted_at is null
       and (m.sender_id = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Mensaje no encontrado o sin permiso para eliminarlo';
  end if;

  update public.chat_messages
     set deleted_at = now()
   where id = p_message_id and deleted_at is null;
end;
$$;


ALTER FUNCTION "public"."delete_chat_message"("p_message_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_chat_message"("p_message_id" "uuid") IS 'Borrado suave de un mensaje. DEFINER porque "chat_messages: leer" exige
  deleted_at IS NULL y Postgres la aplica tambien a la fila nueva de un UPDATE
  authenticated: setear deleted_at siempre viola RLS. Mismo patron que
  delete_event / delete_vehicle_document. Repite el chequeo de
  "chat_messages: editar" (autor) y le suma admin/owner para moderacion -- que
  en la policy seria codigo muerto, porque el SELECT es por membresia.';



CREATE OR REPLACE FUNCTION "public"."delete_event"("p_event_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.events e
     where e.id = p_event_id
       and e.deleted_at is null
       and (e.created_by = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Evento no encontrado o sin permiso para eliminarlo';
  end if;

  update public.events
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_event_id and deleted_at is null;
end;
$$;


ALTER FUNCTION "public"."delete_event"("p_event_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_event"("p_event_id" "uuid") IS 'Borrado suave de un evento de agenda. DEFINER porque la policy de SELECT de events ("events: leer") exige deleted_at IS NULL y Postgres la aplica también a la fila nueva de un UPDATE authenticated (se combina con AND contra la policy de UPDATE, incluso con su propio WITH CHECK): un UPDATE authenticated que setee deleted_at siempre viola RLS. Repite el mismo chequeo que "events: editar" (creador, o admin/owner); no se afloja nada.';



CREATE OR REPLACE FUNCTION "public"."delete_quote"("p_quote_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_role  text;
  v_owner uuid;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner FROM quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'cotización no encontrada';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;

  IF v_uid <> v_owner AND v_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'sin permiso para eliminar esta cotización';
  END IF;

  -- SIN filtrar por `voided_at`, a propósito: el FK es ON DELETE RESTRICT sobre
  -- TODAS las filas. Filtrar por vigentes dejaría pasar el caso «todos anulados»
  -- y el usuario vería el error de FK en crudo. No lo "arregles" de vuelta.
  IF EXISTS (
    SELECT 1 FROM public.quote_invoices WHERE quote_id = p_quote_id
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización con comprobantes emitidos.';
  END IF;

  -- Mismo razonamiento que el guard de arriba, para chat_messages.quote_id
  -- (20260905040000): sin este chequeo, el FK RESTRICT abortaría el DELETE
  -- con un error crudo de Postgres en vez de un mensaje legible.
  IF EXISTS (
    SELECT 1 FROM public.chat_messages
    WHERE quote_id = p_quote_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION
      'No se puede eliminar una cotización referenciada en un chat.';
  END IF;

  DELETE FROM quotes WHERE id = p_quote_id;
END;
$$;


ALTER FUNCTION "public"."delete_quote"("p_quote_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") IS 'Borra una cotización si el llamante es su autor o admin/owner Y no tiene ningún comprobante emitido (vigente o anulado) NI está referenciada en un chat vivo: ambos FK (quote_invoices, chat_messages.quote_id) son RESTRICT.';



CREATE OR REPLACE FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_task"("p_task_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.tasks t
     where t.id = p_task_id
       and t.deleted_at is null
       and (t.created_by = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Tarea no encontrada o sin permiso para eliminarla';
  end if;

  -- La ficha se va con la tarea: es el mismo invariante que ya expresa el
  -- indice unico parcial de chat_messages.task_id (una ficha, una tarea, la
  -- misma vida). Si no, quedaria una tarjeta en la conversacion apuntando a
  -- una tarea que ninguna lectura devuelve.
  update public.chat_messages
     set deleted_at = now()
   where task_id = p_task_id and deleted_at is null;

  update public.tasks
     set deleted_at = now()
   where id = p_task_id and deleted_at is null;
end;
$$;


ALTER FUNCTION "public"."delete_task"("p_task_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_task"("p_task_id" "uuid") IS 'Borrado suave de una tarea Y de su ficha en el chat, en una transaccion.
  DEFINER por la misma trampa que delete_chat_message: "tasks: leer" exige
  deleted_at IS NULL. Repite el chequeo de "tasks: eliminar" (creador) mas
  admin/owner. No hace hard delete, asi que el RESTRICT de
  chat_messages.task_id nunca se dispara por este camino.';



CREATE OR REPLACE FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'Sin permiso para eliminar este documento';
  end if;

  update public.vehicle_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'Documento no encontrado';
  end if;
end;
$$;


ALTER FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") IS 'Borrado suave de un documento de vehiculo. DEFINER porque la policy de SELECT de vehicle_documents exige deleted_at IS NULL y Postgres la aplica tambien a la fila nueva de un UPDATE (se combina con AND contra la policy de UPDATE, incluso si esta ya trae su propio WITH CHECK): un UPDATE authenticated que setee deleted_at siempre viola RLS. Repite el mismo chequeo que "vehicle_documents: editar" (has_permission(logistics.document.write)); no se afloja nada. El objeto de Storage no se toca (ver 20260801120001): puede estar compartido por otras filas.';



CREATE OR REPLACE FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.expense.write') then
    raise exception 'Sin permiso para eliminar este gasto';
  end if;

  update public.vehicle_expenses
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_expense_id and vehicle_id = p_vehicle_id and deleted_at is null;

  if not found then
    raise exception 'Gasto no encontrado';
  end if;
end;
$$;


ALTER FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") IS 'Borrado suave de un gasto de vehiculo. Mismo motivo que delete_vehicle_document(): la policy de SELECT de vehicle_expenses exige deleted_at IS NULL y esa condicion se aplica tambien a la fila nueva de un UPDATE authenticated, sin importar el WITH CHECK propio de "vehicle_expenses: editar". Repite su mismo chequeo (has_permission(logistics.expense.write)).';



CREATE OR REPLACE FUNCTION "public"."enforce_final_quote_edit"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  -- Ruido: contadores y campos legacy de moderación que escriben triggers de
  -- otras tablas, más el `updated_at` que pisa `trg_quotes_upd`.
  v_ignored text[] := ARRAY[
    'favorites_count', 'reports_count', 'view_count', 'last_viewed_at',
    'updated_at', 'reported_by', 'reported_at', 'report_reason'
  ];
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
  k text;
BEGIN
  FOREACH k IN ARRAY v_ignored LOOP
    v_old := v_old - k;
    v_new := v_new - k;
  END LOOP;

  -- Diff vacío = sólo cambiaron contadores/moderación. Pasa sin mirar el rol.
  IF v_old = v_new THEN
    RETURN NEW;
  END IF;

  IF OLD.kind = 'final'
     AND COALESCE(public.get_my_role()::text, '') NOT IN ('admin', 'owner') THEN
    RAISE EXCEPTION
      'Una cotización final sólo puede editarla un administrador'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_final_quote_edit"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."enforce_final_quote_edit"() IS 'Bloquea la edición de una cotización final salvo admin/owner. Calcula el diff ANTES de mirar el rol y deja pasar los cambios que sólo tocan contadores/moderación, para no romper favoritos ni reportes sobre cotizaciones finales.';



CREATE OR REPLACE FUNCTION "public"."f_unaccent"("text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
  select public.unaccent('public.unaccent'::regdictionary, $1)
$_$;


ALTER FUNCTION "public"."f_unaccent"("text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_analytics"("p_from" timestamp with time zone DEFAULT ("now"() - '30 days'::interval), "p_to" timestamp with time zone DEFAULT "now"()) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
    AS $$
  select role from public.profiles where id = auth.uid();
$$;


ALTER FUNCTION "public"."get_my_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_owner_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id from public.profiles
  where role = 'owner' and is_active and not is_blocked
  order by created_at asc
  limit 1;
$$;


ALTER FUNCTION "public"."get_owner_id"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_owner_id"() IS 'Ayudante INTERNO: el uuid del primer dueño activo y no bloqueado. Lo usan process_ended_auctions() y reassign_advisor(), las dos SECURITY DEFINER de postgres. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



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


COMMENT ON FUNCTION "public"."get_registration_open"() IS 'UNICA funcion de public con EXECUTE para anon. La consulta la pagina de login (src/app/(auth)/auth/login/page.tsx) antes de que exista sesion, para saber si mostrar el alta. Si se le revoca el EXECUTE, el login se rompe. Ver 20260803180000.';



CREATE OR REPLACE FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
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


CREATE OR REPLACE FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_result jsonb;
begin
  if not public.has_permission('logistics.margin.read') then
    raise exception 'Sin permisos';
  end if;

  select jsonb_build_object(
    'vehicle_id',        p_vehicle_id,
    'quote_id',          q.id,
    'quoted_total_usd',  q.computed_total_usd,
    'sale_id',           s.id,
    'sale_price_usd',    s.sale_price_usd,
    'real_cost_usd',     coalesce(e.total_usd, 0),
    'real_external_usd', coalesce(e.external_usd, 0),
    'real_internal_usd', coalesce(e.internal_usd, 0),
    'cost_variance_usd', case when q.computed_total_usd is null then null
                              else q.computed_total_usd - coalesce(e.total_usd, 0) end,
    'margin_usd',        case when s.sale_price_usd is null then null
                              else s.sale_price_usd - coalesce(e.total_usd, 0) end
  )
    into v_result
    from (select 1) base
    -- Última cotización activa del vehículo: mismo criterio que get_vehicle_estimate().
    left join lateral (
      select q2.id, q2.computed_total_usd
        from public.quotes q2
       where q2.vehicle_id = p_vehicle_id and q2.status = 'active'
       order by q2.created_at desc
       limit 1
    ) q on true
    -- Venta activa del vehículo (soft delete respetado).
    left join lateral (
      select s2.id, s2.sale_price_usd
        from public.sales s2
       where s2.vehicle_id = p_vehicle_id and s2.deleted_at is null
       order by s2.sale_date desc, s2.created_at desc
       limit 1
    ) s on true
    -- Gastos reales: amount_usd ya viene convertido con el TC snapshot de cada fila.
    left join lateral (
      select
        sum(amount_usd)                                      as total_usd,
        sum(amount_usd) filter (where kind = 'external')     as external_usd,
        sum(amount_usd) filter (where kind = 'internal')     as internal_usd
        from public.vehicle_expenses
       where vehicle_id = p_vehicle_id and deleted_at is null
    ) e on true;

  return v_result;
end;
$$;


ALTER FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") IS 'Costo real vs. cotizado vs. precio de venta de un vehículo. Devuelve jsonb con quoted_total_usd (última quote activa), sale_price_usd (venta activa, null si no hay), real_cost_usd / real_external_usd / real_internal_usd (suma de vehicle_expenses.amount_usd vivos, por kind), cost_variance_usd (cotizado - real: desviación presupuestaria) y margin_usd (venta - real: margen real, NULL si no hay venta registrada).

SECURITY DEFINER con chequeo interno: exige has_permission(''logistics.margin.read'') y levanta ''Sin permisos'' si falla. El chequeo NO puede delegarse a la capa queries/ porque PostgREST expone la función vía RPC directamente al navegador.';



CREATE OR REPLACE FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
declare
  v_me       uuid := auth.uid();
  v_code     text;
  v_alfabeto text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_i        int;
  v_existing text;
begin
  if v_me is null then
    raise exception 'Hace falta estar autenticado.' using errcode = '42501';
  end if;

  if not exists (select 1 from public.lead_advisors la
                  where la.lead_id = p_lead_id and la.advisor_id = v_me and la.revoked_at is null)
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Ese lead no es tuyo.' using errcode = '42501';
  end if;

  if p_password is null or length(p_password) < 8 then
    raise exception 'La clave del portal debe tener al menos 8 caracteres.' using errcode = '22023';
  end if;

  select access_code into v_existing from public.lead_portal_access where lead_id = p_lead_id;

  if v_existing is null then
    loop
      v_code := 'IPV-';
      for v_i in 1..5 loop
        v_code := v_code || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1);
      end loop;
      exit when not exists (select 1 from public.lead_portal_access where access_code = v_code);
    end loop;
  else
    v_code := v_existing;
  end if;

  insert into public.lead_portal_access
    ("lead_id","access_code","password_hash","granted_by","must_change_password","is_enabled")
  values (p_lead_id, v_code, extensions.crypt(p_password, extensions.gen_salt('bf')), v_me, true, true)
  on conflict ("lead_id") do update
    set password_hash        = excluded.password_hash,
        must_change_password = true,
        is_enabled           = true,
        failed_attempts      = 0,
        locked_until         = null,
        revoked_at           = null,
        revoked_by           = null,
        granted_by           = v_me,
        granted_at           = now();

  insert into public.audit_logs ("action","actor_id","target_table","target_id","new_data")
  values ('portal_access_granted', v_me, 'lead_portal_access', p_lead_id,
          jsonb_build_object('access_code', v_code, 'reset', v_existing is not null));

  return v_code;
end;
$$;


ALTER FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") IS 'Da o resetea el acceso al portal. Devuelve el código IPV-XXXXX para que el asesor lo dicte por WhatsApp junto con la clave. Llamarla dos veces sobre el mismo lead NO cambia el código (el cliente ya lo tiene anotado) — solo reemplaza la clave. Exige ser asesor vigente de ese lead, o admin/owner.';



CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


CREATE OR REPLACE FUNCTION "public"."has_permission"("p_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce("p_key" = any (public.my_permissions()), false);
$$;


ALTER FUNCTION "public"."has_permission"("p_key" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."has_permission"("p_key" "text") IS 'Fachada de permisos por clave (modulo.recurso.accion). Desde la Fase 2 del RBAC resuelve contra las tablas public.user_roles ⋈ public.role_permissions vía my_permissions(), NO contra el enum user_role. La firma no cambió: las 24 políticas RLS que la invocan siguen intactas.

Devuelve false —nunca NULL, nunca una excepción— para una clave inexistente, para un llamante sin sesión y para un llamante sin perfil. Se invoca desde predicados de RLS, donde un raise convertiría un SELECT de cero filas en un error.

NO comprueba is_blocked: nunca lo hizo. El bloqueo se aplica con assert_not_blocked() dentro de las funciones que mutan.

Qué NO cubre (igual que antes):
  · Lectura de logística por fila: public.can_access_vehicle_logistics(vehicle_id), que a su vez consulta la clave logistics.read.all para el atajo de alcance total.
  · Cambio de estado del vehículo: vehicle_states.allowed_roles / vehicle_state_transitions.allowed_roles dentro de public.change_vehicle_state().

Agregar una clave nueva es sembrarla en public.permissions (por migración, §4.6) y asignarla a algún rol en role_permissions. Una clave que no exista en el catálogo devuelve false para todos.

Rendimiento: STABLE no memoiza la llamada; en políticas RLS debe invocarse envuelta en subquery escalar —USING ((SELECT public.has_permission(''...'')))— para forzar un InitPlan de evaluación única por sentencia en vez de una llamada por fila.';



CREATE OR REPLACE FUNCTION "public"."is_chat_conversation_creator"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_conversations
    where id = p_conversation_id and created_by = auth.uid()
  );
$$;


ALTER FUNCTION "public"."is_chat_conversation_creator"("p_conversation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."is_chat_conversation_creator"("p_conversation_id" "uuid") IS 'Calco de is_event_creator, y NO es cosmetico: sin el, sembrar la PRIMERA
  fila de membresia es imposible. is_chat_member es falso en ese instante
  (todavia no hay filas), y el fallback escrito como EXISTS inline contra
  chat_conversations TAMPOCO funciona, porque la RLS SI se aplica a las
  subconsultas que viven dentro de la expresion de una policy: ese EXISTS
  pasaria por "chat_conversations: leer", que llama a is_chat_member, tambien
  falso. Deadlock. Es la misma razon por la que "event_recipients: insertar"
  llama a is_event_creator en vez de consultar events a mano.';



CREATE OR REPLACE FUNCTION "public"."is_chat_member"("p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_conversation_members
    where conversation_id = p_conversation_id and member_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."is_chat_member"("p_conversation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."is_chat_member"("p_conversation_id" "uuid") IS '¿El usuario actual es miembro de esta conversacion? Es el eje de toda la
  RLS del chat. DEFINER porque se lo llama desde la policy de SELECT de
  chat_conversation_members, o sea de la propia tabla que lee: escrito como un
  EXISTS inline ahi seria 42P17 (recursion infinita de policy), exactamente el
  mismo motivo por el que is_lead_owner existe y "lead_advisors: leer" no
  consulta lead_advisors a mano. Ver la cabecera de la seccion 5.';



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


CREATE OR REPLACE FUNCTION "public"."is_standalone_task"("p_task_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select not exists (
    select 1 from public.chat_messages m where m.task_id = p_task_id
  );
$$;


ALTER FUNCTION "public"."is_standalone_task"("p_task_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."is_standalone_task"("p_task_id" "uuid") IS '¿Esta tarea nacio FUERA del chat? True solo si NUNCA existio una ficha
  (chat_messages.task_id) apuntandola.
  OJO CON EL deleted_at QUE NO ESTA: a diferencia de can_access_task, este
  predicado NO filtra por deleted_at, y es deliberado. Si filtrara,
  delete_chat_message seria un paso de LAVADO -- borrar la ficha convertiria
  una tarea nacida en el chat en "suelta", y su creador podria pasarle a un
  tercero un titulo que cita un mensaje directo ajeno. El borrado de fichas es
  SUAVE (la fila sobrevive con deleted_at seteado), asi que los dos estados
  son distinguibles para siempre y esta funcion los distingue.
  SECURITY DEFINER por eso mismo, no por recursion: bajo RLS `authenticated`
  no ve las fichas borradas ("chat_messages: leer" exige deleted_at IS NULL),
  asi que sin DEFINER devolveria true justo en el caso que tiene que dar
  false.
  Lo usa reassign_task para habilitar la unica rama que puede conceder lectura
  a un tercero, y por eso su exactitud es carga estructural.';



CREATE OR REPLACE FUNCTION "public"."lead_origins_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.key is distinct from old.key then
    raise exception
      'No se puede cambiar la clave interna de un origen de lead una vez creado (%). Se puede renombrar la etiqueta visible (label), pero no la clave.',
      old.key using errcode = '23514';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."lead_origins_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_r  public.web_contact_requests%rowtype;
  v_me uuid := auth.uid();
begin
  select * into v_r from public.web_contact_requests where ref_code = upper(btrim(p_ref_code));
  if not found then
    raise exception 'No existe una solicitud con el código %.', p_ref_code using errcode = 'P0002';
  end if;

  if v_r.advisor_id is distinct from v_me
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Esa solicitud es de otro asesor.' using errcode = '42501';
  end if;

  update public.web_contact_requests set lead_id = p_lead_id where id = v_r.id;

  -- Si el lead ya tiene seguimientos, el contacto ya ocurrió: se cierra sola.
  if exists (select 1 from public.follow_ups f where f.lead_id = p_lead_id and f.deleted_at is null) then
    update public.web_contact_requests
       set status = 'contacted', contacted_at = coalesce(contacted_at, now()),
           contacted_by = coalesce(contacted_by, v_me), contact_signal = coalesce(contact_signal, 'lead_creado')
     where id = v_r.id and status = 'assigned';
  end if;

  return v_r.id;
end;
$$;


ALTER FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") IS 'Une la solicitud web al lead que el asesor creó o encontró en el CRM. Es lo que le da sentido a la métrica (cuántos contactos web terminaron en lead) y lo que arma la señal (b): a partir de acá, el primer seguimiento sobre ese lead confirma solo.';



CREATE OR REPLACE FUNCTION "public"."lock_lead_created_by"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'leads.created_by es inmutable';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."lock_lead_created_by"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."lock_lead_created_by"() IS 'Bloquea reescribir leads.created_by por UPDATE. Ahora que created_by es una
  de las dos patas de can_write_lead(), dejarlo mutable por "leads: editar"
  (que no tenía WITH CHECK propio) habría permitido a cualquier co-asesor
  cambiarse a sí mismo el creador y abrir el candado desde adentro.';



CREATE OR REPLACE FUNCTION "public"."log_lead_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
    values (
      'lead_created', new.created_by, 'leads', new.id, to_jsonb(new)
    );
  elsif tg_op = 'UPDATE' then
    insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
    values (
      'lead_updated', auth.uid(), 'leads', new.id, to_jsonb(old), to_jsonb(new)
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."log_lead_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_payment_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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


CREATE OR REPLACE FUNCTION "public"."log_quote_revision"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_ignored text[] := ARRAY[
    'updated_at', 'view_count', 'last_viewed_at',
    'favorites_count', 'reports_count'
  ];
  v_old  jsonb := to_jsonb(OLD);
  v_new  jsonb := to_jsonb(NEW);
  v_diff jsonb := '{}'::jsonb;
  k text;
BEGIN
  FOR k IN SELECT jsonb_object_keys(v_new) LOOP
    IF NOT (k = ANY (v_ignored))
       AND (v_old -> k) IS DISTINCT FROM (v_new -> k) THEN
      v_diff := v_diff || jsonb_build_object(
        k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k)
      );
    END IF;
  END LOOP;

  IF v_diff <> '{}'::jsonb THEN
    INSERT INTO public.quote_revisions (quote_id, changed_by, changes)
    VALUES (NEW.id, auth.uid(), v_diff);
  END IF;

  RETURN NULL;  -- AFTER trigger: el valor de retorno se ignora.
END;
$$;


ALTER FUNCTION "public"."log_quote_revision"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."log_quote_revision"() IS 'Escribe una fila en quote_revisions con el diff de cada UPDATE a quotes. Excluye contadores para que dar favorito o reportar no genere revisiones.';



CREATE OR REPLACE FUNCTION "public"."log_tag_assignment_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  update public.notifications
    set is_read = true, read_at = now()
    where recipient_id = auth.uid() and not is_read;
end;
$$;


ALTER FUNCTION "public"."mark_all_notifications_read"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  update public.notifications
    set is_read = true, read_at = now()
    where id = p_notification_id
      and recipient_id = auth.uid();
end;
$$;


ALTER FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_visited"("p_kind" "text", "p_entity_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_ttl_hours integer;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT visited_ttl_hours INTO v_ttl_hours FROM public.app_settings WHERE id = 1;

  INSERT INTO public.visited_items (user_id, kind, entity_id, visited_at)
  VALUES (auth.uid(), p_kind, p_entity_id, now())
  ON CONFLICT (user_id, kind, entity_id) DO UPDATE SET visited_at = excluded.visited_at;

  -- Borrado explicito de lo vencido (no solo el filtro de lectura),
  -- amortizado sobre cada escritura del propio usuario -- sin pg_cron.
  DELETE FROM public.visited_items
    WHERE user_id = auth.uid()
      AND visited_at < now() - make_interval(hours => COALESCE(v_ttl_hours, 36));
END;
$$;


ALTER FUNCTION "public"."mark_visited"("p_kind" "text", "p_entity_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."mark_visited"("p_kind" "text", "p_entity_id" "uuid") IS 'Marca (kind, entity_id) como visitado por el usuario autenticado y poda
  sus propias filas vencidas. SECURITY INVOKER: auth.uid() y la RLS de
  visited_items ya alcanzan, no hace falta bypass. Identidad resuelta
  integramente en SQL via auth.uid() -- nunca confia en un id que mande el
  cliente, asi que un admin simulando otro rol con el switcher de
  perspectiva (una cookie que nunca llega al JWT) sigue marcando sus
  propios vistos sin logica especial.';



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


CREATE OR REPLACE FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text" DEFAULT NULL::"text") RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_mine text[];
  v_role text := nullif(btrim(coalesce("p_perspective_role", '')), '');
  v_out  text[];
begin
  -- Una sola llamada. Todo lo que sigue opera sobre el array ya materializado.
  v_mine := public.my_permissions();

  -- Sin perspectiva ("sin simular") los permisos efectivos son los míos.
  if v_role is null then
    return v_mine;
  end if;

  -- La intersección, siempre. Un rol inexistente no aporta ninguna fila, así
  -- que el resultado es el array vacío: el peor caso es auto-restringirse.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_out
    from (
      select unnest(v_mine) as k
      intersect
      select rp."permission_key"
        from public."role_permissions" rp
        join public."roles" r on r."id" = rp."role_id"
       where r."key" = v_role
    ) s;

  return v_out;
end;
$$;


ALTER FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") IS 'Permisos efectivos del usuario actual, ya intersectados con la perspectiva simulada: permisos(yo) ∩ permisos(perspectiva). Es la ÚNICA puerta por la que el frontend resuelve "¿puedo hacer X?" desde la Fase 3 del RBAC; reemplaza las 7 llamadas a has_permission() y el mapa ROLE_GATE que las duplicaba en TypeScript.

p_perspective_role = NULL (o cadena vacía) → "sin simular": devuelve my_permissions() tal cual.

LA PERSPECTIVA SOLO PUEDE RESTRINGIR, NUNCA AMPLIAR (§6.3), y se cumple por construcción, no por validación: la intersección se calcula siempre. Una cookie manipulada con un rol que el llamante no domina devuelve como mucho sus propios permisos; con un rol inexistente o basura devuelve el array vacío. Por eso es seguro que el parámetro lo controle el cliente. La perspectiva llega por parámetro porque vive en una cookie HTTP: no está en el JWT ni en ningún GUC (§6.4).

Devuelve array vacío —nunca NULL, nunca una excepción— para un llamante sin sesión o sin perfil.

Rendimiento: invoca my_permissions() exactamente UNA vez (variable local en plpgsql). Es la corrección práctica de §5.2, que asume un inlining que SECURITY DEFINER impide: una carga de página que antes hacía 7 RPC de has_permission() hace ahora 1.

NO es un límite de seguridad: la perspectiva es simulación de UI. RLS evalúa siempre el rol real (§6.4).';



CREATE OR REPLACE FUNCTION "public"."my_permissions"() RETURNS "text"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(array_agg(distinct rp."permission_key"), array[]::text[])
    from public."user_roles" ur
    join public."role_permissions" rp on rp."role_id" = ur."role_id"
   where ur."user_id" = auth.uid();
$$;


ALTER FUNCTION "public"."my_permissions"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."my_permissions"() IS 'Todas las claves de permiso del usuario actual: la UNIÓN de los permisos de todos sus roles asignados (§4.4). is_primary no participa. Devuelve array vacío —nunca NULL— si no hay sesión, si el usuario no tiene perfil o si sus roles no tienen permisos.

NO lanza excepción nunca: se invoca desde predicados de RLS, donde un raise convertiría un SELECT de cero filas en un error. Por eso no usa assert_authenticated() ni assert_not_blocked().

Rendimiento: envolver en subquery escalar —(SELECT public.my_permissions())— para forzar un InitPlan de evaluación única por sentencia.';



CREATE OR REPLACE FUNCTION "public"."my_role_context"() RETURNS TABLE("role_key" "text", "role_name" "text", "role_color" "text", "sort_order" integer, "is_system" boolean, "is_assigned" boolean, "is_primary" boolean, "is_selectable" boolean)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_perms text[];
begin
  -- Una sola llamada, igual que arriba y por el mismo motivo.
  v_perms := public.my_permissions();

  return query
    select
      r."key",
      r."name",
      r."color",
      r."sort_order",
      r."is_system",
      (ur."user_id" is not null),
      coalesce(ur."is_primary", false),
      -- Dominancia (§4.5): no existe en R ninguna clave que yo no tenga.
      not exists (
        select 1
          from public."role_permissions" rp
         where rp."role_id" = r."id"
           and rp."permission_key" <> all (v_perms)
      )
      from public."roles" r
      left join public."user_roles" ur
             on ur."role_id" = r."id"
            and ur."user_id" = auth.uid()
     order by r."sort_order", r."key";
end;
$$;


ALTER FUNCTION "public"."my_role_context"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."my_role_context"() IS 'Una fila por rol del catálogo, con tres banderas calculadas para el usuario actual: is_assigned (lo tengo), is_primary (es mi rol base, el que espeja profiles.role) e is_selectable (lo domino ⇒ puedo adoptarlo como perspectiva).

is_selectable es la regla de dominancia de §4.5: permisos(R) ⊆ permisos(yo). Con el seed vigente reproduce exactamente el retículo hardcodeado ALLOWED que reemplaza (advisor⊆admin⊆owner), incluido el requisito de que un owner pueda simular advisor sin tener ese rol asignado.

Alimenta dos cosas del layout con una sola llamada: la insignia de rol (el rol aditivo asignado de mayor sort_order, con caída al rol base) y el selector de perspectiva.

Orden: sort_order ascendente, el mismo bajo→alto que tenía ALLOWED. Devuelve cero filas solo si el catálogo de roles está vacío; para un llamante sin sesión devuelve el catálogo entero con is_assigned/is_primary en false e is_selectable solo en los roles sin permisos.

Rendimiento: invoca my_permissions() exactamente UNA vez (variable local en plpgsql), no una por rol.';



CREATE OR REPLACE FUNCTION "public"."next_invoice_number"("p_series" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_number integer;
BEGIN
  INSERT INTO public.invoice_counters (series, last_number)
  VALUES (p_series, 1)
  ON CONFLICT (series) DO UPDATE
    SET last_number = public.invoice_counters.last_number + 1,
        updated_at  = now()
  RETURNING last_number INTO v_number;

  RETURN v_number;
END;
$$;


ALTER FUNCTION "public"."next_invoice_number"("p_series" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."next_invoice_number"("p_series" "text") IS 'Reserva y devuelve el siguiente número correlativo de una serie de facturación. Atómico vía ON CONFLICT DO UPDATE.';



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
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") IS 'Fan-out INTERNO de notificaciones: avisa a admin/owner y al creador que la subasta de un vehiculo termino. Lo invoca process_ended_auctions() (cron). Sin EXECUTE para authenticated desde 20260806290000: con el, cualquiera con sesion fabricaba notificaciones sobre un vehiculo arbitrario. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."notify_auctions_ending_soon"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_auctions_ending_soon"() IS 'Trabajo de pg_cron (auctions-ending-soon, cada 10 min, username=postgres). Fan-out sobre toda la base. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."notify_customs_tax_due"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_customs_tax_due"() IS 'Trabajo de pg_cron (logistics-customs-tax-due, diario, username=postgres). Fan-out sobre toda la base. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_existing  public.leads;
  v_creator   public.profiles;
  v_caller_p  public.profiles;
  v_is_mine   boolean;
begin
  select * into v_existing from public.leads   where id = p_existing_lead_id;
  select * into v_creator  from public.profiles where id = v_existing.created_by;
  select * into v_caller_p from public.profiles where id = p_caller;

  -- Mismo predicado que can_access_lead(), pero anclado en p_caller en vez de
  -- auth.uid(). Se suma created_by como defensa en profundidad (el trigger
  -- trg_create_lead_owner_advisor ya le crea la fila al creador).
  v_is_mine :=
    v_existing.created_by = p_caller
    or coalesce(v_caller_p.role, 'advisor'::public.user_role) in ('admin', 'owner')
    or exists (
      select 1 from public.lead_advisors
      where lead_id = p_existing_lead_id and advisor_id = p_caller and revoked_at is null
    );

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

  -- ── Respuesta al llamante, acotada por alcance ────────────────────────────
  if not v_is_mine then
    return jsonb_build_object(
      'success', false,
      'error',   'duplicate_lead',
      'message',
        'Este teléfono ya está registrado por otro asesor'
        || case when v_creator.full_name is not null
                then ' (' || v_creator.full_name || ')' else '' end
        || '. Pedile acceso a ese lead.',
      'creator', jsonb_build_object('full_name', v_creator.full_name)
    );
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


COMMENT ON FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") IS 'Ayudante INTERNO de create_lead() y update_lead_phone(): arma el payload de lead duplicado y notifica al creador original. Recibe el llamante por parametro (p_caller), no por auth.uid(), asi que invocarla directo permite firmar la notificacion con la identidad de un tercero. Sin EXECUTE para authenticated desde 20260806240000; sus dos llamantes son SECURITY DEFINER de postgres y no lo necesitan. NO concederle EXECUTE a un rol de aplicacion.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Cae del lado bueno: opera sobre UNA fila nombrada por id (p_existing_lead_id) y devuelve un solo objeto. Desde 20260828030000 ese objeto esta acotado por alcance (mismo predicado que can_access_lead, anclado en p_caller): si el llamante no tiene acceso al lead en conflicto, la respuesta dice solo que el telefono esta tomado y por quien — sin el nombre del lead y sin el phone/email del asesor. La notificacion al creador original no cambia: va al dueño, que ya ve todo eso.';



CREATE OR REPLACE FUNCTION "public"."notify_expense_over_budget"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_expense_over_budget"() IS 'Trigger AFTER INSERT/UPDATE en vehicle_expenses: avisa a admin/owner cuando el costo real acumulado de un vehículo supera su referencia — el precio de venta si hay venta registrada, si no lo cotizado. Anti-spam de 24 h por (destinatario, tipo, vehículo). Calcula el margen inline en vez de llamar a get_vehicle_margin(), que es permission-gated y abortaría el INSERT del gasto; ver la cabecera de 20260802130002.';



CREATE OR REPLACE FUNCTION "public"."notify_push_webhook"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_secret text;
  v_url text := 'https://cli-el-importador-de-vehiculos.vercel.app/api/push/webhook';
  v_request_id bigint;
BEGIN
  SELECT "decrypted_secret" INTO v_secret
  FROM "vault"."decrypted_secrets"
  WHERE "name" = 'notifications_push_webhook_secret';

  SELECT "http_post" INTO v_request_id
  FROM "net"."http_post"(
    v_url,
    jsonb_build_object(
      'old_record', OLD,
      'record', NEW,
      'type', TG_OP,
      'table', TG_TABLE_NAME,
      'schema', TG_TABLE_SCHEMA
    ),
    '{}'::jsonb,
    jsonb_build_object('Content-type', 'application/json', 'x-push-secret', v_secret),
    5000
  );

  INSERT INTO "supabase_functions"."hooks" ("hook_table_id", "hook_name", "request_id")
  VALUES (TG_RELID, TG_NAME, v_request_id);

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_push_webhook"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_shipment_eta_due"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_shipment_eta_due"() IS 'Trabajo de pg_cron (logistics-shipment-eta, diario, username=postgres). Fan-out sobre toda la base. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."notify_stalled_logistics_vehicles"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_stalled_logistics_vehicles"() IS 'Trabajo de pg_cron (logistics-stalled-vehicles, diario, username=postgres). Fan-out sobre toda la base. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") IS 'Fan-out INTERNO de notificaciones del cambio de estado de un vehiculo. Lo invoca change_vehicle_state(), SECURITY DEFINER de postgres, DESPUES de validar la transicion. Sin EXECUTE para authenticated desde 20260806290000: con el, se anunciaba un cambio de estado que nunca ocurrio. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."office_vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'office_vehicles',
      concat_ws('-', new.brand, new.model, new.year::text)
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."office_vehicles_set_public_slug"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.pipelines
    where id = p_pipeline_id and owner_id = auth.uid()
  );
$$;


ALTER FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."process_ended_auctions"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."process_ended_auctions"() IS 'Trabajo de pg_cron (auctions-process-ended, cada 5 min, username=postgres): cierra las subastas vencidas y dispara notify_auction_ended(). Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_formula_versions;
  v_current_published_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  select * into v_draft
  from public.quote_formula_versions
  where id = p_draft_id and status = 'draft'
  for update;

  if not found then
    raise exception 'Borrador no encontrado: %', p_draft_id;
  end if;

  select id into v_current_published_id
  from public.quote_formula_versions
  where import_source = v_draft.import_source and status = 'published'
  for update;

  if v_current_published_id is distinct from p_expected_published_id then
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de descartar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  delete from public.quote_formula_versions where id = v_draft.id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_draft.id,
    jsonb_build_object('op', 'discard_draft', 'import_source', v_draft.import_source)
  );
end;
$$;


ALTER FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") IS 'Borra el borrador único de un origen (nunca se publicó, ninguna cotización lo referencia — el único borrado que docs/formulas-versionadas.md §6 admite). Optimista, mismo candado que quote_formula_publish. admin/owner.';


SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."quote_formula_versions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "import_source" "text" NOT NULL,
    "version" integer,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "params" "jsonb" NOT NULL,
    "flags" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "label" "text",
    "note" "text",
    "source_version_id" "uuid",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "published_by" "uuid",
    "published_at" timestamp with time zone,
    "superseded_at" timestamp with time zone,
    CONSTRAINT "qfv_import_source_chk" CHECK (("import_source" = ANY (ARRAY['usa'::"text", 'china'::"text", 'office'::"text"]))),
    CONSTRAINT "qfv_note_required_chk" CHECK ((("status" = 'draft'::"text") OR (("note" IS NOT NULL) AND ("length"("btrim"("note")) > 0)))),
    CONSTRAINT "qfv_published_shape_chk" CHECK (((("status" = 'draft'::"text") AND ("version" IS NULL) AND ("published_at" IS NULL)) OR (("status" <> 'draft'::"text") AND ("version" IS NOT NULL) AND ("published_at" IS NOT NULL)))),
    CONSTRAINT "qfv_status_chk" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text", 'archived'::"text"])))
);


ALTER TABLE "public"."quote_formula_versions" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_formula_versions" IS 'Versiones de la fórmula de cotización, una serie por import_source (usa | china | office). Append-only: "volver atrás" publica una copia, nunca reactiva una fila vieja. Ver docs/formulas-versionadas.md.';



COMMENT ON COLUMN "public"."quote_formula_versions"."version" IS 'Número por origen, asignado AL PUBLICAR (nunca al crear el borrador). Nunca se reusa: qfv_source_version_uq.';



COMMENT ON COLUMN "public"."quote_formula_versions"."params" IS 'Parámetros de la fórmula para este origen, validados contra un allowlist por origen (validate_quote_formula_params). Oficina no tiene ninguno: siempre {}.';



COMMENT ON COLUMN "public"."quote_formula_versions"."flags" IS 'Reservado para la primera bandera de comportamiento real (no de parámetro). Vacío en v1 — ver docs/formulas-versionadas.md §2.';



COMMENT ON COLUMN "public"."quote_formula_versions"."source_version_id" IS 'De qué versión salió ésta: el borrador la copia de la publicada vigente al abrirse, y un revert la copia de la versión a la que vuelve.';



COMMENT ON COLUMN "public"."quote_formula_versions"."created_by" IS 'uuid de auth.users, SIN foreign key a profiles a propósito (ver cabecera de esta migración): así la fila sobrevive al TRUNCATE ... profiles CASCADE de supabase/seed/01_base.sql.';



COMMENT ON COLUMN "public"."quote_formula_versions"."published_by" IS 'Igual que created_by: sin FK a profiles a propósito.';



CREATE OR REPLACE FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "public"."quote_formula_versions"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role user_role := public.get_my_role();
  v_draft public.quote_formula_versions;
  v_current_published_id uuid;
  v_next_version integer;
  v_note text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then
    raise exception 'Sin permisos';
  end if;

  select * into v_draft
  from public.quote_formula_versions
  where id = p_draft_id and status = 'draft'
  for update;

  if not found then
    raise exception 'Borrador no encontrado: %', p_draft_id;
  end if;

  select id into v_current_published_id
  from public.quote_formula_versions
  where import_source = v_draft.import_source and status = 'published'
  for update;

  if v_current_published_id is distinct from p_expected_published_id then
    raise exception 'La versión publicada de % cambió desde que se abrió el borrador (esperada %, vigente %). Recargá antes de publicar.',
      v_draft.import_source, p_expected_published_id, v_current_published_id;
  end if;

  v_note := coalesce(p_note, v_draft.note);
  if v_note is null or length(btrim(v_note)) = 0 then
    raise exception 'Hace falta una nota para publicar';
  end if;

  select coalesce(max(version), 0) + 1 into v_next_version
  from public.quote_formula_versions
  where import_source = v_draft.import_source;

  if v_current_published_id is not null then
    update public.quote_formula_versions
    set status = 'archived', superseded_at = now()
    where id = v_current_published_id;
  end if;

  update public.quote_formula_versions
  set status = 'published',
      version = v_next_version,
      note = v_note,
      published_by = auth.uid(),
      published_at = now()
  where id = v_draft.id
  returning * into v_draft;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    'quote_constants_updated', auth.uid(), 'quote_formula_versions', v_draft.id,
    jsonb_build_object('op', 'publish', 'import_source', v_draft.import_source, 'version', v_draft.version, 'note', v_note)
  );

  return v_draft;
end;
$$;


ALTER FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") IS 'Publica un borrador: archiva la publicada vigente y la reemplaza. Optimista — p_expected_published_id es la versión que el cliente cree vigente; si cambió, falla. admin/owner.';



CREATE OR REPLACE FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text", "p_flags" "jsonb" DEFAULT '{}'::"jsonb", "p_source_version_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  if p_source not in ('usa','china','office') then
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


ALTER FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text", "p_note" "text", "p_flags" "jsonb", "p_source_version_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text", "p_note" "text", "p_flags" "jsonb", "p_source_version_id" "uuid") IS 'Crea o sobreescribe el borrador (a lo sumo uno por origen) de quote_formula_versions. admin/owner, igual que update_quote_constants. p_source_version_id opcional: si se pasa (cargar una versión vieja en el borrador), fija de qué versión salió; si no, se usa la publicada vigente.';



CREATE OR REPLACE FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_lack text[];
begin
  v_lack := public.rbac_permissions_i_lack("p_keys");

  if array_length(v_lack, 1) is not null then
    raise exception
      'No podés %: implica permisos que vos no tenés (%). Regla de dominancia (§4.5): solo se pueden otorgar, quitar o modificar roles cuyo conjunto de permisos esté contenido en el propio.',
      "p_action", array_to_string(v_lack, ', ')
      using errcode = '42501',
            hint = 'No es una limitación de la interfaz: la misma regla se aplica en la base, en las seis RPC de escritura del RBAC.';
  end if;
end;
$$;


ALTER FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") IS 'La regla de dominancia de §4.5, con el mensaje que nombra las claves faltantes. p_action se interpola en "No podés <p_action>: …". Lanza 42501 (→ HTTP 403). Helper interno: sin EXECUTE para authenticated ni anon.';



CREATE OR REPLACE FUNCTION "public"."rbac_assert_permission"("p_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not ("p_key" = any (public.my_permissions())) then
    raise exception
      'Sin permisos: esta operación requiere la clave "%".', "p_key"
      using errcode = '42501',
            hint = 'Los permisos son la unión de los de todos tus roles (§4.4). Pedile a alguien que administre roles que te asigne uno que la contenga.';
  end if;
end;
$$;


ALTER FUNCTION "public"."rbac_assert_permission"("p_key" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") IS 'Gate de permiso para las RPC del RBAC: lanza 42501 (→ HTTP 403) si el llamante no posee p_key. Se compara contra my_permissions() —permisos reales—, nunca contra la perspectiva. Helper interno: sin EXECUTE para authenticated ni anon.';



CREATE OR REPLACE FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if public.rbac_permission_admin_count() > 0 then
    return;
  end if;

  if "p_self" then
    -- §9.2.1, palabra por palabra.
    raise exception
      'Sos la única persona que puede administrar permisos. Asigná ese permiso a alguien más antes de quitártelo.'
      using errcode = '23514',
            hint = 'Administrar permisos requiere tener rbac.role.write Y rbac.user_role.write, y no estar bloqueado.';
  end if;

  raise exception
    'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos.'
    using errcode = '23514',
          hint = 'Hace falta al menos un usuario no bloqueado que tenga rbac.role.write Y rbac.user_role.write. Asignáselos a alguien antes de quitarlos de acá.';
end;
$$;


ALTER FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) IS 'Regla §9.2.1: mensaje útil antes del error de constraint. Lanza si, con los cambios ya aplicados en la transacción, no queda ninguna persona capaz de administrar permisos. p_self elige la redacción (te lo estás quitando a vos / se lo estás quitando al último que lo tenía).

NO es la garantía: la garantía es el CONSTRAINT TRIGGER DEFERRABLE de §9.1, que valida el resultado al COMMIT y cubre también las vías que no pasan por estas RPC. Helper interno: sin EXECUTE para authenticated ni anon.';



CREATE OR REPLACE FUNCTION "public"."rbac_assert_role_coherence"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_user_id      uuid;
  v_profile_role text;
  v_primary_key  text;
  v_primaries    bigint;
begin
  -- Con IF, no con un CASE: en un trigger de DELETE la variable NEW está sin
  -- asignar y basta con nombrarla en una expresión para que plpgsql aborte con
  -- "record new is not assigned yet".
  if tg_op = 'DELETE' then
    if tg_table_name = 'profiles' then v_user_id := old.id; else v_user_id := old.user_id; end if;
  else
    if tg_table_name = 'profiles' then v_user_id := new.id; else v_user_id := new.user_id; end if;
  end if;

  select p.role::text into v_profile_role
    from public.profiles p where p.id = v_user_id;

  -- El perfil ya no existe (borrado + cascada sobre user_roles): nada que
  -- verificar.
  if not found then
    return null;
  end if;

  select count(*), min(r."key") into v_primaries, v_primary_key
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
   where ur.user_id = v_user_id and ur.is_primary;

  if v_primaries <> 1 then
    raise exception
      'El usuario % quedaría con % roles primarios: profiles.role y user_roles tienen que describir el mismo rol base.',
      v_user_id, v_primaries using errcode = '23514';
  end if;

  if v_primary_key is distinct from v_profile_role then
    raise exception
      'Divergencia entre profiles.role (%) y el rol primario de user_roles (%) para el usuario %.',
      v_profile_role, v_primary_key, v_user_id using errcode = '23514';
  end if;

  return null;
end;
$$;


ALTER FUNCTION "public"."rbac_assert_role_coherence"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_assert_role_coherence"() IS 'Invariante de la doble escritura, verificado al COMMIT: todo perfil existente tiene exactamente un rol primario en user_roles y su key coincide con profiles.role. Valida el RESULTADO, no la operación, así que cubre también los caminos que los triggers de sincronización no ven. NO es el invariante anti-bloqueo de §9.1, que llega con la UI.';



CREATE OR REPLACE FUNCTION "public"."rbac_capture_permission_admin_state"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  -- Una sola vez por transacción: la primera sentencia que toca alguna de las
  -- cuatro tablas ve el estado previo a TODAS las escrituras de esa transacción.
  if current_setting('rbac.admin_before', true) is null then
    perform set_config(
      'rbac.admin_before',
      case when public.rbac_permission_admin_count() > 0 then '1' else '0' end,
      true);
  end if;
  return null;
end;
$$;


ALTER FUNCTION "public"."rbac_capture_permission_admin_state"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_capture_permission_admin_state"() IS 'Anota una sola vez por transacción, en el GUC transaccional rbac.admin_before, si había alguien capaz de administrar permisos ANTES de la primera escritura sobre las tablas del RBAC. Lo consume rbac_guard_permission_admin_exists() para exigir el invariante de §9.1 solo cuando la transacción sería la que lo rompe.

Sin esto, el invariante escrito como absoluto es insatisfacible en el arranque (las migraciones corren antes del seed, con profiles vacía) y bloquearía la reparación de un sistema ya roto — lo contrario de lo que §9.4 necesita.';



CREATE OR REPLACE FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text" DEFAULT NULL::"text", "p_color" "text" DEFAULT NULL::"text", "p_sort_order" integer DEFAULT 0, "p_permission_keys" "text"[] DEFAULT '{}'::"text"[]) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key     text := lower(btrim(coalesce("p_key", '')));
  v_name    text := btrim(coalesce("p_name", ''));
  v_keys    text[];
  v_unknown text[];
  v_role_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_keys
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  if v_key = '' then
    raise exception 'La clave del rol es obligatoria.';
  end if;
  if v_name = '' then
    raise exception 'El nombre visible del rol es obligatorio.';
  end if;
  if exists (select 1 from public.roles r where r."key" = v_key) then
    raise exception 'Ya existe un rol con la clave "%".', v_key
      using hint = 'La clave es estable y única; el nombre visible sí puede repetirse.';
  end if;

  -- Claves que no están en el catálogo. La FK las rechazaría igual, pero con
  -- un mensaje que no dice cuál. §4.6: el catálogo es fijo por código.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_keys) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo se siembra por migración y la UI lo muestra en modo lectura (§4.6): un permiso es un punto de enforcement escrito en una política, no una fila que se pueda inventar.';
  end if;

  perform public.rbac_assert_dominates_keys(
    v_keys, format('crear el rol "%s"', v_name));

  insert into public.roles
    ("key", "name", "description", "color", "is_system", "sort_order", "created_by", "updated_by")
  values
    (v_key, v_name, nullif(btrim(coalesce("p_description", '')), ''), "p_color",
     false, coalesce("p_sort_order", 0), auth.uid(), auth.uid())
  returning "id" into v_role_id;

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select v_role_id, k, auth.uid() from unnest(v_keys) k;

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "new_data")
  values ('role_created', auth.uid(), 'roles', v_role_id,
          jsonb_build_object(
            'key', v_key, 'name', v_name,
            'description', nullif(btrim(coalesce("p_description", '')), ''),
            'color', "p_color", 'sort_order', coalesce("p_sort_order", 0),
            'is_system', false, 'permissions', to_jsonb(v_keys)));

  return v_role_id;
end;
$$;


ALTER FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) IS 'Crea un rol ADITIVO (is_system = false siempre) con su conjunto inicial de permisos, y devuelve su id. Gate: rbac.role.write. Dominancia (§4.5): las claves pedidas tienen que estar contenidas en las propias.

is_system no es parámetro a propósito: un rol de sistema es aquel cuya key está escrita literalmente en el código (§4.3) y eso lo decide una migración. Como rbac_roles_guard() lo hace inmutable, un rol creado con is_system = true por error sería irreversible.

Por el guardarraíl is_primary ⟺ is_system, el rol resultante solo puede asignarse como SECUNDARIO: es el mecanismo aditivo de P1/P3. El nombre visible ES el alias (§4.3): un rol llamado "Asesor de logística" con las claves de logística es, él mismo, el alias.

Audita role_created con el conjunto completo de claves, para que §9.4 ③ pueda reconstruir.';



CREATE OR REPLACE FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old   record;
  v_keys  text[];
  v_users bigint;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_old from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  if v_old."is_system" then
    raise exception
      'El rol de sistema "%" no se puede borrar (§4.3): 11 funciones de fan-out de notificaciones nombran su key literalmente y dejarían de notificar en silencio.',
      v_old."key"
      using hint = 'Sí se le pueden quitar permisos y cambiar el nombre visible.';
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('borrar el rol "%s"', v_old."name"));

  select count(*) into v_users from public.user_roles ur where ur."role_id" = "p_role_id";
  if v_users > 0 then
    raise exception
      'El rol "%" está asignado a % persona(s): quitáselo a todas antes de borrarlo.',
      v_old."name", v_users
      using hint = 'user_roles.role_id es ON DELETE RESTRICT a propósito: borrar un rol asignado dejaría gente sin las capacidades que hoy usa, sin aviso.';
  end if;

  -- old_data lleva el rol ENTERO más su lista de permisos: es lo que hace
  -- reconstruible la operación desde audit_logs (§9.4 ③).
  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data")
  values ('role_deleted', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_old."key", 'name', v_old."name",
                             'description', v_old."description", 'color', v_old."color",
                             'sort_order', v_old."sort_order", 'is_system', v_old."is_system",
                             'permissions', to_jsonb(v_keys)));

  delete from public.roles r where r."id" = "p_role_id";
end;
$$;


ALTER FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") IS 'Borra un rol aditivo. Gate: rbac.role.write. Dominancia (§4.5) + no is_system + sin usuarios asignados.

Los roles de sistema no se borran (§4.3): 11 funciones de fan-out nombran sus literales y borrarlos deja de notificar EN SILENCIO. rbac_roles_guard() lo impide igual; acá se anticipa con el motivo.

Un rol asignado no se borra (user_roles.role_id es ON DELETE RESTRICT): se cuenta antes para decir a cuántas personas, en vez de dejar salir un 23503 sin contexto. Sus role_permissions sí se van por cascada.

Audita role_deleted con el rol completo y su lista de permisos: es lo que hace reconstruible el estado anterior (§9.4 ③).';



CREATE OR REPLACE FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role     record;
  v_target   record;
  v_keys     text[];
  v_cur_keys text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  select p."id", p."role", p."full_name" into v_target
    from public.profiles p where p."id" = "p_user_id";
  if not found then
    raise exception 'Usuario no encontrado';
  end if;

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('asignar el rol "%s"', v_role."name"));

  if v_role."is_system" then
    -- Cambio de rol base.
    if "p_user_id" = auth.uid() then
      raise exception 'No puedes cambiar tu propio rol'
        using hint = 'Es la misma regla que set_user_role() (§11 P7). Los roles aditivos sí podés asignártelos: la dominancia los vuelve un no-op de permisos.';
    end if;

    if v_target."role"::text = v_role."key" then
      return;  -- idempotente
    end if;

    -- 🔴 20260806270000 — DOMINANCIA SOBRE EL ESTADO ANTERIOR.
    --
    -- Escribir `profiles.role` hace que rbac_sync_user_primary_role() BORRE el
    -- rol de sistema que la persona tiene puesto. Eso le QUITA claves, y quitar
    -- claves que el llamante no posee es exactamente lo que §4.5 prohíbe: sin
    -- esta comprobación, "darle Asesor a un dueño" pasa la dominancia (el rol
    -- `advisor` tiene 0 claves) y lo degrada. Es la generalización de la regla
    -- hardcodeada de set_user_role() ("un admin no puede asignar NI QUITAR el
    -- rol owner"), que 20260806280000 retira.
    --
    -- No hace falta mirar los roles ADITIVOS del destinatario: el sincronizador
    -- solo borra roles de sistema (`is_system`), así que sobreviven intactos.
    select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
      into v_cur_keys
      from public.roles r0
      join public.role_permissions rp on rp."role_id" = r0."id"
     where r0."is_system" and r0."key" = v_target."role"::text;

    perform public.rbac_assert_dominates_keys(
      v_cur_keys,
      format('cambiarle el rol base a %s, que hoy es "%s"',
             coalesce(v_target."full_name", 'esa persona'), v_target."role"::text));

    -- Una sola escritura. El sincronizador de la Fase 1 borra el rol de sistema
    -- anterior e inserta el nuevo: sin residuo, sin retención de permisos.
    update public.profiles p
       set "role" = v_role."key"::public.user_role
     where p."id" = "p_user_id";

    insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
    values ('user_role_granted', auth.uid(), 'profiles', "p_user_id",
            jsonb_build_object('role', v_target."role", 'is_primary', true),
            jsonb_build_object('role', v_role."key", 'is_primary', true,
                               'permissions', to_jsonb(v_keys)));
    return;
  end if;

  -- Rol aditivo.
  insert into public.user_roles ("user_id", "role_id", "is_primary", "granted_by")
  values ("p_user_id", "p_role_id", false, auth.uid())
  on conflict ("user_id", "role_id") do nothing;

  if not found then
    return;  -- idempotente: ya lo tenía.
  end if;

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "new_data")
  values ('user_role_granted', auth.uid(), 'profiles', "p_user_id",
          jsonb_build_object('role', v_role."key", 'is_primary', false,
                             'permissions', to_jsonb(v_keys)));
end;
$$;


ALTER FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") IS 'Le asigna un rol a una persona. Gate: rbac.user_role.write. Idempotente.

DOMINANCIA EN LAS DOS DIRECCIONES (§4.5). No se otorga un rol con permisos que no se poseen, Y —desde 20260806270000— tampoco se le cambia el rol base a alguien cuyo rol ACTUAL no se domina: escribir profiles.role hace que el sincronizador borre el rol de sistema anterior, o sea que la operacion RESTA claves, y restar claves ajenas es lo mismo que vaciar un rol que no se domina. Sin esa mitad, "darle Asesor a un dueño" pasaba (el rol advisor tiene 0 claves) y lo degradaba. Con el seed vigente las dos mitades juntas reproducen el candado hardcodeado de set_user_role(): un admin no puede ni asignar ni quitar el rol owner.

Rol de SISTEMA ⇒ es un cambio de ROL BASE, y se hace escribiendo profiles.role: el sincronizador de la Fase 1 borra el rol de sistema anterior e inserta el nuevo. NO se escribe user_roles a mano, para no reintroducir el bug de retención de permisos que la Fase 1 cerró (la unión no resta) ni duplicar la lógica del invariante; además el índice único parcial de rol primario no es diferible y rechazaría un segundo primario.

Rol ADITIVO ⇒ fila con is_primary = false. Sobrevive a los cambios de rol base, que es el punto de P1/P3, y por eso la comprobación del rol anterior solo mira roles de sistema.

Autoasignación: prohibida para los roles de sistema (regla vigente de set_user_role, §11 P7); permitida para los aditivos, donde la dominancia la vuelve un no-op de permisos.';



CREATE OR REPLACE FUNCTION "public"."rbac_guard_permission_admin_exists"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_missing text[];
begin
  -- (1) Refuerzo sobre el rol de sistema `owner`.
  select coalesce(array_agg(k order by k), array[]::text[])
    into v_missing
    from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
   where exists (select 1 from public.roles r where r."key" = 'owner' and r."is_system")
     and not exists (
       select 1
         from public.role_permissions rp
         join public.roles r on r."id" = rp."role_id"
        where r."key" = 'owner' and r."is_system" and rp."permission_key" = k);

  if array_length(v_missing, 1) is not null then
    raise exception
      'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
      array_to_string(v_missing, ', ')
      using errcode = '23514',
            hint = 'Si de verdad hace falta cambiarlo, se hace en una migración con el trigger rbac_guard_permission_admin_role_permissions deshabilitado, y se documenta por qué.';
  end if;

  -- (2) El invariante propiamente dicho, en su forma de TRANSICIÓN: solo se
  -- exige si antes de esta transacción SÍ había administrador. Un sistema que
  -- ya estaba sin administrador tiene que poder repararse (§9.4); uno sano no
  -- puede romperse. El default cuando el GUC no está fijado es '1' —enforcear—,
  -- que es el lado seguro.
  if coalesce(current_setting('rbac.admin_before', true), '1') = '0' then
    return null;
  end if;

  if public.rbac_permission_admin_count() = 0 then
    raise exception
      'Esta operación dejaría al sistema sin ninguna persona capaz de administrar permisos (§9.1).'
      using errcode = '23514',
            hint = 'Hace falta al menos un perfil no bloqueado que posea rbac.role.write Y rbac.user_role.write. Si el sistema ya quedó así, la salida está en docs/rbac/00-diseno-rbac.md §9.4 y requiere acceso de service_role o a la consola de Supabase.';
  end if;

  return null;
end;
$$;


ALTER FUNCTION "public"."rbac_guard_permission_admin_exists"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_guard_permission_admin_exists"() IS 'Invariante anti-bloqueo de §9.1, verificado al COMMIT sobre roles, role_permissions, user_roles y profiles: (1) el rol de sistema owner conserva rbac.role.read/write y rbac.user_role.write; (2) queda al menos una persona no bloqueada con rbac.role.write Y rbac.user_role.write.

Valida el RESULTADO y no la operación, así que un mismo trigger cubre las cuatro vías de bloqueo (quitarse el rol, vaciar el rol, borrar el rol, bloquear al último administrador) y las que nadie previó. DEFERRABLE INITIALLY DEFERRED es imprescindible: pasarle la administración a otra persona quita y agrega en la misma transacción.

No usa is_active: ver rbac_permission_admin_count(). Dispara DESPUÉS de rbac_assert_role_coherence_* (orden por nombre) para que un error de estructura se reporte como error de estructura.';



CREATE OR REPLACE FUNCTION "public"."rbac_permission_admin_count"() RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select count(*)
    from "public"."profiles" p
   where not p."is_blocked"
     and exists (
       select 1
         from "public"."user_roles" ur
         join "public"."role_permissions" rp on rp."role_id" = ur."role_id"
        where ur."user_id" = p."id" and rp."permission_key" = 'rbac.role.write')
     and exists (
       select 1
         from "public"."user_roles" ur
         join "public"."role_permissions" rp on rp."role_id" = ur."role_id"
        where ur."user_id" = p."id" and rp."permission_key" = 'rbac.user_role.write');
$$;


ALTER FUNCTION "public"."rbac_permission_admin_count"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_permission_admin_count"() IS 'Cuántas personas pueden administrar permisos hoy: perfiles NO BLOQUEADOS que poseen rbac.role.write Y rbac.user_role.write (la unión de todos sus roles, §4.4). Es la magnitud que el invariante anti-bloqueo de §9.1 exige mantener en ≥ 1.

NO exige is_active = true, aunque §9.1 lo escriba así: P10 midió que esa columna no la escribe nadie y no impide nada (equivale a not is_blocked por accidente), y hasta 20260803140000 el propio usuario podía escribírsela. Un invariante de seguridad no se apoya en una columna sin semántica y controlable por el sujeto. El detalle está en el comentario de 20260806220001. Si is_active alguna vez pasa a impedir el acceso, hay que sumarla acá.

La UI la usa para el aviso permanente de §9.3 ("Solo N persona(s) puede(n) administrar permisos"). No expone nada: cualquier autenticado puede calcularla leyendo las cuatro tablas del RBAC, que son de lectura abierta.';



CREATE OR REPLACE FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_mine text[];
  v_out  text[];
begin
  -- Una sola llamada, materializada en una variable local: la lección medida en
  -- las Fases 2 y 3 (SECURITY DEFINER impide el inlining, así que una
  -- subconsulta correlacionada la re-evaluaría por fila).
  v_mine := public.my_permissions();

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_out
    from unnest(coalesce("p_keys", array[]::text[])) k
   where k <> all (v_mine);

  return v_out;
end;
$$;


ALTER FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) IS 'Las claves de p_keys que el llamante NO posee, ordenadas. Array vacío ⟺ las domina a todas. Es el motor de la regla de dominancia de §4.5; devuelve la diferencia en vez de un booleano para que los mensajes de error puedan nombrar la clave exacta que falta.

Compara contra my_permissions() (permisos REALES), nunca contra my_effective_permissions(): la perspectiva es simulación de UI (§6.4) y no participa de ninguna decisión de autorización. Ver el comentario extenso en 20260806220001.

Helper interno: no tiene EXECUTE para authenticated ni para anon. La versión pública de la misma pregunta es rbac_role_is_dominated_by_me().';



CREATE OR REPLACE FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role   record;
  v_keys   text[];
  v_exists boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.user_role.write');

  if not exists (select 1 from public.profiles p where p."id" = "p_user_id") then
    raise exception 'Usuario no encontrado';
  end if;

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('quitar el rol "%s"', v_role."name"));

  if v_role."is_system" then
    raise exception
      'El rol de sistema "%" es el rol base de la persona y no se revoca: se reemplaza.', v_role."key"
      using hint = 'Asignale otro rol de sistema con rbac_grant_role(): el sincronizador quita el anterior y deja el nuevo, sin residuos.';
  end if;

  select exists (
    select 1 from public.user_roles ur
     where ur."user_id" = "p_user_id" and ur."role_id" = "p_role_id"
  ) into v_exists;

  if not v_exists then
    return;  -- idempotente: no lo tenía.
  end if;

  delete from public.user_roles ur
   where ur."user_id" = "p_user_id" and ur."role_id" = "p_role_id";

  -- §9.2.1 con la redacción que corresponda.
  perform public.rbac_assert_permission_admin_remains("p_user_id" = auth.uid());

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data")
  values ('user_role_revoked', auth.uid(), 'profiles', "p_user_id",
          jsonb_build_object('role', v_role."key", 'is_primary', false,
                             'permissions', to_jsonb(v_keys)));
end;
$$;


ALTER FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") IS 'Le quita un rol aditivo a una persona. Gate: rbac.user_role.write. Dominancia (§4.5): sin ella un admin podría quitarle el rol owner al dueño — no escala, pero destruye el sistema. Idempotente.

Un rol de SISTEMA no se revoca: se reemplaza con rbac_grant_role(), porque revocarlo dejaría a la persona sin rol primario y el error saldría del invariante de coherencia al COMMIT, con un mensaje que no dice qué hacer.

Autorrevocación permitida, con el freno de §9.2.1: no podés quitarte el último rol que te da rbac.*. Es el mecanismo para pasarle la administración a otra persona, y es la respuesta a §11 P7 — la regla dura de set_user_role() se conserva para el rol base y se reemplaza por la fina para los aditivos.

Audita user_role_revoked con las claves que la persona pierde por esta vía.';



CREATE OR REPLACE FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select "public"."rbac_permissions_i_lack"(
    coalesce(
      (select array_agg(rp."permission_key")
         from "public"."role_permissions" rp
        where rp."role_id" = "p_role_id"),
      array[]::text[]
    )
  ) = array[]::text[];
$$;


ALTER FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") IS 'La regla de dominancia de §4.5: ¿permisos(R) ⊆ permisos(yo)? Un rol inexistente o sin permisos devuelve true (el conjunto vacío está contenido en cualquiera), que es lo correcto: un rol vacío lo domina cualquiera.

Es la misma regla que my_role_context().is_selectable calcula para todo el catálogo; existe por separado para que la UI pregunte por un rol puntual. Devuelve la misma respuesta que aplican las seis RPC de escritura, así que la interfaz puede anticipar la denegación en vez de dejar que el servidor la produzca.';



CREATE OR REPLACE FUNCTION "public"."rbac_roles_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception
        'El rol de sistema "%" no se puede borrar: 11 funciones de fan-out de notificaciones nombran su key literalmente y dejarían de notificar en silencio (§4.3).',
        old.key using errcode = '23514';
    end if;
    return old;
  end if;

  -- is_system es inmutable en los dos sentidos. Se fija al sembrar el rol por
  -- migración y nunca cambia: en un sentido protegería de menos (un rol nuevo
  -- pasaría a poder ser primario), en el otro de más (se perdería el candado
  -- de §4.3 sobre los tres roles actuales).
  if new.is_system is distinct from old.is_system then
    raise exception
      'is_system no se puede cambiar. Es la marca de que el código nombra esa key literalmente; se fija al crear el rol en una migración.'
      using errcode = '23514';
  end if;

  if old.is_system and new.key is distinct from old.key then
    raise exception
      'No se puede cambiar la key del rol de sistema "%" (§4.3). El nombre visible, la descripción y el color sí se pueden editar.',
      old.key using errcode = '23514';
  end if;

  new.updated_at := now();
  return new;
end;
$$;


ALTER FUNCTION "public"."rbac_roles_guard"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_roles_guard"() IS 'Reglas de is_system (§4.3): los roles de sistema no se borran y no se les cambia la key; is_system es inmutable para cualquier rol. Sin este guardia, el guardarraíl de user_roles se esquivaría marcando is_system en un rol nuevo.';



CREATE OR REPLACE FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role    record;
  v_before  text[];
  v_after   text[];
  v_unknown text[];
  v_added   text[];
  v_removed text[];
  v_missing text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_role from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  select coalesce(array_agg(distinct k order by k), array[]::text[])
    into v_after
    from unnest(coalesce("p_permission_keys", array[]::text[])) k
   where btrim(k) <> '';

  select coalesce(array_agg(rp."permission_key" order by rp."permission_key"), array[]::text[])
    into v_before
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  select coalesce(array_agg(k order by k), array[]::text[])
    into v_unknown
    from unnest(v_after) k
   where not exists (select 1 from public.permissions pm where pm."key" = k);

  if array_length(v_unknown, 1) is not null then
    raise exception
      'Estas claves no existen en el catálogo de permisos: %.', array_to_string(v_unknown, ', ')
      using hint = 'El catálogo es fijo por código (§4.6): se siembra por migración y la UI lo muestra en modo lectura.';
  end if;

  -- Las DOS condiciones de §4.5, en el orden en que ayudan a entender el error.
  perform public.rbac_assert_dominates_keys(
    v_before, format('modificar los permisos del rol "%s"', v_role."name"));
  perform public.rbac_assert_dominates_keys(
    v_after, format('dejar al rol "%s" con esos permisos', v_role."name"));

  -- Refuerzo de §9.1 sobre el rol owner, anticipado.
  if v_role."key" = 'owner' and v_role."is_system" then
    select coalesce(array_agg(k order by k), array[]::text[]) into v_missing
      from unnest(array['rbac.role.read', 'rbac.role.write', 'rbac.user_role.write']) k
     where k <> all (v_after);

    if array_length(v_missing, 1) is not null then
      raise exception
        'El rol de sistema "owner" no puede quedarse sin % (§9.1): son las claves que garantizan que siempre exista un rol capaz de reparar el sistema de permisos.',
        array_to_string(v_missing, ', ')
        using errcode = '23514';
    end if;
  end if;

  select coalesce(array_agg(k order by k), array[]::text[]) into v_added
    from unnest(v_after) k where k <> all (v_before);
  select coalesce(array_agg(k order by k), array[]::text[]) into v_removed
    from unnest(v_before) k where k <> all (v_after);

  if array_length(v_added, 1) is null and array_length(v_removed, 1) is null then
    return;  -- idempotente: nada que hacer, nada que auditar.
  end if;

  delete from public.role_permissions rp
   where rp."role_id" = "p_role_id" and rp."permission_key" <> all (v_after);

  insert into public.role_permissions ("role_id", "permission_key", "granted_by")
  select "p_role_id", k, auth.uid() from unnest(v_added) k;

  -- El mensaje útil de §9.2.1 antes del error de constraint. p_self = false:
  -- vaciar un rol no es "quitarme algo a mí", aunque el efecto me alcance.
  perform public.rbac_assert_permission_admin_remains(false);

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_permissions_changed', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_before)),
          jsonb_build_object('key', v_role."key", 'permissions', to_jsonb(v_after),
                             'added', to_jsonb(v_added), 'removed', to_jsonb(v_removed)));
end;
$$;


ALTER FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) IS 'Reemplaza COMPLETO el conjunto de permisos de un rol (no es un diff). Gate: rbac.role.write. Idempotente: reenviar el mismo conjunto no escribe ni audita.

Dominancia ANTES y DESPUÉS (§4.5), y las dos condiciones son necesarias: sin la de "antes" un admin puede VACIAR el rol owner —no escala, pero destruye el sistema—; sin la de "después" puede agregarle a un rol vacío propio una clave que no tiene y dársela a un cómplice.

Refuerzo de §9.1: el rol de sistema owner no puede quedarse sin rbac.role.read, rbac.role.write ni rbac.user_role.write. Acá se anticipa con un mensaje claro; el CONSTRAINT TRIGGER diferido es el que decide.

Audita role_permissions_changed con el conjunto anterior completo más added/removed.';



CREATE OR REPLACE FUNCTION "public"."rbac_sync_profile_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key text;
begin
  if not new.is_primary then
    return null;
  end if;

  select r."key" into v_key from public.roles r where r.id = new.role_id;

  -- El cast es seguro: rbac_user_roles_guard() ya rechazó, en el BEFORE, todo
  -- rol primario que no sea de sistema.
  update public.profiles p
     set role = v_key::public.user_role
   where p.id = new.user_id
     and p.role is distinct from v_key::public.user_role;

  return null;
end;
$$;


ALTER FUNCTION "public"."rbac_sync_profile_role"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_sync_profile_role"() IS 'Doble escritura, sentido user_roles → profiles. Copia la key del rol primario a profiles.role. El UPDATE lleva `is distinct from` para que, cuando ya coincidan, afecte 0 filas y no realimente al trigger del otro sentido.';



CREATE OR REPLACE FUNCTION "public"."rbac_sync_user_primary_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role_id uuid;
begin
  if tg_op = 'UPDATE' and old.role is not distinct from new.role then
    return null;
  end if;

  select r.id into v_role_id
    from public.roles r where r."key" = new.role::text;

  if v_role_id is null then
    -- Solo puede pasar si alguien borró un rol de sistema, cosa que
    -- rbac_roles_guard() impide. Se avisa en vez de dejar la divergencia.
    raise exception
      'No hay ningún rol con key "%" en public.roles: profiles.role y user_roles quedarían divergentes.',
      new.role::text using errcode = '23503';
  end if;

  -- Se BORRA el rol de sistema anterior, no se degrada a secundario.
  --
  -- Degradarlo sería un bug de retención de privilegios: los permisos son la
  -- unión de los de TODOS los roles asignados (§4.4), así que un admin al que
  -- se le pasa a advisor conservaría, como rol secundario, las 7 claves de la
  -- fachada que la Fase 2 siembra en `admin`. set_user_role(x,'advisor')
  -- dejaría de quitar permisos — un cambio de comportamiento silencioso
  -- respecto de hoy.
  --
  -- Solo se borran roles DE SISTEMA: los aditivos (is_system = false) son
  -- capacidades otorgadas aparte y sobreviven al cambio de rol base.
  --
  -- Va antes del insert: el índice único parcial
  -- user_roles_one_primary_per_user_idx se evalúa por sentencia, así que este
  -- orden evita el conflicto transitorio.
  delete from public.user_roles ur
   where ur.user_id = new.id
     and ur.role_id <> v_role_id
     and exists (select 1 from public.roles r where r.id = ur.role_id and r.is_system);

  -- granted_by se resuelve con una subconsulta contra profiles en vez de
  -- auth.uid() a secas: durante el alta de usuarios el trigger corre desde
  -- handle_new_user() con GoTrue como llamante (auth.uid() nulo, o un uid que
  -- todavía no tiene fila), y la FK granted_by → profiles rechazaría el valor.
  insert into public.user_roles as ur ("user_id", "role_id", "is_primary", "granted_by")
  values (new.id, v_role_id, true,
          (select p.id from public.profiles p where p.id = auth.uid()))
  on conflict ("user_id", "role_id") do update
     set is_primary = true
   where not ur.is_primary;

  return null;
end;
$$;


ALTER FUNCTION "public"."rbac_sync_user_primary_role"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_sync_user_primary_role"() IS 'Doble escritura, sentido profiles → user_roles. Cubre set_user_role(), handle_new_user(), el seed y cualquier PATCH directo sobre profiles.role, sin tocar ninguna de esas funciones. El DO UPDATE lleva `where not ur.is_primary` para que, cuando ya coincidan, afecte 0 filas y no realimente al trigger del otro sentido.';



CREATE OR REPLACE FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text" DEFAULT NULL::"text", "p_color" "text" DEFAULT NULL::"text", "p_sort_order" integer DEFAULT NULL::integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old  record;
  v_name text := btrim(coalesce("p_name", ''));
  v_keys text[];
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  perform public.rbac_assert_permission('rbac.role.write');

  select r.* into v_old from public.roles r where r."id" = "p_role_id";
  if not found then
    raise exception 'El rol % no existe.', "p_role_id";
  end if;

  if v_name = '' then
    raise exception 'El nombre visible del rol es obligatorio.';
  end if;

  select coalesce(array_agg(rp."permission_key"), array[]::text[]) into v_keys
    from public.role_permissions rp where rp."role_id" = "p_role_id";

  perform public.rbac_assert_dominates_keys(
    v_keys, format('editar el rol "%s"', v_old."name"));

  update public.roles r
     set "name"        = v_name,
         "description" = nullif(btrim(coalesce("p_description", '')), ''),
         "color"       = "p_color",
         "sort_order"  = coalesce("p_sort_order", v_old."sort_order"),
         "updated_by"  = auth.uid()
   where r."id" = "p_role_id";
  -- updated_at lo pone rbac_roles_guard() en el BEFORE, para todas las vías.

  insert into public.audit_logs ("action", "actor_id", "target_table", "target_id", "old_data", "new_data")
  values ('role_updated', auth.uid(), 'roles', "p_role_id",
          jsonb_build_object('key', v_old."key", 'name', v_old."name",
                             'description', v_old."description", 'color', v_old."color",
                             'sort_order', v_old."sort_order"),
          jsonb_build_object('key', v_old."key", 'name', v_name,
                             'description', nullif(btrim(coalesce("p_description", '')), ''),
                             'color', "p_color",
                             'sort_order', coalesce("p_sort_order", v_old."sort_order")));
end;
$$;


ALTER FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) IS 'Edita los metadatos de un rol: name, description, color y sort_order. Gate: rbac.role.write. Dominancia (§4.5, extendida): no se edita un rol cuyos permisos no se posean.

Lo que NO se puede cambiar, para nadie y en ningún rol: `key` e `is_system`. No son parámetros, y además rbac_roles_guard() los bloquea en un trigger BEFORE (§4.3). En los roles de SISTEMA sí se puede cambiar todo lo demás: nombre visible, descripción, color y orden.

`key` tampoco es editable en los roles aditivos, donde §4.3 no lo prohíbe: es la clave con la que my_effective_permissions() empareja la perspectiva, o sea lo que viaja en la cookie. Renombrarla deja esas cookies apuntando a un rol inexistente y la intersección devuelve vacío — un efecto que no se parece a su causa. La etiqueta visible es `name`.

Parámetros: p_name obligatorio; p_description y p_color en NULL BORRAN el valor (columnas nullable); p_sort_order en NULL lo CONSERVA (columna NOT NULL).';



CREATE OR REPLACE FUNCTION "public"."rbac_user_roles_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_role record;
begin
  select r."key", r."is_system", r."name" into v_role
    from public.roles r where r.id = new.role_id;

  if not found then
    raise exception 'El rol % no existe.', new.role_id using errcode = '23503';
  end if;

  -- (1) El guardarraíl de §3.3: primario ⇒ rol de sistema.
  if new.is_primary and not v_role.is_system then
    raise exception
      'El rol "%" (%) no puede ser primario: profiles.role sigue siendo el enum public.user_role y solo los roles de sistema (owner, admin, advisor) tienen una key que ese enum acepta. Asignalo como rol secundario (is_primary = false); los permisos se combinan igual, porque se unen (§4.4).',
      v_role.name, v_role.key
      using errcode = '23514',
            hint = 'Un rol nuevo solo podrá ser primario cuando se retire el enum public.user_role (Fase 9, opcional).';
  end if;

  -- (2) La recíproca: rol de sistema ⇒ primario. Junto con (1) da
  -- "primario ⟺ de sistema", o sea: cada persona tiene EXACTAMENTE UN rol de
  -- sistema y es su primario.
  --
  -- Sin esto, `owner`/`admin`/`advisor` podrían asignarse como secundarios, y
  -- entonces profiles.role mentiría: las ~90 políticas viejas que comparan el
  -- enum verían 'advisor' mientras la fachada, que une los permisos de todos
  -- los roles, le daría los de admin. Dos fuentes de verdad discrepando sobre
  -- la misma persona es exactamente lo que la doble escritura existe para
  -- evitar. Las capacidades extra se suman con roles ADITIVOS (is_system =
  -- false), que es el mecanismo de P1/P3.
  if v_role.is_system and not new.is_primary then
    raise exception
      'El rol de sistema "%" (%) solo puede asignarse como primario: es el espejo de profiles.role, y como secundario haría que las políticas que leen el enum y la fachada de permisos discrepen sobre la misma persona. Para sumar capacidades, creá un rol aditivo (is_system = false) con las claves que necesite.',
      v_role.name, v_role.key using errcode = '23514';
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."rbac_user_roles_guard"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."rbac_user_roles_guard"() IS 'Guardarraíl de user_roles: is_primary ⟺ roles.is_system. (1) Un rol NO de sistema no puede ser primario, porque profiles.role es el enum public.user_role y el sincronizador tiene que castear la key. (2) Un rol de sistema no puede ser secundario, porque entonces profiles.role dejaría de describir a la persona. Va en un trigger BEFORE, y no en la RPC, para que ninguna vía de escritura lo esquive.';



CREATE OR REPLACE FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reassign_task"("p_task_id" "uuid", "p_assignee_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_me uuid := auth.uid();
  v_created_by uuid;
  v_assignee_id uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_assignee_id is null then
    raise exception 'La tarea necesita un responsable.';
  end if;

  -- Permiso del llamante: mismo alcance que "tasks: editar". Sin cambios.
  select t.created_by, t.assignee_id into v_created_by, v_assignee_id
    from public.tasks t
   where t.id = p_task_id
     and t.deleted_at is null
     and (
       t.created_by = v_me
       or t.assignee_id = v_me
       or public.can_access_task(t.id)
     );

  if v_created_by is null then
    raise exception 'Tarea no encontrada o sin permiso para reasignarla'
      using errcode = '42501';
  end if;

  -- Regla de no-concesión. El destino que ya alcanza la tarea por creador o
  -- por responsable actual pasa sin preguntas, igual que antes: ahí no hay
  -- nada que conceder.
  if p_assignee_id <> v_created_by and p_assignee_id <> v_assignee_id then

    if public.is_standalone_task(p_task_id) then
      -- ── Tarea SUELTA (nacida en la agenda, sin ficha, nunca) ────────────
      -- Único caso en que reasignar SÍ concede lectura, y está acotado a
      -- quien escribió el contenido: pasarlo es desclasificación de lo
      -- propio, no bootstrap. Y no agrega capacidad real -- el creador ya
      -- puede llegar al mismo estado con delete_task + un INSERT nuevo.
      if v_me <> v_created_by then
        raise exception 'Solo quien creó la tarea puede pasarla a otra persona.'
          using errcode = '42501';
      end if;

      -- El destino, acotado al padrón real. Sólo corre en esta rama, así que
      -- el chat no se entera: create_chat_task sigue aceptando a cualquier
      -- miembro de la conversación, bloqueado incluido, como hasta hoy.
      if not exists (
        select 1 from public.profiles p
         where p.id = p_assignee_id
           and p.is_active
           and not p.is_blocked
      ) then
        raise exception 'El responsable tiene que ser alguien del equipo, activo y no bloqueado.'
          using errcode = '42501';
      end if;

    elsif not exists (
      -- ── Tarea nacida en el CHAT: la regla de 20260904090000, intacta ────
      select 1
        from public.chat_messages m
        join public.chat_conversation_members cm
          on cm.conversation_id = m.conversation_id
         and cm.member_id = p_assignee_id
       where m.task_id = p_task_id
         and m.deleted_at is null
    ) then
      raise exception 'El responsable tiene que ser miembro de la conversación de la tarea.'
        using errcode = '42501';
    end if;

  end if;

  update public.tasks
     set assignee_id = p_assignee_id
   where id = p_task_id;
end;
$$;


ALTER FUNCTION "public"."reassign_task"("p_task_id" "uuid", "p_assignee_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."reassign_task"("p_task_id" "uuid", "p_assignee_id" "uuid") IS 'Cambia el responsable de una tarea. Unico camino de escritura de
  tasks.assignee_id para authenticated desde 20260904090000: esa columna
  salio del GRANT UPDATE porque es rama de "tasks: leer" y por lo tanto
  OTORGA PERMISOS -- escribirla directo era regalarle lectura a cualquiera.
  DEFINER porque la validacion cruza tasks + chat_messages +
  chat_conversation_members y necesita la membresia completa para decidir
  sobre un TERCERO; repite a mano el permiso del llamante ("tasks: editar")
  porque corre sin RLS.
  LA REGLA sigue siendo que reasignar NO PUEDE CONCEDER acceso: el destino ya
  tiene que alcanzar la tarea (creador, responsable actual, o miembro de la
  conversacion que trae la ficha viva).
  DESDE 20260905020000 bifurca por ORIGEN, porque una tarea sin conversacion
  no tiene contra que correr la validacion de membresia y quedaba
  estructuralmente imposible de pasar a un tercero. La rama del chat es
  identica a la anterior. La rama nueva -- SOLO para tareas que nunca tuvieron
  ficha (is_standalone_task) y SOLO para su creador -- es el unico punto donde
  reasignar concede lectura, y no reabre la regla: el creador redacto ese
  contenido, y ya podia llegar al mismo estado final con delete_task + un
  INSERT nuevo (los GRANT de INSERT nunca dejaron de aceptar cualquier
  assignee_id). Lo que la rama nueva NO permite es que el responsable actual
  reparta a un tercero algo que no escribio.';



CREATE OR REPLACE FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reply_target_in_conversation"("p_reply_to_message_id" "uuid", "p_conversation_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from public.chat_messages m
    where m.id = p_reply_to_message_id
      and m.conversation_id = p_conversation_id
  );
$$;


ALTER FUNCTION "public"."reply_target_in_conversation"("p_reply_to_message_id" "uuid", "p_conversation_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."reply_target_in_conversation"("p_reply_to_message_id" "uuid", "p_conversation_id" "uuid") IS '¿El mensaje citado vive en la MISMA conversación que la respuesta? DEFINER
  para que la respuesta sea un hecho estructural, independiente de cómo
  evolucione "chat_messages: leer" -- no depende de is_chat_member ni de
  deleted_at a propósito: citar un mensaje ya borrado en soft-delete sigue
  siendo estructuralmente válido (la cita degrada a "mensaje eliminado" en
  la hidratación, no hay nada que filtrar ahí), lo único que no puede pasar
  es cruzar de conversación.';



CREATE OR REPLACE FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."revoke_lead_portal_access"("p_lead_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare v_me uuid := auth.uid();
begin
  if not exists (select 1 from public.lead_advisors la
                  where la.lead_id = p_lead_id and la.advisor_id = v_me and la.revoked_at is null)
     and public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Ese lead no es tuyo.' using errcode = '42501';
  end if;

  update public.lead_portal_access
     set is_enabled = false, revoked_at = now(), revoked_by = v_me
   where lead_id = p_lead_id;

  insert into public.audit_logs ("action","actor_id","target_table","target_id")
  values ('portal_access_revoked', v_me, 'lead_portal_access', p_lead_id);
end;
$$;


ALTER FUNCTION "public"."revoke_lead_portal_access"("p_lead_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer DEFAULT 5) RETURNS TABLE("id" "uuid", "description" "text", "model" "text", "year" integer, "image_url" "text")
    LANGUAGE "sql" STABLE
    AS $$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    c."id",
    c."description",
    c."model",
    c."year",
    -- Portada. Subconsulta escalar en el target list: se evalua solo para las
    -- filas que sobreviven al limit, no para todo lo que matchea.
    (
      select i."url"
      from public.catalog_vehicle_images i
      where i.catalog_vehicle_id = c."id"
      order by i.sort_order, i.id
      limit 1
    )
  from public.catalog_vehicles c, params p
  where char_length(p.raw) >= 3
    and c."is_active"
    -- UNA expresion concatenada, no dos columnas OReadas. Medido a 50k filas:
    -- el indice del §9.1 del documento (sobre description || ' ' || model) NO
    -- sirve para un OR de dos columnas — 172 ms con indice contra 175 ms sin
    -- el —, y si para esta forma: 0,083 ms. Ademas es 3x mas rapida incluso sin
    -- indice, porque llama a f_unaccent una vez y no dos. Es la misma forma que
    -- ya usan `vehicles` (name || ' ' || lot) y quote_picker_vehicles.
    and public.f_unaccent(lower(c."description" || ' ' || coalesce(c."model", '')))
          like '%' || p.q || '%' escape '\'
  order by c."sort_order", c."description", c."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;


ALTER FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) IS 'Catalogo China para el buscador global.

SIN purchase_price_china. Ese campo vive en una tabla USING (true) y hoy ya se renderiza sin ninguna condicion de rol en tres lugares (quote-catalog-card, catalog-detail-body y china-quick-drawer/resumen-tab) — o sea que incluirlo aca no violaria el criterio de "nada que no se obtenga hoy". Se excluye igual, por decision explicita: es una asimetria conocida (docs/PLAN.md, F6) y este buscador no va a ser su cuarta puerta. Tampoco va `note`, ni `fob_usd`.

Que la lista de columnas viva en el RETURNS TABLE y no en un `select` de queries/ es a proposito: el §4.3 del documento proponia reusar PUBLIC_COLUMNS de TypeScript, que ademas no es reusable desde SQL. Asi el gate esta en la base y los tipos generados hacen que leer una columna prohibida no compile.

is_active = true FIJO, sin parametro. Es lo minimo que ve cualquiera —/catalogo solo muestra archivados a admin/owner— asi que no hay perilla que un llamante por PostgREST pueda dar vuelta. Costo aceptado de la v1: un admin no encuentra un archivado desde el panel; lo sigue encontrando en /catalogo.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';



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
    "detail_format" "public"."follow_up_detail_format" DEFAULT 'text'::"public"."follow_up_detail_format" NOT NULL,
    CONSTRAINT "reminder_needs_date" CHECK (((NOT "is_reminder") OR ("reminder_at" IS NOT NULL)))
);


ALTER TABLE "public"."follow_ups" OWNER TO "postgres";


COMMENT ON TABLE "public"."follow_ups" IS 'Seguimientos y recordatorios de leads';



COMMENT ON COLUMN "public"."follow_ups"."detail_format" IS 'Formato de `detail`: text = texto plano (legacy), html = HTML saneado del editor rico';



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



CREATE TABLE IF NOT EXISTS "public"."lead_favorites" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."lead_favorites" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_favorites" IS 'Favoritos de leads POR USUARIO. Es privado: la RLS sólo deja ver las filas propias, así que el favorito de un asesor no lo ve nadie más aunque compartan el lead. A diferencia de quote_favorites NO tiene contador denormalizado, porque no se muestra ningún total.';



COMMENT ON COLUMN "public"."lead_favorites"."lead_id" IS 'ON DELETE CASCADE: borrar el lead se lleva los favoritos. Ojo, el borrado de leads es SUAVE (deleted_at), así que en la práctica esto sólo actúa en un borrado duro.';



COMMENT ON COLUMN "public"."lead_favorites"."user_id" IS 'Dueño del favorito. Lo fija toggle_lead_favorite() con auth.uid(); la policy de INSERT impide escribir el de otro.';



CREATE TABLE IF NOT EXISTS "public"."lead_origins" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "key" "text" NOT NULL,
    "label" "text" NOT NULL,
    "color" "text" NOT NULL,
    "icon_name" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "lead_origins_color_format_chk" CHECK (("color" ~ '^#[0-9a-fA-F]{6}$'::"text")),
    CONSTRAINT "lead_origins_key_format_chk" CHECK (("key" ~ '^[a-z][a-z0-9_]*$'::"text")),
    CONSTRAINT "lead_origins_label_not_blank_chk" CHECK (("btrim"("label") <> ''::"text"))
);


ALTER TABLE "public"."lead_origins" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_origins" IS 'Catálogo gestionable de orígenes de lead (reemplaza el enum public.lead_origin, eliminado en esta misma migración). Gestiona admin/owner; cualquier autenticado lee. "key" es inmutable tras crearse (ver lead_origins_guard()); leads.origin referencia esta columna por FK ON DELETE RESTRICT.';



COMMENT ON COLUMN "public"."lead_origins"."key" IS 'Clave interna estable, la que queda escrita en leads.origin. Inmutable una vez creada (ver lead_origins_guard()). Formato ^[a-z][a-z0-9_]*$, igual que roles.key.';



COMMENT ON COLUMN "public"."lead_origins"."icon_name" IS 'Nombre dentro del registro de código LEAD_ORIGIN_ICONS (src/features/leads/lib/lead-origin-icons.ts). Un nombre que no está en el registro cae al ícono por defecto en vez de romper el render — no hay validación en BD de que exista en el registro (el registro puede crecer en código sin migración).';



COMMENT ON COLUMN "public"."lead_origins"."is_active" IS 'Archivado lógico. false = no se ofrece para leads nuevos ni reasignaciones, pero los leads que YA lo tienen lo conservan (label/color intactos, ver leads_safe). No confundir con borrado: borrar es DELETE real, bloqueado por FK si algún lead lo usa (ON DELETE RESTRICT).';



CREATE TABLE IF NOT EXISTS "public"."lead_strikethroughs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."lead_strikethroughs" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_strikethroughs" IS 'Leads tachados/inactivados POR USUARIO. Privado: la RLS sólo deja ver las filas propias, así que tachar un lead compartido no lo tacha para el otro asesor ni para un admin. Mismo motivo que lead_favorites para no ser una columna leads.is_struck: los leads se comparten (lead_advisors), así que una columna sería un flag común a todos los que ven el lead. NO es mutuamente excluyente con lead_favorites — no hay regla de negocio entre ambos.';



COMMENT ON COLUMN "public"."lead_strikethroughs"."lead_id" IS 'ON DELETE CASCADE: borrar el lead se lleva el tachado. El borrado de leads es SUAVE (deleted_at), así que en la práctica esto sólo actúa en un borrado duro.';



COMMENT ON COLUMN "public"."lead_strikethroughs"."user_id" IS 'Dueño del tachado. Lo fija toggle_lead_strikethrough() con auth.uid(); la policy de INSERT impide escribir el de otro. Se guarda contra el usuario REAL: la cookie de perspectiva simulada nunca llega a auth.uid().';



CREATE TABLE IF NOT EXISTS "public"."leads" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "full_name" "text" NOT NULL,
    "primary_phone" "text" NOT NULL,
    "type" "public"."lead_type" DEFAULT 'lead'::"public"."lead_type" NOT NULL,
    "address" "text",
    "age" integer,
    "notes" "text",
    "created_by" "uuid" NOT NULL,
    "last_follow_up_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "creator_seq" integer,
    "city" "text",
    "country" "text" DEFAULT 'Bolivia'::"text",
    "gender" "text",
    "origin" "text",
    CONSTRAINT "leads_gender_check" CHECK ((("gender" IS NULL) OR ("gender" = ANY (ARRAY['female'::"text", 'male'::"text", 'other'::"text", 'unspecified'::"text"]))))
);


ALTER TABLE "public"."leads" OWNER TO "postgres";


COMMENT ON TABLE "public"."leads" IS 'Leads: prospectos y clientes';



COMMENT ON COLUMN "public"."leads"."primary_phone" IS 'Teléfono principal. SIEMPRE usar leads_safe o get_lead_phone() en el cliente, nunca exponer directo.';



COMMENT ON COLUMN "public"."leads"."creator_seq" IS 'Número secuencial del lead por asesor creador (created_by), por orden de creación. Estable; puede tener huecos si se borran leads.';



COMMENT ON COLUMN "public"."leads"."city" IS 'Ciudad del lead';



COMMENT ON COLUMN "public"."leads"."country" IS 'País del lead (default Bolivia)';



COMMENT ON COLUMN "public"."leads"."gender" IS 'female | male | other | unspecified';



COMMENT ON COLUMN "public"."leads"."origin" IS 'Clave de origen del lead (public.lead_origins.key). FK ON DELETE RESTRICT: un origen en uso no se puede borrar (solo archivar). NULL = sin especificar.';



CREATE OR REPLACE VIEW "public"."leads_safe" WITH ("security_invoker"='true') AS
 SELECT "l"."id",
    "l"."full_name",
    "public"."get_lead_phone"("l"."id") AS "primary_phone",
    (EXISTS ( SELECT 1
           FROM "public"."lead_advisors" "la"
          WHERE (("la"."lead_id" = "l"."id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))) AS "phone_visible",
    "l"."type",
    "l"."address",
    "l"."age",
    "l"."notes",
    "l"."created_by",
    "l"."last_follow_up_at",
    "l"."created_at",
    "l"."updated_at",
    "l"."creator_seq",
    "l"."city",
    "l"."country",
    "l"."gender",
    "l"."origin",
    (EXISTS ( SELECT 1
           FROM "public"."lead_strikethroughs" "st"
          WHERE (("st"."lead_id" = "l"."id") AND ("st"."user_id" = "auth"."uid"())))) AS "is_struck_by_me",
    (EXISTS ( SELECT 1
           FROM "public"."lead_favorites" "fv"
          WHERE (("fv"."lead_id" = "l"."id") AND ("fv"."user_id" = "auth"."uid"())))) AS "is_favorite_by_me",
    ( SELECT "f"."summary"
           FROM "public"."follow_ups" "f"
          WHERE (("f"."lead_id" = "l"."id") AND ("f"."deleted_at" IS NULL))
          ORDER BY "f"."happened_at" DESC, "f"."created_at" DESC
         LIMIT 1) AS "last_follow_up_summary",
    ( SELECT "f"."type"
           FROM "public"."follow_ups" "f"
          WHERE (("f"."lead_id" = "l"."id") AND ("f"."deleted_at" IS NULL))
          ORDER BY "f"."happened_at" DESC, "f"."created_at" DESC
         LIMIT 1) AS "last_follow_up_type",
    "lo"."label" AS "origin_label",
    "lo"."color" AS "origin_color",
    "lo"."icon_name" AS "origin_icon_name"
   FROM ("public"."leads" "l"
     LEFT JOIN "public"."lead_origins" "lo" ON (("lo"."key" = "l"."origin")))
  WHERE ("l"."deleted_at" IS NULL);


ALTER VIEW "public"."leads_safe" OWNER TO "postgres";


COMMENT ON VIEW "public"."leads_safe" IS 'Proyeccion de leads para la app: enmascara el telefono con get_lead_phone(), filtra los borrados y agrega las columnas derivadas de la card. security_invoker: la RLS de leads ("leads: leer") se evalua con la identidad del que consulta.

Todas las columnas derivadas son CORRELACIONADAS, no copias: phone_visible, is_struck_by_me e is_favorite_by_me contra auth.uid(); last_follow_up_summary y last_follow_up_type contra follow_ups, cuya policy "follow_ups: leer" se aplica dentro de la subconsulta porque la vista es security_invoker. Consecuencia buscada (F2, 20260828050000): cada lector ve el ultimo seguimiento que de verdad puede leer — el autor el suyo aunque sea privado, un co-asesor el ultimo publico, admin/owner todos. No hay una segunda definicion de quien ve un seguimiento, y no hay nada que recalcular cuando uno se borra.

Regla general para cualquier denormalizacion futura sobre esta vista: una columna correlacionada conserva la regla de su origen; una columna copiada por un trigger SECURITY DEFINER la pierde.';



CREATE OR REPLACE FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer DEFAULT 20) RETURNS SETOF "public"."leads_safe"
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select l.*
  from public.leads_safe l, params p
  where p.raw <> ''
    and (
      public.f_unaccent(lower(l."full_name"))            like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(l."city",''))) like '%' || p.q || '%' escape '\'
      or (
        -- Identificador: igualdad exacta, nunca prefijo. No relajar a LIKE.
        p.raw ~ '^#?[0-9]+$'
        and l."creator_seq" = ltrim(p.raw, '#')::integer
      )
    )
  order by l."full_name"
  limit greatest(1, least(coalesce(p_limit, 20), 100));
$_$;


ALTER FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) IS 'Busca leads por nombre, ciudad o #creator_seq, sin acentos ni mayusculas. Desde 20260828060000 escapa %, _ y \ del termino antes de armar el patron LIKE (F5): sin eso, un termino de "%" devolvia el ambito entero y eludia cualquier piso de caracteres. Desde 20260828080000 ese escapado lo hace search_pattern(), compartido con search_quote_vehicles y con los cuatro RPC del buscador global — una sola implementacion. La rama de creator_seq es igualdad exacta a proposito — no relajarla a LIKE, o "#312" pasaria a matchear 3120-3129.

NO la usa el buscador global: devuelve SETOF leads_safe (24 columnas, incluidas primary_phone, notes y address) y no acepta el predicado de ambito, asi que el recorte del asesor simulado tendria que aplicarse DESPUES del limit — que es justo la fuga por existencia de docs/buscador-global.md §8.1. Para eso esta search_leads_scoped().

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. No lo necesita ser de otra forma — corre sobre leads_safe (security_invoker), asi que la policy "leads: leer" se evalua fila por fila con la identidad del que llama y la respuesta ya viene acotada.';



CREATE OR REPLACE FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean DEFAULT true, "p_limit" integer DEFAULT 5) RETURNS TABLE("id" "uuid", "full_name" "text", "city" "text", "creator_seq" integer, "origin_label" "text", "origin_color" "text", "origin_icon_name" "text")
    LANGUAGE "sql" STABLE
    AS $_$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    l."id",
    l."full_name",
    l."city",
    l."creator_seq",
    l."origin_label",
    l."origin_color",
    l."origin_icon_name"
  from public.leads_safe l, params p
  where (
      (
        -- Piso de 3 caracteres para texto libre: sin esto el índice trigram
        -- no se usa (docs/buscador-global.md §8.4). No aplica a la rama de
        -- identificador de abajo, que busca por igualdad y no paga ese costo.
        char_length(p.raw) >= 3
        and (
          public.f_unaccent(lower(l."full_name"))            like '%' || p.q || '%' escape '\'
          or public.f_unaccent(lower(coalesce(l."city",''))) like '%' || p.q || '%' escape '\'
        )
      )
      or (
        -- Identificador: igualdad exacta, nunca prefijo, sin piso de
        -- longitud (permite `#1`..`#9`). No relajar a LIKE.
        p.raw ~ '^#?[0-9]+$'
        and l."creator_seq" = ltrim(p.raw, '#')::integer
      )
    )
    -- El ámbito del asesor simulado, como PREDICADO y no como filtro posterior:
    -- así "hasta 5" significa siempre lo mismo (docs/buscador-global.md §8.1).
    -- Paréntesis exteriores arriba: sin ellos este AND solo alcanzaría a la
    -- rama de identificador por precedencia, no a la de texto libre.
    and (
      not coalesce(p_own_only, true)
      or l."created_by" = auth.uid()
      or exists (
        select 1
        from public.lead_advisors la
        where la.lead_id = l."id"
          and la.advisor_id = auth.uid()
          and la.revoked_at is null
      )
    )
  order by l."full_name"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$_$;


ALTER FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) IS 'Leads para el buscador global. Mismo WHERE que search_leads (nombre, ciudad, #creator_seq exacto) mas el predicado del ambito del asesor, y devolviendo solo lo necesario para pintar un resultado.

POR QUE UN RPC NUEVO Y NO search_leads: el ambito tiene que aplicarse ANTES del limit. getLeadsList() hoy hace lo contrario —pide 100 y filtra en memoria—, y ahi es tolerable porque hay paginacion detras y total se calcula post-filtro. En un panel de 5 no lo es: si el ambito descarta 3, la seccion muestra 2 y nadie sabe si habia mas. Es la fuga por existencia de docs/buscador-global.md §8.1.

EL AMBITO ES UN BOOLEANO, NO UN uuid — desviacion deliberada del §9.2 del documento, que proponia p_advisor_id uuid argumentando que "solo puede restringir". Restringir si, pero un uuid ajeno convierte este RPC en una SONDA: p_advisor_id = <otro asesor>, AND-eado con la RLS del llamante, devuelve la interseccion, o sea "cuales de mis leads los tiene tambien B". Eso hoy no se puede averiguar — la policy "lead_advisors: leer" solo deja ver la fila propia salvo que uno sea dueño del lead. Y el uuid nunca hace falta: getLeadsListScope() deriva advisorScopeId = isAdmin ? null : profile.id, o sea SIEMPRE el id del propio llamante. Un booleano dice exactamente eso y no mas.

DEFAULT true a proposito: olvidar el parametro recorta de mas, nunca de menos. Un admin veria solo lo suyo — bug visible, no fuga.

El predicado NO usa can_access_lead(): esa funcion trae adentro el bypass de admin/owner, que es justo lo que la perspectiva simulada quiere recortar (la cookie de perspectiva no viaja a la BD y no puede hacerlo). Es el mismo EXISTS crudo sobre lead_advisors que reproduce getOwnedLeadIds() en la capa de consulta — misma regla, no una segunda implementacion. Con esto ademas no hace falta el .in(id, …) sin cota que ese helper marca con un aviso de escala.

NO devuelve primary_phone ni phone_visible (§7.2: el telefono no es buscable ni mostrable acá, para nadie), ni notes/address (texto libre sin clasificar), ni last_follow_up_summary (mostrarlo es mostrar seguimientos, que es otra entidad). Las tres columnas de origen si: salen de un LEFT JOIN a lead_origins, cuya policy es USING (true) — no hay regla de visibilidad que arrastrar.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER: corre sobre leads_safe (security_invoker) y la policy "leads: leer" se evalua por fila con la identidad del llamante. El booleano es una SEGUNDA capa sobre esa, nunca la primera.';



CREATE OR REPLACE FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer DEFAULT 5) RETURNS TABLE("id" "uuid", "title" "text", "brand" "text", "model" "text", "year" integer, "price_usd" numeric, "status" "text", "image_url" "text")
    LANGUAGE "sql" STABLE
    AS $$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select
    o."id",
    o."title",
    o."brand",
    o."model",
    o."year",
    o."price_usd",
    o."status",
    (
      select i."url"
      from public.office_vehicle_images i
      where i.office_vehicle_id = o."id"
      order by i.sort_order, i.id
      limit 1
    )
  from public.office_vehicles o, params p
  where char_length(p.raw) >= 3
    and o."is_active"
    -- Igual que en search_catalog_vehicles: una sola expresion concatenada, no
    -- cuatro columnas OReadas. Medido a 50k filas: 4 columnas = 327 ms, y el
    -- indice del §9.1 no las ayuda (329 ms CON indice); esta forma = 108 ms sin
    -- indice y 0,143 ms con el.
    and public.f_unaccent(lower(
          o."title" || ' ' || o."brand" || ' ' ||
          coalesce(o."model", '') || ' ' || coalesce(o."plate", '')
        )) like '%' || p.q || '%' escape '\'
  order by o."sort_order", o."brand", o."title", o."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;


ALTER FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) IS 'Catalogo Oficina para el buscador global.

ESTA ES LA SUPERFICIE QUE EL §4.3 DEL DOCUMENTO MANDA DECIR EN VOZ ALTA: min_price_usd (el piso de negociacion) y note (observaciones internas) no tienen ninguna proteccion en la base — office_vehicles es USING (true). Su unica defensa era la lista PUBLIC_COLUMNS de src/features/catalogo/queries/office-vehicles.ts mas el tipo OfficeVehiclePublic. Este RETURNS TABLE agrega la tercera y la pone donde faltaba: ninguna de las dos columnas puede salir de aca, ni con un select(*) mal escrito aguas arriba.

Tampoco sale sold_price_usd: esta en PUBLIC_COLUMNS y por eso se lee hoy, pero es el precio real de una venta cerrada y no hace falta para pintar un resultado de buscador.

price_usd SI sale: es el precio publico de venta, el que ya muestra la card de /catalogo. No es un precio interno.

plate es buscable porque es visible (esta en PUBLIC_COLUMNS): la regla dura del §7.1 es que un campo se puede buscar solo si quien busca puede VER ese campo en el resultado.

is_active = true FIJO, sin parametro — mismo criterio que search_catalog_vehicles.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';



CREATE OR REPLACE FUNCTION "public"."search_pattern"("p_q" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE PARALLEL SAFE
    AS $$
  -- Escapar el backslash PRIMERO: al revés, el backslash que introduce el
  -- escapado de % y _ se volvería a escapar y el patrón quedaría mal.
  -- `nullif` deja NULL cuando el término viene vacío, que es lo que apaga el
  -- filtro en quien llama.
  select replace(replace(replace(
    public.f_unaccent(lower(nullif(btrim(coalesce(p_q, '')), ''))),
    '\', '\\'), '%', '\%'), '_', '\_')
$$;


ALTER FUNCTION "public"."search_pattern"("p_q" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_pattern"("p_q" "text") IS 'Normaliza un termino de busqueda (sin acentos, minusculas, btrim) y le escapa los comodines de LIKE. Devuelve NULL para el termino vacio: quien llama apaga el filtro con eso.

Existe para que el escapado de F5 (20260828060000) tenga UNA sola implementacion. Antes vivia inline y duplicado —el mismo triple replace anidado— en search_leads y en search_quote_vehicles; con cuatro RPC nuevos del buscador global habrian sido seis copias de la misma linea, y la que se olvide de actualizarse no falla ruidosamente: devuelve de mas.

SON TRES CARACTERES ACA, Y CUATRO EN TYPESCRIPT, y no es una inconsistencia. Por RPC el termino llega como parametro ligado, asi que solo hay que escapar los comodines de LIKE: % _ y el propio backslash. El cuarto —el asterisco— no es un comodin de LIKE sino un alias que PostgREST traduce a % en SU sintaxis de filtros, asi que aplica unicamente a un .ilike()/.or() de supabase-js. Para ese camino ya existe escapeLikePattern() en src/features/leads/actions.ts. El buscador global no tiene ni un .ilike: sus cuatro consultas son RPC.

IMMUTABLE porque f_unaccent lo es (y replace/lower/btrim tambien): se puede usar en un indice si algun dia hace falta.';



CREATE OR REPLACE FUNCTION "public"."search_quote_vehicles"("p_q" "text" DEFAULT NULL::"text", "p_orden" "text" DEFAULT 'cierre'::"text", "p_page" integer DEFAULT 1, "p_page_size" integer DEFAULT 12) RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "image_url" "text", "buy_now_price" numeric, "estimated_retail_value" numeric, "current_state_id" "uuid", "sale_status" "public"."sale_status", "auction_end_at" timestamp with time zone, "auction_end_utc" timestamp with time zone, "yard_time_zone" "text", "auction_sort_at" timestamp with time zone, "last_quoted_at" timestamp with time zone, "total_count" bigint)
    LANGUAGE "sql" STABLE
    AS $$
  with params as (
    select
      -- Normaliza igual que `search_text` en la vista y escapa los comodines
      -- de LIKE (F5). Devuelve NULL con el término vacío, que es lo que apaga
      -- el filtro más abajo.
      public.search_pattern(p_q)                                    as q,
      greatest(1, least(coalesce(p_page_size, 12), 100))            as page_size,
      greatest(1, coalesce(p_page, 1))                              as page
  ),
  filtered as (
    select v.*
    from public.quote_picker_vehicles v, params p
    where v.deleted_at is null
      -- "En subasta = ambos": abierta (cierre en el futuro) o próxima.
      and (
        coalesce(v.auction_end_at, v.auction_end_utc) > now()
        or v.sale_status in ('FUTURE', 'PRE_BID')
      )
      -- Búsqueda insensible a acentos y mayúsculas sobre nombre + lote.
      and (p.q is null or v.search_text like '%' || p.q || '%' escape '\')
  )
  select
    f.id,
    f.name,
    f.lot,
    f.image_url,
    f.buy_now_price,
    f.estimated_retail_value,
    f.current_state_id,
    f.sale_status,
    f.auction_end_at,
    f.auction_end_utc,
    f.yard_time_zone,
    f.auction_sort_at,
    f.last_quoted_at,
    count(*) over ()::bigint as total_count
  from filtered f
  order by
    -- Orden por proximidad de cierre…
    case when p_orden = 'cierre'  then f.auction_sort_at end asc  nulls last,
    -- …o por última vez cotizado.
    case when p_orden <> 'cierre' then f.last_quoted_at  end desc nulls last,
    -- Desempate estable para que la paginación sea consistente.
    f.id asc
  limit  (select page_size from params)
  offset (select (page - 1) * page_size from params);
$$;


ALTER FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) IS 'Pagina de vehiculos en subasta (abierta o proxima) para el selector del cotizador. Filtra con now() del servidor, busca sin acentos sobre search_text, pagina con desempate estable por id y devuelve total_count por window function. Desde 20260828060000 escapa %, _ y \ del termino (F5); desde 20260828080000 ese escapado lo hace search_pattern(), compartido.

NO la usa el buscador global: acota a subastas abiertas o proximas, que para un buscador general esconderia casi todo el inventario. Para eso esta search_vehicles_global().

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Por eso esta funcion es SECURITY INVOKER: devuelve un conjunto que el llamante NO nombro. Corre sobre quote_picker_vehicles (security_invoker), asi que respeta el RLS del usuario.';



CREATE OR REPLACE FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer DEFAULT 5) RETURNS TABLE("id" "uuid", "name" "text", "lot" "text", "year" integer, "image_url" "text", "vin" "text")
    LANGUAGE "sql" STABLE
    AS $$
  with params as (
    select
      btrim(coalesce(p_q, ''))   as raw,
      public.search_pattern(p_q) as q
  )
  select v."id", v."name", v."lot", v."year", v."image_url", v."vin"
  from public.vehicles v, params p
  where char_length(p.raw) >= 3
    -- Redundante con la policy "vehicles: leer todos autenticado", y a
    -- proposito: es lo que deja usar los indices parciales WHERE deleted_at IS
    -- NULL.
    and v."deleted_at" is null
    and (
      -- Expresion IDENTICA a la de idx_vehicles_search_trgm (y a `search_text`
      -- de quote_picker_vehicles). Cambiarla —por ejemplo metiendo un
      -- coalesce— deja el indice inservible sin que nada falle. `lot` es NOT
      -- NULL, asi que la concatenacion nunca es NULL.
      public.f_unaccent(lower((v."name" || ' ' || v."lot"))) like '%' || p.q || '%' escape '\'
      or public.f_unaccent(lower(coalesce(v."vin", ''))) like '%' || p.q || '%' escape '\'
    )
  order by v."created_at" desc, v."id"
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;


ALTER FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) IS 'Vehiculos de subasta para el buscador global: nombre, lote y VIN.

EL VIN ES BUSCABLE Y EL TELEFONO NO, y no es contradictorio (§7.4 del documento): un VIN identifica un bien, no una persona; vehicles es USING (true) y el VIN ya se muestra en el drawer de la cotizacion. La simetria no es "identificador => no buscable", es "campo enmascarado => no buscable".

Devuelve seis columnas contra las ~46 que hoy trae getVehiclesListData con select(*): sin buy_now_price, sin estimated_retail_value, sin auction_note, sin source_url. No es que esos datos esten protegidos —no lo estan, la policy es USING (true) mas deleted_at— es que un resultado de buscador no los necesita.

Desde 20260828090000 el SELECT tambien devuelve "vin" (antes solo participaba del WHERE): lo necesita la promocion de identificador exacto de la UI (§6.3) para confirmar que un resultado matcheo por VIN y no por nombre/lote. La fila normal de un resultado de vehiculo en la UI no muestra el VIN — solo se usa para esa comparacion.

Orden por created_at desc con desempate por id, el mismo criterio que /vehiculos (y con el desempate que a esa lista le falta). El §6.1 del documento decia auction_sort_at, que es el orden del selector del cotizador: en un buscador general esconderia todo lo que ya cerro.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro. Por eso es SECURITY INVOKER.';



CREATE OR REPLACE FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") IS 'Ayudante INTERNO del alta de perfil y de la creacion de oportunidades: crea el embudo por defecto con sus 5 etapas. Recibe al DUEÑO POR PARAMETRO (p_owner_id) y no lo compara con auth.uid(), asi que invocarla directo permitia crearle a un tercero un embudo a su nombre. Sin EXECUTE para authenticated desde 20260806290000; sus tres llamantes (seed_pipeline_on_profile, create_lead_opportunity, create_opportunity) son SECURITY DEFINER de postgres y no lo necesitan. NO concederle EXECUTE a un rol de aplicacion.';



CREATE OR REPLACE FUNCTION "public"."seed_pipeline_on_profile"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.seed_default_pipeline(new.id);
  return new;
end; $$;


ALTER FUNCTION "public"."seed_pipeline_on_profile"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_comment_author"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  new.author_id := coalesce(new.author_id, auth.uid());
  return new;
end;
$$;


ALTER FUNCTION "public"."set_comment_author"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric DEFAULT NULL::numeric, "p_amount_bob" numeric DEFAULT NULL::numeric, "p_method" "public"."payment_method" DEFAULT NULL::"public"."payment_method", "p_reference" "text" DEFAULT NULL::"text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
$$;


ALTER FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_rates_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if new.quote_blue_dollar is distinct from old.quote_blue_dollar
     or new.quote_official_dollar is distinct from old.quote_official_dollar then
    new.rates_updated_at = now();
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."set_rates_updated_at"() OWNER TO "postgres";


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
    SET "search_path" TO 'public'
    AS $$declare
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
end;$$;


ALTER FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Solo el dueño real del lead (access_type='owner' vigente). Ni admin ni
  -- owner del sistema tienen bypass acá: compartir es del dueño del lead.
  if not public.is_lead_owner(p_lead_id) then
    raise exception 'Solo el dueño del lead puede compartirlo';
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
    SET "search_path" TO 'public'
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
    SET "search_path" TO 'public'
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


CREATE OR REPLACE FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_owner  uuid;
  v_exists boolean;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead no encontrado';
  END IF;

  IF NOT (
    public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
    OR v_owner = v_uid
    OR public.can_access_lead(p_lead_id)
  ) THEN
    RAISE EXCEPTION 'sin permiso para marcar este lead';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.lead_favorites
    WHERE lead_id = p_lead_id AND user_id = v_uid
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.lead_favorites
    WHERE lead_id = p_lead_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.lead_favorites (lead_id, user_id)
    VALUES (p_lead_id, v_uid)
    ON CONFLICT (lead_id, user_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('favorited', NOT v_exists);
END;
$$;


ALTER FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") IS 'Marca/desmarca el lead como favorito DEL LLAMANTE y devuelve {"favorited": bool} con el estado resultante. SECURITY DEFINER: valida el acceso al lead replicando la policy "leads: leer" antes de tocar nada.';



CREATE OR REPLACE FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid    uuid := auth.uid();
  v_owner  uuid;
  v_exists boolean;
BEGIN
  PERFORM public.assert_authenticated();
  PERFORM public.assert_not_blocked();

  SELECT created_by INTO v_owner
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead no encontrado';
  END IF;

  IF NOT (
    public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])
    OR v_owner = v_uid
    OR public.can_access_lead(p_lead_id)
  ) THEN
    RAISE EXCEPTION 'sin permiso para marcar este lead';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.lead_strikethroughs
    WHERE lead_id = p_lead_id AND user_id = v_uid
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.lead_strikethroughs
    WHERE lead_id = p_lead_id AND user_id = v_uid;
  ELSE
    INSERT INTO public.lead_strikethroughs (lead_id, user_id)
    VALUES (p_lead_id, v_uid)
    ON CONFLICT (lead_id, user_id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('struck', NOT v_exists);
END;
$$;


ALTER FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") IS 'Marca/desmarca el lead como tachado DEL LLAMANTE y devuelve {"struck": bool} con el estado resultante. SECURITY DEFINER: valida el acceso al lead replicando la policy "leads: leer" antes de tocar nada. auth.uid() se resuelve acá adentro, así que es inmune a la perspectiva simulada del switcher.';



CREATE OR REPLACE FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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

  -- Permiso: dueño actual del lead, o el owner del sistema (no admin).
  if v_caller_role <> 'owner' and not public.is_lead_owner(p_lead_id) then
    raise exception 'Solo el dueño del lead o el owner del sistema puede transferir la propiedad';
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


CREATE OR REPLACE FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  SELECT CASE p_value
    WHEN 'automatic'  THEN 'Automática'
    WHEN 'manual'     THEN 'Manual'
    WHEN 'cvt'        THEN 'CVT'
    WHEN 'robotizada' THEN 'Robotizada'
    WHEN 'secuencial' THEN 'Secuencial'
    WHEN 'other'      THEN 'Otra'
    ELSE p_value::text
  END;
$$;


ALTER FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") IS 'Label en español de transmission_type (enum compartido por vehicles/office_vehicles/catalog_vehicles). Debe reflejar CATALOG_TRANSMISSION_LABEL en src/features/cotizaciones/china/lib/catalog-vehicle-options.ts — no hay forma de compartir código entre Postgres y TS, así que se mantienen a mano en paralelo.';



CREATE OR REPLACE FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
$$;


ALTER FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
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

  -- Mismo criterio que share_lead(): solo el dueño real del lead.
  if not public.is_lead_owner(p_lead_id) then
    raise exception 'Sin permiso para revocar acceso a este lead';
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
    SET "search_path" TO 'public'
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


COMMENT ON FUNCTION "public"."update_last_follow_up"() IS 'Trigger AFTER INSERT sobre follow_ups: adelanta leads.last_follow_up_at si el seguimiento nuevo es posterior al ultimo registrado. Desde 20260828050000 NO copia summary ni type: eso era una copia hecha por un DEFINER que perdia la regla de visibility de su tabla de origen (F2). El preview lo resuelve leads_safe por lector.

REGLA DE SECURITY DEFINER EN ESTE REPO: DEFINER sirve para decidir un permiso, o para operar sobre una fila que el llamante nombro por id. Nunca para devolver un conjunto que el llamante no nombro.

Un trigger DEFINER no devuelve nada al llamante, pero puede ESCRIBIR en un lugar mas visible que el origen — que es la misma fuga por la otra punta, y es exactamente lo que paso aca. Regla derivada: un trigger DEFINER no denormaliza un campo cuya visibilidad depende de una policy.';



CREATE OR REPLACE FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_caller      uuid      := auth.uid();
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

  -- 3. Permiso: mismo predicado que "leads: editar" — ver can_write_lead().
  --    El rol ya no participa: admin/owner pierden el bypass de escritura,
  --    conservan lectura vía can_access_lead().
  if not public.can_write_lead(p_lead_id) then
    raise exception 'Sin acceso a este lead';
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
    SET "search_path" TO 'public'
    AS $$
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
end; $$;


ALTER FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_visited_ttl"("p_hours" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare v_role user_role := public.get_my_role();
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if v_role not in ('admin','owner') then raise exception 'Sin permisos'; end if;

  -- Validado en SQL, no sólo en TypeScript: PostgREST expone esta RPC
  -- directo al navegador. 1h a 720h (30 días): fuera de ese rango, mensaje
  -- claro en vez de un CHECK genérico de la columna.
  if p_hours is null or p_hours < 1 or p_hours > 720 then
    raise exception 'La ventana debe ser de 1 a 720 horas (30 días).';
  end if;

  update public.app_settings set
    visited_ttl_hours = p_hours,
    updated_by = auth.uid()
  where id = 1;

  insert into public.audit_logs (action, actor_id, target_table, new_data)
  values (
    'visited_ttl_updated', auth.uid(), 'app_settings',
    jsonb_build_object('visited_ttl_hours', p_hours)
  );
end; $$;


ALTER FUNCTION "public"."update_visited_ttl"("p_hours" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
declare
  v_allowed text[];
  v_key text;
begin
  if p_source not in ('usa','china','office') then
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
      'quote_china_export_docs','quote_china_crane','quote_china_logistics_commission',
      'quote_china_entry_docs','quote_china_ga_percent','quote_china_iva_percent',
      'quote_china_ice_percent',
      'quote_gasoline_dp_factor','quote_transfer_percent','quote_sure_percent',
      'quote_flete','quote_gto_pto','quote_gto_garage','quote_utility',
      'quote_policy_garage_invoice','quote_policy_agencia','quote_policy_gas_and_sao',
      'quote_policy_sales_invoice','quote_policy_storage'
    ]
    -- Oficina: array vacío a propósito. No tiene ningún parámetro versionable
    -- (una venta en plaza no importa nada) — cualquier clave la rechaza.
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


ALTER FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") IS 'Devuelve el mensaje de error, o NULL si params es válido para ese origen. Interno: sin GRANT a authenticated, así que PostgREST no lo expone como RPC (se llama desde dentro de las tres funciones SECURITY DEFINER de abajo, que corren con los privilegios del owner).';



CREATE OR REPLACE FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select jsonb_build_object(
    'pending',       count(*) filter (where status = 'pending'),
    'has_confirmed', coalesce(bool_or(status = 'confirmed'), false),
    'total',         count(*)
  )
  from public.vehicle_reservations where vehicle_id = p_vehicle_id;
$$;


ALTER FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vehicles_set_marca_modelo"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare p record;
begin
  -- Solo si nadie las escribió: una corrección a mano manda sobre la heurística.
  if new."brand" is null and new."name" is not null then
    select * into p from "public"."web_partir_nombre_vehiculo"(new."name");
    new."brand" := p."marca";
    if new."model" is null then new."model" := p."modelo"; end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."vehicles_set_marca_modelo"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."vehicles_set_public_slug"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.public_slug is null then
    new.public_slug := public.web_unique_slug(
      'vehicles',
      concat_ws('-', new.name, new.year::text, 'lote', new.lot)
    );
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."vehicles_set_public_slug"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."web_advisor_queue_sync"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if new.role = 'advisor' then
    insert into public.web_advisor_queue (advisor_id)
    values (new.id)
    on conflict (advisor_id) do nothing;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "public"."web_advisor_queue_sync"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."web_contact_confirm_on_follow_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  update public.web_contact_requests
     set status = 'contacted',
         contacted_at = now(),
         contacted_by = new.advisor_id,
         contact_signal = 'follow_up'
   where lead_id = new.lead_id
     and advisor_id = new.advisor_id
     and status = 'assigned';

  if found then
    update public.web_advisor_queue
       set contacted_total = contacted_total + 1
     where advisor_id = new.advisor_id;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."web_contact_confirm_on_follow_up"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."web_expire_stale_requests"("p_limit" integer DEFAULT 25) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_settings public.web_settings%rowtype;
  v_r        public.web_contact_requests%rowtype;
  v_next     uuid;
  v_ref      text;
  v_new_id   uuid;
  v_n        integer := 0;
begin
  select * into v_settings from public.web_settings where id = 1;

  for v_r in
    select * from public.web_contact_requests
     where status = 'assigned'
       and not is_direct
       and expires_at is not null
       and expires_at < now()
     order by expires_at
     limit greatest(p_limit, 1)
  loop
    update public.web_contact_requests
       set status = 'expired'
     where id = v_r.id;

    update public.web_advisor_queue
       set expired_total = expired_total + 1
     where advisor_id = v_r.advisor_id;

    insert into public.audit_logs ("action", "target_table", "target_id", "new_data")
    values ('web_contact_expired', 'web_contact_requests', v_r.id,
            jsonb_build_object('ref_code', v_r.ref_code, 'advisor_id', v_r.advisor_id, 'attempt', v_r.attempt));

    -- Al asesor que la dejó vencer se le avisa. No es un reto: es la única
    -- forma de que se entere de que perdió un cliente y ajuste su ritmo.
    if v_r.advisor_id is not null then
      insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
      values (v_r.advisor_id, 'web_contact_lost',
              'Contacto web vencido · ' || v_r.ref_code,
              'Pasó el tiempo sin confirmar el contacto y la solicitud se reasignó a otro asesor.',
              'web_contact_requests', v_r.id);
    end if;

    -- Reasignar al siguiente que tenga cupo, salteando a todos los que ya
    -- pasaron por esta misma cadena (si no, rebota al mismo).
    if v_r.attempt < 3 then
      perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

      with recursive cadena as (
        select v_r.id as id, v_r.previous_request_id as prev, v_r.advisor_id as advisor_id
        union all
        select r.id, r.previous_request_id, r.advisor_id
          from public.web_contact_requests r
          join cadena c on r.id = c.prev
      ),
      candidatos as (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
         where q.is_enabled and q.is_available
           and p.is_active and not p.is_blocked
           and p.role = 'advisor'::public.user_role
           and p.public_whatsapp is not null
           and q.advisor_id not in (select c.advisor_id from cadena c where c.advisor_id is not null)
      )
      select c.advisor_id into v_next
        from candidatos c
       order by (c.abiertas >= c.cupo), c.abiertas, c.last_assigned_at asc nulls first, c.sort_order, c.advisor_id
       limit 1;

      if v_next is not null then
        v_ref := public.web_new_ref_code();

        insert into public.web_contact_requests
          ("ref_code", "visitor_token", "advisor_id", "status", "is_direct",
           "source", "source_path", "vehicle_id", "catalog_vehicle_id", "office_vehicle_id",
           "utm", "attempt", "previous_request_id", "expires_at")
        values (v_ref, v_r.visitor_token, v_next, 'assigned', false,
                v_r.source, v_r.source_path, v_r.vehicle_id, v_r.catalog_vehicle_id, v_r.office_vehicle_id,
                v_r.utm, v_r.attempt + 1, v_r.id,
                now() + make_interval(mins => v_settings.contact_ttl_minutes))
        returning id into v_new_id;

        update public.web_advisor_queue
           set last_assigned_at = now(), assigned_total = assigned_total + 1
         where advisor_id = v_next;

        insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
        values (v_next, 'web_contact_assigned',
                'Contacto web reasignado · ' || v_ref,
                'Un visitante quedó sin atender y te tocó a vos. Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar.',
                'web_contact_requests', v_new_id);
      end if;
    end if;

    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$$;


ALTER FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) IS 'Vence las solicitudes sin confirmar y las reasigna al siguiente asesor con cupo, salteando a todos los que ya intervinieron en la misma cadena. Hasta 3 intentos. p_limit acota el trabajo por llamada porque también se invoca en caliente desde web.solicitar_asesor. Los contactos directos (is_direct) nunca entran acá.';



CREATE OR REPLACE FUNCTION "public"."web_new_ref_code"() RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  -- Sin I, O, 0, 1: el código se dicta por WhatsApp y por teléfono.
  v_alfabeto text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code text;
  v_i int;
begin
  loop
    v_code := 'WEB-';
    for v_i in 1..4 loop
      v_code := v_code || substr(v_alfabeto, 1 + floor(random() * length(v_alfabeto))::int, 1);
    end loop;
    exit when not exists (select 1 from public.web_contact_requests where ref_code = v_code);
  end loop;
  return v_code;
end;
$$;


ALTER FUNCTION "public"."web_new_ref_code"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."web_new_ref_code"() IS 'WEB-XXXX con alfabeto de 32 símbolos sin caracteres ambiguos. 32^4 = 1.048.576 combinaciones: suficiente holgura para que el bucle de colisión casi nunca dé una segunda vuelta.';



CREATE OR REPLACE FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text") RETURNS TABLE("marca" "text", "modelo" "text")
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_txt    text;
  v_marca  text;
  v_modelo text;
  v_dobles text[] := array[
    'LAND ROVER','RANGE ROVER','ALFA ROMEO','ASTON MARTIN','GREAT WALL',
    'MERCEDES BENZ','MERCEDES-BENZ','KING LONG','GOLDEN DRAGON','DONG FENG'
  ];
  -- Marcas que se escriben enteras en mayúscula. initcap() las rompe
  -- («BMW» → «Bmw»), y el CRM ya guarda «BYD»/«JAC» así en office_vehicles y
  -- catalog_vehicles: sin esta lista, el filtro por marca de web.vehiculos
  -- —que une los tres orígenes— mostraría «Byd» y «BYD» como dos marcas
  -- distintas. Solo aplica a la marca; el modelo se deja con initcap.
  v_siglas text[] := array[
    'BMW','GMC','BYD','JAC','MG','GAC','FAW','SAIC','DFSK','KTM'
  ];
  v_d      text;
begin
  if p_name is null or btrim(p_name) = '' then
    return query select null::text, null::text;
    return;
  end if;

  -- Normalizar y quitar el año inicial de cuatro dígitos, si viene.
  v_txt := upper(btrim(regexp_replace(p_name, '\s+', ' ', 'g')));
  v_txt := btrim(regexp_replace(v_txt, '^(19|20)\d{2}\s+', ''));

  -- Marcas de dos palabras primero: si no, «LAND» quedaría como marca.
  foreach v_d in array v_dobles loop
    if v_txt like v_d || ' %' or v_txt = v_d then
      v_marca  := v_d;
      v_modelo := nullif(btrim(substr(v_txt, length(v_d) + 1)), '');
      exit;
    end if;
  end loop;

  if v_marca is null then
    if position(' ' in v_txt) = 0 then
      v_marca  := v_txt;
      v_modelo := null;
    else
      v_marca  := split_part(v_txt, ' ', 1);
      v_modelo := nullif(btrim(substr(v_txt, position(' ' in v_txt) + 1)), '');
    end if;
  end if;

  -- El casing va al final, una sola vez, sobre la marca ya elegida.
  if not (v_marca = any(v_siglas)) then
    v_marca := initcap(v_marca);
  end if;

  -- Los remates escriben la misma marca de dos formas. Sin canonizar, el
  -- filtro por marca del catálogo público lista «Mercedes Benz» y
  -- «Mercedes-Benz» como dos marcas distintas — el mismo problema que
  -- resuelve v_siglas, por otra vía. Se elige la forma con guión porque es
  -- como la escribe el fabricante.
  if v_marca = 'Mercedes Benz' then
    v_marca := 'Mercedes-Benz';
  end if;

  return query select v_marca, nullif(initcap(v_modelo), '');
end;
$$;


ALTER FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."web_slugify"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_catalog'
    AS $$
  select nullif(
    trim(both '-' from
      regexp_replace(
        lower(public.unaccent(coalesce(p_text, ''))),
        '[^a-z0-9]+', '-', 'g'
      )
    ),
    ''
  );
$$;


ALTER FUNCTION "public"."web_slugify"("p_text" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."web_slugify"("p_text" "text") IS 'Normaliza un texto a slug ASCII. Usa public.unaccent (la extensión ya vive en public, ver remote_schema). Devuelve NULL si no queda nada utilizable — quien la llama decide el fallback.';



CREATE OR REPLACE FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $_$
declare
  v_base text := coalesce(nullif(public.web_slugify(p_base), ''), 'vehiculo');
  v_try  text := v_base;
  v_n    int  := 1;
  v_hit  bool;
begin
  loop
    execute format('select exists (select 1 from public.%I where public_slug = $1)', p_table)
      into v_hit using v_try;
    exit when not v_hit;
    v_n := v_n + 1;
    v_try := v_base || '-' || v_n;
  end loop;
  return v_try;
end;
$_$;


ALTER FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") IS 'Devuelve un slug libre en la tabla dada, agregando -2, -3… ante colisión. p_table es un nombre de tabla de public, interpolado con %I (format) — nunca pasarle entrada de usuario.';



CREATE OR REPLACE FUNCTION "web"."portal_change_password"("p_lead_id" "uuid", "p_current" "text", "p_new" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
declare v_a public.lead_portal_access%rowtype;
begin
  select * into v_a from public.lead_portal_access a where a.lead_id = p_lead_id and a.is_enabled;
  if not found then return false; end if;

  if v_a.password_hash <> extensions.crypt(coalesce(p_current, ''), v_a.password_hash) then
    return false;
  end if;

  if p_new is null or length(p_new) < 8 then
    raise exception 'La clave nueva debe tener al menos 8 caracteres.' using errcode = '22023';
  end if;

  update public.lead_portal_access
     set password_hash = extensions.crypt(p_new, extensions.gen_salt('bf')),
         must_change_password = false
   where lead_portal_access.lead_id = p_lead_id;

  insert into public.audit_logs ("action","target_table","target_id")
  values ('lead_password_changed', 'lead_portal_access', p_lead_id);

  return true;
end;
$$;


ALTER FUNCTION "web"."portal_change_password"("p_lead_id" "uuid", "p_current" "text", "p_new" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text") RETURNS TABLE("lead_id" "uuid", "nombre" "text", "debe_cambiar_clave" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
declare
  v_a    public.lead_portal_access%rowtype;
  v_code text := upper(btrim(coalesce(p_access_code, '')));
begin
  select * into v_a from public.lead_portal_access a where a.access_code = v_code;

  -- Respuesta uniforme: código inexistente, deshabilitado o clave equivocada
  -- devuelven exactamente lo mismo (cero filas). Distinguirlos le confirmaría
  -- a un atacante qué códigos existen.
  if not found or not v_a.is_enabled then
    return;
  end if;

  if v_a.locked_until is not null and v_a.locked_until > now() then
    raise exception 'Acceso bloqueado temporalmente. Intente de nuevo más tarde.' using errcode = '42501';
  end if;

  if v_a.password_hash <> extensions.crypt(coalesce(p_password, ''), v_a.password_hash) then
    update public.lead_portal_access
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where lead_portal_access.lead_id = v_a.lead_id;
    return;
  end if;

  update public.lead_portal_access
     set failed_attempts = 0, locked_until = null, last_login_at = now()
   where lead_portal_access.lead_id = v_a.lead_id;

  insert into public.audit_logs ("action","target_table","target_id")
  values ('portal_login', 'lead_portal_access', v_a.lead_id);

  return query
    select l.id, l.full_name, v_a.must_change_password
      from public.leads l
     where l.id = v_a.lead_id and l.deleted_at is null;
end;
$$;


ALTER FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text") IS 'Valida código + clave y devuelve el lead. Devuelve CERO FILAS para código inexistente, acceso revocado o clave incorrecta — indistinguibles a propósito. Solo service_role puede ejecutarla: el navegador nunca la llama directo, la llama el route handler de Next, que después firma su propia cookie con CLIENT_SESSION_SECRET.';



CREATE OR REPLACE FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with mis_vehiculos as (
    select distinct v.id
      from public.vehicles v
     where v.deleted_at is null
       and (v.current_lead_id = p_lead_id
            or exists (select 1 from public.vehicle_leads vl
                        where vl.vehicle_id = v.id and vl.lead_id = p_lead_id
                          and vl.is_active and vl.unlinked_at is null))
  )
  select jsonb_build_object(
    'cliente', (
      select jsonb_build_object('nombre', l.full_name, 'ciudad', l.city, 'desde', l.created_at)
        from public.leads l where l.id = p_lead_id and l.deleted_at is null
    ),
    'asesor', (
      select jsonb_build_object(
               'nombre', p.full_name, 'avatar', p.avatar_url, 'cargo', p.public_title,
               'whatsapp', p.public_whatsapp, 'handle', p.handle)
        from public.lead_advisors la
        join public.profiles p on p.id = la.advisor_id
       where la.lead_id = p_lead_id and la.revoked_at is null
       order by (la.access_type = 'owner') desc, la.acquired_at
       limit 1
    ),
    'vehiculos', coalesce((
      select jsonb_agg(x order by x->>'titulo')
        from (
          select jsonb_build_object(
            'id',           v.id,
            'titulo',       v.name,
            'anio',         v.year,
            'lote',         v.lot,
            'color',        v.color,
            'vin_parcial',  case when v.vin is null or length(v.vin) < 8 then null
                                 else left(v.vin, 3) || '·····' || right(v.vin, 4) end,
            'imagenes',     array_remove(array[v.image_url, v.image_url_2, v.image_url_3, v.image_url_4, v.image_url_5], null),
            'ubicacion',    v.location,

            -- Fase actual, con el nombre que el cliente entiende
            'fase', (
              select jsonb_build_object(
                       'nombre',      coalesce(s.client_label, s.name),
                       'descripcion', s.client_description,
                       'color',       s.color,
                       'orden',       s.sort_order,
                       'final',       s.is_final)
                from public.vehicle_states s
               where s.id = v.current_state_id and s.is_client_visible
            ),

            -- Línea de tiempo: solo las fases marcadas como visibles
            'linea_tiempo', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'fase',        coalesce(s2.client_label, s2.name),
                       'descripcion', s2.client_description,
                       'color',       s2.color,
                       'fecha',       h.changed_at) order by h.changed_at)
                from public.vehicle_state_history h
                join public.vehicle_states s2 on s2.id = h.to_state_id
               where h.vehicle_id = v.id and s2.is_client_visible
            ), '[]'::jsonb),

            -- Embarque vigente
            'embarque', (
              select jsonb_build_object(
                       'referencia', sh.reference, 'estado', sh.status,
                       'zarpe', sh.departure_at, 'eta', sh.eta, 'arribo', sh.arrived_at,
                       'origen', po.name, 'destino', pd.name)
                from public.shipment_vehicles sv
                join public.shipments sh on sh.id = sv.shipment_id
                left join public.ports po on po.id = sh.origin_port_id
                left join public.ports pd on pd.id = sh.destination_port_id
               where sv.vehicle_id = v.id and sv.removed_at is null
               order by sh.created_at desc limit 1
            ),

            -- Aduana. Sin notas internas ni el despachante: eso es del CRM.
            'aduana', (
              select jsonb_build_object(
                       'dui', cd.dui_number, 'canal', cd.aforo_channel,
                       'aceptada', cd.accepted_at, 'vence_impuesto', cd.tax_due_date,
                       'almacen', cd.customs_warehouse)
                from public.customs_declaration_vehicles cdv
                join public.customs_declarations cd on cd.id = cdv.declaration_id
               where cdv.vehicle_id = v.id and cdv.removed_at is null
               order by cd.created_at desc limit 1
            ),

            -- Documentos: nombre, tipo y fecha. NUNCA url ni storage_path —
            -- los buckets son privados y el archivo se sirve firmado, recién
            -- después de verificar la cookie del cliente en el servidor.
            'documentos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', d.id, 'tipo', dt.name, 'nombre', d.filename,
                       'estado', d.status, 'emitido', d.issued_at, 'recibido', d.received_at)
                     order by dt.sort_order, d.created_at)
                from public.vehicle_documents d
                join public.document_types dt on dt.id = d.document_type_id
               where d.vehicle_id = v.id and d.deleted_at is null and d.is_client_visible
            ), '[]'::jsonb),

            -- Novedades marcadas para el cliente
            'notas', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'resumen', f.summary, 'detalle', f.detail, 'fecha', f.happened_at)
                     order by f.happened_at desc)
                from public.vehicle_follow_ups f
               where f.vehicle_id = v.id and f.deleted_at is null and f.is_client_visible
            ), '[]'::jsonb),

            -- Pagos confirmados. La nota interna del pago no sale.
            'pagos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'concepto', pg.concept, 'usd', pg.amount_usd, 'bob', pg.amount_bob,
                       'fecha', pg.payment_date, 'medio', pg.payment_method,
                       'referencia', pg.reference)
                     order by pg.payment_date)
                from public.vehicle_payments pg
               where pg.vehicle_id = v.id and pg.lead_id = p_lead_id
                 and pg.deleted_at is null and pg.is_confirmed
            ), '[]'::jsonb)
          ) as x
          from public.vehicles v
          join mis_vehiculos mv on mv.id = v.id
        ) t
    ), '[]'::jsonb),
    'generado_en', now()
  );
$$;


ALTER FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") IS 'Todo el expediente del cliente en un jsonb, ya filtrado por los flags is_client_visible. NO se otorga a anon: recibe el lead_id por parámetro, así que quien pueda llamarla con un uuid ajeno lee el expediente ajeno. La ata a una persona la cookie firmada que verifica el servidor de Next antes de llamarla.';



CREATE OR REPLACE FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text" DEFAULT NULL::"text", "p_origen" "text" DEFAULT NULL::"text", "p_ref_id" "uuid" DEFAULT NULL::"uuid", "p_utm" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
begin
  if p_visitor_token is not null and p_visitor_token !~ '^[A-Za-z0-9_-]{16,64}$' then
    return;  -- se descarta en silencio: un evento de medición no rompe una página
  end if;
  if p_event not in ('page_view','vehiculo_view','contacto_click','guia_view','filtro_uso','asesor_view') then
    return;
  end if;
  insert into public.web_events ("visitor_token","event","path","origen","ref_id","utm")
  values (p_visitor_token, p_event, left(coalesce(p_path,''), 300), p_origen, p_ref_id, coalesce(p_utm,'{}'::jsonb));
end;
$_$;


ALTER FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") IS 'Registra un evento de medición. Descarta en silencio lo inválido en vez de lanzar: si la analítica falla, la página igual funciona. Esa es la jerarquía correcta.';



CREATE OR REPLACE FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text" DEFAULT 'boton_general'::"text", "p_source_path" "text" DEFAULT NULL::"text", "p_origen" "text" DEFAULT NULL::"text", "p_vehiculo_id" "uuid" DEFAULT NULL::"uuid", "p_asesor_handle" "text" DEFAULT NULL::"text", "p_utm" "jsonb" DEFAULT '{}'::"jsonb") RETURNS TABLE("ref" "text", "asesor_id" "uuid", "asesor_handle" "text", "asesor_nombre" "text", "avatar" "text", "cargo" "text", "whatsapp" "text", "mensaje" "text", "expira_en" timestamp with time zone, "es_directo" boolean, "es_respaldo" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
declare
  v_settings   public.web_settings%rowtype;
  v_now        timestamptz := now();
  v_advisor    uuid;
  v_direct     boolean := false;
  v_ref        text;
  v_req_id     uuid;
  v_expires    timestamptz;
  v_recent     integer;
  v_v_id       uuid;
  v_c_id       uuid;
  v_o_id       uuid;
  v_label      text;
  v_source     text;
  v_msg        text;
  v_saludo     text;
  v_open       public.web_contact_requests%rowtype;
begin
  -- 1. El token de visitante es identidad: si viene deforme, no se sigue.
  if p_visitor_token is null or p_visitor_token !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'Token de visitante inválido.' using errcode = '22023';
  end if;

  v_source := case when p_source in ('boton_general','ficha_vehiculo','perfil_asesor','listado','guia','portal_cliente')
                   then p_source else 'boton_general' end;

  select * into v_settings from public.web_settings where id = 1;

  -- 2. Barrido en caliente: que el mecanismo no dependa de pg_cron.
  perform public.web_expire_stale_requests(20);

  -- 3. Resolver el vehículo que estaba mirando (para el texto del mensaje).
  if p_vehiculo_id is not null then
    if p_origen = 'usa' then
      select v.id, v.name into v_v_id, v_label from public.vehicles v where v.id = p_vehiculo_id;
    elsif p_origen = 'china' then
      select c.id, coalesce(c.model, c.description) into v_c_id, v_label from public.catalog_vehicles c where c.id = p_vehiculo_id;
    elsif p_origen = 'oficina' then
      select o.id, o.title into v_o_id, v_label from public.office_vehicles o where o.id = p_vehiculo_id;
    end if;
  end if;

  -- 4. ¿Es contacto directo desde el perfil de un asesor? Entonces no hay
  --    sorteo: el visitante ya eligió.
  if p_asesor_handle is not null then
    select p.id into v_advisor
      from public.profiles p
     where p.handle = lower(p_asesor_handle)
       and p.is_public_profile and p.is_active and not p.is_blocked
       and p.role = 'advisor'::public.user_role
       and p.public_whatsapp is not null;
    v_direct := v_advisor is not null;
  end if;

  -- 5. Freno de abuso. No bloquea al visitante: le da el número de respaldo
  --    sin consumir un turno ni ensuciar la métrica del canal.
  if not v_direct then
    select count(*) into v_recent
      from public.web_contact_requests r
     where r.visitor_token = p_visitor_token
       and r.assigned_at > v_now - interval '1 hour';

    if v_recent >= 12 then
      return query select
        null::text, null::uuid, null::text, null::text, null::text, null::text,
        v_settings.whatsapp_fallback,
        'Hola, escribo desde la web de ' || v_settings.site_name || '.',
        null::timestamptz, false, true;
      return;
    end if;
  end if;

  -- 6. Reusar la solicitud que ya está abierta.
  --    Un visitante que toca el botón dos veces (porque se le cerró WhatsApp,
  --    porque volvió atrás, porque sí) NO debe generar dos solicitudes: le
  --    comería el cupo al asesor con un cliente que es uno solo. Se le
  --    devuelve la misma, con el reloj puesto en cero — que vuelva a tocar es
  --    señal de que sigue interesado, no de que el asesor se durmió.
  select r.* into v_open
    from public.web_contact_requests r
    join public.profiles p on p.id = r.advisor_id
   where r.visitor_token = p_visitor_token
     and r.status = 'assigned'
     and p.is_active and not p.is_blocked and p.public_whatsapp is not null
     and (not v_direct or p.handle = lower(p_asesor_handle))
   order by r.assigned_at desc
   limit 1;

  if found then
    if not v_open.is_direct then
      update public.web_contact_requests
         set expires_at = v_now + make_interval(mins => v_settings.contact_ttl_minutes)
       where id = v_open.id;
    end if;

    return query
      select v_open.ref_code, p.id, p.handle, p.full_name, p.avatar_url, p.public_title,
             p.public_whatsapp,
             case when v_label is not null
                  then 'Hola ' || split_part(p.full_name, ' ', 1) || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información. (Ref: ' || v_open.ref_code || ')'
                  else 'Hola ' || split_part(p.full_name, ' ', 1) || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo. (Ref: ' || v_open.ref_code || ')'
             end,
             case when v_open.is_direct then null::timestamptz
                  else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end,
             v_open.is_direct, false
        from public.profiles p
       where p.id = v_open.advisor_id;
    return;
  end if;

  -- 7. Pegajosidad: quien vuelve DESPUÉS de que su conversación se cerró cae
  --    con el mismo asesor. Es lo que evita que un cliente termine hablando
  --    con tres personas distintas de la misma empresa.
  if not v_direct and v_settings.sticky_days > 0 then
    select r.advisor_id into v_advisor
      from public.web_contact_requests r
      join public.profiles p on p.id = r.advisor_id
      join public.web_advisor_queue q on q.advisor_id = r.advisor_id
     where r.visitor_token = p_visitor_token
       and r.status in ('assigned','contacted')
       and r.assigned_at > v_now - make_interval(days => v_settings.sticky_days)
       and p.is_active and not p.is_blocked and p.public_whatsapp is not null
       and q.is_enabled
     order by r.assigned_at desc
     limit 1;
  end if;

  -- 8. El turno propiamente dicho.
  --    Se serializa con un lock de transacción en vez de FOR UPDATE SKIP
  --    LOCKED: asignar es una operación rarísima (un clic humano) y barata,
  --    así que pagar serialización total compra una rotación demostrablemente
  --    correcta en vez de una aproximada.
  if v_advisor is null and not v_direct and v_settings.queue_enabled then
    perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

    select c.advisor_id into v_advisor
      from (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
         where q.is_enabled and q.is_available
           and p.is_active and not p.is_blocked
           and p.role = 'advisor'::public.user_role
           and p.public_whatsapp is not null
      ) c
     order by
       -- (a) primero los que todavía tienen cupo. Este criterio es el que
       --     traduce «que atienda al que ya tiene antes de recibir otro»:
       --     el que está lleno sale de la rueda hasta que confirme.
       (c.abiertas >= c.cupo),
       -- (b) entre los que tienen cupo, el menos cargado.
       c.abiertas,
       -- (c) y recién ahí el turno circular puro.
       c.last_assigned_at asc nulls first,
       c.sort_order, c.advisor_id
     limit 1;
    -- Ojo: si TODOS están en el tope, (a) empata en true para todos y gana
    -- el menos cargado igual. Es deliberado: preferimos un asesor saturado a
    -- un visitante sin nadie a quien escribir.
  end if;

  v_saludo := coalesce(
    (select split_part(p.full_name, ' ', 1) from public.profiles p where p.id = v_advisor),
    ''
  );

  v_msg := case
    when v_label is not null
      then 'Hola ' || v_saludo || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información.'
    else 'Hola ' || v_saludo || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo.'
  end;
  v_msg := regexp_replace(v_msg, '^Hola , ', 'Hola, ');

  -- 9. Nadie disponible: se muestra el número de respaldo, pero la fila se
  --    escribe igual con status 'unassigned'. Cada una de esas filas es un
  --    cliente que casi se pierde, y sin registrarlas nadie se enteraría.
  if v_advisor is null then
    v_ref := public.web_new_ref_code();

    insert into public.web_contact_requests
      ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
       "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm")
    values (v_ref, p_visitor_token, null, 'unassigned', false, v_source, p_source_path,
            v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb));

    return query select
      v_ref, null::uuid, null::text, null::text, null::text, null::text,
      v_settings.whatsapp_fallback,
      v_msg || ' (Ref: ' || v_ref || ')',
      null::timestamptz, false, true;
    return;
  end if;

  -- 10. Asignación normal.
  v_ref := public.web_new_ref_code();
  v_expires := case when v_direct then null
                    else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end;

  insert into public.web_contact_requests
    ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
     "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm","expires_at")
  values (v_ref, p_visitor_token, v_advisor, 'assigned', v_direct, v_source, p_source_path,
          v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb), v_expires)
  returning id into v_req_id;

  -- El puntero de rotación se mueve ACÁ, no al confirmar: es lo que garantiza
  -- que dos visitantes simultáneos no caigan en la misma persona. Un contacto
  -- directo no lo toca — el asesor que trae su propio tráfico no paga turno.
  if not v_direct then
    update public.web_advisor_queue
       set last_assigned_at = v_now, assigned_total = assigned_total + 1
     where advisor_id = v_advisor;
  end if;

  insert into public.notifications ("recipient_id","type","title","body","ref_table","ref_id")
  values (v_advisor, 'web_contact_assigned',
          case when v_direct then 'Contacto directo desde tu perfil · ' || v_ref
               else 'Te tocó un contacto web · ' || v_ref end,
          coalesce('Sobre: ' || v_label || '. ', '') ||
          case when v_direct then 'Entró por tu página de asesor.'
               else 'Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar que lo contactaste.' end,
          'web_contact_requests', v_req_id);

  insert into public.audit_logs ("action","target_table","target_id","new_data")
  values ('web_contact_assigned', 'web_contact_requests', v_req_id,
          jsonb_build_object('ref_code', v_ref, 'advisor_id', v_advisor,
                             'is_direct', v_direct, 'source', v_source));

  return query
    select v_ref, p.id, p.handle, p.full_name, p.avatar_url, p.public_title,
           p.public_whatsapp, v_msg || ' (Ref: ' || v_ref || ')',
           v_expires, v_direct, false
      from public.profiles p
     where p.id = v_advisor;
end;
$_$;


ALTER FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") IS 'El RPC del botón «Contactar asesor disponible». Devuelve UNA fila con el asesor que atiende y el texto sugerido de WhatsApp. NO devuelve una URL wa.me armada: el número y el mensaje van por separado y el front hace encodeURIComponent — codificar URLs en SQL es frágil y acá no hace falta. Si p_asesor_handle viene, es contacto directo (sin turno, sin vencimiento). es_respaldo = true significa que no había nadie con cupo y el número devuelto es el general.';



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
    "logistics_tax_due_warn_days" integer DEFAULT 2 NOT NULL,
    "logistics_eta_warn_days" integer DEFAULT 3 NOT NULL,
    "logistics_stale_days_default" integer DEFAULT 15 NOT NULL,
    "company_legal_name" "text",
    "company_tax_id" "text",
    "company_address" "text",
    "company_phone" "text",
    "visited_ttl_hours" integer DEFAULT 36 NOT NULL,
    "rates_updated_at" timestamp with time zone,
    CONSTRAINT "app_settings_exchange_mode_chk" CHECK (("quote_exchange_mode" = ANY (ARRAY['official'::"text", 'blue'::"text", 'unified'::"text", 'both'::"text"]))),
    CONSTRAINT "app_settings_logistics_alert_days_chk" CHECK ((("logistics_tax_due_warn_days" >= 0) AND ("logistics_eta_warn_days" >= 0) AND ("logistics_stale_days_default" >= 0))),
    CONSTRAINT "singleton" CHECK (("id" = 1))
);


ALTER TABLE "public"."app_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."app_settings" IS 'Configuración global y constantes de cotización';



COMMENT ON COLUMN "public"."app_settings"."quote_commission" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_documentation" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_fees_percent" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_transfer_percent" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_gasoline_dp_factor" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_sure_percent" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_flete" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_gto_pto" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_gto_garage" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_utility" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_ga_percent" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_iva_percent" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_ice_percent" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_policy_garage_invoice" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_policy_agencia" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_policy_gas_and_sao" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_policy_sales_invoice" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_policy_storage" IS 'Superseded por quote_formula_versions (import_source = usa y china, cada uno con su propio valor desde v1). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_hybrid_export_cost" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."importer_profile_id" IS '"El importador": hereda los leads de un asesor saliente. NULL -> usa owner por antigüedad.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_export_docs" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_crane" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_logistics_commission" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_entry_docs" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_ga_percent" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_iva_percent" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_china_ice_percent" IS 'Superseded por quote_formula_versions (import_source = china). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_exchange_mode" IS 'Modo de tipo de cambio de referencia para el frontend: official | blue | unified | both. unified = un solo dólar (el paralelo/blue_dollar); no distingue oficial de paralelo en el display.';



COMMENT ON COLUMN "public"."app_settings"."quote_unified_dollar" IS 'VESTIGIAL (2026-09-05): reservada para una futura tasa "unificada" propia y distinta de quote_blue_dollar. El modo unified actual NO la usa — reutiliza quote_blue_dollar. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';



COMMENT ON COLUMN "public"."app_settings"."quote_participation_guarantee_percent" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."quote_show_bob" IS 'Default: mostrar u ocultar el total en bolivianos en las cotizaciones nuevas.';



COMMENT ON COLUMN "public"."app_settings"."quote_special_usa_account" IS 'Superseded por quote_formula_versions (import_source = usa). Columna inerte desde 2026-08-27, nadie la lee. Ver docs/formulas-versionadas.md §5.5.';



COMMENT ON COLUMN "public"."app_settings"."logistics_tax_due_warn_days" IS 'Días de anticipación con los que notify_customs_tax_due() avisa del vencimiento del plazo de pago de tributos de una DUI. Default 2: el plazo legal es de 3 días hábiles desde la aceptación, así que avisar a 2 días dejaría al menos un día hábil para actuar. 0 = avisar solo cuando ya venció.';



COMMENT ON COLUMN "public"."app_settings"."logistics_eta_warn_days" IS 'Días de anticipación con los que notify_shipment_eta_due() avisa de la llegada de un embarque todavía no marcado como arribado. Default 3: tiempo razonable para coordinar retiro en destino y evitar almacenaje.';



COMMENT ON COLUMN "public"."app_settings"."logistics_stale_days_default" IS 'Días que un vehículo puede pasar en una fase logística antes de considerarse trabado, cuando vehicle_states.stale_after_days de ese estado es NULL. Default 15, deliberadamente conservador para que la alerta no sea ruido el primer día. Se ajusta con el uso.';



COMMENT ON COLUMN "public"."app_settings"."company_legal_name" IS 'Razón social del negocio, para la cabecera de los comprobantes de venta.';



COMMENT ON COLUMN "public"."app_settings"."company_tax_id" IS 'NIT del negocio. Es el del EMISOR; el del cliente se copia en quote_invoices.customer_tax_id al emitir.';



COMMENT ON COLUMN "public"."app_settings"."company_address" IS 'Dirección que se imprime en el comprobante.';



COMMENT ON COLUMN "public"."app_settings"."company_phone" IS 'Teléfono de contacto que se imprime en el comprobante.';



COMMENT ON COLUMN "public"."app_settings"."visited_ttl_hours" IS 'Horas que dura la marca de "visto" (public.visited_items) antes de
  expirar. Sin pantalla de edicion todavia -- la SELECT-para-todo-
  authenticated ya existente sobre app_settings cubre leerla.';



COMMENT ON COLUMN "public"."app_settings"."rates_updated_at" IS 'Última vez que quote_blue_dollar u quote_official_dollar cambiaron de valor real (IS DISTINCT FROM). Mantenida por trg_app_settings_rates_updated_at, no por update_quote_constants. NULL = sin cambios registrados desde que se agregó la columna (no hacer backfill).';



CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" bigint NOT NULL,
    "action" "public"."log_action" NOT NULL,
    "actor_id" "uuid",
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



CREATE TABLE IF NOT EXISTS "public"."catalog_vehicle_files" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "catalog_vehicle_id" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "filename" "text" NOT NULL,
    "mime_type" "text" NOT NULL,
    "size_bytes" bigint NOT NULL,
    "uploaded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."catalog_vehicle_files" OWNER TO "postgres";


COMMENT ON TABLE "public"."catalog_vehicle_files" IS 'Ficha técnica (imágenes/PDF) de un vehículo del catálogo China. Un archivo = una fila = un objeto en el bucket privado catalog-files, sin dedupe ni borrado suave.';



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
    "is_public" boolean DEFAULT false NOT NULL,
    "public_slug" "text",
    "public_price_usd" numeric(14,2),
    "public_price_note" "text",
    "public_highlight" boolean DEFAULT false NOT NULL,
    "brand" "text",
    "displacement_cc" integer,
    "drivetrain" "public"."catalog_drivetrain",
    "transmission" "public"."transmission_type",
    "body_style" "public"."catalog_body_style",
    "mileage_km" integer,
    CONSTRAINT "catalog_vehicles_brand_not_blank_chk" CHECK ((("brand" IS NULL) OR ("btrim"("brand") <> ''::"text"))),
    CONSTRAINT "catalog_vehicles_condition_chk" CHECK ((("condition" IS NULL) OR ("condition" = ANY (ARRAY['new'::"text", 'used'::"text"])))),
    CONSTRAINT "catalog_vehicles_desc_not_empty" CHECK (("btrim"("description") <> ''::"text")),
    CONSTRAINT "catalog_vehicles_displacement_cc_chk" CHECK ((("displacement_cc" IS NULL) OR ("displacement_cc" > 0))),
    CONSTRAINT "catalog_vehicles_mileage_km_chk" CHECK ((("mileage_km" IS NULL) OR ("mileage_km" >= 0))),
    CONSTRAINT "catalog_vehicles_year_chk" CHECK ((("year" IS NULL) OR (("year" >= 1900) AND ("year" <= 2100))))
);


ALTER TABLE "public"."catalog_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."catalog_vehicles" IS 'Vehículos del catálogo China por categoría. "description" es el nombre largo usado al cotizar; "purchase_price_china" prellena el precio de compra.';



COMMENT ON COLUMN "public"."catalog_vehicles"."condition" IS 'new | used (nuevo | usado). NULL = sin especificar.';



COMMENT ON COLUMN "public"."catalog_vehicles"."year" IS 'Año del modelo (opcional).';



COMMENT ON COLUMN "public"."catalog_vehicles"."fuel_type" IS 'gasoline | hybrid | plugin_hybrid | diesel | electric | other | gnv | glp | hidrogeno.';



COMMENT ON COLUMN "public"."catalog_vehicles"."custom_fields" IS 'Campos personalizados libres { etiqueta: valor }.';



COMMENT ON COLUMN "public"."catalog_vehicles"."is_public" IS 'Default FALSE, al revés que vehicles: el catálogo China arrastra fob_usd y purchase_price_china (costo puro), así que se publica de a uno y a conciencia. Ninguna vista de web expone esas dos columnas, pero el default conservador es la segunda red.';



COMMENT ON COLUMN "public"."catalog_vehicles"."public_price_usd" IS 'Precio de venta al público en USD. NO confundir con fob_usd ni purchase_price_china, que son costo y jamás salen de public.';



COMMENT ON COLUMN "public"."catalog_vehicles"."brand" IS 'Marca (ej. BYD, Geely). Nullable: filas viejas no la tienen.';



COMMENT ON COLUMN "public"."catalog_vehicles"."displacement_cc" IS 'Cilindrada del motor en cc. NULL en eléctricos y en filas sin dato.';



COMMENT ON COLUMN "public"."catalog_vehicles"."drivetrain" IS 'delantera | trasera | awd | 4x4 | 6x6 | otra.';



COMMENT ON COLUMN "public"."catalog_vehicles"."transmission" IS 'automatic | manual | cvt | other | robotizada | secuencial. Mismo enum que vehicles.transmission y office_vehicles.transmission.';



COMMENT ON COLUMN "public"."catalog_vehicles"."body_style" IS 'auto | crossover | vagoneta | vagoneta_grande | camioneta | camioneta_grande | camion | tracto_camion | utv | atv | motocicleta.';



COMMENT ON COLUMN "public"."catalog_vehicles"."mileage_km" IS 'Kilometraje. "Solo si es usado" es regla de formulario, no CHECK: hay filas usadas viejas que podrían violarlo.';



CREATE TABLE IF NOT EXISTS "public"."chat_conversation_members" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "member_id" "uuid" NOT NULL,
    "last_read_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."chat_conversation_members" OWNER TO "postgres";


COMMENT ON TABLE "public"."chat_conversation_members" IS 'Membresia: es el eje de TODA la RLS del chat. Sin updated_at ni trigger a
  proposito -- su unica columna mutable ya es un timestamp, igual que
  event_recipients. Los no-leidos se calculan contra last_read_at (mensajes
  con created_at > last_read_at y sender_id <> member_id); last_read_at NULL
  significa que nunca abrio la conversacion.
  ATENCION: authenticated tiene UPDATE solo sobre last_read_at, por GRANT de
  columna mas abajo -- no es decorativo, ver el comentario de ese bloque.';



CREATE TABLE IF NOT EXISTS "public"."chat_conversations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "kind" "text" NOT NULL,
    "name" "text",
    "is_everyone" boolean DEFAULT false NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "chat_conversations_everyone_is_group_chk" CHECK (((NOT "is_everyone") OR ("kind" = 'group'::"text"))),
    CONSTRAINT "chat_conversations_kind_chk" CHECK (("kind" = ANY (ARRAY['group'::"text", 'direct'::"text"]))),
    CONSTRAINT "chat_conversations_name_chk" CHECK (((("kind" = 'group'::"text") AND ("name" IS NOT NULL) AND ("btrim"("name") <> ''::"text")) OR (("kind" = 'direct'::"text") AND ("name" IS NULL))))
);


ALTER TABLE "public"."chat_conversations" OWNER TO "postgres";


COMMENT ON TABLE "public"."chat_conversations" IS 'Conversaciones del chat interno. kind = group (con nombre) o direct (sin
  nombre: se rotula con la otra persona). El invariante "direct implica
  exactamente 2 miembros" NO es expresable como CHECK -- vive en la capa de
  aplicacion, junto con la dedup de directos. Esta migracion no siembra
  ninguna conversacion.';



COMMENT ON COLUMN "public"."chat_conversations"."is_everyone" IS 'La conversacion cuya audiencia ES toda la empresa ("Equipo completo"). El
  prototipo la resuelve hardcodeando c.id === "equipo" en visib (linea 616), y
  eso NO es un atajo arbitrario: en esa misma linea, logistica con TODOS sus
  miembros marcados da selected, no public. Lo que la distingue no es el
  nombre sino que su audiencia es todo el mundo, y eso no se puede recomputar
  desde las filas de membresia -- un grupo que hoy contiene a todos no es lo
  mismo que un grupo que SIGNIFICA todos (manana entra alguien nuevo). Sin
  esta columna la app tendria que hardcodear un uuid o buscar por name. La
  regla que habilita, del lado de la app: visibility = is_everyone && todos
  marcados ? public : selected. A lo sumo una fila la lleva (indice unico
  parcial), y solo puede ser un grupo.
  SOLO admin/owner puede dejarla en true, en INSERT o en UPDATE
  (20260904020000_chat_is_everyone_role_gate.sql) -- si no, el GRANT UPDATE
  (name, is_everyone) que la vuelve escribible por cualquier authenticated
  hubiera dejado a cualquier asesor quedarse con el unico slot para siempre.
  NINGUNA migracion siembra esta fila: la crea una accion futura
  admin/owner-only (capa de actions/, todavia sin construir), y el gate de
  rol de esta migracion es lo que protege ese slot mientras tanto.';



CREATE TABLE IF NOT EXISTS "public"."chat_messages" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "conversation_id" "uuid" NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "kind" "text" DEFAULT 'text'::"text" NOT NULL,
    "body" "text",
    "event_id" "uuid",
    "task_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "vehicle_id" "uuid",
    "lead_id" "uuid",
    "quote_id" "uuid",
    "reply_to_message_id" "uuid",
    CONSTRAINT "chat_messages_kind_chk" CHECK (("kind" = ANY (ARRAY['text'::"text", 'event'::"text", 'task'::"text", 'vehicle'::"text", 'lead'::"text", 'quote'::"text"]))),
    CONSTRAINT "chat_messages_payload_chk" CHECK (((("kind" = 'text'::"text") AND ("body" IS NOT NULL) AND ("btrim"("body") <> ''::"text") AND ("event_id" IS NULL) AND ("task_id" IS NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL) AND ("quote_id" IS NULL)) OR (("kind" = 'event'::"text") AND ("body" IS NULL) AND ("event_id" IS NOT NULL) AND ("task_id" IS NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL) AND ("quote_id" IS NULL)) OR (("kind" = 'task'::"text") AND ("body" IS NULL) AND ("event_id" IS NULL) AND ("task_id" IS NOT NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL) AND ("quote_id" IS NULL)) OR (("kind" = 'vehicle'::"text") AND ("body" IS NULL) AND ("event_id" IS NULL) AND ("task_id" IS NULL) AND ("vehicle_id" IS NOT NULL) AND ("lead_id" IS NULL) AND ("quote_id" IS NULL)) OR (("kind" = 'lead'::"text") AND ("body" IS NULL) AND ("event_id" IS NULL) AND ("task_id" IS NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NOT NULL) AND ("quote_id" IS NULL)) OR (("kind" = 'quote'::"text") AND ("body" IS NULL) AND ("event_id" IS NULL) AND ("task_id" IS NULL) AND ("vehicle_id" IS NULL) AND ("lead_id" IS NULL) AND ("quote_id" IS NOT NULL)))),
    CONSTRAINT "chat_messages_reply_not_self_chk" CHECK ((("reply_to_message_id" IS NULL) OR ("reply_to_message_id" <> "id")))
);


ALTER TABLE "public"."chat_messages" OWNER TO "postgres";


COMMENT ON TABLE "public"."chat_messages" IS 'Mensajes. kind = text (body con el texto) o event/task/vehicle/lead/quote
  (body NULL y la FK correspondiente poblada). chat_messages_payload_chk hace
  estructural que el tipo se corresponda con cual de las cinco FK esta
  poblada -- ver el comentario original de 20260904010000 para el porque de
  body NULL en una ficha, kind NOT NULL, y las FK en RESTRICT.
  vehicle_id/lead_id/quote_id (20260905040000) NO tienen la mitad (C) que
  event_id/task_id sí tienen (can_access_event/can_access_task): no existe
  ningun can_access_vehicle/can_access_lead/can_access_quote derivado de este
  chat, a proposito -- el alcance de lectura de esos tres dominios es
  exclusivamente el suyo, nunca el del chat. Solo tienen (A): el WITH CHECK de
  "chat_messages: insertar" exige que el remitente ya alcance la fila por sus
  reglas propias. Ver la cabecera de 20260905040000.';



COMMENT ON COLUMN "public"."chat_messages"."reply_to_message_id" IS 'Mensaje citado por esta respuesta, si la hay. Ortogonal a kind -- NO
  entra en chat_messages_payload_chk: no forma parte de "cuál de las FK del
  tipo está poblada", es un puntero aparte que puede acompañar a cualquier
  kind. Gate estructural: reply_target_in_conversation() en el WITH CHECK de
  "chat_messages: insertar" (más abajo) exige que la fila citada pertenezca
  a la MISMA conversación -- sin esto, cualquier miembro de un chat propio
  podría citar un mensaje de una conversación ajena y filtrar su contenido a
  su propio grupo, igual que el incidente que cerró 20260904070000 para
  fichas de evento/tarea. NO se agrega a la lista de columnas de
  GRANT UPDATE (body) de más abajo (§10 de 20260904010000): una respuesta no
  se re-apunta a otro mensaje después de enviada, solo se escribe al
  insertar.';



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
    "is_public_profile" boolean DEFAULT false NOT NULL,
    "public_title" "text",
    "public_whatsapp" "text",
    "public_specialties" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "public_started_at" "date",
    "public_sort_order" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "handle_format" CHECK (("handle" ~ '^[a-z0-9_-]{3,50}$'::"text")),
    CONSTRAINT "profiles_public_whatsapp_chk" CHECK ((("public_whatsapp" IS NULL) OR ("public_whatsapp" ~ '^\+?[0-9]{8,15}$'::"text")))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON TABLE "public"."profiles" IS 'Perfiles de usuarios internos (asesores, admins, dueño)';



COMMENT ON COLUMN "public"."profiles"."is_public_profile" IS 'Default false: nadie aparece en la web hasta que lo decide. Para salir publicado hace falta ADEMÁS handle no nulo, is_active, no is_blocked y role = advisor (ver web.asesores).';



COMMENT ON COLUMN "public"."profiles"."public_whatsapp" IS 'Número al que apunta el botón de contacto de la web, en formato internacional. Deliberadamente separado de profiles.phone (interno) y de social_wa (que puede ser una URL): el número que se publica a internet es una decisión distinta del teléfono de contacto interno.';



COMMENT ON COLUMN "public"."profiles"."public_started_at" IS 'Desde cuándo trabaja en la importadora. Alimenta el "N años acompañando importaciones" de su perfil público. Es prueba social verificable, no un texto libre.';



CREATE OR REPLACE VIEW "public"."chat_conversation_summaries" WITH ("security_invoker"='true') AS
 SELECT "c"."id",
    "c"."kind",
    "c"."name",
    "c"."is_everyone",
    "c"."created_by",
    "c"."created_at",
    "counterpart"."member_id" AS "counterpart_id",
    "counterpart"."full_name" AS "counterpart_name",
    "last_msg"."id" AS "last_message_id",
    "last_msg"."kind" AS "last_message_kind",
    "last_msg"."body" AS "last_message_body",
    "last_msg"."sender_id" AS "last_message_sender_id",
    "last_msg"."created_at" AS "last_message_created_at",
    COALESCE("last_msg"."created_at", "c"."created_at") AS "last_activity_at",
    COALESCE("unread"."unread_count", (0)::bigint) AS "unread_count"
   FROM (((("public"."chat_conversations" "c"
     LEFT JOIN LATERAL ( SELECT "cm"."member_id",
            "p"."full_name"
           FROM ("public"."chat_conversation_members" "cm"
             JOIN "public"."profiles" "p" ON (("p"."id" = "cm"."member_id")))
          WHERE (("cm"."conversation_id" = "c"."id") AND ("cm"."member_id" <> "auth"."uid"()))
         LIMIT 1) "counterpart" ON (("c"."kind" = 'direct'::"text")))
     LEFT JOIN LATERAL ( SELECT "m"."id",
            "m"."kind",
            "m"."body",
            "m"."sender_id",
            "m"."created_at"
           FROM "public"."chat_messages" "m"
          WHERE (("m"."conversation_id" = "c"."id") AND ("m"."deleted_at" IS NULL))
          ORDER BY "m"."created_at" DESC
         LIMIT 1) "last_msg" ON (true))
     JOIN LATERAL ( SELECT "cm"."last_read_at"
           FROM "public"."chat_conversation_members" "cm"
          WHERE (("cm"."conversation_id" = "c"."id") AND ("cm"."member_id" = "auth"."uid"()))) "my_membership" ON (true))
     LEFT JOIN LATERAL ( SELECT "count"(*) AS "unread_count"
           FROM "public"."chat_messages" "m"
          WHERE (("m"."conversation_id" = "c"."id") AND ("m"."deleted_at" IS NULL) AND ("m"."sender_id" <> "auth"."uid"()) AND (("my_membership"."last_read_at" IS NULL) OR ("m"."created_at" > "my_membership"."last_read_at")))) "unread" ON (true));


ALTER VIEW "public"."chat_conversation_summaries" OWNER TO "postgres";


COMMENT ON VIEW "public"."chat_conversation_summaries" IS '"Mis conversaciones" para el sidebar del chat: una fila por conversación
  donde auth.uid() es miembro ACTUAL (el JOIN LATERAL de my_membership es
  INNER, no LEFT -- ver 20260904050000). Antes de ese cambio, la rama
  created_by de "chat_conversations: leer" dejaba ver conversaciones donde
  el usuario ya no es miembro (las creó y después se fue), vacías para
  siempre porque el resto de las lecturas sí exige membresía real. Nombre
  del otro miembro para directos, preview del último mensaje y no-leídos ya
  calculados. security_invoker = true, mismo molde que leads_safe: un dato
  de seguimiento que depende de quién lee necesita RLS correlacionada, no
  una copia DEFINER. Se consulta entera (sin paginar): es la excepción de
  "vista pre-agregada" que CLAUDE.md documenta frente a la regla de acotar
  querys de seguimiento a los ids de una página -- acá no hay página, hay un
  conjunto ya chico por RLS + membresía real.';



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


CREATE TABLE IF NOT EXISTS "public"."customs_declaration_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "declaration_id" "uuid" NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "added_by" "uuid",
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "removed_at" timestamp with time zone
);


ALTER TABLE "public"."customs_declaration_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."customs_declaration_vehicles" IS 'Vehículos amparados por una DUI. Espejo exacto de shipment_vehicles: removed_at = soft-removal, para sacar un vehículo de la declaración sin perder el historial de que estuvo ahí.';



CREATE TABLE IF NOT EXISTS "public"."customs_declarations" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "dui_number" "text",
    "aforo_channel" "text",
    "accepted_at" "date",
    "tax_due_date" "date",
    "broker_company_id" "uuid",
    "customs_warehouse" "text",
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customs_declarations_aforo_chk" CHECK ((("aforo_channel" IS NULL) OR ("aforo_channel" = ANY (ARRAY['green'::"text", 'yellow'::"text", 'red'::"text"]))))
);


ALTER TABLE "public"."customs_declarations" OWNER TO "postgres";


COMMENT ON TABLE "public"."customs_declarations" IS 'Declaración Única de Importación (DUI) como dato estructurado. Una DUI puede amparar varios vehículos (ver customs_declaration_vehicles). Deliberadamente delgada: el archivo de la DUI va en vehicle_documents, los tributos y honorarios del despachante en vehicle_expenses, y el avance del trámite en vehicle_states. Acá solo vive lo que no tiene otro lugar.';



COMMENT ON COLUMN "public"."customs_declarations"."dui_number" IS 'Número de DUI asignado por la Aduana. Nullable: la fila puede crearse mientras el trámite está en curso y el número todavía no salió. Único entre las que sí lo tienen (índice parcial).';



COMMENT ON COLUMN "public"."customs_declarations"."aforo_channel" IS 'Canal de aforo asignado: green (verde, levante directo), yellow (amarillo, revisión documental), red (rojo, reconocimiento físico). Nullable hasta que la Aduana lo asigna. Determina cuánto se demora y cuánto almacenaje se paga.';



COMMENT ON COLUMN "public"."customs_declarations"."accepted_at" IS 'Fecha de aceptación de la declaración por la Aduana. Es el hecho que arranca el plazo de pago de tributos.';



COMMENT ON COLUMN "public"."customs_declarations"."tax_due_date" IS 'Fecha límite de pago de los tributos aduaneros (3 días hábiles desde la aceptación). Se guarda como fecha calculada y no se deriva de accepted_at en tiempo de lectura porque los días hábiles dependen de feriados que el sistema no modela. Alimenta la alerta de mayor valor del módulo: vencerla cuesta multas y almacenaje.';



COMMENT ON COLUMN "public"."customs_declarations"."broker_company_id" IS 'Despachante de aduana interviniente (contact_companies). Sus honorarios NO van acá: son un vehicle_expenses con categoría "Despachante de aduana".';



COMMENT ON COLUMN "public"."customs_declarations"."customs_warehouse" IS 'Recinto aduanero donde está la mercadería. Texto libre y no FK: no existe catálogo de recintos en el proyecto y crear uno para un campo informativo sería más superficie que valor.';



CREATE TABLE IF NOT EXISTS "public"."document_types" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "document_types_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."document_types" OWNER TO "postgres";


COMMENT ON TABLE "public"."document_types" IS 'Catálogo de tipos de documento del ciclo logístico (título, BL, MIC/DTA, DUI, RUAT, evidencia fotográfica...). Gestionable por admin/owner.';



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



CREATE OR REPLACE VIEW "public"."events_agenda" WITH ("security_invoker"='true') AS
 SELECT "id",
    "title",
    "description",
    "starts_at",
    "ends_at",
    "location",
    "status",
    "created_by",
    "updated_by",
    "deleted_at",
    "created_at",
    "updated_at",
    "visibility"
   FROM "public"."events" "e"
  WHERE "public"."can_see_event_directly"("id");


ALTER VIEW "public"."events_agenda" OWNER TO "postgres";


COMMENT ON VIEW "public"."events_agenda" IS 'Los eventos que van en LA AGENDA PERSONAL del usuario actual: las cuatro
  ramas historicas de "events: leer" (creador / admin-owner / public /
  selected+destinatario), SIN la quinta (can_access_event, 20260904060000),
  que existe para que se pueda abrir la ficha de un evento en el chat y no
  para meter ese evento en el calendario de todos los miembros de la
  conversacion.
  security_invoker = true: corre con la RLS y los privilegios de quien
  consulta, asi que "events: leer" se sigue aplicando debajo y esta vista solo
  puede QUITAR filas, nunca agregar -- mismo molde que leads_safe y
  chat_conversation_summaries.
  Reusa can_see_event_directly (20260904070000) en vez de repetir las cuatro
  ramas: es la MISMA pregunta que el gate de "chat_messages: insertar", una
  sola definicion para los dos usos.
  Quien quiera el alcance completo de lectura (incluida la ficha del chat)
  consulta `events` directo, como hace chat/queries/chat-messages.ts.
  OJO con el SELECT e.*: la lista de columnas queda CONGELADA en el CREATE
  VIEW. Si se agrega una columna a events hay que volver a correr este CREATE
  OR REPLACE VIEW, o la vista se queda sin ella mientras el tipo generado y el
  alias AgendaEventRow (src/types/database.ts) siguen diciendo que esta.';



CREATE TABLE IF NOT EXISTS "public"."expense_categories" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "expense_categories_name_not_empty" CHECK (("btrim"("name") <> ''::"text"))
);


ALTER TABLE "public"."expense_categories" OWNER TO "postgres";


COMMENT ON TABLE "public"."expense_categories" IS 'Catálogo de categorías de gasto real del vehículo (grúa, flete, chapería mano de obra/repuestos, despachante, tributos...). Gestionable por admin/owner.';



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



CREATE TABLE IF NOT EXISTS "public"."invoice_counters" (
    "series" "text" NOT NULL,
    "last_number" integer DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "invoice_counters_last_number_chk" CHECK (("last_number" >= 0)),
    CONSTRAINT "invoice_counters_series_not_empty" CHECK (("btrim"("series") <> ''::"text"))
);


ALTER TABLE "public"."invoice_counters" OWNER TO "postgres";


COMMENT ON TABLE "public"."invoice_counters" IS 'Último número emitido por serie de facturación. Tabla y no sequence: una sequence deja huecos al hacer rollback, y en una numeración fiscal un hueco es un problema.';



CREATE TABLE IF NOT EXISTS "public"."lead_phones" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "lead_id" "uuid" NOT NULL,
    "phone" "text" NOT NULL,
    "label" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."lead_phones" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_phones" IS 'Teléfonos auxiliares del lead (sin restricción de unicidad)';



CREATE TABLE IF NOT EXISTS "public"."lead_portal_access" (
    "lead_id" "uuid" NOT NULL,
    "access_code" "text" NOT NULL,
    "password_hash" "text" NOT NULL,
    "is_enabled" boolean DEFAULT true NOT NULL,
    "must_change_password" boolean DEFAULT true NOT NULL,
    "failed_attempts" integer DEFAULT 0 NOT NULL,
    "locked_until" timestamp with time zone,
    "last_login_at" timestamp with time zone,
    "granted_by" "uuid",
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "revoked_by" "uuid",
    "revoked_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "lead_portal_access_attempts_chk" CHECK (("failed_attempts" >= 0)),
    CONSTRAINT "lead_portal_access_code_format_chk" CHECK (("access_code" ~ '^IPV-[2-9A-HJ-NP-Z]{5}$'::"text"))
);


ALTER TABLE "public"."lead_portal_access" OWNER TO "postgres";


COMMENT ON TABLE "public"."lead_portal_access" IS 'Una fila por cliente con acceso al portal. Un lead sin fila acá simplemente no tiene portal — no hay estado intermedio. La clave se guarda con bcrypt (extensions.crypt + gen_salt(''bf'')): ni el dueño de la empresa puede leerla, solo reemplazarla.';



COMMENT ON COLUMN "public"."lead_portal_access"."access_code" IS 'El "usuario" del cliente: IPV-XXXXX con alfabeto sin I, O, 0 ni 1, porque se dicta por WhatsApp o por teléfono. No es secreto por sí solo — la clave es la que protege.';



COMMENT ON COLUMN "public"."lead_portal_access"."must_change_password" IS 'true tras el alta y tras cada reseteo: el asesor eligió esa clave y la dictó por WhatsApp, así que la sabe una segunda persona. El portal obliga a cambiarla en el primer ingreso.';



COMMENT ON COLUMN "public"."lead_portal_access"."locked_until" IS 'Bloqueo temporal tras 5 intentos fallidos. Protege contra fuerza bruta sobre un espacio de códigos que es chico a propósito (se dicta por teléfono). Sin esto, el código corto sería una debilidad real.';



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
    "is_public" boolean DEFAULT true NOT NULL,
    "public_slug" "text",
    "public_price_usd" numeric(14,2),
    "public_price_note" "text",
    "public_highlight" boolean DEFAULT false NOT NULL,
    "platform" "public"."auction_platform",
    "brand" "text",
    "model" "text",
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



COMMENT ON COLUMN "public"."vehicles"."is_public" IS 'Default true: el inventario de subasta se publica por defecto y se oculta la excepción. Publicar de verdad exige ADEMÁS que el estado actual del vehículo tenga vehicle_states.is_public_listing = true — así un vehículo que ya es de un cliente desaparece de la web solo con avanzar de estado, sin que nadie tenga que acordarse de despublicarlo.';



COMMENT ON COLUMN "public"."vehicles"."public_slug" IS 'Slug inmutable para la URL pública. Lo genera trg_vehicles_public_slug al insertar y NO se regenera al renombrar: un enlace compartido tiene que seguir vivo.';



COMMENT ON COLUMN "public"."vehicles"."public_price_usd" IS 'Precio "puesto en Bolivia" que se muestra en la web, en USD. NULL = la ficha dice "Cotizar" en vez de un número (que es lo correcto mientras la subasta esté abierta). No se calcula solo: lo escribe un asesor o admin. El enganche con el motor de fórmulas versionadas (quote_formula_versions) queda para una fase 2 — ver docs/web-publica.md.';



COMMENT ON COLUMN "public"."vehicles"."public_highlight" IS 'Lo pone en la franja de destacados de la portada. Es una decisión editorial, no un cálculo.';



COMMENT ON COLUMN "public"."vehicles"."platform" IS 'Plataforma de subasta de origen (copart | iaai). NULL = sin evidencia suficiente para determinarla (fila legada sin source_url reconocible, o alta manual sin link) — deliberado, no se adivina.';



COMMENT ON COLUMN "public"."vehicles"."brand" IS 'Marca. Se llena sola desde `name` con el trigger trg_vehicles_marca_modelo, y se puede corregir a mano: una corrección manual nunca se pisa (el trigger solo escribe cuando la columna está en NULL).';



COMMENT ON COLUMN "public"."vehicles"."model" IS 'Modelo. Mismo criterio que brand.';



CREATE OR REPLACE VIEW "public"."logistics_state_spans" WITH ("security_invoker"='on') AS
 SELECT "h"."vehicle_id",
    "h"."to_state_id" AS "state_id",
    "h"."changed_at" AS "entered_at",
    "lead"("h"."changed_at") OVER "w" AS "exited_at",
    ("lead"("h"."changed_at") OVER "w" IS NULL) AS "is_open",
    (EXTRACT(epoch FROM (COALESCE("lead"("h"."changed_at") OVER "w", "now"()) - "h"."changed_at")) / 86400.0) AS "duration_days"
   FROM ("public"."vehicle_state_history" "h"
     JOIN "public"."vehicles" "v" ON (("v"."id" = "h"."vehicle_id")))
  WHERE ("v"."deleted_at" IS NULL)
  WINDOW "w" AS (PARTITION BY "h"."vehicle_id" ORDER BY "h"."changed_at", "h"."id");


ALTER VIEW "public"."logistics_state_spans" OWNER TO "postgres";


COMMENT ON VIEW "public"."logistics_state_spans" IS 'Una fila por ESTADÍA: cada tránsito de vehicle_state_history emparejado con el siguiente del mismo vehículo (LEAD). El último tramo de cada vehículo queda abierto (is_open) y se mide contra now(). Excluye vehículos con deleted_at. Paso intermedio de logistics_state_durations — no consultar desde la app: devuelve el historial entero.';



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
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "is_logistics_phase" boolean DEFAULT false NOT NULL,
    "stale_after_days" integer,
    "is_public_listing" boolean DEFAULT false NOT NULL,
    "is_client_visible" boolean DEFAULT false NOT NULL,
    "client_label" "text",
    "client_description" "text",
    CONSTRAINT "vehicle_states_stale_after_days_chk" CHECK ((("stale_after_days" IS NULL) OR ("stale_after_days" >= 0)))
);


ALTER TABLE "public"."vehicle_states" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_states" IS 'Estados del ciclo de vida de vehículos, configurables por el dueño';



COMMENT ON COLUMN "public"."vehicle_states"."is_active" IS 'false = estado jubilado: no puede elegirse como destino de una transición (ni en change_vehicle_state() ni en la UI), pero sigue siendo legible y sigue siendo válido como estado actual de vehículos históricos.';



COMMENT ON COLUMN "public"."vehicle_states"."is_logistics_phase" IS 'true = el estado es una fase del proceso de importación (origen → marítimo → Chile → nacionalización → patio), y por lo tanto una columna candidata del tablero de operaciones. NO responde "¿se muestra hoy?": el tablero combina esta bandera con is_active (estado vigente) y not is_final (todavía hay algo que destrabar). Los estados comerciales posteriores a la entrega física (Reservado → Entregado), los finales (Subasta perdida, Cancelado) y los previos al remate (En subasta, Pendiente de resultado) van en false.';



COMMENT ON COLUMN "public"."vehicle_states"."stale_after_days" IS 'Días que un vehículo puede permanecer en ESTE estado antes de que notify_stalled_logistics_vehicles() lo reporte como trabado. NULL = usar app_settings.logistics_stale_days_default (caso normal). 0 = nunca alertar por este estado (opt-out explícito). N > 0 = umbral propio. Solo tiene efecto sobre estados con is_logistics_phase = true, is_active = true y is_final = false: la alerta no mira los demás.';



COMMENT ON COLUMN "public"."vehicle_states"."is_public_listing" IS 'true = un vehículo en este estado puede aparecer en la web pública. Default false a propósito: si mañana alguien agrega un estado nuevo, ese estado NO filtra vehículos a internet hasta que alguien lo decida explícitamente.';



COMMENT ON COLUMN "public"."vehicle_states"."is_client_visible" IS 'true = esta fase aparece en la línea de tiempo del portal. Default false: un estado nuevo no se filtra al cliente hasta que alguien lo decida.';



COMMENT ON COLUMN "public"."vehicle_states"."client_label" IS 'Cómo se llama esta fase PARA EL CLIENTE. El nombre interno puede ser "En yarda Anai" o "Esperando título ZAC" — jerga que al cliente no le dice nada y que además revela con qué proveedores trabaja la empresa. Acá va "En camino al puerto". NULL = se usa el nombre interno (y conviene revisarlo).';



COMMENT ON COLUMN "public"."vehicle_states"."client_description" IS 'Una o dos frases explicando qué está pasando y qué sigue. Es la diferencia entre un portal que tranquiliza y uno que genera más llamadas al asesor.';



CREATE OR REPLACE VIEW "public"."logistics_state_durations" WITH ("security_invoker"='on') AS
 WITH "agg" AS (
         SELECT "sp"."state_id",
            "count"(*) FILTER (WHERE (NOT "sp"."is_open")) AS "closed_spans",
            "count"(*) FILTER (WHERE "sp"."is_open") AS "open_spans",
            "avg"("sp"."duration_days") FILTER (WHERE (NOT "sp"."is_open")) AS "avg_days",
            "percentile_cont"((0.5)::double precision) WITHIN GROUP (ORDER BY (("sp"."duration_days")::double precision)) FILTER (WHERE (NOT "sp"."is_open")) AS "median_days",
            "percentile_cont"((0.9)::double precision) WITHIN GROUP (ORDER BY (("sp"."duration_days")::double precision)) FILTER (WHERE (NOT "sp"."is_open")) AS "p90_days",
            "max"("sp"."duration_days") FILTER (WHERE (NOT "sp"."is_open")) AS "max_days"
           FROM "public"."logistics_state_spans" "sp"
          GROUP BY "sp"."state_id"
        )
 SELECT "s"."id" AS "state_id",
    "s"."name" AS "state_name",
    "s"."sort_order",
    "s"."color",
    "s"."stale_after_days",
    "s"."is_logistics_phase",
    "s"."is_active",
    COALESCE("a"."closed_spans", (0)::bigint) AS "closed_spans",
    COALESCE("a"."open_spans", (0)::bigint) AS "open_spans",
    "round"("a"."avg_days", 2) AS "avg_days",
    "round"(("a"."median_days")::numeric, 2) AS "median_days",
    "round"(("a"."p90_days")::numeric, 2) AS "p90_days",
    "round"("a"."max_days", 2) AS "max_days"
   FROM ("public"."vehicle_states" "s"
     LEFT JOIN "agg" "a" ON (("a"."state_id" = "s"."id")));


ALTER VIEW "public"."logistics_state_durations" OWNER TO "postgres";


COMMENT ON VIEW "public"."logistics_state_durations" IS 'Métrica #3 del panel de logística: duración por etapa. Una fila por estado de vehicle_states (cardinalidad fija, no crece con los vehículos). Los estadísticos (avg/median/p90/max en DÍAS) cubren solo estadías CERRADAS; las abiertas se cuentan en open_spans. stale_after_days viene del estado y es la marca de referencia contra la que se lee el promedio. Excluye vehículos con deleted_at y vehículos sin ninguna fila de historial.';



CREATE TABLE IF NOT EXISTS "public"."shipment_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "shipment_id" "uuid" NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "added_by" "uuid",
    "added_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "removed_at" timestamp with time zone
);


ALTER TABLE "public"."shipment_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipment_vehicles" IS 'Vehículos consolidados en un embarque. removed_at = soft-removal: sacar un vehículo del embarque sin perder el historial de que estuvo ahí.';



CREATE TABLE IF NOT EXISTS "public"."vehicle_documents" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "document_type_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "storage_path" "text",
    "url" "text",
    "filename" "text",
    "mime_type" "text",
    "size_bytes" bigint,
    "issued_at" "date",
    "received_at" "date",
    "notes" "text",
    "uploaded_by" "uuid",
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "deleted_by" "uuid",
    "is_client_visible" boolean DEFAULT false NOT NULL,
    CONSTRAINT "vehicle_documents_status_chk" CHECK (("status" = ANY (ARRAY['pending'::"text", 'uploaded'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."vehicle_documents" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_documents" IS 'Documentos del ciclo logístico de un vehículo. Sin índice único por (vehicle_id, document_type_id): un mismo tipo puede recargarse tras un rechazo y se conserva el historial de intentos. El "vigente" es el approved más reciente.';



COMMENT ON COLUMN "public"."vehicle_documents"."status" IS 'pending (esperado, sin archivo) | uploaded (cargado, sin revisar) | approved (aprobado; es el único estado que satisface un requisito bloqueante) | rejected.';



COMMENT ON COLUMN "public"."vehicle_documents"."storage_path" IS 'Ruta en el bucket privado vehicle-files. Null mientras status = pending.';



COMMENT ON COLUMN "public"."vehicle_documents"."deleted_at" IS 'Soft delete, mismo patrón que vehicle_expenses/vehicle_payments. Una fila borrada no se lista y NO satisface requisitos bloqueantes en change_vehicle_state(). El objeto de Storage referenciado por storage_path NUNCA se borra: puede estar compartido por varios vehículos (documento común de embarque). Limpiar huérfanos es una tarea de mantenimiento aparte.';



COMMENT ON COLUMN "public"."vehicle_documents"."deleted_by" IS 'Quién borró la fila. Existe porque vehicle_documents no tiene updated_by donde registrar al actor (uploaded_by y reviewed_by son otros dos), a diferencia de vehicle_expenses.';



COMMENT ON COLUMN "public"."vehicle_documents"."is_client_visible" IS 'Muestra este documento en el portal. El portal expone nombre, tipo y fecha — NUNCA la URL ni el storage_path: los buckets vehicle-files y quote-files son privados y se sirven con createSignedUrl() desde el servidor, previa verificación de la sesión del cliente.';



CREATE OR REPLACE VIEW "public"."logistics_vehicles" WITH ("security_invoker"='on') AS
 SELECT "v"."id",
    "v"."lot",
    "v"."name",
    "v"."vin",
    "v"."year",
    "v"."current_state_id",
    "v"."current_lead_id",
    "v"."created_by",
    "v"."created_at",
    "v"."deleted_at",
    COALESCE("h"."changed_at", "v"."created_at") AS "state_entered_at",
    "sv"."shipment_id" AS "active_shipment_id",
    "cv"."declaration_id" AS "active_declaration_id",
    "cd"."aforo_channel" AS "active_declaration_aforo",
    COALESCE("pd"."pending_docs_count", (0)::bigint) AS "pending_docs_count"
   FROM ((((("public"."vehicles" "v"
     LEFT JOIN LATERAL ( SELECT "hh"."changed_at"
           FROM "public"."vehicle_state_history" "hh"
          WHERE (("hh"."vehicle_id" = "v"."id") AND ("hh"."to_state_id" = "v"."current_state_id"))
          ORDER BY "hh"."changed_at" DESC
         LIMIT 1) "h" ON (true))
     LEFT JOIN LATERAL ( SELECT "ssv"."shipment_id"
           FROM "public"."shipment_vehicles" "ssv"
          WHERE (("ssv"."vehicle_id" = "v"."id") AND ("ssv"."removed_at" IS NULL))
         LIMIT 1) "sv" ON (true))
     LEFT JOIN LATERAL ( SELECT "ccv"."declaration_id"
           FROM "public"."customs_declaration_vehicles" "ccv"
          WHERE (("ccv"."vehicle_id" = "v"."id") AND ("ccv"."removed_at" IS NULL))
         LIMIT 1) "cv" ON (true))
     LEFT JOIN "public"."customs_declarations" "cd" ON (("cd"."id" = "cv"."declaration_id")))
     LEFT JOIN LATERAL ( SELECT "count"(*) AS "pending_docs_count"
           FROM "public"."vehicle_documents" "vd"
          WHERE (("vd"."vehicle_id" = "v"."id") AND ("vd"."status" = 'uploaded'::"text") AND ("vd"."deleted_at" IS NULL))) "pd" ON (true));


ALTER VIEW "public"."logistics_vehicles" OWNER TO "postgres";


COMMENT ON VIEW "public"."logistics_vehicles" IS 'Proyección de vehículos para la lista paginada y el tablero de /logistica: columnas del vehículo mas state_entered_at (última entrada al estado actual, con fallback a created_at), embarque y declaración activos, canal de aforo y conteo de documentos por revisar. Sin filtros: eso lo hace la query layer. security_invoker: respeta la RLS del usuario.';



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



CREATE OR REPLACE VIEW "public"."logistics_vehicles_scoped" WITH ("security_invoker"='on') AS
 SELECT "id",
    "lot",
    "name",
    "vin",
    "year",
    "current_state_id",
    "current_lead_id",
    "created_by",
    "created_at",
    "deleted_at",
    "state_entered_at",
    "active_shipment_id",
    "active_declaration_id",
    "active_declaration_aforo",
    "pending_docs_count"
   FROM "public"."logistics_vehicles" "lv"
  WHERE (("created_by" = "auth"."uid"()) OR ("current_lead_id" IN ( SELECT "leads"."id"
           FROM "public"."leads")) OR (EXISTS ( SELECT 1
           FROM "public"."vehicle_leads" "vl"
          WHERE (("vl"."vehicle_id" = "lv"."id") AND "vl"."is_active" AND ("vl"."lead_id" IN ( SELECT "leads"."id"
                   FROM "public"."leads"))))));


ALTER VIEW "public"."logistics_vehicles_scoped" OWNER TO "postgres";


COMMENT ON VIEW "public"."logistics_vehicles_scoped" IS 'Subconjunto de logistics_vehicles accesible al asesor que consulta: los que él registró, los de sus leads, y los vinculados a sus leads. Reemplaza el `.or()` sin cota que armaba features/logistica/lib/vehicle-scope.ts y que daba 414 URI Too Long a partir de 218 uuids. NO decide el rol: admin/owner leen logistics_vehicles directo, y esa decisión vive en TypeScript contra el rol real. ⚠ Recorta solo mientras esta vista Y logistics_vehicles sean security_invoker. ⚠ NO leerla con service_role (BYPASSRLS y auth.uid() NULL: degenera en "todo vehículo con lead vivo"). ⚠ Sus 15 columnas tienen que ser siempre las mismas que logistics_vehicles.';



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



CREATE TABLE IF NOT EXISTS "public"."office_vehicle_images" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "office_vehicle_id" "uuid" NOT NULL,
    "url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."office_vehicle_images" OWNER TO "postgres";


COMMENT ON TABLE "public"."office_vehicle_images" IS 'Imágenes (múltiples, ordenadas) de cada vehículo del catálogo Oficina. sort_order = 0 es la portada. Los objetos viven en el bucket público `office`, nombrados por hash de contenido.';



COMMENT ON COLUMN "public"."office_vehicle_images"."url" IS 'URL pública del objeto en el bucket `office`. El ON DELETE CASCADE se lleva la fila, pero NO el objeto de Storage: eso lo hace deleteOfficeVehicle leyendo las URLs antes del DELETE.';



CREATE TABLE IF NOT EXISTS "public"."office_vehicles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "source_vehicle_id" "uuid",
    "brand" "text" NOT NULL,
    "model" "text",
    "year" integer,
    "vin" "text",
    "plate" "text",
    "color" "text",
    "title" "text" NOT NULL,
    "description" "text",
    "note" "text",
    "condition" "text",
    "mileage_km" integer,
    "transmission" "public"."transmission_type",
    "fuel_type" "public"."catalog_fuel_type",
    "engine_type" "text",
    "drivetrain" "text",
    "body_style" "text",
    "doors" integer,
    "passengers" integer,
    "price_usd" numeric(14,2),
    "price_bob" numeric(14,2),
    "min_price_usd" numeric(14,2),
    "is_negotiable" boolean DEFAULT false NOT NULL,
    "accepts_trade_in" boolean DEFAULT false NOT NULL,
    "status" "text" DEFAULT 'available'::"text" NOT NULL,
    "reserved_for_lead_id" "uuid",
    "sold_at" timestamp with time zone,
    "sold_price_usd" numeric(14,2),
    "location" "text",
    "has_plates" boolean,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "published_at" timestamp with time zone,
    "custom_fields" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL,
    "public_slug" "text",
    "public_highlight" boolean DEFAULT false NOT NULL,
    CONSTRAINT "office_vehicles_brand_not_empty" CHECK (("btrim"("brand") <> ''::"text")),
    CONSTRAINT "office_vehicles_condition_chk" CHECK ((("condition" IS NULL) OR ("condition" = ANY (ARRAY['new'::"text", 'used'::"text"])))),
    CONSTRAINT "office_vehicles_doors_chk" CHECK ((("doors" IS NULL) OR ("doors" > 0))),
    CONSTRAINT "office_vehicles_mileage_chk" CHECK ((("mileage_km" IS NULL) OR ("mileage_km" >= 0))),
    CONSTRAINT "office_vehicles_passengers_chk" CHECK ((("passengers" IS NULL) OR ("passengers" > 0))),
    CONSTRAINT "office_vehicles_prices_chk" CHECK (((("price_usd" IS NULL) OR ("price_usd" >= (0)::numeric)) AND (("price_bob" IS NULL) OR ("price_bob" >= (0)::numeric)) AND (("min_price_usd" IS NULL) OR ("min_price_usd" >= (0)::numeric)) AND (("sold_price_usd" IS NULL) OR ("sold_price_usd" >= (0)::numeric)))),
    CONSTRAINT "office_vehicles_status_chk" CHECK (("status" = ANY (ARRAY['available'::"text", 'reserved'::"text", 'sold'::"text", 'withdrawn'::"text"]))),
    CONSTRAINT "office_vehicles_title_not_empty" CHECK (("btrim"("title") <> ''::"text")),
    CONSTRAINT "office_vehicles_year_chk" CHECK ((("year" IS NULL) OR (("year" >= 1900) AND ("year" <= 2100))))
);


ALTER TABLE "public"."office_vehicles" OWNER TO "postgres";


COMMENT ON TABLE "public"."office_vehicles" IS 'Catálogo Oficina: vehículos que ya están físicamente en la oficina y se venden en plaza. Independiente de public.vehicles (inventario de importación por subasta), con vínculo opcional vía source_vehicle_id. Gestiona admin/owner; asesores solo leen.';



COMMENT ON COLUMN "public"."office_vehicles"."source_vehicle_id" IS 'Vehículo de importación del que salió esta publicación, si lo hubo. NULL = comprado en plaza. ON DELETE SET NULL: borrar el registro de importación no borra la publicación de venta.';



COMMENT ON COLUMN "public"."office_vehicles"."title" IS 'Nombre comercial que se publica (ej. "Toyota RAV4 2022 4x4"). `description` es el texto largo.';



COMMENT ON COLUMN "public"."office_vehicles"."note" IS 'INTERNO — nunca se publica. Las queries de lectura del catálogo no seleccionan esta columna.';



COMMENT ON COLUMN "public"."office_vehicles"."condition" IS 'new | used (nuevo | usado). NULL = sin especificar. Mismo vocabulario que catalog_vehicles.condition.';



COMMENT ON COLUMN "public"."office_vehicles"."min_price_usd" IS 'INTERNO — piso de negociación, nunca se publica. Las queries de lectura del catálogo no seleccionan esta columna.';



COMMENT ON COLUMN "public"."office_vehicles"."status" IS 'Estado COMERCIAL: available | reserved | sold | withdrawn. Distinto de is_active, que es si la ficha se publica. Texto con CHECK y no enum: el ciclo de venta local todavía va a crecer.';



COMMENT ON COLUMN "public"."office_vehicles"."has_plates" IS 'Si el vehículo ya está placado/nacionalizado en Bolivia.';



COMMENT ON COLUMN "public"."office_vehicles"."is_active" IS 'Baja lógica / despublicar. El catálogo solo lee is_active = true; el editor las ve todas.';



COMMENT ON COLUMN "public"."office_vehicles"."custom_fields" IS 'Campos personalizados libres { etiqueta: valor }. Mismo contrato que catalog_vehicles.custom_fields.';



COMMENT ON COLUMN "public"."office_vehicles"."is_public" IS 'Default true. La vista igual exige status = ''available'' e is_active: un vehículo reservado o vendido sale de la web sin tocar este flag.';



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


CREATE TABLE IF NOT EXISTS "public"."permissions" (
    "key" "text" NOT NULL,
    "module" "text" NOT NULL,
    "resource" "text" NOT NULL,
    "action" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text" NOT NULL,
    "enforced_at" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "permissions_enforced_at_not_blank_chk" CHECK (("length"("btrim"("enforced_at")) > 0)),
    CONSTRAINT "permissions_key_format_chk" CHECK (("key" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'::"text"))
);


ALTER TABLE "public"."permissions" OWNER TO "postgres";


COMMENT ON TABLE "public"."permissions" IS 'Catálogo de permisos. FIJO POR CÓDIGO (§4.6): se siembra por migración y la UI lo muestra en modo lectura. Un permiso es un punto de enforcement escrito en una política RLS o dentro de una función SECURITY DEFINER; crear la fila desde la interfaz no hace que ninguna política la consulte, y produciría un toggle que parece proteger algo y no protege nada. NO TIENE POLÍTICA DE ESCRITURA PARA NADIE: la ausencia de política ES el enforcement.';



COMMENT ON COLUMN "public"."permissions"."enforced_at" IS 'Dónde se aplica realmente esta clave: rls:<tabla>(<ops>), storage:<bucket>, fn:<función>. Obligatorio (CHECK). Si un permiso todavía no tiene punto de enforcement, el valor debe empezar con "pendiente:" y decirlo.';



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



CREATE TABLE IF NOT EXISTS "public"."quote_depreciation_factors" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "scope" "text" NOT NULL,
    "year" integer NOT NULL,
    "factor" numeric(10,6) NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "quote_depreciation_factors_scope_chk" CHECK (("scope" = ANY (ARRAY['usa'::"text", 'usa_moto'::"text", 'china'::"text"])))
);


ALTER TABLE "public"."quote_depreciation_factors" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_depreciation_factors" IS 'Factores de depreciación por año y variante (usa / usa_moto / china) que alimentan las pills del cotizador. Gestionable por admin/owner. NO afecta cotizaciones guardadas: el factor usado queda congelado en quotes.constants_snapshot / quotes.china_snapshot.';



COMMENT ON COLUMN "public"."quote_depreciation_factors"."scope" IS 'usa = auto/híbrido/USA→Chile · usa_moto = motos (multiplicadores 5-30, no proporciones) · china = cotizador China.';



COMMENT ON COLUMN "public"."quote_depreciation_factors"."is_active" IS 'Baja lógica. El cotizador solo lee is_active = true; el editor las ve todas. Nunca se borra una fila: se pierde la trazabilidad de qué factores existieron.';



CREATE TABLE IF NOT EXISTS "public"."quote_favorites" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."quote_favorites" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_favorites" IS 'Favoritos de cotizaciones por usuario interno. El conteo vive en quotes.favorites_count.';



CREATE TABLE IF NOT EXISTS "public"."quote_invoices" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "series" "text" DEFAULT 'A'::"text" NOT NULL,
    "number" integer NOT NULL,
    "issued_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "customer_name" "text" NOT NULL,
    "customer_tax_id" "text",
    "amount_usd" numeric(14,2) NOT NULL,
    "amount_bob" numeric(14,2),
    "exchange_rate" numeric(10,4),
    "notes" "text",
    "storage_path" "text",
    "url" "text",
    "voided_at" timestamp with time zone,
    "voided_by" "uuid",
    "void_reason" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "quote_invoices_amounts_chk" CHECK ((("amount_usd" >= (0)::numeric) AND (("amount_bob" IS NULL) OR ("amount_bob" >= (0)::numeric)) AND (("exchange_rate" IS NULL) OR ("exchange_rate" > (0)::numeric)))),
    CONSTRAINT "quote_invoices_customer_not_empty" CHECK (("btrim"("customer_name") <> ''::"text")),
    CONSTRAINT "quote_invoices_number_chk" CHECK (("number" > 0)),
    CONSTRAINT "quote_invoices_series_not_empty" CHECK (("btrim"("series") <> ''::"text")),
    CONSTRAINT "quote_invoices_void_chk" CHECK (((("voided_at" IS NULL) AND ("voided_by" IS NULL) AND ("void_reason" IS NULL)) OR (("voided_at" IS NOT NULL) AND ("voided_by" IS NOT NULL) AND ("btrim"("void_reason") <> ''::"text"))))
);


ALTER TABLE "public"."quote_invoices" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_invoices" IS 'COMPROBANTE DE VENTA interno emitido al cliente: numeración propia (invoice_counters), no es el documento fiscal del SIN. NO confundir con quotes.invoice_* , que son los datos de la factura del PROVEEDOR (costo de importación). Se anula, nunca se borra.';



COMMENT ON COLUMN "public"."quote_invoices"."customer_name" IS 'Copiado del lead al emitir, no leído por FK: los datos con los que se facturó son parte del documento y no deben cambiar si después se corrige la ficha del cliente.';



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
    "office_vehicle_id" "uuid",
    "discount_usd" numeric(14,2),
    "formula_version_id" "uuid",
    CONSTRAINT "quotes_exchange_mode_chk" CHECK ((("exchange_mode" IS NULL) OR ("exchange_mode" = ANY (ARRAY['official'::"text", 'blue'::"text", 'unified'::"text", 'both'::"text"])))),
    CONSTRAINT "quotes_final_requires_vehicle" CHECK ((("kind" <> 'final'::"text") OR ((("import_source" = 'usa'::"text") AND ("vehicle_id" IS NOT NULL)) OR (("import_source" = 'china'::"text") AND (("catalog_vehicle_id" IS NOT NULL) OR ("office_vehicle_id" IS NOT NULL))) OR (("import_source" = 'office'::"text") AND ("office_vehicle_id" IS NOT NULL))))),
    CONSTRAINT "quotes_import_source_check" CHECK (("import_source" = ANY (ARRAY['usa'::"text", 'china'::"text", 'office'::"text"]))),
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



COMMENT ON COLUMN "public"."quotes"."import_source" IS 'usa | china | office. Diferencia el origen/motor de la cotización. office = venta en plaza a precio cerrado (sin GA/IVA/ICE/flete). Existentes = usa.';



COMMENT ON COLUMN "public"."quotes"."catalog_vehicle_id" IS 'Vehículo del catálogo China del que se prellenó (opcional). ON DELETE SET NULL.';



COMMENT ON COLUMN "public"."quotes"."china_snapshot" IS 'Desglose completo de la cotización China (componentes, TC y totales) al momento de crearla.';



COMMENT ON COLUMN "public"."quotes"."unified_dollar" IS 'VESTIGIAL (2026-09-05): reservada para una futura tasa "unificada" propia y distinta de blue_dollar. exchange_mode = ''unified'' NO la usa — reutiliza blue_dollar. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';



COMMENT ON COLUMN "public"."quotes"."computed_total_unified" IS 'VESTIGIAL (2026-09-05): pensada para el total calculado con una futura tasa unificada propia. exchange_mode = ''unified'' NO la usa — el total mostrado en ese modo es computed_total_usd_blue. No se lee ni se escribe en ningún flujo hoy. No dropear: ver docs/PLAN.md.';



COMMENT ON COLUMN "public"."quotes"."participation_guarantee_percent" IS 'Porcentaje de garantía de participación (base = auction).';



COMMENT ON COLUMN "public"."quotes"."favorites_count" IS 'Cantidad de usuarios internos que marcaron esta cotización como favorita.';



COMMENT ON COLUMN "public"."quotes"."reports_count" IS 'Cantidad de reportes únicos. Al llegar a 3 la cotización pasa a invalid.';



COMMENT ON COLUMN "public"."quotes"."show_participation_guarantee" IS 'Controla si se muestra la garantía de participación en el export/impresión de la cotización.';



COMMENT ON COLUMN "public"."quotes"."show_bob" IS 'Si se muestra el total en bolivianos en el export/impresión de la cotización.';



COMMENT ON COLUMN "public"."quotes"."exchange_mode" IS 'Modo de cambio a mostrar: official | blue | unified | both. NULL = usar app_settings.quote_exchange_mode. unified = un solo dólar (el paralelo); no muestra columna oficial.';



COMMENT ON COLUMN "public"."quotes"."special_usa_account_enabled" IS 'Cuenta especial USA activa en esta cotización. NULL = cotización previa a la feature (no aplica); false = disponible pero desactivada; true = sumada al total. Solo import_source = usa.';



COMMENT ON COLUMN "public"."quotes"."special_usa_account" IS 'Monto (USD) de la cuenta especial USA aplicado (snapshot). NULL si no aplica.';



COMMENT ON COLUMN "public"."quotes"."office_vehicle_id" IS 'Vehículo del catálogo Oficina que se vende en esta cotización (opcional). Tercera FK separada y no un par polimórfico: mantiene integridad referencial real y los embeds de PostgREST. ON DELETE SET NULL.';



COMMENT ON COLUMN "public"."quotes"."discount_usd" IS 'Descuento en USD sobre el precio acordado (`fob_or_msrp`). Solo lo escribe import_source=office; NULL en los otros orígenes.';



COMMENT ON COLUMN "public"."quotes"."formula_version_id" IS 'De qué quote_formula_versions salieron los parámetros por defecto de esta cotización. NULL = anterior al versionado (sin backfill). NO hace falta para reproducir el total — eso ya está en constants_snapshot/china_snapshot — es para explicar y auditar. FK compuesta con import_source: no puede apuntar a la fórmula de otro origen. on delete restrict: una versión referenciada no se puede borrar (tampoco hay política de DELETE).';



CREATE OR REPLACE VIEW "public"."quote_picker_vehicles" WITH ("security_invoker"='on') AS
 SELECT "v"."id",
    "v"."lot",
    "v"."name",
    "v"."year",
    "v"."color",
    "v"."image_url",
    "v"."mileage",
    "v"."vin",
    "v"."buy_now_price",
    "v"."estimated_retail_value",
    "v"."current_state_id",
    "v"."current_lead_id",
    "v"."sale_status",
    "v"."sale_flags",
    "v"."auction_date",
    "v"."auction_end_at",
    "v"."auction_end_utc",
    "v"."auction_instant_utc",
    "v"."yard_time_zone",
    "v"."port_id",
    "v"."location",
    "v"."deleted_at",
    "v"."created_at",
    "v"."updated_at",
    "lq"."last_quoted_at",
    COALESCE("v"."auction_end_at", "v"."auction_end_utc", (("v"."auction_date")::timestamp without time zone AT TIME ZONE COALESCE(NULLIF("v"."yard_time_zone", ''::"text"), 'UTC'::"text"))) AS "auction_sort_at",
    "public"."f_unaccent"("lower"((("v"."name" || ' '::"text") || "v"."lot"))) AS "search_text"
   FROM ("public"."vehicles" "v"
     LEFT JOIN LATERAL ( SELECT "max"("q"."created_at") AS "last_quoted_at"
           FROM "public"."quotes" "q"
          WHERE ("q"."vehicle_id" = "v"."id")) "lq" ON (true));


ALTER VIEW "public"."quote_picker_vehicles" OWNER TO "postgres";


COMMENT ON VIEW "public"."quote_picker_vehicles" IS 'Proyección de vehículos para el selector del cotizador: columnas del vehículo mas last_quoted_at, auction_sort_at (cierre unificado, zona-aware) y search_text normalizado. Sin filtros: eso lo hace search_quote_vehicles(). security_invoker: respeta la RLS del usuario.';



CREATE TABLE IF NOT EXISTS "public"."quote_reports" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "reporter_id" "uuid" NOT NULL,
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."quote_reports" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_reports" IS 'Reportes únicos por usuario. 3 reportes => quotes.status = invalid (vía trigger).';



CREATE TABLE IF NOT EXISTS "public"."quote_revisions" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "quote_id" "uuid" NOT NULL,
    "changed_by" "uuid",
    "changed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "changes" "jsonb" NOT NULL,
    "note" "text",
    CONSTRAINT "quote_revisions_changes_not_empty" CHECK (("changes" <> '{}'::"jsonb"))
);


ALTER TABLE "public"."quote_revisions" OWNER TO "postgres";


COMMENT ON TABLE "public"."quote_revisions" IS 'Historial de ediciones de una cotización. Una fila por UPDATE con contenido real, guardando sólo el diff {campo: {from, to}} — la fila viva de quotes ya es el snapshot completo del cálculo.';



COMMENT ON COLUMN "public"."quote_revisions"."changes" IS 'Diff del UPDATE: { campo: { from: <valor viejo>, to: <valor nuevo> } }. Excluye contadores (favorites_count, reports_count, view_count, last_viewed_at) y updated_at.';



CREATE TABLE IF NOT EXISTS "public"."role_permissions" (
    "role_id" "uuid" NOT NULL,
    "permission_key" "text" NOT NULL,
    "granted_by" "uuid",
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."role_permissions" OWNER TO "postgres";


COMMENT ON TABLE "public"."role_permissions" IS 'Qué permisos contiene cada rol. Solo grants: no hay deny (§4.2). Sin herencia entre roles. Escritura: solo por migración hasta que existan las RPC de §4.5.';



CREATE TABLE IF NOT EXISTS "public"."roles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "color" "text",
    "is_system" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    CONSTRAINT "roles_color_format_chk" CHECK ((("color" IS NULL) OR ("color" ~ '^#[0-9a-fA-F]{6}$'::"text"))),
    CONSTRAINT "roles_key_format_chk" CHECK (("key" ~ '^[a-z][a-z0-9_]*$'::"text")),
    CONSTRAINT "roles_name_not_blank_chk" CHECK (("length"("btrim"("name")) > 0))
);


ALTER TABLE "public"."roles" OWNER TO "postgres";


COMMENT ON TABLE "public"."roles" IS 'Catálogo de roles (RBAC Fase 1). Los 3 roles de sistema (owner/admin/advisor) tienen key igual al valor del enum public.user_role y is_system = true: no se borran y no se les puede cambiar la key, porque 11 funciones SQL de fan-out de notificaciones los nombran literalmente y borrarlos dejaría de notificar EN SILENCIO (§4.3). Escritura: solo por migración hasta que existan las RPC de §4.5.';



COMMENT ON COLUMN "public"."roles"."key" IS 'Clave estable. Para los roles de sistema debe coincidir con un valor de public.user_role: mientras profiles.role siga siendo el enum, es lo que permite que ese rol sea primario.';



COMMENT ON COLUMN "public"."roles"."name" IS 'Etiqueta visible. Para los roles aditivos ES el alias: un rol llamado "Asesor de logística" que contiene las claves de logística es, él mismo, el alias. No hay campo de alias aparte.';



COMMENT ON COLUMN "public"."roles"."sort_order" IS 'Orden VISUAL, no semántico (§4.2). La insignia muestra el rol aditivo de mayor sort_order y cae al rol base si no hay ninguno.';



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



CREATE TABLE IF NOT EXISTS "public"."share_templates" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "name" "text" NOT NULL,
    "doc" "jsonb" NOT NULL,
    "thumbnail" "text",
    "visibility" "text" DEFAULT 'private'::"text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "share_templates_name_not_empty" CHECK (("btrim"("name") <> ''::"text")),
    CONSTRAINT "share_templates_visibility_chk" CHECK (("visibility" = ANY (ARRAY['private'::"text", 'shared'::"text"])))
);


ALTER TABLE "public"."share_templates" OWNER TO "postgres";


COMMENT ON TABLE "public"."share_templates" IS 'Plantillas guardadas del editor de artes (share/editor). doc = un EditorDoc
  completo (editor/types.ts), tal cual lo produce serializeDoc/parseDoc -- sin
  reescribir esa validacion aca. thumbnail = data URL chico en la misma fila,
  no Storage (no es un upload de usuario, no aplican las 4 capas contra
  huerfanos de CLAUDE.md). visibility: private = solo owner_id; shared =
  cualquier usuario autenticado puede leerla, sin gate de rol -- a diferencia
  de contact_companies, cualquiera puede compartir una plantilla, no solo
  admin/owner. Editar/eliminar exigen owner_id = auth.uid() sin importar la
  visibilidad, y esa misma condicion en el WITH CHECK del UPDATE bloquea de
  paso reasignar owner_id (transferir una plantilla no es una funcion que
  exista hoy).';



CREATE TABLE IF NOT EXISTS "public"."shipments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "reference" "text",
    "carrier_company_id" "uuid",
    "origin_port_id" "uuid",
    "destination_port_id" "uuid",
    "status" "text" DEFAULT 'planned'::"text" NOT NULL,
    "departure_at" timestamp with time zone,
    "eta" timestamp with time zone,
    "arrived_at" timestamp with time zone,
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "shipments_status_chk" CHECK (("status" = ANY (ARRAY['planned'::"text", 'in_transit'::"text", 'arrived'::"text", 'closed'::"text"])))
);


ALTER TABLE "public"."shipments" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipments" IS 'Consolidados de embarque (booking/contenedor). Un embarque agrupa varios vehículos; un vehículo está activo en un solo embarque a la vez.';



CREATE TABLE IF NOT EXISTS "public"."tasks" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "due_at" timestamp with time zone,
    "assignee_id" "uuid" NOT NULL,
    "status" "public"."follow_up_status" DEFAULT 'pending'::"public"."follow_up_status" NOT NULL,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "tasks_title_not_empty" CHECK (("btrim"("title") <> ''::"text"))
);


ALTER TABLE "public"."tasks" OWNER TO "postgres";


COMMENT ON TABLE "public"."tasks" IS 'Tareas con responsable y vencimiento. DOS ORIGENES desde 20260905020000:
  nacidas en el chat (un chat_messages con kind = task las apunta, via
  create_chat_task) o SUELTAS, creadas desde la agenda con un INSERT normal y
  sin conversacion ninguna. La tabla nunca exigio la ficha; lo que faltaba era
  la regla de reasignacion para el segundo caso.
  La diferencia entre los dos origenes NO es cosmetica: gobierna quien puede
  reasignar la tarea (ver is_standalone_task y reassign_task), y se deriva de
  chat_messages.task_id SIN filtrar deleted_at, para que borrar la ficha no
  convierta una tarea de chat en suelta.
  Quien la ve: su responsable y su creador (dos ramas de "tasks: leer"), mas
  -- solo si tiene ficha viva -- los miembros de esa conversacion
  (can_access_task). Para una tarea suelta la tercera rama es false siempre,
  asi que son exactamente responsable + creador.
  status reusa follow_up_status, el mismo tipo que events.status -- no hay
  enum nuevo. El link con el chat vive SOLO en chat_messages.task_id: no hay
  source_message_id aca, porque dos FK mutuas obligarian a que ninguna de las
  dos sea NOT NULL (hay que insertar una fila primero) y porque el CHECK que
  exige que un mensaje kind = task tenga tarea solo es expresable del lado que
  apunta -- un CHECK no ve mas que su propia fila. La pregunta inversa (de que
  mensaje salio esta tarea) es un lookup por el indice unico parcial de
  chat_messages.task_id.';



COMMENT ON COLUMN "public"."tasks"."assignee_id" IS 'NOT NULL a proposito: el caso "Solo yo" del prototipo apunta al creador, no
  a NULL. Cuando el modal se abre trae a todos los miembros ya marcados (linea
  521), asi que asignados.length === 0 es un estado al que el usuario llega
  desmarcando a todos, y ahi la app contesta literalmente "Solo yo" (linea
  775), no vacio -- la UI ya colapso la distincion entre "asignado a mi" y
  "sin asignar". El events.visibility = private que ese mismo caso produce no
  dice nada del asignado: decide quien VE el evento, no quien HACE la tarea.
  El modal es multi-select y alimenta los dos caminos; para eventos eso es
  event_recipients (N), para tareas es un solo responsable, asi que "3
  personas" en una tarea no tiene donde ir. Si el producto lo pide: tabla
  task_assignees, con esta columna como responsable principal.';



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
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "body_styles" "public"."catalog_body_style"[] DEFAULT '{}'::"public"."catalog_body_style"[] NOT NULL,
    "fuel_types" "public"."catalog_fuel_type"[] DEFAULT '{}'::"public"."catalog_fuel_type"[] NOT NULL
);


ALTER TABLE "public"."tax_vehicle_types" OWNER TO "postgres";


COMMENT ON TABLE "public"."tax_vehicle_types" IS 'Impuestos por tipo de vehículo (GA, IVA, ICE). ice null = variable. Gestionable por admin/owner.';



COMMENT ON COLUMN "public"."tax_vehicle_types"."body_styles" IS 'Carrocerías que resuelven a este tipo fiscal (resolveTaxVehicleType, configuracion/lib/tax-transport-resolver.ts). Vacío = no participa en la resolución automática.';



COMMENT ON COLUMN "public"."tax_vehicle_types"."fuel_types" IS 'Combustibles que resuelven a este tipo fiscal, con precedencia sobre body_styles.';



CREATE TABLE IF NOT EXISTS "public"."transport_rates" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "route_id" "uuid" NOT NULL,
    "category" "text" NOT NULL,
    "office_price" numeric(12,2),
    "client_price" numeric(12,2),
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "body_styles" "public"."catalog_body_style"[] DEFAULT '{}'::"public"."catalog_body_style"[] NOT NULL
);


ALTER TABLE "public"."transport_rates" OWNER TO "postgres";


COMMENT ON TABLE "public"."transport_rates" IS 'Tarifas de transporte por categoría de vehículo dentro de una ruta. office_price/client_price null = no disponible.';



COMMENT ON COLUMN "public"."transport_rates"."body_styles" IS 'Carrocerías que resuelven a esta tarifa dentro de su ruta (resolveTransportRate). Vacío = no participa en la resolución automática.';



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



CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "user_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "is_primary" boolean DEFAULT false NOT NULL,
    "granted_by" "uuid",
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_roles" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_roles" IS 'Qué roles tiene cada persona. Los permisos son la UNIÓN de los de todos sus roles (§4.4); is_primary NO participa de ese cálculo. Escritura: solo por migración y por los triggers de sincronización con profiles.role, hasta que existan las RPC de §4.5.';



COMMENT ON COLUMN "public"."user_roles"."is_primary" IS 'Rol base de la persona. Espejo de profiles.role mientras dure la migración. Mientras profiles.role sea el enum public.user_role, SOLO un rol de sistema puede ser primario — lo garantiza el trigger rbac_user_roles_guard().';



CREATE TABLE IF NOT EXISTS "public"."vehicle_expenses" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "expense_category_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "contact_company_id" "uuid",
    "currency" "text" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "exchange_rate_applied" numeric(10,4),
    "amount_usd" numeric(14,2) GENERATED ALWAYS AS (
CASE
    WHEN ("currency" = 'usd'::"text") THEN "amount"
    ELSE "round"(("amount" / NULLIF("exchange_rate_applied", (0)::numeric)), 2)
END) STORED,
    "expense_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "receipt_storage_path" "text",
    "receipt_url" "text",
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vehicle_expenses_amount_chk" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "vehicle_expenses_currency_chk" CHECK (("currency" = ANY (ARRAY['usd'::"text", 'bob'::"text"]))),
    CONSTRAINT "vehicle_expenses_kind_chk" CHECK (("kind" = ANY (ARRAY['external'::"text", 'internal'::"text"]))),
    CONSTRAINT "vehicle_expenses_kind_company_chk" CHECK (((("kind" = 'external'::"text") AND ("contact_company_id" IS NOT NULL)) OR (("kind" = 'internal'::"text") AND ("contact_company_id" IS NULL)))),
    CONSTRAINT "vehicle_expenses_rate_chk" CHECK ((("currency" = 'usd'::"text") OR (("exchange_rate_applied" IS NOT NULL) AND ("exchange_rate_applied" > (0)::numeric))))
);


ALTER TABLE "public"."vehicle_expenses" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_expenses" IS 'Gasto real imputado a un vehículo. kind = external (factura de un tercero, exige contact_company_id) | internal (mano de obra y repuestos propios de la chapería, sin empresa). Soft delete vía deleted_at, igual que vehicle_payments.';



COMMENT ON COLUMN "public"."vehicle_expenses"."exchange_rate_applied" IS 'Snapshot del TC usado para convertir a USD, no una referencia viva a app_settings. El margen histórico de un vehículo ya entregado no debe moverse si el TC de referencia se corrige después.';



COMMENT ON COLUMN "public"."vehicle_expenses"."amount_usd" IS 'Columna generada: amount si currency = usd, si no amount / exchange_rate_applied. Evita recalcular en cada lectura del margen.';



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
    "is_client_visible" boolean DEFAULT false NOT NULL,
    CONSTRAINT "vehicle_reminder_needs_date" CHECK (((NOT "is_reminder") OR ("reminder_at" IS NOT NULL)))
);


ALTER TABLE "public"."vehicle_follow_ups" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_follow_ups" IS 'Seguimientos y recordatorios de vehículos';



COMMENT ON COLUMN "public"."vehicle_follow_ups"."is_client_visible" IS 'Publica esta nota en el portal del cliente. Default false. Ojo: vehicle_follow_ups.visibility (private/public) es OTRA cosa — regula qué asesores la ven dentro del CRM. Una nota "public" sigue siendo interna.';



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



CREATE TABLE IF NOT EXISTS "public"."vehicle_state_requirements" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "state_id" "uuid" NOT NULL,
    "document_type_id" "uuid" NOT NULL,
    "is_blocking" boolean DEFAULT true NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."vehicle_state_requirements" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_state_requirements" IS 'Documentos que exige un estado para poder entrar en él. is_blocking = true: change_vehicle_state() rechaza la transición si falta el documento approved. is_blocking = false: informativo, solo alimenta el checklist de la UI, nunca bloquea.';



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



CREATE TABLE IF NOT EXISTS "public"."visited_items" (
    "user_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "visited_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "visited_items_kind_check" CHECK (("kind" = ANY (ARRAY['lead'::"text", 'quote'::"text", 'vehicle'::"text", 'catalog-office'::"text", 'catalog-china'::"text", 'event'::"text", 'shipment'::"text", 'customs'::"text"])))
);


ALTER TABLE "public"."visited_items" OWNER TO "postgres";


COMMENT ON TABLE "public"."visited_items" IS 'Historial de "visto" por usuario, una fila por entidad -- no un log. Sin
  FK en entity_id: segun kind apunta a leads/quotes/vehicles/events/
  shipments/customs_declarations, seis tablas distintas; una entidad
  borrada deja una fila huerfana inofensiva que muere por TTL
  (app_settings.visited_ttl_hours). Es ayuda de interfaz personal, no dato
  de negocio: sin excepcion de RLS para admin/owner. Agregar un kind nuevo
  al vocabulario requiere migracion (actualizar este CHECK) + el
  VisitedKind de src/lib/visited-store.ts.';



COMMENT ON COLUMN "public"."visited_items"."entity_id" IS 'Id de la entidad segun kind (lead, quote, vehicle...). Sin FK a proposito:
  ver comentario de la tabla.';



CREATE TABLE IF NOT EXISTS "public"."web_advisor_queue" (
    "advisor_id" "uuid" NOT NULL,
    "is_enabled" boolean DEFAULT true NOT NULL,
    "is_available" boolean DEFAULT true NOT NULL,
    "max_open_requests" integer,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "last_assigned_at" timestamp with time zone,
    "assigned_total" integer DEFAULT 0 NOT NULL,
    "contacted_total" integer DEFAULT 0 NOT NULL,
    "expired_total" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_advisor_queue_max_open_chk" CHECK ((("max_open_requests" IS NULL) OR (("max_open_requests" >= 1) AND ("max_open_requests" <= 50))))
);


ALTER TABLE "public"."web_advisor_queue" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_advisor_queue" IS 'Quién está en la rueda de turnos del sitio público y en qué posición. Tabla aparte de profiles a propósito: profiles es la tabla caliente del CRM y esta se escribe en cada clic de un anónimo. Se puebla sola por trigger cuando nace un asesor.';



COMMENT ON COLUMN "public"."web_advisor_queue"."is_enabled" IS 'Lo decide admin/owner: si el asesor participa o no del reparto automático. Un asesor con is_enabled = false sigue recibiendo contactos DIRECTOS desde su perfil público.';



COMMENT ON COLUMN "public"."web_advisor_queue"."is_available" IS 'Lo decide el propio asesor (un switch en su perfil del CRM). Para irse a almorzar sin que admin tenga que tocar nada.';



COMMENT ON COLUMN "public"."web_advisor_queue"."max_open_requests" IS 'Cuántas solicitudes sin confirmar tolera antes de salir de la rueda. NULL = usa web_settings.max_open_requests_default. Es el freno que evita que le llueva a uno solo, no un castigo.';



COMMENT ON COLUMN "public"."web_advisor_queue"."last_assigned_at" IS 'Timestamp del último turno recibido. Es el puntero del reparto circular: se mueve en el INSTANTE de asignar, no al confirmar, y por eso dos visitantes simultáneos nunca caen en el mismo asesor. Los contactos directos (is_direct) NO lo mueven.';



CREATE TABLE IF NOT EXISTS "public"."web_articles" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text" NOT NULL,
    "excerpt" "text",
    "body_md" "text" NOT NULL,
    "cover_url" "text",
    "category" "text" DEFAULT 'guia'::"text" NOT NULL,
    "reading_minutes" integer,
    "seo_title" "text",
    "seo_description" "text",
    "is_published" boolean DEFAULT false NOT NULL,
    "published_at" timestamp with time zone,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "author_id" "uuid",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_articles_category_chk" CHECK (("category" = ANY (ARRAY['guia'::"text", 'proceso'::"text", 'costos'::"text", 'legal'::"text", 'noticia'::"text"]))),
    CONSTRAINT "web_articles_publicado_chk" CHECK (((NOT "is_published") OR ("published_at" IS NOT NULL))),
    CONSTRAINT "web_articles_slug_format_chk" CHECK (("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::"text")),
    CONSTRAINT "web_articles_title_not_blank_chk" CHECK (("btrim"("title") <> ''::"text"))
);


ALTER TABLE "public"."web_articles" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_articles" IS 'Guías del sitio. body_md es Markdown, se renderiza en el servidor de Next. La categoría no es decorativa: ordena la biblioteca y define en qué momento del embudo aparece cada pieza (costos y proceso convierten, guía y legal educan).';



CREATE TABLE IF NOT EXISTS "public"."web_contact_requests" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "ref_code" "text" NOT NULL,
    "visitor_token" "text" NOT NULL,
    "advisor_id" "uuid",
    "status" "text" DEFAULT 'assigned'::"text" NOT NULL,
    "is_direct" boolean DEFAULT false NOT NULL,
    "source" "text" DEFAULT 'boton_general'::"text" NOT NULL,
    "source_path" "text",
    "vehicle_id" "uuid",
    "catalog_vehicle_id" "uuid",
    "office_vehicle_id" "uuid",
    "utm" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "attempt" integer DEFAULT 1 NOT NULL,
    "previous_request_id" "uuid",
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone,
    "contacted_at" timestamp with time zone,
    "contacted_by" "uuid",
    "contact_signal" "text",
    "lead_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_contact_requests_asesor_chk" CHECK (((("status" = 'unassigned'::"text") AND ("advisor_id" IS NULL)) OR (("status" <> 'unassigned'::"text") AND ("advisor_id" IS NOT NULL)))),
    CONSTRAINT "web_contact_requests_attempt_chk" CHECK ((("attempt" >= 1) AND ("attempt" <= 10))),
    CONSTRAINT "web_contact_requests_contacted_chk" CHECK ((("status" <> 'contacted'::"text") OR ("contacted_at" IS NOT NULL))),
    CONSTRAINT "web_contact_requests_signal_chk" CHECK ((("contact_signal" IS NULL) OR ("contact_signal" = ANY (ARRAY['manual'::"text", 'follow_up'::"text", 'lead_creado'::"text"])))),
    CONSTRAINT "web_contact_requests_source_chk" CHECK (("source" = ANY (ARRAY['boton_general'::"text", 'ficha_vehiculo'::"text", 'perfil_asesor'::"text", 'listado'::"text", 'guia'::"text", 'portal_cliente'::"text"]))),
    CONSTRAINT "web_contact_requests_status_chk" CHECK (("status" = ANY (ARRAY['assigned'::"text", 'contacted'::"text", 'expired'::"text", 'unassigned'::"text", 'cancelled'::"text"]))),
    CONSTRAINT "web_contact_requests_un_solo_vehiculo_chk" CHECK (((((("vehicle_id" IS NOT NULL))::integer + (("catalog_vehicle_id" IS NOT NULL))::integer) + (("office_vehicle_id" IS NOT NULL))::integer) <= 1)),
    CONSTRAINT "web_contact_requests_visitor_chk" CHECK (("visitor_token" ~ '^[A-Za-z0-9_-]{16,64}$'::"text"))
);


ALTER TABLE "public"."web_contact_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_contact_requests" IS 'Una fila por cada vez que un visitante tocó «Contactar asesor». Es a la vez el mecanismo del turno, la bitácora del canal web y la métrica del embudo: cuántos clics, con qué asesor, desde qué página, sobre qué vehículo, y si terminó en contacto real o se venció.';



COMMENT ON COLUMN "public"."web_contact_requests"."ref_code" IS 'Código corto tipo WEB-4F2K que viaja en el texto de WhatsApp. Es lo que le permite al asesor decir «ya lo contacté» sobre ESTA solicitud y no otra. Alfabeto sin I, O, 0 ni 1: se dicta por teléfono sin ambigüedad.';



COMMENT ON COLUMN "public"."web_contact_requests"."visitor_token" IS 'Identificador anónimo de primera parte que guarda el navegador. NO es un dato personal: no hay nombre, teléfono ni correo asociado hasta que la persona escribe por WhatsApp. Sostiene la pegajosidad (que quien vuelve caiga con el mismo asesor) y el freno de abuso.';



COMMENT ON COLUMN "public"."web_contact_requests"."status" IS 'assigned = esperando confirmación · contacted = el asesor confirmó (a mano o por follow_up) · expired = se le pasó el tiempo, ya se reasignó · unassigned = no había ningún asesor con cupo, se mostró el número de respaldo · cancelled = lo cerró un admin. Las filas unassigned son la métrica más importante de la cola: cada una es un cliente que casi se pierde.';



COMMENT ON COLUMN "public"."web_contact_requests"."is_direct" IS 'true = el visitante entró por el perfil público de ese asesor y lo eligió. No consume turno, no mueve el puntero de rotación y NUNCA vence ni se reasigna: si eligió a esa persona, es de esa persona.';



COMMENT ON COLUMN "public"."web_contact_requests"."previous_request_id" IS 'Encadena las reasignaciones: si el asesor A dejó vencer, la fila nueva del asesor B apunta acá. Permite reconstruir «este cliente rebotó 2 veces antes de que alguien lo atendiera».';



COMMENT ON COLUMN "public"."web_contact_requests"."contact_signal" IS 'Cuál de las dos señales cerró la solicitud: manual (el asesor tocó «Contacté») o follow_up (registró el primer seguimiento sobre el lead vinculado). No hay señal automática de WhatsApp — no hay integración con la API de Meta.';



CREATE TABLE IF NOT EXISTS "public"."web_events" (
    "id" bigint NOT NULL,
    "visitor_token" "text",
    "event" "text" NOT NULL,
    "path" "text",
    "origen" "text",
    "ref_id" "uuid",
    "utm" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_events_event_chk" CHECK (("event" = ANY (ARRAY['page_view'::"text", 'vehiculo_view'::"text", 'contacto_click'::"text", 'guia_view'::"text", 'filtro_uso'::"text", 'asesor_view'::"text"]))),
    CONSTRAINT "web_events_visitor_chk" CHECK ((("visitor_token" IS NULL) OR ("visitor_token" ~ '^[A-Za-z0-9_-]{16,64}$'::"text")))
);


ALTER TABLE "public"."web_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_events" IS 'Eventos del sitio, de primera parte. NO guarda IP, ni user agent, ni nada que identifique a una persona: solo el token anónimo del navegador. Es exactamente lo que declara la política de cookies, y esa coherencia es deliberada — la política describe lo que el código hace, no al revés.';



ALTER TABLE "public"."web_events" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."web_events_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."web_faqs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "question" "text" NOT NULL,
    "answer" "text" NOT NULL,
    "category" "text" DEFAULT 'general'::"text" NOT NULL,
    "is_published" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_faqs_category_chk" CHECK (("category" = ANY (ARRAY['general'::"text", 'usa'::"text", 'china'::"text", 'oficina'::"text", 'pagos'::"text", 'legal'::"text"]))),
    CONSTRAINT "web_faqs_q_not_blank_chk" CHECK (("btrim"("question") <> ''::"text"))
);


ALTER TABLE "public"."web_faqs" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_faqs" IS 'Preguntas frecuentes por categoría. Se renderizan además como JSON-LD (schema.org/FAQPage) para que Google las muestre desplegadas — es tráfico gratis para consultas del tipo "cuánto cuesta importar un auto a Bolivia".';



CREATE OR REPLACE VIEW "public"."web_funnel_diario" WITH ("security_invoker"='true') AS
 SELECT (("created_at" AT TIME ZONE 'America/La_Paz'::"text"))::"date" AS "dia",
    "count"(*) FILTER (WHERE ("event" = 'page_view'::"text")) AS "visitas",
    "count"(DISTINCT "visitor_token") AS "visitantes",
    "count"(*) FILTER (WHERE ("event" = 'vehiculo_view'::"text")) AS "fichas_vistas",
    "count"(*) FILTER (WHERE ("event" = 'guia_view'::"text")) AS "guias_leidas",
    "count"(*) FILTER (WHERE ("event" = 'contacto_click'::"text")) AS "clics_contacto"
   FROM "public"."web_events" "e"
  GROUP BY ((("created_at" AT TIME ZONE 'America/La_Paz'::"text"))::"date");


ALTER VIEW "public"."web_funnel_diario" OWNER TO "postgres";


COMMENT ON VIEW "public"."web_funnel_diario" IS 'Embudo por día en hora de Bolivia. Agrupar en America/La_Paz y no en UTC importa: en UTC-4 un día "cierra" a las 20:00 hora local y los números de la tarde se van al día siguiente.';



CREATE TABLE IF NOT EXISTS "public"."web_settings" (
    "id" integer DEFAULT 1 NOT NULL,
    "site_name" "text" DEFAULT 'El Importador de Vehículos'::"text" NOT NULL,
    "site_tagline" "text",
    "whatsapp_fallback" "text",
    "office_address" "text",
    "office_city" "text",
    "office_hours" "text",
    "facebook_url" "text" DEFAULT 'https://www.facebook.com/elimportadordevehiculos'::"text",
    "tiktok_url" "text" DEFAULT 'https://www.tiktok.com/@elimportadorvehiculosbo'::"text",
    "contact_ttl_minutes" integer DEFAULT 30 NOT NULL,
    "sticky_days" integer DEFAULT 30 NOT NULL,
    "max_open_requests_default" integer DEFAULT 3 NOT NULL,
    "queue_enabled" boolean DEFAULT true NOT NULL,
    "show_usa" boolean DEFAULT true NOT NULL,
    "show_china" boolean DEFAULT true NOT NULL,
    "show_office" boolean DEFAULT true NOT NULL,
    "show_prices_bob" boolean DEFAULT true NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    "legal_business_name" "text",
    "tax_id" "text",
    CONSTRAINT "web_settings_max_open_chk" CHECK ((("max_open_requests_default" >= 1) AND ("max_open_requests_default" <= 50))),
    CONSTRAINT "web_settings_singleton" CHECK (("id" = 1)),
    CONSTRAINT "web_settings_sticky_chk" CHECK ((("sticky_days" >= 0) AND ("sticky_days" <= 365))),
    CONSTRAINT "web_settings_ttl_chk" CHECK ((("contact_ttl_minutes" >= 5) AND ("contact_ttl_minutes" <= 1440))),
    CONSTRAINT "web_settings_whatsapp_chk" CHECK ((("whatsapp_fallback" IS NULL) OR ("whatsapp_fallback" ~ '^\+?[0-9]{8,15}$'::"text")))
);


ALTER TABLE "public"."web_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_settings" IS 'Ajustes del sitio público, fila única (id = 1), gestionados por admin/owner desde /configuracion. Separado de app_settings a propósito: app_settings es el motor del cotizador y lo tocan las fórmulas versionadas; esto es contenido y política de la web.';



COMMENT ON COLUMN "public"."web_settings"."whatsapp_fallback" IS 'Número que atiende cuando la cola de asesores no puede asignar a nadie (todos ocupados, todos no disponibles, o queue_enabled = false). Sin él, un visitante en esa situación se queda sin a quién escribir.';



COMMENT ON COLUMN "public"."web_settings"."contact_ttl_minutes" IS 'Minutos que tiene un asesor para confirmar que contactó, antes de que la solicitud venza y se reasigne al siguiente de la cola. Default 30.';



COMMENT ON COLUMN "public"."web_settings"."sticky_days" IS 'Días durante los cuales un visitante que vuelve cae con el MISMO asesor en vez de consumir un turno nuevo. 0 desactiva la pegajosidad (cada clic sortea de nuevo). Default 30.';



COMMENT ON COLUMN "public"."web_settings"."legal_business_name" IS 'Razón social completa, tal como está inscrita. La usan el aviso legal, los términos de uso y la política de privacidad. Es lo único que identifica al responsable del tratamiento de datos.';



COMMENT ON COLUMN "public"."web_settings"."tax_id" IS 'NIT. Solo para las páginas legales. No es un dato sensible: figura en toda factura que emite la empresa.';



CREATE OR REPLACE VIEW "public"."web_queue_status" WITH ("security_invoker"='true') AS
 SELECT "q"."advisor_id",
    "p"."full_name",
    "p"."avatar_url",
    "q"."is_enabled",
    "q"."is_available",
    ("p"."public_whatsapp" IS NOT NULL) AS "tiene_whatsapp_publico",
    "p"."is_public_profile",
    "q"."last_assigned_at",
    "q"."assigned_total",
    "q"."contacted_total",
    "q"."expired_total",
    ( SELECT "count"(*) AS "count"
           FROM "public"."web_contact_requests" "r"
          WHERE (("r"."advisor_id" = "q"."advisor_id") AND ("r"."status" = 'assigned'::"text") AND (NOT "r"."is_direct"))) AS "abiertas",
    COALESCE("q"."max_open_requests", ( SELECT "ws"."max_open_requests_default"
           FROM "public"."web_settings" "ws"
          WHERE ("ws"."id" = 1))) AS "cupo",
        CASE
            WHEN ("q"."assigned_total" = 0) THEN NULL::numeric
            ELSE "round"(((100.0 * ("q"."contacted_total")::numeric) / ("q"."assigned_total")::numeric), 1)
        END AS "tasa_contacto_pct"
   FROM ("public"."web_advisor_queue" "q"
     JOIN "public"."profiles" "p" ON (("p"."id" = "q"."advisor_id")))
  WHERE ("p"."is_active" AND (NOT "p"."is_blocked"));


ALTER VIEW "public"."web_queue_status" OWNER TO "postgres";


COMMENT ON VIEW "public"."web_queue_status" IS 'Tablero de la cola para /configuracion y para el dashboard del dueño. tasa_contacto_pct es la métrica que importa: un asesor con 40 asignados y 12 contactados está dejando ir clientes, y eso no se ve en ninguna otra pantalla del CRM.';



CREATE TABLE IF NOT EXISTS "public"."web_testimonials" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "client_name" "text" NOT NULL,
    "city" "text",
    "quote" "text" NOT NULL,
    "vehicle_label" "text",
    "photo_url" "text",
    "lead_id" "uuid",
    "is_published" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "web_testimonials_quote_not_blank_chk" CHECK (("btrim"("quote") <> ''::"text"))
);


ALTER TABLE "public"."web_testimonials" OWNER TO "postgres";


COMMENT ON TABLE "public"."web_testimonials" IS 'Testimonios reales de clientes. lead_id es opcional y sirve para poder rastrear de quién salió; is_published arranca en false porque publicar el nombre de un cliente exige su permiso — es dato personal, no material de marketing de libre disposición.';



CREATE OR REPLACE VIEW "web"."ajustes" AS
 SELECT "site_name" AS "nombre",
    "site_tagline" AS "lema",
    "whatsapp_fallback" AS "whatsapp",
    "office_address" AS "direccion",
    "office_city" AS "ciudad",
    "office_hours" AS "horario",
    "facebook_url" AS "facebook",
    "tiktok_url" AS "tiktok",
    "show_prices_bob" AS "mostrar_bob",
    "legal_business_name" AS "razon_social",
    "tax_id" AS "nit"
   FROM "public"."web_settings" "w"
  WHERE ("id" = 1);


ALTER VIEW "web"."ajustes" OWNER TO "postgres";


COMMENT ON VIEW "web"."ajustes" IS 'Subconjunto de web_settings que el sitio puede leer sin autenticarse. Deja afuera los parámetros de la cola (TTL, sticky, cupos): son política interna y no le incumben al navegador.';



CREATE OR REPLACE VIEW "web"."asesores" AS
 SELECT "id",
    "handle",
    "full_name" AS "nombre",
    "avatar_url" AS "avatar",
    "public_title" AS "cargo",
    "bio",
    "public_whatsapp" AS "whatsapp",
    "public_specialties" AS "especialidades",
    "public_started_at" AS "desde",
    "social_fb" AS "facebook",
    "social_tiktok" AS "tiktok",
    "public_sort_order" AS "orden"
   FROM "public"."profiles" "p"
  WHERE ("is_public_profile" AND "is_active" AND (NOT "is_blocked") AND ("handle" IS NOT NULL) AND ("role" = 'advisor'::"public"."user_role"));


ALTER VIEW "web"."asesores" OWNER TO "postgres";


COMMENT ON VIEW "web"."asesores" IS 'Asesores con ficha pública. Cinco condiciones: opt-in explícito, activo, no bloqueado, con handle (la URL /a/<handle>) y rol advisor. Un dueño o admin NO aparece acá aunque prenda is_public_profile: la web publica a quien vende. Nunca sale email ni profiles.phone.';



CREATE OR REPLACE VIEW "web"."faqs" AS
 SELECT "question" AS "pregunta",
    "answer" AS "respuesta",
    "category" AS "categoria",
    "sort_order" AS "orden"
   FROM "public"."web_faqs" "f"
  WHERE "is_published";


ALTER VIEW "web"."faqs" OWNER TO "postgres";


CREATE OR REPLACE VIEW "web"."guias" AS
 SELECT "a"."slug",
    "a"."title" AS "titulo",
    "a"."excerpt" AS "resumen",
    "a"."body_md" AS "cuerpo",
    "a"."cover_url" AS "portada",
    "a"."category" AS "categoria",
    "a"."reading_minutes" AS "minutos",
    "a"."seo_title",
    "a"."seo_description",
    "a"."published_at" AS "publicado_en",
    "a"."sort_order" AS "orden",
    "p"."full_name" AS "autor",
    "p"."avatar_url" AS "autor_avatar",
    "p"."handle" AS "autor_handle"
   FROM ("public"."web_articles" "a"
     LEFT JOIN "public"."profiles" "p" ON (("p"."id" = "a"."author_id")))
  WHERE "a"."is_published";


ALTER VIEW "web"."guias" OWNER TO "postgres";


CREATE OR REPLACE VIEW "web"."testimonios" AS
 SELECT "client_name" AS "cliente",
    "city" AS "ciudad",
    "quote" AS "texto",
    "vehicle_label" AS "vehiculo",
    "photo_url" AS "foto",
    "sort_order" AS "orden"
   FROM "public"."web_testimonials" "t"
  WHERE "is_published";


ALTER VIEW "web"."testimonios" OWNER TO "postgres";


CREATE OR REPLACE VIEW "web"."vehiculos_china" AS
 SELECT 'china'::"text" AS "origen",
    "c"."id",
    "c"."public_slug" AS "slug",
    COALESCE(
        CASE
            WHEN (("c"."brand" IS NOT NULL) AND ("c"."model" IS NOT NULL) AND ("c"."model" ~~* (('%'::"text" || "c"."brand") || '%'::"text"))) THEN "c"."model"
            WHEN (("c"."brand" IS NOT NULL) AND ("c"."model" IS NOT NULL)) THEN (("c"."brand" || ' '::"text") || "c"."model")
            ELSE COALESCE("c"."model", "c"."brand")
        END, "c"."description") AS "titulo",
    "c"."year" AS "anio",
    NULL::"text" AS "color",
        CASE
            WHEN ("c"."condition" = 'used'::"text") THEN "c"."mileage_km"
            ELSE NULL::integer
        END AS "km",
    "public"."transmission_type_label"("c"."transmission") AS "transmision",
    ("c"."fuel_type")::"text" AS "combustible",
    "public"."catalog_body_style_label"("c"."body_style") AS "carroceria",
    "public"."catalog_drivetrain_label"("c"."drivetrain") AS "traccion",
        CASE
            WHEN ("c"."displacement_cc" IS NOT NULL) THEN (("round"((("c"."displacement_cc")::numeric / (1000)::numeric), 1))::"text" || 'L'::"text")
            ELSE NULL::"text"
        END AS "motor",
    NULL::"text" AS "cilindros",
    "public"."catalog_body_style_label"("c"."body_style") AS "tipo",
    "c"."public_price_usd" AS "precio_usd",
    NULL::numeric(14,2) AS "precio_bob",
    "c"."public_price_note" AS "precio_nota",
    NULL::numeric(14,2) AS "compra_inmediata_usd",
    NULL::numeric(14,2) AS "valor_mercado_usa_usd",
    "c"."public_highlight" AS "destacado",
    NULL::"text" AS "lote",
    NULL::"text" AS "ubicacion",
    NULL::"date" AS "fecha_subasta",
    NULL::timestamp with time zone AS "fin_subasta_utc",
    NULL::"text" AS "estado_subasta",
    NULL::"text"[] AS "banderas_subasta",
    NULL::"text" AS "dano_principal",
    NULL::"text" AS "dano_secundario",
    NULL::"text" AS "codigo_titulo",
    NULL::boolean AS "enciende_y_anda",
    NULL::boolean AS "tiene_llave",
    NULL::"text" AS "nota_subasta",
    NULL::"text" AS "vin_parcial",
    ( SELECT "i"."url"
           FROM "public"."catalog_vehicle_images" "i"
          WHERE ("i"."catalog_vehicle_id" = "c"."id")
          ORDER BY "i"."sort_order", "i"."created_at"
         LIMIT 1) AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at") AS "array_agg"
           FROM "public"."catalog_vehicle_images" "i"
          WHERE ("i"."catalog_vehicle_id" = "c"."id")), '{}'::"text"[]) AS "imagenes",
    "cc"."name" AS "categoria",
    "c"."description" AS "descripcion",
    "c"."condition" AS "condicion",
    NULL::boolean AS "negociable",
    NULL::boolean AS "acepta_permuta",
    "c"."created_at" AS "publicado_en",
    "c"."updated_at" AS "actualizado_en",
    "c"."brand" AS "marca",
    "c"."model" AS "modelo"
   FROM ("public"."catalog_vehicles" "c"
     JOIN "public"."catalog_categories" "cc" ON (("cc"."id" = "c"."category_id")))
  WHERE ("c"."is_public" AND "c"."is_active" AND "cc"."is_active" AND ( SELECT "ws"."show_china"
           FROM "public"."web_settings" "ws"
          WHERE ("ws"."id" = 1)));


ALTER VIEW "web"."vehiculos_china" OWNER TO "postgres";


COMMENT ON VIEW "web"."vehiculos_china" IS 'Catálogo China publicado. Ficha técnica con labels en español, heredada de 20260901070000 (ver esa migración antes de tocar las expresiones). Desde 20260902010000 expone además marca y modelo, al final, para el filtro por marca del catálogo público. NO expone fob_usd ni purchase_price_china: son costo de compra.';



CREATE OR REPLACE VIEW "web"."vehiculos_oficina" AS
 SELECT 'oficina'::"text" AS "origen",
    "id",
    "public_slug" AS "slug",
    "title" AS "titulo",
    "year" AS "anio",
    "color",
    "mileage_km" AS "km",
    ("transmission")::"text" AS "transmision",
    ("fuel_type")::"text" AS "combustible",
    "body_style" AS "carroceria",
    "drivetrain" AS "traccion",
    "engine_type" AS "motor",
    NULL::"text" AS "cilindros",
    NULL::"text" AS "tipo",
    "price_usd" AS "precio_usd",
        CASE
            WHEN ( SELECT "ws"."show_prices_bob"
               FROM "public"."web_settings" "ws"
              WHERE ("ws"."id" = 1)) THEN "price_bob"
            ELSE NULL::numeric(14,2)
        END AS "precio_bob",
    NULL::"text" AS "precio_nota",
    NULL::numeric(14,2) AS "compra_inmediata_usd",
    NULL::numeric(14,2) AS "valor_mercado_usa_usd",
    "public_highlight" AS "destacado",
    NULL::"text" AS "lote",
    "location" AS "ubicacion",
    NULL::"date" AS "fecha_subasta",
    NULL::timestamp with time zone AS "fin_subasta_utc",
    NULL::"text" AS "estado_subasta",
    NULL::"text"[] AS "banderas_subasta",
    NULL::"text" AS "dano_principal",
    NULL::"text" AS "dano_secundario",
    NULL::"text" AS "codigo_titulo",
    NULL::boolean AS "enciende_y_anda",
    NULL::boolean AS "tiene_llave",
    NULL::"text" AS "nota_subasta",
        CASE
            WHEN (("vin" IS NULL) OR ("length"("vin") < 8)) THEN NULL::"text"
            ELSE (("left"("vin", 3) || '·····'::"text") || "right"("vin", 4))
        END AS "vin_parcial",
    ( SELECT "i"."url"
           FROM "public"."office_vehicle_images" "i"
          WHERE ("i"."office_vehicle_id" = "o"."id")
          ORDER BY "i"."sort_order", "i"."created_at"
         LIMIT 1) AS "imagen",
    COALESCE(( SELECT "array_agg"("i"."url" ORDER BY "i"."sort_order", "i"."created_at") AS "array_agg"
           FROM "public"."office_vehicle_images" "i"
          WHERE ("i"."office_vehicle_id" = "o"."id")), '{}'::"text"[]) AS "imagenes",
    NULL::"text" AS "categoria",
    "description" AS "descripcion",
    "condition" AS "condicion",
    "is_negotiable" AS "negociable",
    "accepts_trade_in" AS "acepta_permuta",
    COALESCE("published_at", "created_at") AS "publicado_en",
    "updated_at" AS "actualizado_en",
    "brand" AS "marca",
    "model" AS "modelo"
   FROM "public"."office_vehicles" "o"
  WHERE ("is_public" AND "is_active" AND ("status" = 'available'::"text") AND ( SELECT "ws"."show_office"
           FROM "public"."web_settings" "ws"
          WHERE ("ws"."id" = 1)));


ALTER VIEW "web"."vehiculos_oficina" OWNER TO "postgres";


COMMENT ON VIEW "web"."vehiculos_oficina" IS 'Vehículos en oficina listos para compra directa. Solo status = available: reservado o vendido sale de la web solo, sin que nadie despublique nada. min_price_usd (el piso de negociación) y sold_price_usd jamás salen.';



CREATE OR REPLACE VIEW "web"."vehiculos_usa" AS
 SELECT 'usa'::"text" AS "origen",
    "v"."id",
    "v"."public_slug" AS "slug",
    "v"."name" AS "titulo",
    "v"."year" AS "anio",
    "v"."color",
    "v"."mileage" AS "km",
    ("v"."transmission")::"text" AS "transmision",
    "v"."fuel_type" AS "combustible",
    "v"."body_style" AS "carroceria",
    "v"."drivetrain" AS "traccion",
    "v"."engine_type" AS "motor",
    "v"."cylinders" AS "cilindros",
    "v"."vehicle_type" AS "tipo",
    "v"."public_price_usd" AS "precio_usd",
    NULL::numeric(14,2) AS "precio_bob",
    "v"."public_price_note" AS "precio_nota",
    "v"."buy_now_price" AS "compra_inmediata_usd",
    "v"."estimated_retail_value" AS "valor_mercado_usa_usd",
    "v"."public_highlight" AS "destacado",
    "v"."lot" AS "lote",
    "v"."location" AS "ubicacion",
    "v"."auction_date" AS "fecha_subasta",
    "v"."auction_end_utc" AS "fin_subasta_utc",
    ("v"."sale_status")::"text" AS "estado_subasta",
    "v"."sale_flags" AS "banderas_subasta",
    "v"."primary_damage" AS "dano_principal",
    "v"."secondary_damage" AS "dano_secundario",
    "v"."title_code" AS "codigo_titulo",
    "v"."run_and_drive" AS "enciende_y_anda",
    "v"."has_key" AS "tiene_llave",
    "v"."auction_note" AS "nota_subasta",
        CASE
            WHEN (("v"."vin" IS NULL) OR ("length"("v"."vin") < 8)) THEN NULL::"text"
            ELSE (("left"("v"."vin", 3) || '·····'::"text") || "right"("v"."vin", 4))
        END AS "vin_parcial",
    "v"."image_url" AS "imagen",
    "array_remove"(ARRAY["v"."image_url", "v"."image_url_2", "v"."image_url_3", "v"."image_url_4", "v"."image_url_5"], NULL::"text") AS "imagenes",
    NULL::"text" AS "categoria",
    NULL::"text" AS "descripcion",
    NULL::"text" AS "condicion",
    NULL::boolean AS "negociable",
    NULL::boolean AS "acepta_permuta",
    "v"."created_at" AS "publicado_en",
    "v"."updated_at" AS "actualizado_en",
    "v"."brand" AS "marca",
    "v"."model" AS "modelo"
   FROM ("public"."vehicles" "v"
     JOIN "public"."vehicle_states" "s" ON (("s"."id" = "v"."current_state_id")))
  WHERE ("v"."is_public" AND ("v"."deleted_at" IS NULL) AND "s"."is_public_listing" AND "s"."is_active" AND ( SELECT "ws"."show_usa"
           FROM "public"."web_settings" "ws"
          WHERE ("ws"."id" = 1)));


ALTER VIEW "web"."vehiculos_usa" OWNER TO "postgres";


COMMENT ON VIEW "web"."vehiculos_usa" IS 'Vehículos de subasta en EE.UU. visibles en la web. Tres condiciones a la vez: el vehículo marcado is_public, su estado actual marcado is_public_listing, y el interruptor global web_settings.show_usa. El VIN sale enmascarado.';



CREATE OR REPLACE VIEW "web"."vehiculos" AS
 SELECT "vehiculos_usa"."origen",
    "vehiculos_usa"."id",
    "vehiculos_usa"."slug",
    "vehiculos_usa"."titulo",
    "vehiculos_usa"."anio",
    "vehiculos_usa"."color",
    "vehiculos_usa"."km",
    "vehiculos_usa"."transmision",
    "vehiculos_usa"."combustible",
    "vehiculos_usa"."carroceria",
    "vehiculos_usa"."traccion",
    "vehiculos_usa"."motor",
    "vehiculos_usa"."cilindros",
    "vehiculos_usa"."tipo",
    "vehiculos_usa"."precio_usd",
    "vehiculos_usa"."precio_bob",
    "vehiculos_usa"."precio_nota",
    "vehiculos_usa"."compra_inmediata_usd",
    "vehiculos_usa"."valor_mercado_usa_usd",
    "vehiculos_usa"."destacado",
    "vehiculos_usa"."lote",
    "vehiculos_usa"."ubicacion",
    "vehiculos_usa"."fecha_subasta",
    "vehiculos_usa"."fin_subasta_utc",
    "vehiculos_usa"."estado_subasta",
    "vehiculos_usa"."banderas_subasta",
    "vehiculos_usa"."dano_principal",
    "vehiculos_usa"."dano_secundario",
    "vehiculos_usa"."codigo_titulo",
    "vehiculos_usa"."enciende_y_anda",
    "vehiculos_usa"."tiene_llave",
    "vehiculos_usa"."nota_subasta",
    "vehiculos_usa"."vin_parcial",
    "vehiculos_usa"."imagen",
    "vehiculos_usa"."imagenes",
    "vehiculos_usa"."categoria",
    "vehiculos_usa"."descripcion",
    "vehiculos_usa"."condicion",
    "vehiculos_usa"."negociable",
    "vehiculos_usa"."acepta_permuta",
    "vehiculos_usa"."publicado_en",
    "vehiculos_usa"."actualizado_en",
    "vehiculos_usa"."marca",
    "vehiculos_usa"."modelo"
   FROM "web"."vehiculos_usa"
UNION ALL
 SELECT "vehiculos_china"."origen",
    "vehiculos_china"."id",
    "vehiculos_china"."slug",
    "vehiculos_china"."titulo",
    "vehiculos_china"."anio",
    "vehiculos_china"."color",
    "vehiculos_china"."km",
    "vehiculos_china"."transmision",
    "vehiculos_china"."combustible",
    "vehiculos_china"."carroceria",
    "vehiculos_china"."traccion",
    "vehiculos_china"."motor",
    "vehiculos_china"."cilindros",
    "vehiculos_china"."tipo",
    "vehiculos_china"."precio_usd",
    "vehiculos_china"."precio_bob",
    "vehiculos_china"."precio_nota",
    "vehiculos_china"."compra_inmediata_usd",
    "vehiculos_china"."valor_mercado_usa_usd",
    "vehiculos_china"."destacado",
    "vehiculos_china"."lote",
    "vehiculos_china"."ubicacion",
    "vehiculos_china"."fecha_subasta",
    "vehiculos_china"."fin_subasta_utc",
    "vehiculos_china"."estado_subasta",
    "vehiculos_china"."banderas_subasta",
    "vehiculos_china"."dano_principal",
    "vehiculos_china"."dano_secundario",
    "vehiculos_china"."codigo_titulo",
    "vehiculos_china"."enciende_y_anda",
    "vehiculos_china"."tiene_llave",
    "vehiculos_china"."nota_subasta",
    "vehiculos_china"."vin_parcial",
    "vehiculos_china"."imagen",
    "vehiculos_china"."imagenes",
    "vehiculos_china"."categoria",
    "vehiculos_china"."descripcion",
    "vehiculos_china"."condicion",
    "vehiculos_china"."negociable",
    "vehiculos_china"."acepta_permuta",
    "vehiculos_china"."publicado_en",
    "vehiculos_china"."actualizado_en",
    "vehiculos_china"."marca",
    "vehiculos_china"."modelo"
   FROM "web"."vehiculos_china"
UNION ALL
 SELECT "vehiculos_oficina"."origen",
    "vehiculos_oficina"."id",
    "vehiculos_oficina"."slug",
    "vehiculos_oficina"."titulo",
    "vehiculos_oficina"."anio",
    "vehiculos_oficina"."color",
    "vehiculos_oficina"."km",
    "vehiculos_oficina"."transmision",
    "vehiculos_oficina"."combustible",
    "vehiculos_oficina"."carroceria",
    "vehiculos_oficina"."traccion",
    "vehiculos_oficina"."motor",
    "vehiculos_oficina"."cilindros",
    "vehiculos_oficina"."tipo",
    "vehiculos_oficina"."precio_usd",
    "vehiculos_oficina"."precio_bob",
    "vehiculos_oficina"."precio_nota",
    "vehiculos_oficina"."compra_inmediata_usd",
    "vehiculos_oficina"."valor_mercado_usa_usd",
    "vehiculos_oficina"."destacado",
    "vehiculos_oficina"."lote",
    "vehiculos_oficina"."ubicacion",
    "vehiculos_oficina"."fecha_subasta",
    "vehiculos_oficina"."fin_subasta_utc",
    "vehiculos_oficina"."estado_subasta",
    "vehiculos_oficina"."banderas_subasta",
    "vehiculos_oficina"."dano_principal",
    "vehiculos_oficina"."dano_secundario",
    "vehiculos_oficina"."codigo_titulo",
    "vehiculos_oficina"."enciende_y_anda",
    "vehiculos_oficina"."tiene_llave",
    "vehiculos_oficina"."nota_subasta",
    "vehiculos_oficina"."vin_parcial",
    "vehiculos_oficina"."imagen",
    "vehiculos_oficina"."imagenes",
    "vehiculos_oficina"."categoria",
    "vehiculos_oficina"."descripcion",
    "vehiculos_oficina"."condicion",
    "vehiculos_oficina"."negociable",
    "vehiculos_oficina"."acepta_permuta",
    "vehiculos_oficina"."publicado_en",
    "vehiculos_oficina"."actualizado_en",
    "vehiculos_oficina"."marca",
    "vehiculos_oficina"."modelo"
   FROM "web"."vehiculos_oficina";


ALTER VIEW "web"."vehiculos" OWNER TO "postgres";


COMMENT ON VIEW "web"."vehiculos" IS 'Todo el inventario público en una sola forma, discriminado por la columna "origen" (usa | china | oficina). La consumen la portada, el buscador y el perfil de cada asesor.';



ALTER TABLE ONLY "public"."audit_logs" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."audit_logs_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_vehicle_files"
    ADD CONSTRAINT "catalog_vehicle_files_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_vehicle_images"
    ADD CONSTRAINT "catalog_vehicle_images_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."chat_conversation_members"
    ADD CONSTRAINT "chat_conversation_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."chat_conversation_members"
    ADD CONSTRAINT "chat_conversation_members_unq" UNIQUE ("conversation_id", "member_id");



ALTER TABLE ONLY "public"."chat_conversations"
    ADD CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id");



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



ALTER TABLE ONLY "public"."customs_declaration_vehicles"
    ADD CONSTRAINT "customs_declaration_vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customs_declarations"
    ADD CONSTRAINT "customs_declarations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."document_types"
    ADD CONSTRAINT "document_types_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."document_types"
    ADD CONSTRAINT "document_types_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_event_advisor_key" UNIQUE ("event_id", "advisor_id");



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."follow_ups"
    ADD CONSTRAINT "follow_ups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."help_link_hidden"
    ADD CONSTRAINT "help_link_hidden_uniq" UNIQUE ("link_id", "user_id");



ALTER TABLE ONLY "public"."help_links"
    ADD CONSTRAINT "help_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invoice_counters"
    ADD CONSTRAINT "invoice_counters_pkey" PRIMARY KEY ("series");



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_lead_id_advisor_id_key" UNIQUE ("lead_id", "advisor_id");



ALTER TABLE ONLY "public"."lead_advisors"
    ADD CONSTRAINT "lead_advisors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_favorites"
    ADD CONSTRAINT "lead_favorites_lead_id_user_id_key" UNIQUE ("lead_id", "user_id");



ALTER TABLE ONLY "public"."lead_favorites"
    ADD CONSTRAINT "lead_favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_key_key" UNIQUE ("key");



ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_phones"
    ADD CONSTRAINT "lead_phones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_code_key" UNIQUE ("access_code");



ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_pkey" PRIMARY KEY ("lead_id");



ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_lead_id_user_id_key" UNIQUE ("lead_id", "user_id");



ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_pkey" PRIMARY KEY ("id");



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



ALTER TABLE ONLY "public"."office_vehicle_images"
    ADD CONSTRAINT "office_vehicle_images_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."opportunities"
    ADD CONSTRAINT "opportunities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."opportunity_state_history"
    ADD CONSTRAINT "opportunity_state_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."permissions"
    ADD CONSTRAINT "permissions_pkey" PRIMARY KEY ("key");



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



ALTER TABLE ONLY "public"."quote_formula_versions"
    ADD CONSTRAINT "qfv_id_source_uq" UNIQUE ("id", "import_source");



ALTER TABLE ONLY "public"."quote_attachments"
    ADD CONSTRAINT "quote_attachments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_comments"
    ADD CONSTRAINT "quote_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_depreciation_factors"
    ADD CONSTRAINT "quote_depreciation_factors_key" UNIQUE ("scope", "year");



ALTER TABLE ONLY "public"."quote_depreciation_factors"
    ADD CONSTRAINT "quote_depreciation_factors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_quote_id_user_id_key" UNIQUE ("quote_id", "user_id");



ALTER TABLE ONLY "public"."quote_formula_versions"
    ADD CONSTRAINT "quote_formula_versions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_invoices"
    ADD CONSTRAINT "quote_invoices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_invoices"
    ADD CONSTRAINT "quote_invoices_series_number_uniq" UNIQUE ("series", "number");



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_quote_id_reporter_id_key" UNIQUE ("quote_id", "reporter_id");



ALTER TABLE ONLY "public"."quote_revisions"
    ADD CONSTRAINT "quote_revisions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_key");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_key_unique" UNIQUE ("key");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."share_templates"
    ADD CONSTRAINT "share_templates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shipment_vehicles"
    ADD CONSTRAINT "shipment_vehicles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_pkey" PRIMARY KEY ("id");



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



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "role_id");



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_pkey" PRIMARY KEY ("id");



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



ALTER TABLE ONLY "public"."vehicle_state_requirements"
    ADD CONSTRAINT "vehicle_state_requirements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vehicle_state_requirements"
    ADD CONSTRAINT "vehicle_state_requirements_state_doc_key" UNIQUE ("state_id", "document_type_id");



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



ALTER TABLE ONLY "public"."visited_items"
    ADD CONSTRAINT "visited_items_pkey" PRIMARY KEY ("user_id", "kind", "entity_id");



ALTER TABLE ONLY "public"."web_advisor_queue"
    ADD CONSTRAINT "web_advisor_queue_pkey" PRIMARY KEY ("advisor_id");



ALTER TABLE ONLY "public"."web_articles"
    ADD CONSTRAINT "web_articles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."web_articles"
    ADD CONSTRAINT "web_articles_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_ref_code_key" UNIQUE ("ref_code");



ALTER TABLE ONLY "public"."web_events"
    ADD CONSTRAINT "web_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."web_faqs"
    ADD CONSTRAINT "web_faqs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."web_settings"
    ADD CONSTRAINT "web_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."web_testimonials"
    ADD CONSTRAINT "web_testimonials_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "customs_declaration_vehicles_active_vehicle_uq" ON "public"."customs_declaration_vehicles" USING "btree" ("vehicle_id") WHERE ("removed_at" IS NULL);



CREATE UNIQUE INDEX "customs_declarations_dui_number_uq" ON "public"."customs_declarations" USING "btree" ("dui_number") WHERE ("dui_number" IS NOT NULL);



CREATE INDEX "idx_audit_action" ON "public"."audit_logs" USING "btree" ("action");



CREATE INDEX "idx_audit_actor" ON "public"."audit_logs" USING "btree" ("actor_id");



CREATE INDEX "idx_audit_created" ON "public"."audit_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_audit_target" ON "public"."audit_logs" USING "btree" ("target_table", "target_id");



CREATE INDEX "idx_catalog_vehicles_active" ON "public"."catalog_vehicles" USING "btree" ("is_active");



CREATE INDEX "idx_catalog_vehicles_body_style" ON "public"."catalog_vehicles" USING "btree" ("body_style");



CREATE INDEX "idx_catalog_vehicles_brand" ON "public"."catalog_vehicles" USING "btree" ("brand");



CREATE INDEX "idx_catalog_vehicles_category" ON "public"."catalog_vehicles" USING "btree" ("category_id");



CREATE INDEX "idx_catalog_vehicles_condition" ON "public"."catalog_vehicles" USING "btree" ("condition");



CREATE UNIQUE INDEX "idx_catalog_vehicles_public_slug" ON "public"."catalog_vehicles" USING "btree" ("public_slug");



CREATE INDEX "idx_catalog_vehicles_web" ON "public"."catalog_vehicles" USING "btree" ("is_public", "is_active");



CREATE INDEX "idx_catalog_vehicles_year" ON "public"."catalog_vehicles" USING "btree" ("year");



CREATE INDEX "idx_ccc_category" ON "public"."contact_company_categories" USING "btree" ("category_id");



CREATE INDEX "idx_ccc_company" ON "public"."contact_company_categories" USING "btree" ("company_id");



CREATE INDEX "idx_chat_conversation_members_member" ON "public"."chat_conversation_members" USING "btree" ("member_id");



CREATE INDEX "idx_chat_conversations_created_by" ON "public"."chat_conversations" USING "btree" ("created_by");



CREATE UNIQUE INDEX "idx_chat_conversations_everyone" ON "public"."chat_conversations" USING "btree" ("is_everyone") WHERE "is_everyone";



CREATE INDEX "idx_chat_messages_conversation" ON "public"."chat_messages" USING "btree" ("conversation_id", "created_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_chat_messages_event" ON "public"."chat_messages" USING "btree" ("event_id") WHERE ("event_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_event" IS 'NO es unico, a proposito: events preexiste al chat y postear un evento ya
  existente en un segundo chat es plausible. Ese razonamiento sigue en pie,
  pero venia con un "no cuesta nada dejarlo abierto" que el incidente del
  2026-09-04 desmintio: costo la posibilidad de plantar una ficha apuntando a
  cualquier evento y autoconcederse lectura. Lo que valida QUIEN puede apuntar
  a que no es este indice -- es el WITH CHECK de "chat_messages: insertar" mas
  can_access_event (20260904070000). Un indice unico habria limitado a una
  ficha por evento sin preguntar de quien, que es la pregunta que importaba.';



CREATE INDEX "idx_chat_messages_lead" ON "public"."chat_messages" USING "btree" ("lead_id") WHERE ("lead_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_lead" IS 'NO es único: mismo criterio que idx_chat_messages_event/vehicle. A
  diferencia de esos dos, además no hay ninguna mitad (C) -- ver la cabecera
  del archivo.';



CREATE INDEX "idx_chat_messages_quote" ON "public"."chat_messages" USING "btree" ("quote_id") WHERE ("quote_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_quote" IS 'NO es único: mismo criterio que idx_chat_messages_event/vehicle.';



CREATE INDEX "idx_chat_messages_reply_to" ON "public"."chat_messages" USING "btree" ("reply_to_message_id") WHERE ("reply_to_message_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_reply_to" IS 'NO es único: responder al mismo mensaje desde varios envíos es válido,
  mismo criterio que idx_chat_messages_event/vehicle/lead/quote.';



CREATE UNIQUE INDEX "idx_chat_messages_task" ON "public"."chat_messages" USING "btree" ("task_id") WHERE (("task_id" IS NOT NULL) AND ("deleted_at" IS NULL));



COMMENT ON INDEX "public"."idx_chat_messages_task" IS 'Unico parcial: una tarea tiene A LO SUMO una ficha de origen viva. El
  deleted_at en el predicado evita quemar el task_id para siempre al borrar
  (suave) la ficha. OJO: esto es un invariante de MODELO, no un control de
  seguridad -- durante el incidente del 2026-09-04 fue lo unico que limito el
  alcance del ataque de tareas (solo las que no tenian ficha viva), y no lo
  cerro. El control es el WITH CHECK de "chat_messages: insertar" mas
  can_access_task.';



CREATE INDEX "idx_chat_messages_task_any" ON "public"."chat_messages" USING "btree" ("task_id") WHERE ("task_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_task_any" IS 'Responde "¿esta tarea tuvo ALGUNA VEZ una ficha?" -- la pregunta de
  is_standalone_task (20260905020000), que a proposito no filtra por
  deleted_at y por eso no puede usar idx_chat_messages_task (unico parcial
  sobre deleted_at IS NULL). No es un invariante ni un control de seguridad:
  es solo el indice que evita el Seq Scan medido. El invariante de "una ficha
  viva por tarea" sigue siendo el otro indice, y el control de seguridad sigue
  siendo el WITH CHECK de "chat_messages: insertar" mas can_access_task.';



CREATE INDEX "idx_chat_messages_vehicle" ON "public"."chat_messages" USING "btree" ("vehicle_id") WHERE ("vehicle_id" IS NOT NULL);



COMMENT ON INDEX "public"."idx_chat_messages_vehicle" IS 'NO es único: referenciar el mismo vehículo en más de un mensaje/chat es
  válido. Mismo criterio que idx_chat_messages_event.';



CREATE INDEX "idx_contact_companies_owner" ON "public"."contact_companies" USING "btree" ("owner_id");



CREATE INDEX "idx_contact_companies_visibility" ON "public"."contact_companies" USING "btree" ("visibility");



CREATE INDEX "idx_contact_people_company" ON "public"."contact_people" USING "btree" ("company_id");



CREATE INDEX "idx_contact_people_profile" ON "public"."contact_people" USING "btree" ("profile_id");



CREATE INDEX "idx_cpc_category" ON "public"."contact_person_categories" USING "btree" ("category_id");



CREATE INDEX "idx_cpc_person" ON "public"."contact_person_categories" USING "btree" ("person_id");



CREATE INDEX "idx_customs_declaration_vehicles_declaration" ON "public"."customs_declaration_vehicles" USING "btree" ("declaration_id");



CREATE INDEX "idx_customs_declaration_vehicles_vehicle" ON "public"."customs_declaration_vehicles" USING "btree" ("vehicle_id");



CREATE INDEX "idx_customs_declarations_tax_due" ON "public"."customs_declarations" USING "btree" ("tax_due_date") WHERE ("tax_due_date" IS NOT NULL);



CREATE INDEX "idx_cvf_vehicle" ON "public"."catalog_vehicle_files" USING "btree" ("catalog_vehicle_id");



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



CREATE INDEX "idx_fu_lead_recent" ON "public"."follow_ups" USING "btree" ("lead_id", "happened_at" DESC, "created_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_fu_reminder" ON "public"."follow_ups" USING "btree" ("reminder_at") WHERE ("is_reminder" AND (NOT "reminder_sent"));



CREATE INDEX "idx_help_links_global" ON "public"."help_links" USING "btree" ("sort_order") WHERE ("owner_id" IS NULL);



CREATE INDEX "idx_help_links_owner" ON "public"."help_links" USING "btree" ("owner_id", "sort_order");



CREATE INDEX "idx_hlh_user" ON "public"."help_link_hidden" USING "btree" ("user_id");



CREATE INDEX "idx_la_active" ON "public"."lead_advisors" USING "btree" ("lead_id", "advisor_id") WHERE ("revoked_at" IS NULL);



CREATE INDEX "idx_la_advisor" ON "public"."lead_advisors" USING "btree" ("advisor_id");



CREATE INDEX "idx_la_lead" ON "public"."lead_advisors" USING "btree" ("lead_id");



CREATE INDEX "idx_lead_fav_lead" ON "public"."lead_favorites" USING "btree" ("lead_id");



CREATE INDEX "idx_lead_fav_user" ON "public"."lead_favorites" USING "btree" ("user_id");



CREATE INDEX "idx_lead_origins_sort" ON "public"."lead_origins" USING "btree" ("sort_order");



CREATE INDEX "idx_lead_strike_lead" ON "public"."lead_strikethroughs" USING "btree" ("lead_id");



CREATE INDEX "idx_lead_strike_user" ON "public"."lead_strikethroughs" USING "btree" ("user_id");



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



CREATE INDEX "idx_notifications_antispam" ON "public"."notifications" USING "btree" ("recipient_id", "type", "ref_id", "created_at" DESC);



CREATE INDEX "idx_office_vehicles_active_sort" ON "public"."office_vehicles" USING "btree" ("is_active", "sort_order");



CREATE INDEX "idx_office_vehicles_brand" ON "public"."office_vehicles" USING "btree" ("brand");



CREATE UNIQUE INDEX "idx_office_vehicles_public_slug" ON "public"."office_vehicles" USING "btree" ("public_slug");



CREATE INDEX "idx_office_vehicles_source" ON "public"."office_vehicles" USING "btree" ("source_vehicle_id") WHERE ("source_vehicle_id" IS NOT NULL);



CREATE INDEX "idx_office_vehicles_status" ON "public"."office_vehicles" USING "btree" ("status");



CREATE INDEX "idx_office_vehicles_web" ON "public"."office_vehicles" USING "btree" ("is_public", "is_active", "status");



CREATE INDEX "idx_opp_active" ON "public"."opportunities" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_opp_advisor" ON "public"."opportunities" USING "btree" ("advisor_id");



CREATE INDEX "idx_opp_lead" ON "public"."opportunities" USING "btree" ("lead_id");



CREATE INDEX "idx_opp_pipeline" ON "public"."opportunities" USING "btree" ("pipeline_id");



CREATE INDEX "idx_opp_stage" ON "public"."opportunities" USING "btree" ("stage_id");



CREATE INDEX "idx_opp_status" ON "public"."opportunities" USING "btree" ("status");



CREATE INDEX "idx_opp_vehicle" ON "public"."opportunities" USING "btree" ("vehicle_id");



CREATE INDEX "idx_osh_opp" ON "public"."opportunity_state_history" USING "btree" ("opportunity_id");



CREATE INDEX "idx_ovi_url" ON "public"."office_vehicle_images" USING "btree" ("url");



CREATE INDEX "idx_ovi_vehicle" ON "public"."office_vehicle_images" USING "btree" ("office_vehicle_id", "sort_order");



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



CREATE INDEX "idx_profiles_public" ON "public"."profiles" USING "btree" ("is_public_profile", "is_active");



CREATE INDEX "idx_profiles_role" ON "public"."profiles" USING "btree" ("role");



CREATE INDEX "idx_pt_pipeline" ON "public"."pipeline_transitions" USING "btree" ("pipeline_id");



CREATE INDEX "idx_push_subscriptions_user_id" ON "public"."push_subscriptions" USING "btree" ("user_id");



CREATE INDEX "idx_qcom_parent" ON "public"."quote_comments" USING "btree" ("parent_id");



CREATE INDEX "idx_qcom_quote" ON "public"."quote_comments" USING "btree" ("quote_id");



CREATE INDEX "idx_qfav_quote" ON "public"."quote_favorites" USING "btree" ("quote_id");



CREATE INDEX "idx_qfav_user" ON "public"."quote_favorites" USING "btree" ("user_id");



CREATE INDEX "idx_qfv_import_source" ON "public"."quote_formula_versions" USING "btree" ("import_source");



CREATE INDEX "idx_qrep_quote" ON "public"."quote_reports" USING "btree" ("quote_id");



CREATE INDEX "idx_quote_attachments_quote" ON "public"."quote_attachments" USING "btree" ("quote_id");



CREATE INDEX "idx_quote_depreciation_factors_scope_sort" ON "public"."quote_depreciation_factors" USING "btree" ("scope", "sort_order");



CREATE INDEX "idx_quote_invoices_quote" ON "public"."quote_invoices" USING "btree" ("quote_id", "issued_at" DESC);



CREATE INDEX "idx_quote_revisions_quote" ON "public"."quote_revisions" USING "btree" ("quote_id", "changed_at" DESC);



CREATE INDEX "idx_quotes_catalog" ON "public"."quotes" USING "btree" ("catalog_vehicle_id");



CREATE INDEX "idx_quotes_created" ON "public"."quotes" USING "btree" ("created_by");



CREATE INDEX "idx_quotes_formula_version_id" ON "public"."quotes" USING "btree" ("formula_version_id");



CREATE INDEX "idx_quotes_import_source" ON "public"."quotes" USING "btree" ("import_source");



CREATE INDEX "idx_quotes_lead" ON "public"."quotes" USING "btree" ("lead_id");



CREATE INDEX "idx_quotes_office_vehicle" ON "public"."quotes" USING "btree" ("office_vehicle_id") WHERE ("office_vehicle_id" IS NOT NULL);



CREATE INDEX "idx_quotes_status" ON "public"."quotes" USING "btree" ("status");



CREATE INDEX "idx_quotes_vehicle" ON "public"."quotes" USING "btree" ("vehicle_id");



CREATE INDEX "idx_sales_active" ON "public"."sales" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_sales_advisor" ON "public"."sales" USING "btree" ("advisor_id");



CREATE INDEX "idx_sales_lead" ON "public"."sales" USING "btree" ("lead_id");



CREATE INDEX "idx_sales_vehicle" ON "public"."sales" USING "btree" ("vehicle_id");



CREATE INDEX "idx_share_templates_owner" ON "public"."share_templates" USING "btree" ("owner_id");



CREATE INDEX "idx_share_templates_visibility" ON "public"."share_templates" USING "btree" ("visibility");



CREATE INDEX "idx_shipment_vehicles_shipment" ON "public"."shipment_vehicles" USING "btree" ("shipment_id");



CREATE INDEX "idx_shipment_vehicles_vehicle" ON "public"."shipment_vehicles" USING "btree" ("vehicle_id");



CREATE INDEX "idx_shipments_eta" ON "public"."shipments" USING "btree" ("eta");



CREATE INDEX "idx_shipments_status" ON "public"."shipments" USING "btree" ("status");



CREATE UNIQUE INDEX "idx_stages_one_initial" ON "public"."pipeline_stages" USING "btree" ("pipeline_id") WHERE "is_initial";



CREATE INDEX "idx_stages_pipeline" ON "public"."pipeline_stages" USING "btree" ("pipeline_id", "sort_order");



CREATE INDEX "idx_tasks_assignee" ON "public"."tasks" USING "btree" ("assignee_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_tasks_created_by" ON "public"."tasks" USING "btree" ("created_by") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_tasks_due" ON "public"."tasks" USING "btree" ("due_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_transport_rates_route" ON "public"."transport_rates" USING "btree" ("route_id");



CREATE INDEX "idx_vehicle_documents_approved" ON "public"."vehicle_documents" USING "btree" ("vehicle_id", "document_type_id") WHERE (("status" = 'approved'::"text") AND ("deleted_at" IS NULL));



CREATE INDEX "idx_vehicle_documents_uploaded" ON "public"."vehicle_documents" USING "btree" ("vehicle_id") WHERE (("status" = 'uploaded'::"text") AND ("deleted_at" IS NULL));



CREATE INDEX "idx_vehicle_documents_vehicle" ON "public"."vehicle_documents" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vehicle_documents_vehicle_alive" ON "public"."vehicle_documents" USING "btree" ("vehicle_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicle_documents_vehicle_type" ON "public"."vehicle_documents" USING "btree" ("vehicle_id", "document_type_id");



CREATE INDEX "idx_vehicle_expenses_category" ON "public"."vehicle_expenses" USING "btree" ("expense_category_id");



CREATE INDEX "idx_vehicle_expenses_vehicle" ON "public"."vehicle_expenses" USING "btree" ("vehicle_id");



CREATE INDEX "idx_vehicle_expenses_vehicle_alive" ON "public"."vehicle_expenses" USING "btree" ("vehicle_id") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "idx_vehicle_leads_one_active" ON "public"."vehicle_leads" USING "btree" ("vehicle_id") WHERE ("is_active" = true);



CREATE INDEX "idx_vehicle_state_requirements_state" ON "public"."vehicle_state_requirements" USING "btree" ("state_id");



CREATE INDEX "idx_vehicles_active" ON "public"."vehicles" USING "btree" ("deleted_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_auction_end" ON "public"."vehicles" USING "btree" ("auction_end_at") WHERE (("auction_end_at" IS NOT NULL) AND ("auction_processed_at" IS NULL) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_vehicles_auction_end_open" ON "public"."vehicles" USING "btree" ("auction_end_at") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_brand" ON "public"."vehicles" USING "btree" ("brand");



CREATE INDEX "idx_vehicles_created" ON "public"."vehicles" USING "btree" ("created_by");



CREATE INDEX "idx_vehicles_lead" ON "public"."vehicles" USING "btree" ("current_lead_id");



CREATE INDEX "idx_vehicles_lot" ON "public"."vehicles" USING "btree" ("lot");



CREATE UNIQUE INDEX "idx_vehicles_platform_lot_active" ON "public"."vehicles" USING "btree" ("platform", "lot") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_port" ON "public"."vehicles" USING "btree" ("port_id");



CREATE UNIQUE INDEX "idx_vehicles_public_slug" ON "public"."vehicles" USING "btree" ("public_slug");



CREATE INDEX "idx_vehicles_sale_flags" ON "public"."vehicles" USING "gin" ("sale_flags");



CREATE INDEX "idx_vehicles_search_trgm" ON "public"."vehicles" USING "gin" ("public"."f_unaccent"("lower"((("name" || ' '::"text") || "lot"))) "extensions"."gin_trgm_ops") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vehicles_state" ON "public"."vehicles" USING "btree" ("current_state_id");



CREATE INDEX "idx_vehicles_status_instant" ON "public"."vehicles" USING "btree" ("sale_status", "auction_instant_utc");



CREATE INDEX "idx_vehicles_vin_trgm" ON "public"."vehicles" USING "gin" ("public"."f_unaccent"("lower"(COALESCE("vin", ''::"text"))) "extensions"."gin_trgm_ops") WHERE ("deleted_at" IS NULL);



COMMENT ON INDEX "public"."idx_vehicles_vin_trgm" IS 'Busqueda por VIN del buscador global (search_vehicles_global). Calcado de idx_vehicles_search_trgm, que cubre name || '' '' || lot y NO el VIN.

La expresion tiene que coincidir EXACTA con la del WHERE, coalesce incluido: cambiar una por la otra deja el indice inservible sin que nada falle ruidosamente.

Existe tanto para indexar el VIN como para rescatar al otro indice: Postgres no resuelve por indice un OR cuya otra rama no tiene ninguno, asi que sin este el `or vin like …` mandaba toda la consulta —tambien la parte de nombre y lote— a Parallel Seq Scan. Medido sobre 100k filas: 361 ms sin el, 45 ms con el.';



CREATE INDEX "idx_vehicles_web" ON "public"."vehicles" USING "btree" ("is_public", "deleted_at", "current_state_id");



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



CREATE INDEX "idx_vsh_vehicle_state_changed" ON "public"."vehicle_state_history" USING "btree" ("vehicle_id", "to_state_id", "changed_at" DESC);



CREATE INDEX "idx_wcr_lead" ON "public"."web_contact_requests" USING "btree" ("lead_id") WHERE ("lead_id" IS NOT NULL);



CREATE INDEX "idx_wcr_pendientes" ON "public"."web_contact_requests" USING "btree" ("advisor_id", "status") WHERE ("status" = 'assigned'::"text");



CREATE INDEX "idx_wcr_vencimiento" ON "public"."web_contact_requests" USING "btree" ("expires_at") WHERE ("status" = 'assigned'::"text");



CREATE INDEX "idx_wcr_visitor" ON "public"."web_contact_requests" USING "btree" ("visitor_token", "assigned_at" DESC);



CREATE INDEX "idx_web_advisor_queue_turno" ON "public"."web_advisor_queue" USING "btree" ("is_enabled", "is_available", "last_assigned_at" NULLS FIRST);



CREATE INDEX "idx_web_articles_pub" ON "public"."web_articles" USING "btree" ("is_published", "published_at" DESC);



CREATE INDEX "idx_web_events_fecha" ON "public"."web_events" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_web_events_ref" ON "public"."web_events" USING "btree" ("event", "ref_id");



CREATE UNIQUE INDEX "qfv_one_draft_uq" ON "public"."quote_formula_versions" USING "btree" ("import_source") WHERE ("status" = 'draft'::"text");



CREATE UNIQUE INDEX "qfv_one_published_uq" ON "public"."quote_formula_versions" USING "btree" ("import_source") WHERE ("status" = 'published'::"text");



CREATE UNIQUE INDEX "qfv_source_version_uq" ON "public"."quote_formula_versions" USING "btree" ("import_source", "version") WHERE ("version" IS NOT NULL);



CREATE INDEX "role_permissions_permission_key_idx" ON "public"."role_permissions" USING "btree" ("permission_key");



CREATE UNIQUE INDEX "shipment_vehicles_active_vehicle_uq" ON "public"."shipment_vehicles" USING "btree" ("vehicle_id") WHERE ("removed_at" IS NULL);



CREATE UNIQUE INDEX "user_roles_one_primary_per_user_idx" ON "public"."user_roles" USING "btree" ("user_id") WHERE "is_primary";



CREATE INDEX "user_roles_role_id_idx" ON "public"."user_roles" USING "btree" ("role_id");



CREATE OR REPLACE TRIGGER "my_notifications" AFTER INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."notify_push_webhook"();



CREATE CONSTRAINT TRIGGER "rbac_assert_role_coherence_profiles" AFTER INSERT OR UPDATE OF "role" ON "public"."profiles" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_assert_role_coherence"();



CREATE CONSTRAINT TRIGGER "rbac_assert_role_coherence_user_roles" AFTER INSERT OR DELETE OR UPDATE ON "public"."user_roles" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_assert_role_coherence"();



CREATE OR REPLACE TRIGGER "rbac_capture_permission_admin_profiles" BEFORE DELETE OR UPDATE OF "is_blocked" ON "public"."profiles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();



CREATE OR REPLACE TRIGGER "rbac_capture_permission_admin_role_permissions" BEFORE INSERT OR DELETE OR UPDATE ON "public"."role_permissions" FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();



CREATE OR REPLACE TRIGGER "rbac_capture_permission_admin_roles" BEFORE DELETE OR UPDATE ON "public"."roles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();



CREATE OR REPLACE TRIGGER "rbac_capture_permission_admin_user_roles" BEFORE INSERT OR DELETE OR UPDATE ON "public"."user_roles" FOR EACH STATEMENT EXECUTE FUNCTION "public"."rbac_capture_permission_admin_state"();



CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_profiles" AFTER DELETE OR UPDATE OF "is_blocked" ON "public"."profiles" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();



CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_role_permissions" AFTER INSERT OR DELETE OR UPDATE ON "public"."role_permissions" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();



CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_roles" AFTER DELETE OR UPDATE ON "public"."roles" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();



CREATE CONSTRAINT TRIGGER "rbac_guard_permission_admin_user_roles" AFTER INSERT OR DELETE OR UPDATE ON "public"."user_roles" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."rbac_guard_permission_admin_exists"();



CREATE OR REPLACE TRIGGER "rbac_roles_guard" BEFORE DELETE OR UPDATE ON "public"."roles" FOR EACH ROW EXECUTE FUNCTION "public"."rbac_roles_guard"();



CREATE OR REPLACE TRIGGER "rbac_sync_profile_role" AFTER INSERT OR UPDATE ON "public"."user_roles" FOR EACH ROW EXECUTE FUNCTION "public"."rbac_sync_profile_role"();



CREATE OR REPLACE TRIGGER "rbac_sync_user_primary_role" AFTER INSERT OR UPDATE OF "role" ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."rbac_sync_user_primary_role"();



CREATE OR REPLACE TRIGGER "rbac_user_roles_guard" BEFORE INSERT OR UPDATE ON "public"."user_roles" FOR EACH ROW EXECUTE FUNCTION "public"."rbac_user_roles_guard"();



CREATE OR REPLACE TRIGGER "trg_app_settings_rates_updated_at" BEFORE UPDATE ON "public"."app_settings" FOR EACH ROW EXECUTE FUNCTION "public"."set_rates_updated_at"();



CREATE OR REPLACE TRIGGER "trg_app_settings_upd" BEFORE UPDATE ON "public"."app_settings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_assign_creator_seq" BEFORE INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."assign_creator_seq"();



CREATE OR REPLACE TRIGGER "trg_catalog_categories_upd" BEFORE UPDATE ON "public"."catalog_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_catalog_custom_fields_default" BEFORE INSERT OR UPDATE ON "public"."catalog_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."normalize_catalog_custom_fields"();



CREATE OR REPLACE TRIGGER "trg_catalog_vehicles_public_slug" BEFORE INSERT OR UPDATE ON "public"."catalog_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."catalog_vehicles_set_public_slug"();



CREATE OR REPLACE TRIGGER "trg_catalog_vehicles_upd" BEFORE UPDATE ON "public"."catalog_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_chat_conversations_upd" BEFORE UPDATE ON "public"."chat_conversations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_chat_messages_upd" BEFORE UPDATE ON "public"."chat_messages" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_categories_upd" BEFORE UPDATE ON "public"."contact_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_companies_upd" BEFORE UPDATE ON "public"."contact_companies" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_contact_people_upd" BEFORE UPDATE ON "public"."contact_people" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_create_lead_opportunity" AFTER INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."create_lead_opportunity"();



CREATE OR REPLACE TRIGGER "trg_create_lead_owner_advisor" AFTER INSERT ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."create_lead_owner_advisor"();



CREATE OR REPLACE TRIGGER "trg_customs_declarations_upd" BEFORE UPDATE ON "public"."customs_declarations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_document_types_upd" BEFORE UPDATE ON "public"."document_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_events_upd" BEFORE UPDATE ON "public"."events" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_expense_categories_upd" BEFORE UPDATE ON "public"."expense_categories" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_expense_over_budget" AFTER INSERT OR UPDATE OF "amount", "currency", "exchange_rate_applied", "deleted_at" ON "public"."vehicle_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."notify_expense_over_budget"();



CREATE OR REPLACE TRIGGER "trg_follow_up_inserted" AFTER INSERT ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."update_last_follow_up"();



CREATE OR REPLACE TRIGGER "trg_follow_ups_upd" BEFORE UPDATE ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_follow_ups_web_contact" AFTER INSERT ON "public"."follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."web_contact_confirm_on_follow_up"();



CREATE OR REPLACE TRIGGER "trg_help_links_upd" BEFORE UPDATE ON "public"."help_links" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_lead_origins_guard" BEFORE UPDATE ON "public"."lead_origins" FOR EACH ROW EXECUTE FUNCTION "public"."lead_origins_guard"();



CREATE OR REPLACE TRIGGER "trg_lead_origins_upd" BEFORE UPDATE ON "public"."lead_origins" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_lead_portal_access_upd" BEFORE UPDATE ON "public"."lead_portal_access" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_lead_tags_upd" BEFORE UPDATE ON "public"."lead_tags" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_leads_lock_created_by" BEFORE UPDATE ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."lock_lead_created_by"();



CREATE OR REPLACE TRIGGER "trg_leads_upd" BEFORE UPDATE ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_log_leads" AFTER INSERT OR UPDATE ON "public"."leads" FOR EACH ROW EXECUTE FUNCTION "public"."log_lead_changes"();



CREATE OR REPLACE TRIGGER "trg_log_payments" AFTER INSERT OR UPDATE ON "public"."vehicle_payments" FOR EACH ROW EXECUTE FUNCTION "public"."log_payment_changes"();



CREATE OR REPLACE TRIGGER "trg_log_quotes" AFTER INSERT OR UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."log_quote_changes"();



CREATE OR REPLACE TRIGGER "trg_log_tag_assignments" AFTER INSERT OR DELETE ON "public"."lead_tag_assignments" FOR EACH ROW EXECUTE FUNCTION "public"."log_tag_assignment_changes"();



CREATE OR REPLACE TRIGGER "trg_log_tags" AFTER INSERT OR DELETE OR UPDATE ON "public"."lead_tags" FOR EACH ROW EXECUTE FUNCTION "public"."log_tag_changes"();



CREATE OR REPLACE TRIGGER "trg_log_vehicles" AFTER INSERT OR UPDATE ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."log_vehicle_changes"();



CREATE OR REPLACE TRIGGER "trg_office_custom_fields_default" BEFORE INSERT OR UPDATE ON "public"."office_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."normalize_catalog_custom_fields"();



CREATE OR REPLACE TRIGGER "trg_office_vehicles_public_slug" BEFORE INSERT OR UPDATE ON "public"."office_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."office_vehicles_set_public_slug"();



CREATE OR REPLACE TRIGGER "trg_office_vehicles_upd" BEFORE UPDATE ON "public"."office_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_opportunities_upd" BEFORE UPDATE ON "public"."opportunities" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_payments_upd" BEFORE UPDATE ON "public"."vehicle_payments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_pipeline_stages_upd" BEFORE UPDATE ON "public"."pipeline_stages" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_pipelines_upd" BEFORE UPDATE ON "public"."pipelines" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_ports_upd" BEFORE UPDATE ON "public"."ports" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_profiles_upd" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_profiles_web_queue" AFTER INSERT OR UPDATE OF "role" ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."web_advisor_queue_sync"();



CREATE OR REPLACE TRIGGER "trg_qcom_set_author" BEFORE INSERT ON "public"."quote_comments" FOR EACH ROW EXECUTE FUNCTION "public"."set_comment_author"();



CREATE OR REPLACE TRIGGER "trg_qcom_upd" BEFORE UPDATE ON "public"."quote_comments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_qfav_count" AFTER INSERT OR DELETE ON "public"."quote_favorites" FOR EACH ROW EXECUTE FUNCTION "public"."tg_quote_favorites_count"();



CREATE OR REPLACE TRIGGER "trg_qrep_apply" AFTER INSERT OR DELETE ON "public"."quote_reports" FOR EACH ROW EXECUTE FUNCTION "public"."tg_quote_reports_apply"();



CREATE OR REPLACE TRIGGER "trg_quote_depreciation_factors_upd" BEFORE UPDATE ON "public"."quote_depreciation_factors" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_quote_revisions" AFTER UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."log_quote_revision"();



CREATE OR REPLACE TRIGGER "trg_quotes_enforce_final" BEFORE UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_final_quote_edit"();



CREATE OR REPLACE TRIGGER "trg_quotes_upd" BEFORE UPDATE ON "public"."quotes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_sales_upd" BEFORE UPDATE ON "public"."sales" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_seed_pipeline_on_profile" AFTER INSERT ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."seed_pipeline_on_profile"();



CREATE OR REPLACE TRIGGER "trg_share_templates_upd" BEFORE UPDATE ON "public"."share_templates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_shipments_upd" BEFORE UPDATE ON "public"."shipments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_tasks_upd" BEFORE UPDATE ON "public"."tasks" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_tax_ice_brackets_upd" BEFORE UPDATE ON "public"."tax_ice_brackets" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_tax_vehicle_types_upd" BEFORE UPDATE ON "public"."tax_vehicle_types" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_transport_rates_upd" BEFORE UPDATE ON "public"."transport_rates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_transport_routes_upd" BEFORE UPDATE ON "public"."transport_routes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicle_documents_upd" BEFORE UPDATE ON "public"."vehicle_documents" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicle_expenses_upd" BEFORE UPDATE ON "public"."vehicle_expenses" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicle_states_upd" BEFORE UPDATE ON "public"."vehicle_states" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vehicles_marca_modelo" BEFORE INSERT OR UPDATE OF "name" ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."vehicles_set_marca_modelo"();



CREATE OR REPLACE TRIGGER "trg_vehicles_public_slug" BEFORE INSERT OR UPDATE ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."vehicles_set_public_slug"();



CREATE OR REPLACE TRIGGER "trg_vehicles_upd" BEFORE UPDATE ON "public"."vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vfu_upd" BEFORE UPDATE ON "public"."vehicle_follow_ups" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vi_upd" BEFORE UPDATE ON "public"."vehicle_interests" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_vr_upd" BEFORE UPDATE ON "public"."vehicle_reservations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_web_advisor_queue_upd" BEFORE UPDATE ON "public"."web_advisor_queue" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_web_articles_upd" BEFORE UPDATE ON "public"."web_articles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_web_faqs_upd" BEFORE UPDATE ON "public"."web_faqs" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_web_settings_upd" BEFORE UPDATE ON "public"."web_settings" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_web_testimonials_upd" BEFORE UPDATE ON "public"."web_testimonials" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_importer_profile_id_fkey" FOREIGN KEY ("importer_profile_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."app_settings"
    ADD CONSTRAINT "app_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_categories"
    ADD CONSTRAINT "catalog_categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_vehicle_files"
    ADD CONSTRAINT "catalog_vehicle_files_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."catalog_vehicle_files"
    ADD CONSTRAINT "catalog_vehicle_files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."catalog_vehicle_images"
    ADD CONSTRAINT "catalog_vehicle_images_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."catalog_categories"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."catalog_vehicles"
    ADD CONSTRAINT "catalog_vehicles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."chat_conversation_members"
    ADD CONSTRAINT "chat_conversation_members_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."chat_conversation_members"
    ADD CONSTRAINT "chat_conversation_members_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."chat_conversations"
    ADD CONSTRAINT "chat_conversations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "public"."chat_conversations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_reply_to_message_id_fkey" FOREIGN KEY ("reply_to_message_id") REFERENCES "public"."chat_messages"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."chat_messages"
    ADD CONSTRAINT "chat_messages_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE RESTRICT;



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



ALTER TABLE ONLY "public"."customs_declaration_vehicles"
    ADD CONSTRAINT "customs_declaration_vehicles_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customs_declaration_vehicles"
    ADD CONSTRAINT "customs_declaration_vehicles_declaration_id_fkey" FOREIGN KEY ("declaration_id") REFERENCES "public"."customs_declarations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customs_declaration_vehicles"
    ADD CONSTRAINT "customs_declaration_vehicles_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customs_declarations"
    ADD CONSTRAINT "customs_declarations_broker_company_id_fkey" FOREIGN KEY ("broker_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customs_declarations"
    ADD CONSTRAINT "customs_declarations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customs_declarations"
    ADD CONSTRAINT "customs_declarations_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."document_types"
    ADD CONSTRAINT "document_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."document_types"
    ADD CONSTRAINT "document_types_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."event_recipients"
    ADD CONSTRAINT "event_recipients_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."events"
    ADD CONSTRAINT "events_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."expense_categories"
    ADD CONSTRAINT "expense_categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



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



ALTER TABLE ONLY "public"."lead_favorites"
    ADD CONSTRAINT "lead_favorites_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_favorites"
    ADD CONSTRAINT "lead_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_origins"
    ADD CONSTRAINT "lead_origins_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_phones"
    ADD CONSTRAINT "lead_phones_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_strikethroughs"
    ADD CONSTRAINT "lead_strikethroughs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tag_assignments"
    ADD CONSTRAINT "lead_tag_assignments_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."lead_tags"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lead_tags"
    ADD CONSTRAINT "lead_tags_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."leads"
    ADD CONSTRAINT "leads_origin_fkey" FOREIGN KEY ("origin") REFERENCES "public"."lead_origins"("key") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."office_vehicle_images"
    ADD CONSTRAINT "office_vehicle_images_office_vehicle_id_fkey" FOREIGN KEY ("office_vehicle_id") REFERENCES "public"."office_vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_reserved_for_lead_id_fkey" FOREIGN KEY ("reserved_for_lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_source_vehicle_id_fkey" FOREIGN KEY ("source_vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."office_vehicles"
    ADD CONSTRAINT "office_vehicles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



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



ALTER TABLE ONLY "public"."quote_depreciation_factors"
    ADD CONSTRAINT "quote_depreciation_factors_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_depreciation_factors"
    ADD CONSTRAINT "quote_depreciation_factors_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_favorites"
    ADD CONSTRAINT "quote_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_formula_versions"
    ADD CONSTRAINT "quote_formula_versions_source_version_id_fkey" FOREIGN KEY ("source_version_id") REFERENCES "public"."quote_formula_versions"("id");



ALTER TABLE ONLY "public"."quote_invoices"
    ADD CONSTRAINT "quote_invoices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_invoices"
    ADD CONSTRAINT "quote_invoices_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."quote_invoices"
    ADD CONSTRAINT "quote_invoices_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_reports"
    ADD CONSTRAINT "quote_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quote_revisions"
    ADD CONSTRAINT "quote_revisions_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quote_revisions"
    ADD CONSTRAINT "quote_revisions_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_formula_version_fk" FOREIGN KEY ("formula_version_id", "import_source") REFERENCES "public"."quote_formula_versions"("id", "import_source") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_office_vehicle_id_fkey" FOREIGN KEY ("office_vehicle_id") REFERENCES "public"."office_vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."quotes"
    ADD CONSTRAINT "quotes_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_permission_key_fkey" FOREIGN KEY ("permission_key") REFERENCES "public"."permissions"("key") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."share_templates"
    ADD CONSTRAINT "share_templates_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shipment_vehicles"
    ADD CONSTRAINT "shipment_vehicles_added_by_fkey" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipment_vehicles"
    ADD CONSTRAINT "shipment_vehicles_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shipment_vehicles"
    ADD CONSTRAINT "shipment_vehicles_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_carrier_company_id_fkey" FOREIGN KEY ("carrier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_destination_port_id_fkey" FOREIGN KEY ("destination_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_origin_port_id_fkey" FOREIGN KEY ("origin_port_id") REFERENCES "public"."ports"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipments"
    ADD CONSTRAINT "shipments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."tasks"
    ADD CONSTRAINT "tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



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



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."document_types"("id");



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_documents"
    ADD CONSTRAINT "vehicle_documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_contact_company_id_fkey" FOREIGN KEY ("contact_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_expense_category_id_fkey" FOREIGN KEY ("expense_category_id") REFERENCES "public"."expense_categories"("id");



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE CASCADE;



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



ALTER TABLE ONLY "public"."vehicle_state_requirements"
    ADD CONSTRAINT "vehicle_state_requirements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."vehicle_state_requirements"
    ADD CONSTRAINT "vehicle_state_requirements_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "public"."document_types"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vehicle_state_requirements"
    ADD CONSTRAINT "vehicle_state_requirements_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."vehicle_states"("id") ON DELETE CASCADE;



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



ALTER TABLE ONLY "public"."visited_items"
    ADD CONSTRAINT "visited_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."web_advisor_queue"
    ADD CONSTRAINT "web_advisor_queue_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."web_articles"
    ADD CONSTRAINT "web_articles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_articles"
    ADD CONSTRAINT "web_articles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_articles"
    ADD CONSTRAINT "web_articles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_contacted_by_fkey" FOREIGN KEY ("contacted_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_office_vehicle_id_fkey" FOREIGN KEY ("office_vehicle_id") REFERENCES "public"."office_vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_previous_request_id_fkey" FOREIGN KEY ("previous_request_id") REFERENCES "public"."web_contact_requests"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."web_settings"
    ADD CONSTRAINT "web_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_testimonials"
    ADD CONSTRAINT "web_testimonials_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id");



ALTER TABLE ONLY "public"."web_testimonials"
    ADD CONSTRAINT "web_testimonials_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;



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



ALTER TABLE "public"."catalog_vehicle_files" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_vehicle_files: admin/owner gestionar" ON "public"."catalog_vehicle_files" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_vehicle_files: leer autenticado" ON "public"."catalog_vehicle_files" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."catalog_vehicle_images" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_vehicle_images: admin/owner gestionar" ON "public"."catalog_vehicle_images" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_vehicle_images: leer autenticado" ON "public"."catalog_vehicle_images" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."catalog_vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "catalog_vehicles: admin/owner gestionar" ON "public"."catalog_vehicles" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "catalog_vehicles: leer autenticado" ON "public"."catalog_vehicles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "ccc: acceso" ON "public"."contact_company_categories" TO "authenticated" USING ("public"."can_access_contact_company"("company_id")) WITH CHECK ("public"."can_access_contact_company"("company_id"));



ALTER TABLE "public"."chat_conversation_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "chat_conversation_members: editar" ON "public"."chat_conversation_members" FOR UPDATE TO "authenticated" USING (("member_id" = "auth"."uid"())) WITH CHECK ((("member_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversation_members: eliminar" ON "public"."chat_conversation_members" FOR DELETE TO "authenticated" USING (((("member_id" = "auth"."uid"()) OR "public"."is_chat_conversation_creator"("conversation_id")) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversation_members: insertar" ON "public"."chat_conversation_members" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_chat_conversation_creator"("conversation_id") AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversation_members: leer" ON "public"."chat_conversation_members" FOR SELECT TO "authenticated" USING ((("member_id" = "auth"."uid"()) OR "public"."is_chat_member"("conversation_id") OR "public"."is_chat_conversation_creator"("conversation_id")));



ALTER TABLE "public"."chat_conversations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "chat_conversations: editar" ON "public"."chat_conversations" FOR UPDATE TO "authenticated" USING (("created_by" = "auth"."uid"())) WITH CHECK ((("created_by" = "auth"."uid"()) AND (NOT "is_everyone") AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversations: eliminar" ON "public"."chat_conversations" FOR DELETE TO "authenticated" USING ((("created_by" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversations: insertar" ON "public"."chat_conversations" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = "auth"."uid"()) AND ((NOT "is_everyone") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_conversations: leer" ON "public"."chat_conversations" FOR SELECT TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR "public"."is_chat_member"("id")));



ALTER TABLE "public"."chat_messages" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "chat_messages: editar" ON "public"."chat_messages" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND ("sender_id" = "auth"."uid"()))) WITH CHECK ((("sender_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_messages: eliminar" ON "public"."chat_messages" FOR DELETE TO "authenticated" USING ((("sender_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "chat_messages: insertar" ON "public"."chat_messages" FOR INSERT TO "authenticated" WITH CHECK ((("sender_id" = "auth"."uid"()) AND "public"."is_chat_member"("conversation_id") AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false)) AND (("event_id" IS NULL) OR "public"."can_see_event_directly"("event_id")) AND (("task_id" IS NULL) OR "public"."can_see_task_directly"("task_id")) AND (("vehicle_id" IS NULL) OR "public"."can_see_vehicle_directly"("vehicle_id")) AND (("lead_id" IS NULL) OR "public"."can_see_lead_directly"("lead_id")) AND (("quote_id" IS NULL) OR "public"."can_see_quote_directly"("quote_id")) AND (("reply_to_message_id" IS NULL) OR "public"."reply_target_in_conversation"("reply_to_message_id", "conversation_id"))));



CREATE POLICY "chat_messages: leer" ON "public"."chat_messages" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND "public"."is_chat_member"("conversation_id")));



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



ALTER TABLE "public"."customs_declaration_vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customs_declaration_vehicles: editar" ON "public"."customs_declaration_vehicles" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declaration_vehicles: eliminar" ON "public"."customs_declaration_vehicles" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declaration_vehicles: insertar" ON "public"."customs_declaration_vehicles" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declaration_vehicles: leer" ON "public"."customs_declaration_vehicles" FOR SELECT TO "authenticated" USING ((( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR "public"."can_access_vehicle_logistics"("vehicle_id")));



ALTER TABLE "public"."customs_declarations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customs_declarations: editar" ON "public"."customs_declarations" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declarations: eliminar" ON "public"."customs_declarations" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declarations: insertar" ON "public"."customs_declarations" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.customs.write'::"text") AS "has_permission"));



CREATE POLICY "customs_declarations: leer" ON "public"."customs_declarations" FOR SELECT TO "authenticated" USING ((( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR (EXISTS ( SELECT 1
   FROM "public"."customs_declaration_vehicles" "cdv"
  WHERE (("cdv"."declaration_id" = "customs_declarations"."id") AND ("cdv"."removed_at" IS NULL) AND "public"."can_access_vehicle_logistics"("cdv"."vehicle_id"))))));



ALTER TABLE "public"."document_types" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "document_types: gestionar" ON "public"."document_types" TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.catalog.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.catalog.write'::"text") AS "has_permission"));



CREATE POLICY "document_types: leer" ON "public"."document_types" FOR SELECT TO "authenticated" USING (true);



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



CREATE POLICY "events: leer" ON "public"."events" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("visibility" = 'public'::"public"."event_visibility") OR (("visibility" = 'selected'::"public"."event_visibility") AND "public"."is_event_recipient"("id")) OR "public"."can_access_event"("id"))));



ALTER TABLE "public"."expense_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "expense_categories: gestionar" ON "public"."expense_categories" TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.catalog.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.catalog.write'::"text") AS "has_permission"));



CREATE POLICY "expense_categories: leer" ON "public"."expense_categories" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."follow_ups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "follow_ups: editar" ON "public"."follow_ups" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id")))) WITH CHECK ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id")));



CREATE POLICY "follow_ups: eliminar" ON "public"."follow_ups" FOR DELETE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR "public"."is_lead_owner"("lead_id")));



CREATE POLICY "follow_ups: insertar" ON "public"."follow_ups" FOR INSERT TO "authenticated" WITH CHECK (("public"."can_write_lead"("lead_id") AND ("advisor_id" = "auth"."uid"())));



CREATE POLICY "follow_ups: leer" ON "public"."follow_ups" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND "public"."can_access_lead"("lead_id") AND (("advisor_id" = "auth"."uid"()) OR ("visibility" = 'public'::"public"."follow_up_visibility") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



ALTER TABLE "public"."help_link_hidden" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "help_link_hidden: gestionar propios" ON "public"."help_link_hidden" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."help_links" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "help_links: editar" ON "public"."help_links" FOR UPDATE TO "authenticated" USING (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"()))) WITH CHECK (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: eliminar" ON "public"."help_links" FOR DELETE TO "authenticated" USING (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: insertar" ON "public"."help_links" FOR INSERT TO "authenticated" WITH CHECK (((("owner_id" IS NULL) AND ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) OR ("owner_id" = "auth"."uid"())));



CREATE POLICY "help_links: leer" ON "public"."help_links" FOR SELECT TO "authenticated" USING ((("owner_id" IS NULL) OR ("owner_id" = "auth"."uid"())));



ALTER TABLE "public"."invoice_counters" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invoice_counters: nadie directo" ON "public"."invoice_counters" FOR SELECT TO "authenticated" USING (false);



ALTER TABLE "public"."lead_advisors" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_advisors: admin/owner gestionar" ON "public"."lead_advisors" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "lead_advisors: leer" ON "public"."lead_advisors" FOR SELECT TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."is_lead_owner"("lead_id")));



ALTER TABLE "public"."lead_favorites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_favorites: eliminar propias" ON "public"."lead_favorites" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "lead_favorites: insertar propias" ON "public"."lead_favorites" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "lead_favorites: leer propias" ON "public"."lead_favorites" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."lead_origins" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_origins: admin/owner gestionar" ON "public"."lead_origins" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "lead_origins: leer autenticado" ON "public"."lead_origins" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."lead_phones" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_phones: editar con acceso" ON "public"."lead_phones" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR (EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_phones"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL))))));



CREATE POLICY "lead_phones: eliminar con acceso" ON "public"."lead_phones" FOR DELETE TO "authenticated" USING ("public"."can_write_lead"("lead_id"));



CREATE POLICY "lead_phones: insertar con acceso" ON "public"."lead_phones" FOR INSERT TO "authenticated" WITH CHECK ("public"."can_write_lead"("lead_id"));



CREATE POLICY "lead_phones: leer con acceso activo" ON "public"."lead_phones" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_phones"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))));



ALTER TABLE "public"."lead_portal_access" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_portal_access: asesor dueño del lead" ON "public"."lead_portal_access" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."lead_advisors" "la"
  WHERE (("la"."lead_id" = "lead_portal_access"."lead_id") AND ("la"."advisor_id" = "auth"."uid"()) AND ("la"."revoked_at" IS NULL)))) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



ALTER TABLE "public"."lead_strikethroughs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_strikethroughs: eliminar propias" ON "public"."lead_strikethroughs" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "lead_strikethroughs: insertar propias" ON "public"."lead_strikethroughs" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "lead_strikethroughs: leer propias" ON "public"."lead_strikethroughs" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."lead_tag_assignments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lead_tag_assignments: eliminar" ON "public"."lead_tag_assignments" FOR DELETE TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."lead_tags" "t"
  WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))) AND "public"."can_write_lead"("lead_id")));



CREATE POLICY "lead_tag_assignments: insertar" ON "public"."lead_tag_assignments" FOR INSERT TO "authenticated" WITH CHECK (((EXISTS ( SELECT 1
   FROM "public"."lead_tags" "t"
  WHERE (("t"."id" = "lead_tag_assignments"."tag_id") AND ("t"."owner_id" = "auth"."uid"())))) AND "public"."can_write_lead"("lead_id")));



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



CREATE POLICY "leads: editar" ON "public"."leads" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND "public"."can_write_lead"("id"))) WITH CHECK ((("deleted_at" IS NULL) AND "public"."can_write_lead"("id")));



CREATE POLICY "leads: insertar" ON "public"."leads" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND ("p"."role" = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (COALESCE("p"."is_blocked", false) = false))))));



CREATE POLICY "leads: leer" ON "public"."leads" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_lead"("id"))));



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "notifications: leer propias" ON "public"."notifications" FOR SELECT TO "authenticated" USING (("recipient_id" = "auth"."uid"()));



CREATE POLICY "notifications: no insert directo" ON "public"."notifications" FOR INSERT TO "authenticated" WITH CHECK (false);



CREATE POLICY "notifications: no update directo" ON "public"."notifications" FOR UPDATE TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."office_vehicle_images" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "office_vehicle_images: admin/owner gestionar" ON "public"."office_vehicle_images" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "office_vehicle_images: leer autenticado" ON "public"."office_vehicle_images" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."office_vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "office_vehicles: admin/owner gestionar" ON "public"."office_vehicles" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "office_vehicles: leer autenticado" ON "public"."office_vehicles" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."opportunities" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "opportunities: editar" ON "public"."opportunities" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())))) WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "opportunities: eliminar" ON "public"."opportunities" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "opportunities: insertar" ON "public"."opportunities" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_write_lead"("lead_id")));



CREATE POLICY "opportunities: leer" ON "public"."opportunities" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id"))));



ALTER TABLE "public"."opportunity_state_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "osh: leer" ON "public"."opportunity_state_history" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."opportunities" "o"
  WHERE (("o"."id" = "opportunity_state_history"."opportunity_id") AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR "public"."can_access_lead"("o"."lead_id"))))));



CREATE POLICY "osh: no insert directo" ON "public"."opportunity_state_history" FOR INSERT TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."permissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "permissions: leer" ON "public"."permissions" FOR SELECT TO "authenticated" USING (true);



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


CREATE POLICY "profiles: admin editar" ON "public"."profiles" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = 'admin'::"public"."user_role") AND ("id" <> "auth"."uid"()) AND ("role" <> 'owner'::"public"."user_role"))) WITH CHECK ((("public"."get_my_role"() = 'admin'::"public"."user_role") AND ("id" <> "auth"."uid"()) AND ("role" <> 'owner'::"public"."user_role")));



COMMENT ON POLICY "profiles: admin editar" ON "public"."profiles" IS 'Un admin edita filas de otros usuarios que no sean owner. El WITH CHECK repite las tres condiciones del USING A PROPOSITO: Postgres combina con OR los WITH CHECK de todas las politicas permisivas, asi que un WITH CHECK sin control de rol se convierte en un comodin que anula el candado de "editar propio". Ver 20260803140000.';



CREATE POLICY "profiles: editar propio" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("id" = "auth"."uid"())) WITH CHECK ((("id" = "auth"."uid"()) AND ("role" = ( SELECT "p"."role"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) AND ("is_blocked" = ( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) AND ("is_active" = ( SELECT "p"."is_active"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))));



COMMENT ON POLICY "profiles: editar propio" ON "public"."profiles" IS 'Cada usuario edita sus propios datos de perfil. role, is_blocked e is_active quedan fijados a su valor actual: se cambian solo por set_user_role() / set_user_blocked(), que son SECURITY DEFINER. Ver 20260803140000.';



CREATE POLICY "profiles: leer todos autenticado" ON "public"."profiles" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "profiles: owner editar" ON "public"."profiles" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK ((("public"."get_my_role"() = 'owner'::"public"."user_role") AND (("id" <> "auth"."uid"()) OR (("role" = ( SELECT "p"."role"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) AND ("is_blocked" = ( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"()))) AND ("is_active" = ( SELECT "p"."is_active"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())))))));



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



ALTER TABLE "public"."quote_depreciation_factors" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_depreciation_factors: gestionar" ON "public"."quote_depreciation_factors" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_depreciation_factors: leer" ON "public"."quote_depreciation_factors" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."quote_favorites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_favorites: eliminar propias" ON "public"."quote_favorites" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "quote_favorites: insertar propias" ON "public"."quote_favorites" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "quote_favorites: leer propias" ON "public"."quote_favorites" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."quote_formula_versions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_formula_versions: leer" ON "public"."quote_formula_versions" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."quote_invoices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_invoices: anular admin/owner" ON "public"."quote_invoices" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_invoices: emitir" ON "public"."quote_invoices" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = "auth"."uid"()) AND ("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "quote_invoices: leer" ON "public"."quote_invoices" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."quote_reports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_reports: eliminar admin/owner" ON "public"."quote_reports" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "quote_reports: insertar propio" ON "public"."quote_reports" FOR INSERT TO "authenticated" WITH CHECK ((("reporter_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"())), false))));



CREATE POLICY "quote_reports: leer" ON "public"."quote_reports" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("reporter_id" = "auth"."uid"())));



ALTER TABLE "public"."quote_revisions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quote_revisions: leer autor y admin" ON "public"."quote_revisions" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."quotes" "q"
  WHERE (("q"."id" = "quote_revisions"."quote_id") AND ("q"."created_by" = "auth"."uid"())))) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "quote_revisions: nadie inserta directo" ON "public"."quote_revisions" FOR INSERT TO "authenticated" WITH CHECK (false);



ALTER TABLE "public"."quotes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "quotes: editar" ON "public"."quotes" FOR UPDATE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "quotes: insertar" ON "public"."quotes" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "quotes: leer" ON "public"."quotes" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "role_permissions: leer" ON "public"."role_permissions" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "roles: leer" ON "public"."roles" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales: editar" ON "public"."sales" FOR UPDATE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "sales: eliminar" ON "public"."sales" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "sales: insertar" ON "public"."sales" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "sales: leer" ON "public"."sales" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id"))));



ALTER TABLE "public"."share_templates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "share_templates: editar" ON "public"."share_templates" FOR UPDATE TO "authenticated" USING (("owner_id" = "auth"."uid"())) WITH CHECK (("owner_id" = "auth"."uid"()));



CREATE POLICY "share_templates: eliminar" ON "public"."share_templates" FOR DELETE TO "authenticated" USING (("owner_id" = "auth"."uid"()));



CREATE POLICY "share_templates: insertar" ON "public"."share_templates" FOR INSERT TO "authenticated" WITH CHECK ((("owner_id" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "share_templates: leer" ON "public"."share_templates" FOR SELECT TO "authenticated" USING ((("visibility" = 'shared'::"text") OR ("owner_id" = "auth"."uid"())));



ALTER TABLE "public"."shipment_vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shipment_vehicles: editar" ON "public"."shipment_vehicles" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipment_vehicles: eliminar" ON "public"."shipment_vehicles" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipment_vehicles: insertar" ON "public"."shipment_vehicles" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipment_vehicles: leer" ON "public"."shipment_vehicles" FOR SELECT TO "authenticated" USING ((( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR "public"."can_access_vehicle_logistics"("vehicle_id")));



ALTER TABLE "public"."shipments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shipments: editar" ON "public"."shipments" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipments: eliminar" ON "public"."shipments" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipments: insertar" ON "public"."shipments" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.shipment.write'::"text") AS "has_permission"));



CREATE POLICY "shipments: leer" ON "public"."shipments" FOR SELECT TO "authenticated" USING ((( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR (EXISTS ( SELECT 1
   FROM "public"."shipment_vehicles" "sv"
  WHERE (("sv"."shipment_id" = "shipments"."id") AND ("sv"."removed_at" IS NULL) AND "public"."can_access_vehicle_logistics"("sv"."vehicle_id"))))));



ALTER TABLE "public"."tasks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tasks: editar" ON "public"."tasks" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("assignee_id" = "auth"."uid"()) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_task"("id")))) WITH CHECK (((("assignee_id" = "auth"."uid"()) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_task"("id")) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "tasks: eliminar" ON "public"."tasks" FOR DELETE TO "authenticated" USING ((("created_by" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "tasks: insertar" ON "public"."tasks" FOR INSERT TO "authenticated" WITH CHECK ((("created_by" = "auth"."uid"()) AND (NOT COALESCE(( SELECT "p"."is_blocked"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), false))));



CREATE POLICY "tasks: leer" ON "public"."tasks" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("assignee_id" = "auth"."uid"()) OR ("created_by" = "auth"."uid"()) OR "public"."can_access_task"("id"))));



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



ALTER TABLE "public"."user_roles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_roles: leer" ON "public"."user_roles" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."vehicle_documents" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_documents: editar" ON "public"."vehicle_documents" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_documents: eliminar" ON "public"."vehicle_documents" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_documents: insertar" ON "public"."vehicle_documents" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.document.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_documents: leer" ON "public"."vehicle_documents" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR "public"."can_access_vehicle_logistics"("vehicle_id"))));



ALTER TABLE "public"."vehicle_expenses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_expenses: editar" ON "public"."vehicle_expenses" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.expense.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.expense.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_expenses: eliminar" ON "public"."vehicle_expenses" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.expense.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_expenses: insertar" ON "public"."vehicle_expenses" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_permission"('logistics.expense.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_expenses: leer" ON "public"."vehicle_expenses" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (( SELECT "public"."has_permission"('logistics.read.all'::"text") AS "has_permission") OR "public"."can_access_vehicle_logistics"("vehicle_id"))));



ALTER TABLE "public"."vehicle_follow_ups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_follow_ups: editar" ON "public"."vehicle_follow_ups" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



CREATE POLICY "vehicle_follow_ups: eliminar" ON "public"."vehicle_follow_ups" FOR DELETE TO "authenticated" USING ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_follow_ups: insertar" ON "public"."vehicle_follow_ups" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vehicle_follow_ups: leer" ON "public"."vehicle_follow_ups" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (("created_by" = "auth"."uid"()) OR ("visibility" = 'public'::"public"."follow_up_visibility") OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))));



ALTER TABLE "public"."vehicle_interests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_interests: editar" ON "public"."vehicle_interests" FOR UPDATE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_interests: eliminar" ON "public"."vehicle_interests" FOR DELETE TO "authenticated" USING ((("advisor_id" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicle_interests: insertar" ON "public"."vehicle_interests" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_write_lead"("lead_id")));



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



ALTER TABLE "public"."vehicle_state_requirements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_state_requirements: gestionar" ON "public"."vehicle_state_requirements" TO "authenticated" USING (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") AS "has_permission")) WITH CHECK (( SELECT "public"."has_permission"('logistics.state_config.write'::"text") AS "has_permission"));



CREATE POLICY "vehicle_state_requirements: leer" ON "public"."vehicle_state_requirements" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."vehicle_state_transitions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_state_transitions: leer todos" ON "public"."vehicle_state_transitions" FOR SELECT TO "authenticated" USING (true);



COMMENT ON POLICY "vehicle_state_transitions: leer todos" ON "public"."vehicle_state_transitions" IS 'Cualquier usuario autenticado lee el grafo de transiciones. Era TO public por la pagina /inventario, borrada en c74af7b. Ver 20260803160000.';



CREATE POLICY "vehicle_state_transitions: owner CRUD" ON "public"."vehicle_state_transitions" TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."vehicle_states" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicle_states: leer todos" ON "public"."vehicle_states" FOR SELECT TO "authenticated" USING (true);



COMMENT ON POLICY "vehicle_states: leer todos" ON "public"."vehicle_states" IS 'Cualquier usuario autenticado lee el catalogo de estados. Era TO public por la pagina /inventario, borrada en c74af7b. Ver 20260803160000.';



CREATE POLICY "vehicle_states: owner CRUD" ON "public"."vehicle_states" TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role")) WITH CHECK (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."vehicles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "vehicles: editar" ON "public"."vehicles" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND (NOT ( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))) AND (("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))))) WITH CHECK ((("created_by" = "auth"."uid"()) OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))));



CREATE POLICY "vehicles: insertar" ON "public"."vehicles" FOR INSERT TO "authenticated" WITH CHECK ((("public"."get_my_role"() = ANY (ARRAY['advisor'::"public"."user_role", 'admin'::"public"."user_role", 'owner'::"public"."user_role"])) AND (NOT ( SELECT "profiles"."is_blocked"
   FROM "public"."profiles"
  WHERE ("profiles"."id" = "auth"."uid"()))) AND ("created_by" = "auth"."uid"())));



CREATE POLICY "vehicles: leer todos autenticado" ON "public"."vehicles" FOR SELECT TO "authenticated" USING (("deleted_at" IS NULL));



COMMENT ON POLICY "vehicles: leer todos autenticado" ON "public"."vehicles" IS 'Cualquier usuario autenticado lee el inventario no borrado. Antes se llamaba "vehicles: lectura publica" y era TO public, lo que dejaba a anon leer lote, VIN y precios sin autenticarse; servia a la pagina /inventario, borrada en c74af7b. Ver 20260803160000.';



CREATE POLICY "vehicles: owner eliminar" ON "public"."vehicles" FOR DELETE TO "authenticated" USING (("public"."get_my_role"() = 'owner'::"public"."user_role"));



ALTER TABLE "public"."visited_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "visited_items: gestionar propias" ON "public"."visited_items" TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "vr: editar" ON "public"."vehicle_reservations" FOR UPDATE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "vr: eliminar" ON "public"."vehicle_reservations" FOR DELETE TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"())));



CREATE POLICY "vr: insertar" ON "public"."vehicle_reservations" FOR INSERT TO "authenticated" WITH CHECK ((("advisor_id" = "auth"."uid"()) AND "public"."can_access_lead"("lead_id")));



CREATE POLICY "vr: leer" ON "public"."vehicle_reservations" FOR SELECT TO "authenticated" USING ((("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])) OR ("advisor_id" = "auth"."uid"()) OR "public"."can_access_lead"("lead_id")));



ALTER TABLE "public"."web_advisor_queue" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_advisor_queue: admin/owner gestionar" ON "public"."web_advisor_queue" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_advisor_queue: asesor cambia su disponibilidad" ON "public"."web_advisor_queue" FOR UPDATE TO "authenticated" USING (("advisor_id" = "auth"."uid"())) WITH CHECK (("advisor_id" = "auth"."uid"()));



CREATE POLICY "web_advisor_queue: leer autenticado" ON "public"."web_advisor_queue" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."web_articles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_articles: admin/owner gestionar" ON "public"."web_articles" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_articles: leer autenticado" ON "public"."web_articles" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."web_contact_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_contact_requests: admin/owner todo" ON "public"."web_contact_requests" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_contact_requests: asesor ve las suyas" ON "public"."web_contact_requests" FOR SELECT TO "authenticated" USING (("advisor_id" = "auth"."uid"()));



ALTER TABLE "public"."web_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_events: leer admin/owner" ON "public"."web_events" FOR SELECT TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



ALTER TABLE "public"."web_faqs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_faqs: admin/owner gestionar" ON "public"."web_faqs" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_faqs: leer autenticado" ON "public"."web_faqs" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."web_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_settings: admin/owner gestionar" ON "public"."web_settings" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_settings: leer autenticado" ON "public"."web_settings" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."web_testimonials" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "web_testimonials: admin/owner gestionar" ON "public"."web_testimonials" TO "authenticated" USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"]))) WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));



CREATE POLICY "web_testimonials: leer autenticado" ON "public"."web_testimonials" FOR SELECT TO "authenticated" USING (true);





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."chat_conversation_members";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."chat_messages";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."notifications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."quote_comments";









GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT USAGE ON SCHEMA "web" TO "anon";
GRANT USAGE ON SCHEMA "web" TO "authenticated";
GRANT USAGE ON SCHEMA "web" TO "service_role";








































































































































































































































































REVOKE ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."acquire_inactive_lead"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."assert_authenticated"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assert_authenticated"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."assert_authenticated"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."assert_not_blocked"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assert_not_blocked"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."assert_not_blocked"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."assign_creator_seq"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assign_creator_seq"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."assign_creator_seq"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."block_signup_when_closed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."block_signup_when_closed"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."block_signup_when_closed"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_contact_company"("p_company_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_contact_person"("p_person_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_event"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_event"("p_event_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_lead"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_task"("p_task_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_task"("p_task_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_see_event_directly"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_event_directly"("p_event_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_see_lead_directly"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_lead_directly"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_see_quote_directly"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_quote_directly"("p_quote_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_see_task_directly"("p_task_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_task_directly"("p_task_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_see_vehicle_directly"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_see_vehicle_directly"("p_vehicle_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_write_lead"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") TO "authenticated";
GRANT ALL ON FUNCTION "public"."catalog_body_style_label"("p_value" "public"."catalog_body_style") TO "service_role";



GRANT ALL ON FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") TO "authenticated";
GRANT ALL ON FUNCTION "public"."catalog_drivetrain_label"("p_value" "public"."catalog_drivetrain") TO "service_role";



GRANT ALL ON FUNCTION "public"."catalog_vehicles_set_public_slug"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."catalog_vehicles_set_public_slug"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_opportunity_stage"("p_opportunity_id" "uuid", "p_to_stage_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."chat_unread_total"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."chat_unread_total"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_lead_phone"("p_phone" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_reservation"("p_reservation_id" "uuid", "p_create_payment" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_web_contact"("p_ref_code" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."convert_quote_to_sale"("p_quote_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_chat_conversation"("p_kind" "text", "p_name" "text", "p_member_ids" "uuid"[], "p_is_everyone" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_chat_conversation"("p_kind" "text", "p_name" "text", "p_member_ids" "uuid"[], "p_is_everyone" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_chat_event"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_location" "text", "p_selected_member_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_chat_event"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_location" "text", "p_selected_member_ids" "uuid"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."create_chat_task"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_due_at" timestamp with time zone, "p_assignee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_chat_task"("p_conversation_id" "uuid", "p_title" "text", "p_description" "text", "p_due_at" timestamp with time zone, "p_assignee_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead"("p_full_name" "text", "p_primary_phone" "text", "p_type" "public"."lead_type", "p_address" "text", "p_age" integer, "p_notes" "text", "p_city" "text", "p_country" "text", "p_gender" "text", "p_origin" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_lead_opportunity"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_lead_opportunity"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead_opportunity"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_lead_owner_advisor"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_lead_owner_advisor"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_lead_owner_advisor"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_opportunity"("p_lead_id" "uuid", "p_vehicle_id" "uuid", "p_title" "text", "p_notes" "text", "p_pipeline_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_reservation"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_deposit_usd" numeric, "p_deposit_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_chat_message"("p_message_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_chat_message"("p_message_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_event"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_event"("p_event_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_quote"("p_quote_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_quote_comment"("p_comment_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_task"("p_task_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_task"("p_task_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_final_quote_edit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_final_quote_edit"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."f_unaccent"("text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."f_unaccent"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."f_unaccent"("text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_analytics"("p_from" timestamp with time zone, "p_to" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_lead_phone"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_lead_phones"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_my_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_owner_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_owner_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_registration_open"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "service_role";
GRANT ALL ON FUNCTION "public"."get_registration_open"() TO "anon";



REVOKE ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vehicle_estimate"("p_vehicle_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_vehicle_margin"("p_vehicle_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."grant_lead_portal_access"("p_lead_id" "uuid", "p_password" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_permission"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_permission"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_permission"("p_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_chat_conversation_creator"("p_conversation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_chat_conversation_creator"("p_conversation_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_chat_member"("p_conversation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_chat_member"("p_conversation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_event_creator"("p_event_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_event_recipient"("p_event_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_lead_owner"("p_lead_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_standalone_task"("p_task_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_standalone_task"("p_task_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."lead_origins_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."lead_origins_guard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."link_vehicle_to_lead"("p_vehicle_id" "uuid", "p_lead_id" "uuid", "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."link_web_contact_to_lead"("p_ref_code" "text", "p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."lock_lead_created_by"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."lock_lead_created_by"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."lock_lead_created_by"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_lead_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_lead_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_lead_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_payment_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_payment_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_payment_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_quote_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_quote_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_quote_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."log_quote_revision"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_quote_revision"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_tag_assignment_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_tag_assignment_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_tag_assignment_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_tag_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_tag_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_tag_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_vehicle_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_vehicle_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_vehicle_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_all_notifications_read"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_all_notifications_read"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_all_notifications_read"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_notification_read"("p_notification_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_visited"("p_kind" "text", "p_entity_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_visited"("p_kind" "text", "p_entity_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mask_phone"("p_phone" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_effective_permissions"("p_perspective_role" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_permissions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_permissions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_permissions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_role_context"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_role_context"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_role_context"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."next_invoice_number"("p_series" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."next_invoice_number"("p_series" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."next_invoice_number"("p_series" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."normalize_catalog_custom_fields"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_auction_ended"("p_vehicle_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_auctions_ending_soon"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_auctions_ending_soon"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_customs_tax_due"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_duplicate_lead_attempt"("p_existing_lead_id" "uuid", "p_caller" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_expense_over_budget"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_expense_over_budget"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_expense_over_budget"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_push_webhook"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_push_webhook"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_push_webhook"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notify_reservation_win"("p_reservation_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_shipment_eta_due"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_shipment_eta_due"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_vehicle_state_change"("p_vehicle_id" "uuid", "p_from_state_id" "uuid", "p_to_state_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."office_vehicles_set_public_slug"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."office_vehicles_set_public_slug"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."owns_pipeline"("p_pipeline_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."process_ended_auctions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."process_ended_auctions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_formula_discard_draft"("p_draft_id" "uuid", "p_expected_published_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."quote_formula_versions" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_formula_versions" TO "service_role";



REVOKE ALL ON FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_formula_publish"("p_draft_id" "uuid", "p_expected_published_id" "uuid", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text", "p_note" "text", "p_flags" "jsonb", "p_source_version_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text", "p_note" "text", "p_flags" "jsonb", "p_source_version_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."quote_formula_save_draft"("p_source" "text", "p_params" "jsonb", "p_label" "text", "p_note" "text", "p_flags" "jsonb", "p_source_version_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_assert_dominates_keys"("p_keys" "text"[], "p_action" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_assert_permission"("p_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_assert_permission_admin_remains"("p_self" boolean) TO "service_role";



GRANT ALL ON FUNCTION "public"."rbac_assert_role_coherence"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_assert_role_coherence"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_capture_permission_admin_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_capture_permission_admin_state"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_create_role"("p_key" "text", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer, "p_permission_keys" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_delete_role"("p_role_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_grant_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_guard_permission_admin_exists"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_permission_admin_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_permission_admin_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_permission_admin_count"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_permissions_i_lack"("p_keys" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_revoke_role"("p_user_id" "uuid", "p_role_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_role_is_dominated_by_me"("p_role_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."rbac_roles_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_roles_guard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_set_role_permissions"("p_role_id" "uuid", "p_permission_keys" "text"[]) TO "service_role";



GRANT ALL ON FUNCTION "public"."rbac_sync_profile_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_sync_profile_role"() TO "service_role";



GRANT ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_sync_user_primary_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_update_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_color" "text", "p_sort_order" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."rbac_user_roles_guard"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rbac_user_roles_guard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reassign_advisor"("p_advisor_id" "uuid", "p_to_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."reassign_task"("p_task_id" "uuid", "p_assignee_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reassign_task"("p_task_id" "uuid", "p_assignee_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."release_reservation"("p_reservation_id" "uuid", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."reply_target_in_conversation"("p_reply_to_message_id" "uuid", "p_conversation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reply_target_in_conversation"("p_reply_to_message_id" "uuid", "p_conversation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."report_quote"("p_quote_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."revoke_lead_portal_access"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."revoke_lead_portal_access"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."revoke_lead_portal_access"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_catalog_vehicles"("p_q" "text", "p_limit" integer) TO "service_role";



GRANT ALL ON TABLE "public"."follow_ups" TO "authenticated";
GRANT ALL ON TABLE "public"."follow_ups" TO "service_role";



GRANT ALL ON TABLE "public"."lead_advisors" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_advisors" TO "service_role";



GRANT ALL ON TABLE "public"."lead_favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_favorites" TO "service_role";



GRANT ALL ON TABLE "public"."lead_origins" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_origins" TO "service_role";



GRANT ALL ON TABLE "public"."lead_strikethroughs" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_strikethroughs" TO "service_role";



GRANT ALL ON TABLE "public"."leads" TO "authenticated";
GRANT ALL ON TABLE "public"."leads" TO "service_role";



GRANT ALL ON TABLE "public"."leads_safe" TO "authenticated";
GRANT ALL ON TABLE "public"."leads_safe" TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_leads"("p_q" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_leads_scoped"("p_q" "text", "p_own_only" boolean, "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_office_vehicles"("p_q" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_pattern"("p_q" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_pattern"("p_q" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_pattern"("p_q" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_quote_vehicles"("p_q" "text", "p_orden" "text", "p_page" integer, "p_page_size" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_vehicles_global"("p_q" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seed_default_pipeline"("p_owner_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."seed_pipeline_on_profile"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."seed_pipeline_on_profile"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."seed_pipeline_on_profile"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_comment_author"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_comment_author"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_comment_author"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_payment_refund"("p_payment_id" "uuid", "p_refund_status" "text", "p_amount_usd" numeric, "p_amount_bob" numeric, "p_method" "public"."payment_method", "p_reference" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_quote_status"("p_quote_id" "uuid", "p_status" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_rates_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_rates_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_user_blocked"("p_user_id" "uuid", "p_blocked" boolean, "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."share_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."tg_quote_favorites_count"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."tg_quote_favorites_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."tg_quote_favorites_count"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."tg_quote_reports_apply"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."tg_quote_reports_apply"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."tg_quote_reports_apply"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_lead_favorite"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_lead_strikethrough"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."toggle_quote_favorite"("p_quote_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transfer_lead_ownership"("p_lead_id" "uuid", "p_to_advisor_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") TO "authenticated";
GRANT ALL ON FUNCTION "public"."transmission_type_label"("p_value" "public"."transmission_type") TO "service_role";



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



REVOKE ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unlink_vehicle_from_lead"("p_vehicle_id" "uuid", "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unshare_lead"("p_lead_id" "uuid", "p_advisor_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_last_follow_up"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_last_follow_up"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_last_follow_up"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_lead_phone"("p_lead_id" "uuid", "p_new_phone" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_quote_constants"("p_constants" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_visited_ttl"("p_hours" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_visited_ttl"("p_hours" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_quote_formula_params"("p_source" "text", "p_params" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_reservation_summary"("p_vehicle_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."vehicles_set_marca_modelo"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicles_set_marca_modelo"() TO "service_role";



GRANT ALL ON FUNCTION "public"."vehicles_set_public_slug"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicles_set_public_slug"() TO "service_role";



GRANT ALL ON FUNCTION "public"."web_advisor_queue_sync"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_advisor_queue_sync"() TO "service_role";



GRANT ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_contact_confirm_on_follow_up"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_expire_stale_requests"("p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."web_new_ref_code"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_new_ref_code"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_partir_nombre_vehiculo"("p_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."web_slugify"("p_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_slugify"("p_text" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."web_unique_slug"("p_table" "text", "p_base" "text") TO "service_role";












REVOKE ALL ON FUNCTION "web"."portal_change_password"("p_lead_id" "uuid", "p_current" "text", "p_new" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."portal_change_password"("p_lead_id" "uuid", "p_current" "text", "p_new" "text") TO "service_role";



REVOKE ALL ON FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text") TO "service_role";



REVOKE ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."portal_snapshot"("p_lead_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "web"."registrar_evento"("p_visitor_token" "text", "p_event" "text", "p_path" "text", "p_origen" "text", "p_ref_id" "uuid", "p_utm" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "web"."solicitar_asesor"("p_visitor_token" "text", "p_source" "text", "p_source_path" "text", "p_origen" "text", "p_vehiculo_id" "uuid", "p_asesor_handle" "text", "p_utm" "jsonb") TO "service_role";















GRANT ALL ON TABLE "public"."app_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."app_settings" TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."audit_logs_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_categories" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_vehicle_files" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_vehicle_files" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_vehicle_images" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_vehicle_images" TO "service_role";



GRANT ALL ON TABLE "public"."catalog_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."catalog_vehicles" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."chat_conversation_members" TO "authenticated";
GRANT ALL ON TABLE "public"."chat_conversation_members" TO "service_role";



GRANT UPDATE("last_read_at") ON TABLE "public"."chat_conversation_members" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."chat_conversations" TO "authenticated";
GRANT ALL ON TABLE "public"."chat_conversations" TO "service_role";



GRANT UPDATE("name") ON TABLE "public"."chat_conversations" TO "authenticated";



GRANT UPDATE("is_everyone") ON TABLE "public"."chat_conversations" TO "authenticated";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."chat_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."chat_messages" TO "service_role";



GRANT UPDATE("body") ON TABLE "public"."chat_messages" TO "authenticated";



GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."chat_conversation_summaries" TO "authenticated";
GRANT ALL ON TABLE "public"."chat_conversation_summaries" TO "service_role";



GRANT ALL ON TABLE "public"."contact_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_categories" TO "service_role";



GRANT ALL ON TABLE "public"."contact_companies" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_companies" TO "service_role";



GRANT ALL ON TABLE "public"."contact_company_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_company_categories" TO "service_role";



GRANT ALL ON TABLE "public"."contact_people" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_people" TO "service_role";



GRANT ALL ON TABLE "public"."contact_person_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_person_categories" TO "service_role";



GRANT ALL ON TABLE "public"."customs_declaration_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."customs_declaration_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."customs_declarations" TO "authenticated";
GRANT ALL ON TABLE "public"."customs_declarations" TO "service_role";



GRANT ALL ON TABLE "public"."document_types" TO "authenticated";
GRANT ALL ON TABLE "public"."document_types" TO "service_role";



GRANT ALL ON TABLE "public"."event_recipients" TO "authenticated";
GRANT ALL ON TABLE "public"."event_recipients" TO "service_role";



GRANT ALL ON TABLE "public"."events" TO "authenticated";
GRANT ALL ON TABLE "public"."events" TO "service_role";



GRANT ALL ON TABLE "public"."events_agenda" TO "authenticated";
GRANT ALL ON TABLE "public"."events_agenda" TO "service_role";



GRANT ALL ON TABLE "public"."expense_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."expense_categories" TO "service_role";



GRANT ALL ON TABLE "public"."help_link_hidden" TO "authenticated";
GRANT ALL ON TABLE "public"."help_link_hidden" TO "service_role";



GRANT ALL ON TABLE "public"."help_links" TO "authenticated";
GRANT ALL ON TABLE "public"."help_links" TO "service_role";



GRANT ALL ON TABLE "public"."invoice_counters" TO "authenticated";
GRANT ALL ON TABLE "public"."invoice_counters" TO "service_role";



GRANT ALL ON TABLE "public"."lead_phones" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_phones" TO "service_role";



GRANT ALL ON TABLE "public"."lead_portal_access" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_portal_access" TO "service_role";



GRANT ALL ON TABLE "public"."lead_tag_assignments" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_tag_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."lead_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_tags" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_history" TO "service_role";



GRANT ALL ON TABLE "public"."vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."logistics_state_spans" TO "authenticated";
GRANT ALL ON TABLE "public"."logistics_state_spans" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_states" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_states" TO "service_role";



GRANT ALL ON TABLE "public"."logistics_state_durations" TO "authenticated";
GRANT ALL ON TABLE "public"."logistics_state_durations" TO "service_role";



GRANT ALL ON TABLE "public"."shipment_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."shipment_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_documents" TO "service_role";



GRANT ALL ON TABLE "public"."logistics_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."logistics_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_leads" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_leads" TO "service_role";



GRANT ALL ON TABLE "public"."logistics_vehicles_scoped" TO "authenticated";
GRANT ALL ON TABLE "public"."logistics_vehicles_scoped" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."office_vehicle_images" TO "authenticated";
GRANT ALL ON TABLE "public"."office_vehicle_images" TO "service_role";



GRANT ALL ON TABLE "public"."office_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."office_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."opportunities" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunities" TO "service_role";



GRANT ALL ON TABLE "public"."opportunity_state_history" TO "authenticated";
GRANT ALL ON TABLE "public"."opportunity_state_history" TO "service_role";



GRANT ALL ON TABLE "public"."permissions" TO "service_role";
GRANT SELECT ON TABLE "public"."permissions" TO "authenticated";



GRANT ALL ON TABLE "public"."pipeline_stages" TO "authenticated";
GRANT ALL ON TABLE "public"."pipeline_stages" TO "service_role";



GRANT ALL ON TABLE "public"."pipeline_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."pipeline_transitions" TO "service_role";



GRANT ALL ON TABLE "public"."pipelines" TO "authenticated";
GRANT ALL ON TABLE "public"."pipelines" TO "service_role";



GRANT ALL ON TABLE "public"."ports" TO "authenticated";
GRANT ALL ON TABLE "public"."ports" TO "service_role";



GRANT ALL ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "service_role";



GRANT ALL ON TABLE "public"."quote_attachments" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_attachments" TO "service_role";



GRANT ALL ON TABLE "public"."quote_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_comments" TO "service_role";



GRANT ALL ON TABLE "public"."quote_depreciation_factors" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_depreciation_factors" TO "service_role";



GRANT ALL ON TABLE "public"."quote_favorites" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_favorites" TO "service_role";



GRANT ALL ON TABLE "public"."quote_invoices" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_invoices" TO "service_role";



GRANT ALL ON TABLE "public"."quotes" TO "authenticated";
GRANT ALL ON TABLE "public"."quotes" TO "service_role";



GRANT ALL ON TABLE "public"."quote_picker_vehicles" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_picker_vehicles" TO "service_role";



GRANT ALL ON TABLE "public"."quote_reports" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_reports" TO "service_role";



GRANT ALL ON TABLE "public"."quote_revisions" TO "authenticated";
GRANT ALL ON TABLE "public"."quote_revisions" TO "service_role";



GRANT ALL ON TABLE "public"."role_permissions" TO "service_role";
GRANT SELECT ON TABLE "public"."role_permissions" TO "authenticated";



GRANT ALL ON TABLE "public"."roles" TO "service_role";
GRANT SELECT ON TABLE "public"."roles" TO "authenticated";



GRANT ALL ON TABLE "public"."sales" TO "authenticated";
GRANT ALL ON TABLE "public"."sales" TO "service_role";



GRANT ALL ON TABLE "public"."share_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."share_templates" TO "service_role";



GRANT ALL ON TABLE "public"."shipments" TO "authenticated";
GRANT ALL ON TABLE "public"."shipments" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."tasks" TO "authenticated";
GRANT ALL ON TABLE "public"."tasks" TO "service_role";



GRANT UPDATE("title") ON TABLE "public"."tasks" TO "authenticated";



GRANT UPDATE("description") ON TABLE "public"."tasks" TO "authenticated";



GRANT UPDATE("due_at") ON TABLE "public"."tasks" TO "authenticated";



GRANT UPDATE("status") ON TABLE "public"."tasks" TO "authenticated";



GRANT ALL ON TABLE "public"."tax_ice_brackets" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_ice_brackets" TO "service_role";



GRANT ALL ON TABLE "public"."tax_vehicle_types" TO "authenticated";
GRANT ALL ON TABLE "public"."tax_vehicle_types" TO "service_role";



GRANT ALL ON TABLE "public"."transport_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."transport_rates" TO "service_role";



GRANT ALL ON TABLE "public"."transport_routes" TO "authenticated";
GRANT ALL ON TABLE "public"."transport_routes" TO "service_role";



GRANT ALL ON TABLE "public"."user_roles" TO "service_role";
GRANT SELECT ON TABLE "public"."user_roles" TO "authenticated";



GRANT ALL ON TABLE "public"."vehicle_expenses" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_expenses" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_follow_ups" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_follow_ups" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_interests" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_interests" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_payments" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_payments" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_reservations" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_reservations" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_state_requirements" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_requirements" TO "service_role";



GRANT ALL ON TABLE "public"."vehicle_state_transitions" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_transitions" TO "service_role";



GRANT ALL ON TABLE "public"."visited_items" TO "authenticated";
GRANT ALL ON TABLE "public"."visited_items" TO "service_role";



GRANT ALL ON TABLE "public"."web_advisor_queue" TO "authenticated";
GRANT ALL ON TABLE "public"."web_advisor_queue" TO "service_role";



GRANT ALL ON TABLE "public"."web_articles" TO "authenticated";
GRANT ALL ON TABLE "public"."web_articles" TO "service_role";



GRANT ALL ON TABLE "public"."web_contact_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."web_contact_requests" TO "service_role";



GRANT ALL ON TABLE "public"."web_events" TO "authenticated";
GRANT ALL ON TABLE "public"."web_events" TO "service_role";



GRANT ALL ON SEQUENCE "public"."web_events_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."web_events_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."web_faqs" TO "authenticated";
GRANT ALL ON TABLE "public"."web_faqs" TO "service_role";



GRANT ALL ON TABLE "public"."web_funnel_diario" TO "authenticated";
GRANT ALL ON TABLE "public"."web_funnel_diario" TO "service_role";



GRANT ALL ON TABLE "public"."web_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."web_settings" TO "service_role";



GRANT ALL ON TABLE "public"."web_queue_status" TO "authenticated";
GRANT ALL ON TABLE "public"."web_queue_status" TO "service_role";



GRANT ALL ON TABLE "public"."web_testimonials" TO "authenticated";
GRANT ALL ON TABLE "public"."web_testimonials" TO "service_role";









GRANT SELECT ON TABLE "web"."ajustes" TO "service_role";
GRANT SELECT ON TABLE "web"."ajustes" TO "anon";
GRANT SELECT ON TABLE "web"."ajustes" TO "authenticated";



GRANT SELECT ON TABLE "web"."asesores" TO "service_role";
GRANT SELECT ON TABLE "web"."asesores" TO "anon";
GRANT SELECT ON TABLE "web"."asesores" TO "authenticated";



GRANT SELECT ON TABLE "web"."faqs" TO "service_role";
GRANT SELECT ON TABLE "web"."faqs" TO "anon";
GRANT SELECT ON TABLE "web"."faqs" TO "authenticated";



GRANT SELECT ON TABLE "web"."guias" TO "service_role";
GRANT SELECT ON TABLE "web"."guias" TO "anon";
GRANT SELECT ON TABLE "web"."guias" TO "authenticated";



GRANT SELECT ON TABLE "web"."testimonios" TO "service_role";
GRANT SELECT ON TABLE "web"."testimonios" TO "anon";
GRANT SELECT ON TABLE "web"."testimonios" TO "authenticated";



GRANT SELECT ON TABLE "web"."vehiculos_china" TO "service_role";
GRANT SELECT ON TABLE "web"."vehiculos_china" TO "anon";
GRANT SELECT ON TABLE "web"."vehiculos_china" TO "authenticated";



GRANT SELECT ON TABLE "web"."vehiculos_oficina" TO "service_role";
GRANT SELECT ON TABLE "web"."vehiculos_oficina" TO "anon";
GRANT SELECT ON TABLE "web"."vehiculos_oficina" TO "authenticated";



GRANT SELECT ON TABLE "web"."vehiculos_usa" TO "service_role";
GRANT SELECT ON TABLE "web"."vehiculos_usa" TO "anon";
GRANT SELECT ON TABLE "web"."vehiculos_usa" TO "authenticated";



GRANT SELECT ON TABLE "web"."vehiculos" TO "service_role";
GRANT SELECT ON TABLE "web"."vehiculos" TO "anon";
GRANT SELECT ON TABLE "web"."vehiculos" TO "authenticated";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "web" GRANT SELECT ON TABLES TO "service_role";




























revoke references on table "public"."app_settings" from "anon";

revoke trigger on table "public"."app_settings" from "anon";

revoke truncate on table "public"."app_settings" from "anon";

revoke references on table "public"."audit_logs" from "anon";

revoke trigger on table "public"."audit_logs" from "anon";

revoke truncate on table "public"."audit_logs" from "anon";

revoke references on table "public"."catalog_categories" from "anon";

revoke trigger on table "public"."catalog_categories" from "anon";

revoke truncate on table "public"."catalog_categories" from "anon";

revoke references on table "public"."catalog_vehicle_files" from "anon";

revoke trigger on table "public"."catalog_vehicle_files" from "anon";

revoke truncate on table "public"."catalog_vehicle_files" from "anon";

revoke references on table "public"."catalog_vehicle_images" from "anon";

revoke trigger on table "public"."catalog_vehicle_images" from "anon";

revoke truncate on table "public"."catalog_vehicle_images" from "anon";

revoke references on table "public"."catalog_vehicles" from "anon";

revoke trigger on table "public"."catalog_vehicles" from "anon";

revoke truncate on table "public"."catalog_vehicles" from "anon";

revoke references on table "public"."chat_conversation_members" from "anon";

revoke trigger on table "public"."chat_conversation_members" from "anon";

revoke truncate on table "public"."chat_conversation_members" from "anon";

revoke references on table "public"."chat_conversations" from "anon";

revoke trigger on table "public"."chat_conversations" from "anon";

revoke truncate on table "public"."chat_conversations" from "anon";

revoke references on table "public"."chat_messages" from "anon";

revoke trigger on table "public"."chat_messages" from "anon";

revoke truncate on table "public"."chat_messages" from "anon";

revoke references on table "public"."contact_categories" from "anon";

revoke trigger on table "public"."contact_categories" from "anon";

revoke truncate on table "public"."contact_categories" from "anon";

revoke references on table "public"."contact_companies" from "anon";

revoke trigger on table "public"."contact_companies" from "anon";

revoke truncate on table "public"."contact_companies" from "anon";

revoke references on table "public"."contact_company_categories" from "anon";

revoke trigger on table "public"."contact_company_categories" from "anon";

revoke truncate on table "public"."contact_company_categories" from "anon";

revoke references on table "public"."contact_people" from "anon";

revoke trigger on table "public"."contact_people" from "anon";

revoke truncate on table "public"."contact_people" from "anon";

revoke references on table "public"."contact_person_categories" from "anon";

revoke trigger on table "public"."contact_person_categories" from "anon";

revoke truncate on table "public"."contact_person_categories" from "anon";

revoke references on table "public"."customs_declaration_vehicles" from "anon";

revoke trigger on table "public"."customs_declaration_vehicles" from "anon";

revoke truncate on table "public"."customs_declaration_vehicles" from "anon";

revoke references on table "public"."customs_declarations" from "anon";

revoke trigger on table "public"."customs_declarations" from "anon";

revoke truncate on table "public"."customs_declarations" from "anon";

revoke references on table "public"."document_types" from "anon";

revoke trigger on table "public"."document_types" from "anon";

revoke truncate on table "public"."document_types" from "anon";

revoke references on table "public"."event_recipients" from "anon";

revoke trigger on table "public"."event_recipients" from "anon";

revoke truncate on table "public"."event_recipients" from "anon";

revoke references on table "public"."events" from "anon";

revoke trigger on table "public"."events" from "anon";

revoke truncate on table "public"."events" from "anon";

revoke references on table "public"."expense_categories" from "anon";

revoke trigger on table "public"."expense_categories" from "anon";

revoke truncate on table "public"."expense_categories" from "anon";

revoke references on table "public"."follow_ups" from "anon";

revoke trigger on table "public"."follow_ups" from "anon";

revoke truncate on table "public"."follow_ups" from "anon";

revoke references on table "public"."help_link_hidden" from "anon";

revoke trigger on table "public"."help_link_hidden" from "anon";

revoke truncate on table "public"."help_link_hidden" from "anon";

revoke references on table "public"."help_links" from "anon";

revoke trigger on table "public"."help_links" from "anon";

revoke truncate on table "public"."help_links" from "anon";

revoke references on table "public"."invoice_counters" from "anon";

revoke trigger on table "public"."invoice_counters" from "anon";

revoke truncate on table "public"."invoice_counters" from "anon";

revoke references on table "public"."lead_advisors" from "anon";

revoke trigger on table "public"."lead_advisors" from "anon";

revoke truncate on table "public"."lead_advisors" from "anon";

revoke references on table "public"."lead_favorites" from "anon";

revoke trigger on table "public"."lead_favorites" from "anon";

revoke truncate on table "public"."lead_favorites" from "anon";

revoke references on table "public"."lead_origins" from "anon";

revoke trigger on table "public"."lead_origins" from "anon";

revoke truncate on table "public"."lead_origins" from "anon";

revoke references on table "public"."lead_phones" from "anon";

revoke trigger on table "public"."lead_phones" from "anon";

revoke truncate on table "public"."lead_phones" from "anon";

revoke references on table "public"."lead_portal_access" from "anon";

revoke trigger on table "public"."lead_portal_access" from "anon";

revoke truncate on table "public"."lead_portal_access" from "anon";

revoke references on table "public"."lead_strikethroughs" from "anon";

revoke trigger on table "public"."lead_strikethroughs" from "anon";

revoke truncate on table "public"."lead_strikethroughs" from "anon";

revoke references on table "public"."lead_tag_assignments" from "anon";

revoke trigger on table "public"."lead_tag_assignments" from "anon";

revoke truncate on table "public"."lead_tag_assignments" from "anon";

revoke references on table "public"."lead_tags" from "anon";

revoke trigger on table "public"."lead_tags" from "anon";

revoke truncate on table "public"."lead_tags" from "anon";

revoke references on table "public"."leads" from "anon";

revoke trigger on table "public"."leads" from "anon";

revoke truncate on table "public"."leads" from "anon";

revoke references on table "public"."notifications" from "anon";

revoke trigger on table "public"."notifications" from "anon";

revoke truncate on table "public"."notifications" from "anon";

revoke references on table "public"."office_vehicle_images" from "anon";

revoke trigger on table "public"."office_vehicle_images" from "anon";

revoke truncate on table "public"."office_vehicle_images" from "anon";

revoke references on table "public"."office_vehicles" from "anon";

revoke trigger on table "public"."office_vehicles" from "anon";

revoke truncate on table "public"."office_vehicles" from "anon";

revoke references on table "public"."opportunities" from "anon";

revoke trigger on table "public"."opportunities" from "anon";

revoke truncate on table "public"."opportunities" from "anon";

revoke references on table "public"."opportunity_state_history" from "anon";

revoke trigger on table "public"."opportunity_state_history" from "anon";

revoke truncate on table "public"."opportunity_state_history" from "anon";

revoke references on table "public"."permissions" from "anon";

revoke trigger on table "public"."permissions" from "anon";

revoke truncate on table "public"."permissions" from "anon";

revoke references on table "public"."permissions" from "authenticated";

revoke trigger on table "public"."permissions" from "authenticated";

revoke truncate on table "public"."permissions" from "authenticated";

revoke references on table "public"."pipeline_stages" from "anon";

revoke trigger on table "public"."pipeline_stages" from "anon";

revoke truncate on table "public"."pipeline_stages" from "anon";

revoke references on table "public"."pipeline_transitions" from "anon";

revoke trigger on table "public"."pipeline_transitions" from "anon";

revoke truncate on table "public"."pipeline_transitions" from "anon";

revoke references on table "public"."pipelines" from "anon";

revoke trigger on table "public"."pipelines" from "anon";

revoke truncate on table "public"."pipelines" from "anon";

revoke references on table "public"."ports" from "anon";

revoke trigger on table "public"."ports" from "anon";

revoke truncate on table "public"."ports" from "anon";

revoke references on table "public"."profiles" from "anon";

revoke trigger on table "public"."profiles" from "anon";

revoke truncate on table "public"."profiles" from "anon";

revoke references on table "public"."push_subscriptions" from "anon";

revoke trigger on table "public"."push_subscriptions" from "anon";

revoke truncate on table "public"."push_subscriptions" from "anon";

revoke references on table "public"."quote_attachments" from "anon";

revoke trigger on table "public"."quote_attachments" from "anon";

revoke truncate on table "public"."quote_attachments" from "anon";

revoke references on table "public"."quote_comments" from "anon";

revoke trigger on table "public"."quote_comments" from "anon";

revoke truncate on table "public"."quote_comments" from "anon";

revoke references on table "public"."quote_depreciation_factors" from "anon";

revoke trigger on table "public"."quote_depreciation_factors" from "anon";

revoke truncate on table "public"."quote_depreciation_factors" from "anon";

revoke references on table "public"."quote_favorites" from "anon";

revoke trigger on table "public"."quote_favorites" from "anon";

revoke truncate on table "public"."quote_favorites" from "anon";

revoke references on table "public"."quote_formula_versions" from "anon";

revoke trigger on table "public"."quote_formula_versions" from "anon";

revoke truncate on table "public"."quote_formula_versions" from "anon";

revoke references on table "public"."quote_invoices" from "anon";

revoke trigger on table "public"."quote_invoices" from "anon";

revoke truncate on table "public"."quote_invoices" from "anon";

revoke references on table "public"."quote_reports" from "anon";

revoke trigger on table "public"."quote_reports" from "anon";

revoke truncate on table "public"."quote_reports" from "anon";

revoke references on table "public"."quote_revisions" from "anon";

revoke trigger on table "public"."quote_revisions" from "anon";

revoke truncate on table "public"."quote_revisions" from "anon";

revoke references on table "public"."quotes" from "anon";

revoke trigger on table "public"."quotes" from "anon";

revoke truncate on table "public"."quotes" from "anon";

revoke references on table "public"."role_permissions" from "anon";

revoke trigger on table "public"."role_permissions" from "anon";

revoke truncate on table "public"."role_permissions" from "anon";

revoke references on table "public"."role_permissions" from "authenticated";

revoke trigger on table "public"."role_permissions" from "authenticated";

revoke truncate on table "public"."role_permissions" from "authenticated";

revoke references on table "public"."roles" from "anon";

revoke trigger on table "public"."roles" from "anon";

revoke truncate on table "public"."roles" from "anon";

revoke references on table "public"."roles" from "authenticated";

revoke trigger on table "public"."roles" from "authenticated";

revoke truncate on table "public"."roles" from "authenticated";

revoke references on table "public"."sales" from "anon";

revoke trigger on table "public"."sales" from "anon";

revoke truncate on table "public"."sales" from "anon";

revoke references on table "public"."share_templates" from "anon";

revoke trigger on table "public"."share_templates" from "anon";

revoke truncate on table "public"."share_templates" from "anon";

revoke references on table "public"."shipment_vehicles" from "anon";

revoke trigger on table "public"."shipment_vehicles" from "anon";

revoke truncate on table "public"."shipment_vehicles" from "anon";

revoke references on table "public"."shipments" from "anon";

revoke trigger on table "public"."shipments" from "anon";

revoke truncate on table "public"."shipments" from "anon";

revoke references on table "public"."tasks" from "anon";

revoke trigger on table "public"."tasks" from "anon";

revoke truncate on table "public"."tasks" from "anon";

revoke references on table "public"."tax_ice_brackets" from "anon";

revoke trigger on table "public"."tax_ice_brackets" from "anon";

revoke truncate on table "public"."tax_ice_brackets" from "anon";

revoke references on table "public"."tax_vehicle_types" from "anon";

revoke trigger on table "public"."tax_vehicle_types" from "anon";

revoke truncate on table "public"."tax_vehicle_types" from "anon";

revoke references on table "public"."transport_rates" from "anon";

revoke trigger on table "public"."transport_rates" from "anon";

revoke truncate on table "public"."transport_rates" from "anon";

revoke references on table "public"."transport_routes" from "anon";

revoke trigger on table "public"."transport_routes" from "anon";

revoke truncate on table "public"."transport_routes" from "anon";

revoke references on table "public"."user_roles" from "anon";

revoke trigger on table "public"."user_roles" from "anon";

revoke truncate on table "public"."user_roles" from "anon";

revoke references on table "public"."user_roles" from "authenticated";

revoke trigger on table "public"."user_roles" from "authenticated";

revoke truncate on table "public"."user_roles" from "authenticated";

revoke references on table "public"."vehicle_documents" from "anon";

revoke trigger on table "public"."vehicle_documents" from "anon";

revoke truncate on table "public"."vehicle_documents" from "anon";

revoke references on table "public"."vehicle_expenses" from "anon";

revoke trigger on table "public"."vehicle_expenses" from "anon";

revoke truncate on table "public"."vehicle_expenses" from "anon";

revoke references on table "public"."vehicle_follow_ups" from "anon";

revoke trigger on table "public"."vehicle_follow_ups" from "anon";

revoke truncate on table "public"."vehicle_follow_ups" from "anon";

revoke references on table "public"."vehicle_interests" from "anon";

revoke trigger on table "public"."vehicle_interests" from "anon";

revoke truncate on table "public"."vehicle_interests" from "anon";

revoke references on table "public"."vehicle_leads" from "anon";

revoke trigger on table "public"."vehicle_leads" from "anon";

revoke truncate on table "public"."vehicle_leads" from "anon";

revoke references on table "public"."vehicle_payments" from "anon";

revoke trigger on table "public"."vehicle_payments" from "anon";

revoke truncate on table "public"."vehicle_payments" from "anon";

revoke references on table "public"."vehicle_reservations" from "anon";

revoke trigger on table "public"."vehicle_reservations" from "anon";

revoke truncate on table "public"."vehicle_reservations" from "anon";

revoke references on table "public"."vehicle_state_history" from "anon";

revoke trigger on table "public"."vehicle_state_history" from "anon";

revoke truncate on table "public"."vehicle_state_history" from "anon";

revoke references on table "public"."vehicle_state_requirements" from "anon";

revoke trigger on table "public"."vehicle_state_requirements" from "anon";

revoke truncate on table "public"."vehicle_state_requirements" from "anon";

revoke references on table "public"."vehicle_state_transitions" from "anon";

revoke trigger on table "public"."vehicle_state_transitions" from "anon";

revoke truncate on table "public"."vehicle_state_transitions" from "anon";

revoke references on table "public"."vehicle_states" from "anon";

revoke trigger on table "public"."vehicle_states" from "anon";

revoke truncate on table "public"."vehicle_states" from "anon";

revoke references on table "public"."vehicles" from "anon";

revoke trigger on table "public"."vehicles" from "anon";

revoke truncate on table "public"."vehicles" from "anon";

revoke references on table "public"."visited_items" from "anon";

revoke trigger on table "public"."visited_items" from "anon";

revoke truncate on table "public"."visited_items" from "anon";

revoke references on table "public"."web_advisor_queue" from "anon";

revoke trigger on table "public"."web_advisor_queue" from "anon";

revoke truncate on table "public"."web_advisor_queue" from "anon";

revoke references on table "public"."web_articles" from "anon";

revoke trigger on table "public"."web_articles" from "anon";

revoke truncate on table "public"."web_articles" from "anon";

revoke references on table "public"."web_contact_requests" from "anon";

revoke trigger on table "public"."web_contact_requests" from "anon";

revoke truncate on table "public"."web_contact_requests" from "anon";

revoke references on table "public"."web_events" from "anon";

revoke trigger on table "public"."web_events" from "anon";

revoke truncate on table "public"."web_events" from "anon";

revoke references on table "public"."web_faqs" from "anon";

revoke trigger on table "public"."web_faqs" from "anon";

revoke truncate on table "public"."web_faqs" from "anon";

revoke references on table "public"."web_settings" from "anon";

revoke trigger on table "public"."web_settings" from "anon";

revoke truncate on table "public"."web_settings" from "anon";

revoke references on table "public"."web_testimonials" from "anon";

revoke trigger on table "public"."web_testimonials" from "anon";

revoke truncate on table "public"."web_testimonials" from "anon";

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



  create policy "avatars_delete_own"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "avatars_insert_own"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "avatars_select_public"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'avatars'::text));



  create policy "avatars_update_own"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)))
with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));



  create policy "catalog_delete_admin"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_delete_admin_owner"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_files_delete_admin_owner"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_files_insert_admin_owner"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_files_select_auth"
  on "storage"."objects"
  as permissive
  for select
  to authenticated
using ((bucket_id = 'catalog-files'::text));



  create policy "catalog_files_update_admin_owner"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((bucket_id = 'catalog-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_insert_admin"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'catalog'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_insert_admin_owner"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "catalog_read_public"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'catalog'::text));



  create policy "catalog_select_public"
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



  create policy "catalog_update_admin_owner"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((bucket_id = 'catalog'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "office_delete_admin_owner"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "office_insert_admin_owner"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "office_select_public"
  on "storage"."objects"
  as permissive
  for select
  to public
using ((bucket_id = 'office'::text));



  create policy "office_update_admin_owner"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((bucket_id = 'office'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_files_delete_admin"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'quote-files'::text) AND (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "quote_files_delete_admin_owner"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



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



  create policy "quote_files_update_admin_owner"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))))
with check (((bucket_id = 'quote-files'::text) AND (( SELECT public.get_my_role() AS get_my_role) = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role]))));



  create policy "vehicle_files_delete_logistics"
  on "storage"."objects"
  as permissive
  for delete
  to authenticated
using (((bucket_id = 'vehicle-files'::text) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));



  create policy "vehicle_files_insert_logistics"
  on "storage"."objects"
  as permissive
  for insert
  to authenticated
with check (((bucket_id = 'vehicle-files'::text) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));



  create policy "vehicle_files_select_auth"
  on "storage"."objects"
  as permissive
  for select
  to authenticated
using ((bucket_id = 'vehicle-files'::text));



  create policy "vehicle_files_update_logistics"
  on "storage"."objects"
  as permissive
  for update
  to authenticated
using (((bucket_id = 'vehicle-files'::text) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)))
with check (((bucket_id = 'vehicle-files'::text) AND ( SELECT public.has_permission('logistics.document.write'::text) AS has_permission)));



