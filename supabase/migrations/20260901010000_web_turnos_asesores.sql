-- ═══════════════════════════════════════════════════════════════════════════
-- Turnos de asesor para el botón «Contactar asesor disponible»
-- ═══════════════════════════════════════════════════════════════════════════
-- EL PROBLEMA
-- Un visitante anónimo toca un botón y tiene que caer con UN asesor concreto,
-- de forma justa entre los asesores y sin que dos visitantes simultáneos
-- terminen escribiéndole al mismo.
--
-- LA REGLA, EN UNA FRASE
-- El puntero del turno avanza en el instante de la asignación (nadie se
-- clona), pero el asesor que no confirma pierde el contacto: a los N minutos
-- vence y se reasigna al siguiente que sí tenga cupo.
--
-- POR QUÉ NO SE "RESERVA" AL ASESOR HASTA QUE CIERRE
-- La lectura literal de «que cada cliente vea un asesor hasta que complete el
-- contacto» sería sacar al asesor de la cola apenas recibe uno. Con 5 asesores
-- y una tarde de tráfico, la cola se vacía a los 5 clics y el visitante número
-- 6 se queda mirando un botón muerto — el peor resultado posible para una web
-- de marketing. Lo que se hace en cambio son dos cosas que consiguen el mismo
-- efecto sin ese riesgo:
--   1. quien tiene solicitudes sin confirmar SE HUNDE en el orden (ordena por
--      cantidad de abiertas antes que por antigüedad de turno), y
--   2. al llegar a max_open_requests SALE de la cola hasta que confirme.
-- O sea: sí se lo protege de que le llueva, pero nunca a costa de dejar a un
-- visitante sin nadie. Y si absolutamente todos están en el tope, igual se
-- asigna al menos cargado en vez de devolver vacío (ver el paso 5 del RPC).
--
-- CÓMO SE CONFIRMA EL CONTACTO — SIN API DE WHATSAPP
-- No hay integración con la API de Meta y no se planea. El botón abre un chat
-- de WhatsApp contra el número del asesor, con un código de referencia visible
-- en el texto (#WEB-4F2K). La confirmación es doble señal INTERNA:
--   (a) el asesor toca «Contacté» en la notificación del CRM, o
--   (b) el asesor vincula la solicitud a un lead y registra el primer
--       seguimiento — el trigger sobre follow_ups la marca solo.
-- Cualquiera de las dos cierra la solicitud. Si en contact_ttl_minutes no
-- ocurre ninguna, vence y se reasigna.
--
-- LA EXCEPCIÓN DEL PERFIL DE ASESOR
-- Si el visitante entró por /a/<handle> y toca contactar desde ahí, eligió a
-- esa persona. Eso NO consume turno, no mueve el puntero de rotación, no
-- vence y no se reasigna nunca (is_direct = true). Es el mecanismo que
-- premia al asesor que trae su propio tráfico.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. Cola de asesores ─────────────────────────────────────────────────────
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
    CONSTRAINT "web_advisor_queue_pkey" PRIMARY KEY ("advisor_id"),
    CONSTRAINT "web_advisor_queue_max_open_chk" CHECK ((("max_open_requests" IS NULL) OR (("max_open_requests" >= 1) AND ("max_open_requests" <= 50))))
);

ALTER TABLE "public"."web_advisor_queue" OWNER TO "postgres";

COMMENT ON TABLE "public"."web_advisor_queue" IS 'Quién está en la rueda de turnos del sitio público y en qué posición. Tabla aparte de profiles a propósito: profiles es la tabla caliente del CRM y esta se escribe en cada clic de un anónimo. Se puebla sola por trigger cuando nace un asesor.';
COMMENT ON COLUMN "public"."web_advisor_queue"."is_enabled" IS 'Lo decide admin/owner: si el asesor participa o no del reparto automático. Un asesor con is_enabled = false sigue recibiendo contactos DIRECTOS desde su perfil público.';
COMMENT ON COLUMN "public"."web_advisor_queue"."is_available" IS 'Lo decide el propio asesor (un switch en su perfil del CRM). Para irse a almorzar sin que admin tenga que tocar nada.';
COMMENT ON COLUMN "public"."web_advisor_queue"."max_open_requests" IS 'Cuántas solicitudes sin confirmar tolera antes de salir de la rueda. NULL = usa web_settings.max_open_requests_default. Es el freno que evita que le llueva a uno solo, no un castigo.';
COMMENT ON COLUMN "public"."web_advisor_queue"."last_assigned_at" IS 'Timestamp del último turno recibido. Es el puntero del reparto circular: se mueve en el INSTANTE de asignar, no al confirmar, y por eso dos visitantes simultáneos nunca caen en el mismo asesor. Los contactos directos (is_direct) NO lo mueven.';

