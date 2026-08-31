-- ═══════════════════════════════════════════════════════════════════════════
-- Portal del cliente — acceso de SOLO LECTURA al proceso de su vehículo
-- ═══════════════════════════════════════════════════════════════════════════
-- QUÉ ES
-- El asesor le entrega a su cliente un código y una clave. Con eso el cliente
-- entra a elimportadordevehiculos.com/cliente y ve dónde está su vehículo,
-- en qué fase va, qué documentos hay y qué pagos se registraron. Nada más:
-- no puede escribir, no puede comentar, no puede pedir nada desde ahí.
--
-- NO HAY AUTO-REGISTRO. Nadie se crea una cuenta solo. El acceso nace de un
-- asesor que ya tiene una relación con esa persona. Es una decisión de
-- producto, no una limitación: el portal es una cortesía dentro de una venta
-- en curso, no un canal de captación.
--
-- ARQUITECTURA DE SEGURIDAD — leer antes de tocar nada
-- Las dos funciones de este archivo se otorgan ÚNICAMENTE a service_role.
-- `anon` no puede llamarlas. El flujo real es:
--
--   navegador → route handler de Next.js (servidor)
--             → portal_login(codigo, clave)         [service_role]
--             → si valida, Next firma su propia cookie JWT con
--               CLIENT_SESSION_SECRET (ya previsto en ip-public/.env.example)
--             → en cada request posterior, el servidor verifica esa cookie y
--               recién ahí llama a portal_snapshot(lead_id)  [service_role]
--
-- Por qué no exponer portal_snapshot(lead_id) a `anon`: recibe el id del lead
-- como parámetro. Cualquiera con un uuid podría leer el expediente de otro
-- cliente. La cookie firmada del lado servidor es lo que ata la sesión a un
-- lead concreto, y por eso la clave del servicio nunca puede salir al browser.
--
-- QUÉ VE Y QUÉ NO
-- El CRM tiene notas internas, márgenes, comisiones y conversaciones entre
-- asesores. Nada de eso puede filtrarse a un cliente por accidente, así que
-- la regla es opt-in explícito columna por columna: todo lo que el cliente ve
-- pasa por un flag is_client_visible que arranca en false. Un estado, una
-- nota o un documento nuevo NO aparece en el portal hasta que alguien lo
-- marque. Preferimos un portal que muestre de menos a uno que muestre de más.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1. Qué es visible para el cliente ───────────────────────────────────────
ALTER TABLE "public"."vehicle_states"
  ADD COLUMN IF NOT EXISTS "is_client_visible" boolean DEFAULT false NOT NULL,
  ADD COLUMN IF NOT EXISTS "client_label" "text",
  ADD COLUMN IF NOT EXISTS "client_description" "text";

COMMENT ON COLUMN "public"."vehicle_states"."is_client_visible" IS 'true = esta fase aparece en la línea de tiempo del portal. Default false: un estado nuevo no se filtra al cliente hasta que alguien lo decida.';
COMMENT ON COLUMN "public"."vehicle_states"."client_label" IS 'Cómo se llama esta fase PARA EL CLIENTE. El nombre interno puede ser "En yarda Anai" o "Esperando título ZAC" — jerga que al cliente no le dice nada y que además revela con qué proveedores trabaja la empresa. Acá va "En camino al puerto". NULL = se usa el nombre interno (y conviene revisarlo).';
COMMENT ON COLUMN "public"."vehicle_states"."client_description" IS 'Una o dos frases explicando qué está pasando y qué sigue. Es la diferencia entre un portal que tranquiliza y uno que genera más llamadas al asesor.';

ALTER TABLE "public"."vehicle_follow_ups"
  ADD COLUMN IF NOT EXISTS "is_client_visible" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."vehicle_follow_ups"."is_client_visible" IS 'Publica esta nota en el portal del cliente. Default false. Ojo: vehicle_follow_ups.visibility (private/public) es OTRA cosa — regula qué asesores la ven dentro del CRM. Una nota "public" sigue siendo interna.';