ALTER TABLE ONLY "public"."web_advisor_queue"
    ADD CONSTRAINT "web_advisor_queue_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS "idx_web_advisor_queue_turno" ON "public"."web_advisor_queue" USING "btree" ("is_enabled", "is_available", "last_assigned_at" NULLS FIRST);

CREATE OR REPLACE TRIGGER "trg_web_advisor_queue_upd" BEFORE UPDATE ON "public"."web_advisor_queue" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();


-- ── 2. Solicitudes de contacto ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "public"."web_contact_requests" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "ref_code" "text" NOT NULL,
    "visitor_token" "text" NOT NULL,
    "advisor_id" "uuid",
    "status" "text" DEFAULT 'assigned'::"text" NOT NULL,
    "is_direct" boolean DEFAULT false NOT NULL,

    -- De dónde salió el clic (alimenta el embudo)
    "source" "text" DEFAULT 'boton_general'::"text" NOT NULL,
    "source_path" "text",
    "vehicle_id" "uuid",
    "catalog_vehicle_id" "uuid",
    "office_vehicle_id" "uuid",
    "utm" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,

    -- Ciclo de vida
    "attempt" integer DEFAULT 1 NOT NULL,
    "previous_request_id" "uuid",
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone,
    "contacted_at" timestamp with time zone,
    "contacted_by" "uuid",
    "contact_signal" "text",
    "lead_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,

    CONSTRAINT "web_contact_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "web_contact_requests_ref_code_key" UNIQUE ("ref_code"),
    CONSTRAINT "web_contact_requests_status_chk" CHECK (("status" = ANY (ARRAY['assigned'::"text", 'contacted'::"text", 'expired'::"text", 'unassigned'::"text", 'cancelled'::"text"]))),
    CONSTRAINT "web_contact_requests_source_chk" CHECK (("source" = ANY (ARRAY['boton_general'::"text", 'ficha_vehiculo'::"text", 'perfil_asesor'::"text", 'listado'::"text", 'guia'::"text", 'portal_cliente'::"text"]))),
    CONSTRAINT "web_contact_requests_signal_chk" CHECK ((("contact_signal" IS NULL) OR ("contact_signal" = ANY (ARRAY['manual'::"text", 'follow_up'::"text", 'lead_creado'::"text"])))),
    CONSTRAINT "web_contact_requests_visitor_chk" CHECK (("visitor_token" ~ '^[A-Za-z0-9_-]{16,64}$'::"text")),
    CONSTRAINT "web_contact_requests_attempt_chk" CHECK ((("attempt" >= 1) AND ("attempt" <= 10))),
    -- Como mucho un vehículo, de un solo origen.
    CONSTRAINT "web_contact_requests_un_solo_vehiculo_chk" CHECK ((
      (("vehicle_id" IS NOT NULL)::integer
     + ("catalog_vehicle_id" IS NOT NULL)::integer
     + ("office_vehicle_id" IS NOT NULL)::integer) <= 1)),
    -- 'unassigned' es la única situación sin asesor: nadie tenía cupo.
    CONSTRAINT "web_contact_requests_asesor_chk" CHECK (
      (("status" = 'unassigned'::"text") AND ("advisor_id" IS NULL))
      OR (("status" <> 'unassigned'::"text") AND ("advisor_id" IS NOT NULL))),
    CONSTRAINT "web_contact_requests_contacted_chk" CHECK (
      (("status" <> 'contacted'::"text") OR ("contacted_at" IS NOT NULL)))
);

ALTER TABLE "public"."web_contact_requests" OWNER TO "postgres";