ALTER TABLE "public"."vehicle_documents"
  ADD COLUMN IF NOT EXISTS "is_client_visible" boolean DEFAULT false NOT NULL;

COMMENT ON COLUMN "public"."vehicle_documents"."is_client_visible" IS 'Muestra este documento en el portal. El portal expone nombre, tipo y fecha — NUNCA la URL ni el storage_path: los buckets vehicle-files y quote-files son privados y se sirven con createSignedUrl() desde el servidor, previa verificación de la sesión del cliente.';


-- ── 2. Credenciales del portal ──────────────────────────────────────────────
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
    CONSTRAINT "lead_portal_access_pkey" PRIMARY KEY ("lead_id"),
    CONSTRAINT "lead_portal_access_code_key" UNIQUE ("access_code"),
    CONSTRAINT "lead_portal_access_code_format_chk" CHECK (("access_code" ~ '^IPV-[2-9A-HJ-NP-Z]{5}$'::"text")),
    CONSTRAINT "lead_portal_access_attempts_chk" CHECK (("failed_attempts" >= 0))
);

ALTER TABLE "public"."lead_portal_access" OWNER TO "postgres";

COMMENT ON TABLE "public"."lead_portal_access" IS 'Una fila por cliente con acceso al portal. Un lead sin fila acá simplemente no tiene portal — no hay estado intermedio. La clave se guarda con bcrypt (extensions.crypt + gen_salt(''bf'')): ni el dueño de la empresa puede leerla, solo reemplazarla.';
COMMENT ON COLUMN "public"."lead_portal_access"."access_code" IS 'El "usuario" del cliente: IPV-XXXXX con alfabeto sin I, O, 0 ni 1, porque se dicta por WhatsApp o por teléfono. No es secreto por sí solo — la clave es la que protege.';
COMMENT ON COLUMN "public"."lead_portal_access"."locked_until" IS 'Bloqueo temporal tras 5 intentos fallidos. Protege contra fuerza bruta sobre un espacio de códigos que es chico a propósito (se dicta por teléfono). Sin esto, el código corto sería una debilidad real.';
COMMENT ON COLUMN "public"."lead_portal_access"."must_change_password" IS 'true tras el alta y tras cada reseteo: el asesor eligió esa clave y la dictó por WhatsApp, así que la sabe una segunda persona. El portal obliga a cambiarla en el primer ingreso.';

ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."profiles"("id");
ALTER TABLE ONLY "public"."lead_portal_access"
    ADD CONSTRAINT "lead_portal_access_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."profiles"("id");

CREATE OR REPLACE TRIGGER "trg_lead_portal_access_upd" BEFORE UPDATE ON "public"."lead_portal_access" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."lead_portal_access" ENABLE ROW LEVEL SECURITY;

-- El asesor solo ve el acceso de SUS leads (mismo criterio que usa
-- lead_advisors en todo el CRM). El hash nunca sale por PostgREST igual:
-- la app no lo consulta, y quien consulte la fila entera se lleva un bcrypt.
CREATE POLICY "lead_portal_access: asesor dueño del lead" ON "public"."lead_portal_access" FOR SELECT TO "authenticated"
  USING ((EXISTS ( SELECT 1 FROM "public"."lead_advisors" "la"
                    WHERE "la"."lead_id" = "lead_portal_access"."lead_id"
                      AND "la"."advisor_id" = "auth"."uid"()
                      AND "la"."revoked_at" IS NULL))
      OR ("public"."get_my_role"() = ANY (ARRAY['admin'::"public"."user_role", 'owner'::"public"."user_role"])));

GRANT SELECT ON TABLE "public"."lead_portal_access" TO "authenticated";
GRANT ALL ON TABLE "public"."lead_portal_access" TO "service_role";
REVOKE ALL ON TABLE "public"."lead_portal_access" FROM "anon";