COMMENT ON TABLE "public"."web_contact_requests" IS 'Una fila por cada vez que un visitante tocó «Contactar asesor». Es a la vez el mecanismo del turno, la bitácora del canal web y la métrica del embudo: cuántos clics, con qué asesor, desde qué página, sobre qué vehículo, y si terminó en contacto real o se venció.';
COMMENT ON COLUMN "public"."web_contact_requests"."ref_code" IS 'Código corto tipo WEB-4F2K que viaja en el texto de WhatsApp. Es lo que le permite al asesor decir «ya lo contacté» sobre ESTA solicitud y no otra. Alfabeto sin I, O, 0 ni 1: se dicta por teléfono sin ambigüedad.';
COMMENT ON COLUMN "public"."web_contact_requests"."visitor_token" IS 'Identificador anónimo de primera parte que guarda el navegador. NO es un dato personal: no hay nombre, teléfono ni correo asociado hasta que la persona escribe por WhatsApp. Sostiene la pegajosidad (que quien vuelve caiga con el mismo asesor) y el freno de abuso.';
COMMENT ON COLUMN "public"."web_contact_requests"."is_direct" IS 'true = el visitante entró por el perfil público de ese asesor y lo eligió. No consume turno, no mueve el puntero de rotación y NUNCA vence ni se reasigna: si eligió a esa persona, es de esa persona.';
COMMENT ON COLUMN "public"."web_contact_requests"."status" IS 'assigned = esperando confirmación · contacted = el asesor confirmó (a mano o por follow_up) · expired = se le pasó el tiempo, ya se reasignó · unassigned = no había ningún asesor con cupo, se mostró el número de respaldo · cancelled = lo cerró un admin. Las filas unassigned son la métrica más importante de la cola: cada una es un cliente que casi se pierde.';
COMMENT ON COLUMN "public"."web_contact_requests"."contact_signal" IS 'Cuál de las dos señales cerró la solicitud: manual (el asesor tocó «Contacté») o follow_up (registró el primer seguimiento sobre el lead vinculado). No hay señal automática de WhatsApp — no hay integración con la API de Meta.';
COMMENT ON COLUMN "public"."web_contact_requests"."previous_request_id" IS 'Encadena las reasignaciones: si el asesor A dejó vencer, la fila nueva del asesor B apunta acá. Permite reconstruir «este cliente rebotó 2 veces antes de que alguien lo atendiera».';

ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_advisor_id_fkey" FOREIGN KEY ("advisor_id") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_contacted_by_fkey" FOREIGN KEY ("contacted_by") REFERENCES "public"."profiles"("id");
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_catalog_vehicle_id_fkey" FOREIGN KEY ("catalog_vehicle_id") REFERENCES "public"."catalog_vehicles"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_office_vehicle_id_fkey" FOREIGN KEY ("office_vehicle_id") REFERENCES "public"."office_vehicles"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."web_contact_requests"
    ADD CONSTRAINT "web_contact_requests_previous_request_id_fkey" FOREIGN KEY ("previous_request_id") REFERENCES "public"."web_contact_requests"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "idx_wcr_visitor" ON "public"."web_contact_requests" USING "btree" ("visitor_token", "assigned_at" DESC);
CREATE INDEX IF NOT EXISTS "idx_wcr_pendientes" ON "public"."web_contact_requests" USING "btree" ("advisor_id", "status") WHERE ("status" = 'assigned'::"text");
CREATE INDEX IF NOT EXISTS "idx_wcr_vencimiento" ON "public"."web_contact_requests" USING "btree" ("expires_at") WHERE ("status" = 'assigned'::"text");
CREATE INDEX IF NOT EXISTS "idx_wcr_lead" ON "public"."web_contact_requests" USING "btree" ("lead_id") WHERE ("lead_id" IS NOT NULL);


-- ── 3. Alta automática en la cola ───────────────────────────────────────────
-- Un asesor nuevo entra a la rueda solo. Sin esto habría que acordarse de
-- agregarlo a mano, y el olvido se nota recién cuando alguien pregunta por
-- qué nunca le llegan contactos web.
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

CREATE OR REPLACE TRIGGER "trg_profiles_web_queue"
  AFTER INSERT OR UPDATE OF "role" ON "public"."profiles"
  FOR EACH ROW EXECUTE FUNCTION "public"."web_advisor_queue_sync"();

INSERT INTO "public"."web_advisor_queue" ("advisor_id")
  SELECT "id" FROM "public"."profiles" WHERE "role" = 'advisor'::"public"."user_role"
  ON CONFLICT ("advisor_id") DO NOTHING;


-- ── 4. Código de referencia ─────────────────────────────────────────────────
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