-- ── 3. Alta y baja del acceso (lo hace el asesor desde el CRM) ──────────────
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

ALTER FUNCTION "public"."grant_lead_portal_access"("uuid","text") OWNER TO "postgres";
COMMENT ON FUNCTION "public"."grant_lead_portal_access"("uuid","text") IS 'Da o resetea el acceso al portal. Devuelve el código IPV-XXXXX para que el asesor lo dicte por WhatsApp junto con la clave. Llamarla dos veces sobre el mismo lead NO cambia el código (el cliente ya lo tiene anotado) — solo reemplaza la clave. Exige ser asesor vigente de ese lead, o admin/owner.';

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

ALTER FUNCTION "public"."revoke_lead_portal_access"("uuid") OWNER TO "postgres";


-- ── 4. Ingreso (lo llama el SERVIDOR de Next, nunca el navegador) ───────────
CREATE OR REPLACE FUNCTION "web"."portal_login"("p_access_code" "text", "p_password" "text")
RETURNS TABLE ("lead_id" "uuid", "nombre" "text", "debe_cambiar_clave" boolean)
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

ALTER FUNCTION "web"."portal_login"("text","text") OWNER TO "postgres";
COMMENT ON FUNCTION "web"."portal_login"("text","text") IS 'Valida código + clave y devuelve el lead. Devuelve CERO FILAS para código inexistente, acceso revocado o clave incorrecta — indistinguibles a propósito. Solo service_role puede ejecutarla: el navegador nunca la llama directo, la llama el route handler de Next, que después firma su propia cookie con CLIENT_SESSION_SECRET.';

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

ALTER FUNCTION "web"."portal_change_password"("uuid","text","text") OWNER TO "postgres";


-- ── 5. La foto del expediente ───────────────────────────────────────────────
-- Devuelve TODO lo que el portal muestra en una sola llamada, ya filtrado.
-- Es una función y no una vista a propósito: el filtro por lead no puede
-- quedar del lado del cliente ni de una policy que alguien pueda relajar
-- después sin darse cuenta de lo que abre.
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

ALTER FUNCTION "web"."portal_snapshot"("uuid") OWNER TO "postgres";
COMMENT ON FUNCTION "web"."portal_snapshot"("uuid") IS 'Todo el expediente del cliente en un jsonb, ya filtrado por los flags is_client_visible. NO se otorga a anon: recibe el lead_id por parámetro, así que quien pueda llamarla con un uuid ajeno lee el expediente ajeno. La ata a una persona la cookie firmada que verifica el servidor de Next antes de llamarla.';


-- ── 6. Permisos: solo el servidor ───────────────────────────────────────────
REVOKE ALL ON FUNCTION "web"."portal_login"("text","text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "web"."portal_snapshot"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "web"."portal_change_password"("uuid","text","text") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "web"."portal_login"("text","text") TO "service_role";
GRANT EXECUTE ON FUNCTION "web"."portal_snapshot"("uuid") TO "service_role";
GRANT EXECUTE ON FUNCTION "web"."portal_change_password"("uuid","text","text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."grant_lead_portal_access"("uuid","text") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."grant_lead_portal_access"("uuid","text") TO "authenticated";
REVOKE ALL ON FUNCTION "public"."revoke_lead_portal_access"("uuid") FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."revoke_lead_portal_access"("uuid") TO "authenticated";


-- ── 7. Etiquetas de cliente para las fases que ya existen ───────────────────
-- Semilla conservadora: marca visibles solo las fases que son logística pura
-- (is_logistics_phase), que son justamente las que el cliente pregunta por
-- WhatsApp. El resto queda invisible hasta que alguien lo decida y le escriba
-- un client_label decente.
UPDATE "public"."vehicle_states"
   SET "is_client_visible" = true
 WHERE "is_logistics_phase" AND "is_active";