-- ── 5. Vencimiento y reasignación ───────────────────────────────────────────
-- Se llama por dos vías: pg_cron cada 5 minutos (sección 10) y, además, al
-- principio de cada solicitud nueva, acotado. La segunda vía existe para que
-- el mecanismo funcione aunque pg_cron esté caído o no se haya programado
-- nunca: en una web con tráfico, el propio tráfico barre la cola.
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

ALTER FUNCTION "public"."web_expire_stale_requests"(integer) OWNER TO "postgres";
COMMENT ON FUNCTION "public"."web_expire_stale_requests"(integer) IS 'Vence las solicitudes sin confirmar y las reasigna al siguiente asesor con cupo, salteando a todos los que ya intervinieron en la misma cadena. Hasta 3 intentos. p_limit acota el trabajo por llamada porque también se invoca en caliente desde web.solicitar_asesor. Los contactos directos (is_direct) nunca entran acá.';


-- ── 6. El RPC que llama el sitio ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "web"."solicitar_asesor"(
    "p_visitor_token" "text",
    "p_source" "text" DEFAULT 'boton_general',
    "p_source_path" "text" DEFAULT NULL,
    "p_origen" "text" DEFAULT NULL,
    "p_vehiculo_id" "uuid" DEFAULT NULL,
    "p_asesor_handle" "text" DEFAULT NULL,
    "p_utm" "jsonb" DEFAULT '{}'::"jsonb"
) RETURNS TABLE (
    "ref" "text",
    "asesor_id" "uuid",
    "asesor_handle" "text",
    "asesor_nombre" "text",
    "avatar" "text",
    "cargo" "text",
    "whatsapp" "text",
    "mensaje" "text",
    "expira_en" timestamp with time zone,
    "es_directo" boolean,
    "es_respaldo" boolean
)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
$$;

ALTER FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") IS
'El RPC del botón «Contactar asesor disponible». Devuelve UNA fila con el asesor que atiende y el texto sugerido de WhatsApp. NO devuelve una URL wa.me armada: el número y el mensaje van por separado y el front hace encodeURIComponent — codificar URLs en SQL es frágil y acá no hace falta. Si p_asesor_handle viene, es contacto directo (sin turno, sin vencimiento). es_respaldo = true significa que no había nadie con cupo y el número devuelto es el general.';


-- ── 7. Confirmación del contacto (las dos señales) ──────────────────────────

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

ALTER FUNCTION "public"."confirm_web_contact"("text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."confirm_web_contact"("text") IS 'Señal (a): el asesor toca «Contacté» en la notificación. Idempotente. Un admin u owner puede confirmar por otro (pasa cuando el asesor atendió desde el celular y no entró al CRM).';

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

ALTER FUNCTION "public"."link_web_contact_to_lead"("text","uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."link_web_contact_to_lead"("text","uuid") IS 'Une la solicitud web al lead que el asesor creó o encontró en el CRM. Es lo que le da sentido a la métrica (cuántos contactos web terminaron en lead) y lo que arma la señal (b): a partir de acá, el primer seguimiento sobre ese lead confirma solo.';

-- Señal (b): el primer seguimiento sobre un lead ya vinculado cierra la
-- solicitud. Deliberadamente exige que la solicitud esté vinculada al lead:
-- confirmar con "cualquier follow_up del asesor" sería demasiado laxo — un
-- asesor registra seguimientos todo el día sobre leads que no vienen de la web.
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

CREATE OR REPLACE TRIGGER "trg_follow_ups_web_contact"
  AFTER INSERT ON "public"."follow_ups"
  FOR EACH ROW EXECUTE FUNCTION "public"."web_contact_confirm_on_follow_up"();


-- ── 8. RLS y permisos ───────────────────────────────────────────────────────
ALTER TABLE "public"."web_advisor_queue" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "web_advisor_queue: admin/owner gestionar" ON "public"."web_advisor_queue" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

-- El asesor puede leer toda la cola (necesita ver su posición) pero solo
-- modificar su propia disponibilidad. La restricción a la columna
-- is_available la impone el UPDATE de la app; RLS acota la FILA.
CREATE POLICY "web_advisor_queue: leer autenticado" ON "public"."web_advisor_queue" FOR SELECT TO "authenticated" USING (true);

CREATE POLICY "web_advisor_queue: asesor cambia su disponibilidad" ON "public"."web_advisor_queue" FOR UPDATE TO "authenticated"
  USING (("advisor_id" = "auth"."uid"()))
  WITH CHECK (("advisor_id" = "auth"."uid"()));

ALTER TABLE "public"."web_contact_requests" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "web_contact_requests: admin/owner todo" ON "public"."web_contact_requests" TO "authenticated"
  USING (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])))
  WITH CHECK (("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

CREATE POLICY "web_contact_requests: asesor ve las suyas" ON "public"."web_contact_requests" FOR SELECT TO "authenticated"
  USING (("advisor_id" = "auth"."uid"()));

GRANT SELECT ON TABLE "public"."web_advisor_queue" TO "authenticated";
GRANT UPDATE ON TABLE "public"."web_advisor_queue" TO "authenticated";
GRANT ALL ON TABLE "public"."web_advisor_queue" TO "service_role";
GRANT SELECT ON TABLE "public"."web_contact_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."web_contact_requests" TO "service_role";

-- `anon` no toca ninguna de las dos tablas ni de lejos. Lo único que el sitio
-- puede hacer es llamar al RPC, que corre como postgres y escribe por él.
REVOKE ALL ON TABLE "public"."web_advisor_queue" FROM "anon";
REVOKE ALL ON TABLE "public"."web_contact_requests" FROM "anon";

REVOKE ALL ON FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") TO "anon";
GRANT EXECUTE ON FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") TO "authenticated";
GRANT EXECUTE ON FUNCTION "web"."solicitar_asesor"("text","text","text","text","uuid","text","jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."confirm_web_contact"("text") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."confirm_web_contact"("text") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."link_web_contact_to_lead"("text","uuid") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."link_web_contact_to_lead"("text","uuid") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."web_expire_stale_requests"(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."web_expire_stale_requests"(integer) TO "service_role";


-- ── 9. Lo que el CRM muestra ────────────────────────────────────────────────
CREATE OR REPLACE VIEW "public"."web_queue_status" WITH ("security_invoker"='true') AS
 SELECT
    "q"."advisor_id",
    "p"."full_name",
    "p"."avatar_url",
    "q"."is_enabled",
    "q"."is_available",
    ("p"."public_whatsapp" IS NOT NULL)                       AS "tiene_whatsapp_publico",
    "p"."is_public_profile",
    "q"."last_assigned_at",
    "q"."assigned_total",
    "q"."contacted_total",
    "q"."expired_total",
    ( SELECT "count"(*) FROM "public"."web_contact_requests" "r"
       WHERE "r"."advisor_id" = "q"."advisor_id" AND "r"."status" = 'assigned'::"text" AND NOT "r"."is_direct") AS "abiertas",
    COALESCE("q"."max_open_requests", ( SELECT "ws"."max_open_requests_default" FROM "public"."web_settings" "ws" WHERE "ws"."id" = 1)) AS "cupo",
    CASE WHEN "q"."assigned_total" = 0 THEN NULL
         ELSE "round"((100.0 * "q"."contacted_total" / "q"."assigned_total"), 1)
    END                                                        AS "tasa_contacto_pct"
   FROM ("public"."web_advisor_queue" "q"
     JOIN "public"."profiles" "p" ON (("p"."id" = "q"."advisor_id")))
  WHERE ("p"."is_active" AND NOT "p"."is_blocked");

COMMENT ON VIEW "public"."web_queue_status" IS 'Tablero de la cola para /configuracion y para el dashboard del dueño. tasa_contacto_pct es la métrica que importa: un asesor con 40 asignados y 12 contactados está dejando ir clientes, y eso no se ve en ninguna otra pantalla del CRM.';

GRANT SELECT ON TABLE "public"."web_queue_status" TO "authenticated";


-- ── 10. Barrido programado ──────────────────────────────────────────────────
-- pg_cron ya está instalado en este proyecto (ver remote_schema.sql). Igual
-- va dentro de un bloque tolerante: si la extensión no estuviera, la
-- migración no debe caerse — el barrido en caliente de web.solicitar_asesor
-- cubre el caso, solo que con menos puntualidad.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('web_expire_stale_requests');
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'web_expire_stale_requests',
      '*/5 * * * *',
      $cron$ SELECT public.web_expire_stale_requests(200); $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron no disponible: el vencimiento queda a cargo del barrido en caliente de web.solicitar_asesor.';
END $$;
