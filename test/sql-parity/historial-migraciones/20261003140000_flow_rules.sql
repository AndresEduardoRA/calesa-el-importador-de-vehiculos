-- =============================================================================
-- 20261003140000 — Las reglas de cada flujo, como dato (F1)
-- -----------------------------------------------------------------------------
-- F1 de docs/flujos-por-origen.md (§4, §9, §10, §12). Hoy las cuatro reglas de un
-- flujo —participación en logística, alerta por demora, vitrina del sitio y
-- portal del cliente— están fijas en código (`FLOW_CAPABILITIES`). Esta migración
-- las vuelve un dato que el dueño enciende y apaga desde /configuracion/flujos,
-- sin cambiar NADA mientras nadie lo toque.
--
-- QUÉ ENTRA
--
--   1. `flow_settings`: una fila por flujo (`usa`, `china`, `parts`), con las
--      cuatro reglas y `transport_offer_from` (que usa T1). NACE SIN FILAS: sin
--      fila vale el valor por defecto del código, que es el de hoy (USA con las
--      cuatro encendidas; China y Repuestos con todas apagadas). La primera fila
--      la crea `set_flow_rule` cuando alguien cambia algo. Sin backfill.
--   2. `_flow_supports(flow, rule)` y `_flow_rule_default(flow, rule)`
--      (IMMUTABLE): qué reglas sabe hacer el código en cada flujo y con qué valor
--      nacen. Son el espejo de FLOW_SUPPORT / FLOW_RULE_DEFAULTS de TypeScript; una
--      sonda de `sql-parity` fija que coinciden. Una regla no soportada no se
--      puede encender (nadie la leería): hoy sólo USA soporta las cuatro; la
--      demora de China (D1) y la de Repuestos (D2) llegan con su lector.
--   3. `flow_rule_enabled(flow, rule)`: soportada Y encendida, con el valor por
--      defecto cuando no hay fila. Lo llaman el trigger y el cron de abajo.
--   4. `set_flow_rule(flow, rule, enabled, expected_updated_at)`: la única puerta
--      de escritura (la tabla no tiene política de escritura). Gate: la clave de
--      configurar ESE flujo (`logistics.state_config.write` para USA,
--      `flows.parts.write` para Repuestos, `flows.china.write` para China, que
--      todavía no existe: sin la clave nadie pasa, y de todos modos China no
--      soporta ninguna regla hasta D1). Apagar una regla de marca exige que
--      ninguna fase la tenga marcada (23514, nombrándolas): por eso NINGÚN lector
--      de la vitrina, el portal o la cadena cambia — un flujo con la regla
--      apagada no tiene fases marcadas y el lector de hoy ya da «nada».
--      Conflicto de edición: PT409. Audita `flow_settings_updated` con el antes y
--      el después de las cuatro reglas.
--   5. Un trigger en `vehicle_states` que rechaza MARCAR una fase con la regla
--      apagada (la política de la tabla es FOR ALL por clave y deja escribir
--      directo por la API: la base cumple la regla que la pantalla dice).
--   6. `flow_stale_threshold(flow, own)`: EL ÚNICO lugar donde se decide el umbral
--      de demora efectivo de una fase: 0 si la alerta del flujo está apagada;
--      si no, el umbral propio de la fase, o el valor por defecto de
--      `app_settings`, o 15. Cero ya significa «sin alerta» en todos los lectores
--      (opt-out de `stale_after_days`), así que apagar la regla no necesita una
--      rama propia en ninguno de ellos. El espejo de TypeScript es
--      `effectiveStaleThreshold` (configuracion/lib/stale-policy.ts).
--   7. `notify_stalled_logistics_vehicles` (cron diario, EN PRODUCCIÓN) toma su
--      umbral de `flow_stale_threshold` en vez de calcularlo. Es el único objeto
--      de producción que cambia de líneas y no sólo gana inserciones (§10.3): sus
--      dos `coalesce(vs.stale_after_days, v_default_days)` pasan a la función y
--      desaparecen las líneas que sólo existían para alimentarlos. Con
--      `flow_settings` vacía la función devuelve exactamente lo que devolvían
--      esos `coalesce` (la sonda lo mide contra la misma tabla de casos que el
--      espejo de TypeScript), así que la conducta es idéntica. Lo fija
--      configuracion/lib/stale-threshold.test.ts línea por línea.
--
-- QUIÉN MÁS LEE EL UMBRAL (inventario de F1, y por qué no es sólo el cron): el
-- dashboard del admin (`admin-operations.ts`), el panel de logística
-- (`logistics-metrics.ts`: «Vehículos trabados» y el umbral de Medición), el
-- cuello de botella (`phase-bottleneck.ts`, con La cadena y Medición como
-- llamadores) y el explicador de flujo (`flow-explainer.client.ts`). Todos pasan a
-- `effectiveStaleThreshold` en el mismo commit. Ninguno vive en una vista de
-- `web` ni en el portal (`portal_snapshot` no mira la demora). Ver
-- docs/DECISIONES.md (2026-10-03, F1).
--
-- SEGURIDAD. `anon` cerrado: cada tabla y función lleva su REVOKE estático con
-- firma completa. Las cuatro funciones internas no se ejecutan desde la API
-- (sólo las llaman el trigger, el cron y la RPC, que son DEFINER); sólo
-- `set_flow_rule` tiene EXECUTE para `authenticated`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. flow_settings
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."flow_settings" (
  "flow_key"            "text" NOT NULL,
  "logistics"           boolean NOT NULL,
  "stale_alert"         boolean NOT NULL,
  "public_showcase"     boolean NOT NULL,
  "client_portal"       boolean NOT NULL,
  "transport_offer_from" "text",
  "updated_by"          "uuid",
  "updated_at"          timestamp with time zone DEFAULT "now"() NOT NULL,
  CONSTRAINT "flow_settings_pkey" PRIMARY KEY ("flow_key"),
  CONSTRAINT "flow_settings_flow_key_chk"
    CHECK ("flow_key" IN ('usa', 'china', 'parts')),
  CONSTRAINT "flow_settings_transport_offer_from_chk"
    CHECK ("transport_offer_from" IS NULL
           OR ("transport_offer_from" IN ('usa', 'china', 'parts')
               AND "transport_offer_from" <> "flow_key")),
  CONSTRAINT "flow_settings_updated_by_fkey"
    FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL
);

ALTER TABLE "public"."flow_settings" OWNER TO "postgres";

COMMENT ON TABLE "public"."flow_settings" IS
  'Reglas encendidas de cada flujo (usa, china, parts): participación en logística, alerta por demora, vitrina del sitio y portal del cliente (docs/flujos-por-origen.md §4). NACE SIN FILAS: sin fila vale el valor por defecto del código (_flow_rule_default), que es el de hoy. Sólo se escribe por set_flow_rule(); sin política de escritura. transport_offer_from lo usa T1 (oferta de transporte compartida).';

CREATE TRIGGER "trg_flow_settings_upd"
  BEFORE UPDATE ON "public"."flow_settings"
  FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

ALTER TABLE "public"."flow_settings" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flow_settings: leer" ON "public"."flow_settings"
  FOR SELECT TO "authenticated" USING (true);

-- El default-ACL de public le da ALL a anon y a authenticated en toda tabla
-- nueva; REVOKE … FROM PUBLIC no alcanza (docs/PLAN.md, 20261001170000).
REVOKE ALL ON TABLE "public"."flow_settings" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."flow_settings" FROM "anon";
REVOKE ALL ON TABLE "public"."flow_settings" FROM "authenticated";
GRANT SELECT ON TABLE "public"."flow_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."flow_settings" TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. Qué soporta el código y con qué valor nace cada regla
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text")
RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  -- Sólo USA tiene las cuatro columnas por fase y un lector de cada una. China
  -- (la demora, desde D1) y Repuestos (la demora, desde D2) suman su fila con su
  -- lector; una regla que nadie lee no se puede encender.
  select p_flow = 'usa'
     and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal');
$$;

ALTER FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") IS
  'Si el código sabe hacer la regla en ese flujo (hoy: las cuatro, sólo en usa). Espejo de FLOW_SUPPORT (configuracion/lib/flow-model.ts); una sonda de sql-parity fija que coinciden. docs/flujos-por-origen.md §4.1.';

REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") TO "service_role";

CREATE OR REPLACE FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text")
RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  -- El valor de HOY: USA con las cuatro encendidas; los otros flujos, apagadas.
  select p_flow = 'usa'
     and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal');
$$;

ALTER FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") IS
  'El valor de una regla cuando el flujo no tiene fila en flow_settings: el de hoy (usa encendidas, los demás apagadas). Espejo de FLOW_RULE_DEFAULTS. docs/flujos-por-origen.md §4.1.';

REVOKE ALL ON FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_flow_rule_default"("p_flow" "text", "p_rule" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. Soportada Y encendida
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select public._flow_supports(p_flow, p_rule)
     and coalesce(
           (select (to_jsonb(s) ->> p_rule)::boolean
              from public.flow_settings s
             where s.flow_key = p_flow),
           public._flow_rule_default(p_flow, p_rule));
$$;

ALTER FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") IS
  'La regla vale para el flujo: el código la soporta (_flow_supports) y está encendida (flow_settings, o su valor por defecto si no hay fila). Sin EXECUTE para authenticated: la llaman el trigger de vehicle_states, el cron de demora y set_flow_rule, todos DEFINER.';

REVOKE ALL ON FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."flow_rule_enabled"("p_flow" "text", "p_rule" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. El umbral de demora efectivo: un solo lugar
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer)
RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- 0 = sin alerta: la regla del flujo apagada, o el opt-out explícito de la fase
  -- (stale_after_days = 0). Si no, el umbral propio; NULL hereda el valor por
  -- defecto de configuración, y sin configuración, 15.
  select case
           when not public.flow_rule_enabled(p_flow, 'stale_alert') then 0
           else coalesce(
                  p_own,
                  (select a.logistics_stale_days_default
                     from public.app_settings a where a.id = 1),
                  15)
         end;
$$;

ALTER FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) IS
  'El umbral de demora efectivo de una fase de ese flujo, en días; 0 = sin alerta (regla apagada u opt-out de la fase). Es el ÚNICO lugar donde se decide: lo llama el cron notify_stalled_logistics_vehicles y lo espeja effectiveStaleThreshold (configuracion/lib/stale-policy.ts) para el dashboard, el panel de logística, el cuello de botella y el explicador. Sin EXECUTE para authenticated.';

REVOKE ALL ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) FROM "anon";
REVOKE ALL ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) FROM "authenticated";
GRANT ALL ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. set_flow_rule(): encender y apagar
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_flow_rule"(
  "p_flow" "text",
  "p_rule" "text",
  "p_enabled" boolean,
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key        text;
  v_flow_label text;
  v_rule_label text;
  v_row        public.flow_settings;
  v_found      boolean;
  v_old        jsonb;
  v_new        jsonb;
  v_names      text[];
  v_list       text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;
  if p_rule is null
     or p_rule not in ('logistics', 'stale_alert', 'public_showcase', 'client_portal') then
    raise exception 'La regla «%» no existe.', coalesce(p_rule, 'null')
      using errcode = '22023';
  end if;
  if p_enabled is null then
    raise exception 'Falta indicar si la regla se enciende o se apaga.'
      using errcode = '22023';
  end if;

  v_key := case p_flow
             when 'usa'   then 'logistics.state_config.write'
             when 'parts' then 'flows.parts.write'
             else 'flows.china.write'
           end;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;
  v_rule_label := case p_rule
                    when 'logistics'       then 'la participación en logística'
                    when 'stale_alert'     then 'la alerta por demora'
                    when 'public_showcase' then 'la vitrina del sitio'
                    else 'el portal del cliente'
                  end;

  if not public.has_permission(v_key) then
    raise exception 'No tenés permiso para configurar el flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  if not public._flow_supports(p_flow, p_rule) then
    raise exception 'Todavía no se puede configurar % en el flujo de %: ese flujo no tiene dónde leerla.',
      v_rule_label, v_flow_label
      using errcode = '22023';
  end if;

  -- Serializa contra quien marca fases: el trigger de vehicle_states lee la regla
  -- con un writer ya dentro de la tabla, así que o su escritura termina antes de
  -- contar las marcas de abajo, o espera a que esta transacción cierre y ve la
  -- regla ya apagada. La tabla es de ~25 filas y esto es raro.
  lock table public.vehicle_states in share row exclusive mode;

  select * into v_row from public.flow_settings where flow_key = p_flow for update;
  v_found := found;

  if p_expected_updated_at is not null
     and (not v_found or v_row.updated_at is distinct from p_expected_updated_at) then
    raise exception 'Las reglas del flujo de % cambiaron en otra pestaña o por otra persona mientras las mirabas. Recargá la pantalla para ver cómo quedaron.', v_flow_label
      using errcode = 'PT409';
  end if;

  v_old := jsonb_build_object(
    'logistics',       case when v_found then v_row.logistics       else public._flow_rule_default(p_flow, 'logistics') end,
    'stale_alert',     case when v_found then v_row.stale_alert     else public._flow_rule_default(p_flow, 'stale_alert') end,
    'public_showcase', case when v_found then v_row.public_showcase else public._flow_rule_default(p_flow, 'public_showcase') end,
    'client_portal',   case when v_found then v_row.client_portal   else public._flow_rule_default(p_flow, 'client_portal') end);

  if (v_old ->> p_rule)::boolean = p_enabled then
    return;  -- idempotente: nada cambia, nada se escribe ni se audita
  end if;

  -- Apagar una regla de marca exige que ninguna fase la tenga marcada: así
  -- ningún lector (vitrina, portal, cadena) cambia — el lector de hoy ya da
  -- «nada» cuando no hay marcas.
  if not p_enabled and p_rule in ('logistics', 'public_showcase', 'client_portal') then
    select array_agg('«' || s.name || '»' order by s.sort_order, s.name)
      into v_names
      from public.vehicle_states s
     where case p_rule
             when 'logistics'       then s.is_logistics_phase
             when 'public_showcase' then s.is_public_listing
             else s.is_client_visible
           end;
    if v_names is not null then
      v_list := case
                  when cardinality(v_names) = 1 then v_names[1]
                  else array_to_string(v_names[1:cardinality(v_names) - 1], ', ')
                       || ' y ' || v_names[cardinality(v_names)]
                end;
      raise exception 'Desmarcá % antes de apagar % de %.', v_list, v_rule_label, v_flow_label
        using errcode = '23514',
              hint = 'Apagar una regla no toca las fases que ya la tienen marcada: hay que desmarcarlas primero.';
    end if;
  end if;

  v_new := v_old || jsonb_build_object(p_rule, p_enabled);

  insert into public.flow_settings
    (flow_key, logistics, stale_alert, public_showcase, client_portal, updated_by, updated_at)
  values
    (p_flow,
     (v_new ->> 'logistics')::boolean,
     (v_new ->> 'stale_alert')::boolean,
     (v_new ->> 'public_showcase')::boolean,
     (v_new ->> 'client_portal')::boolean,
     auth.uid(), now())
  on conflict (flow_key) do update
     set logistics       = excluded.logistics,
         stale_alert     = excluded.stale_alert,
         public_showcase = excluded.public_showcase,
         client_portal   = excluded.client_portal,
         updated_by      = excluded.updated_by,
         updated_at      = now();

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('flow_settings_updated', auth.uid(), 'flow_settings', null,
          jsonb_build_object('flow', p_flow) || v_old,
          jsonb_build_object('flow', p_flow) || v_new);
end;
$$;

ALTER FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) IS
  'Enciende o apaga una regla de un flujo (logistics, stale_alert, public_showcase, client_portal). Gate: la clave de configurar ESE flujo (42501). Flujo o regla inexistente 22023; regla que el código no soporta en ese flujo 22023; apagar una regla de marca con fases marcadas 23514 nombrándolas; p_expected_updated_at distinto del actual PT409 (null = sin control). Idempotente: sin cambio no escribe ni audita; con cambio audita flow_settings_updated con el flujo y las cuatro reglas antes y después, planas (el diff de /actividad nombra la regla que cambió). Crea la fila del flujo la primera vez. docs/flujos-por-origen.md §4.3.';

REVOKE ALL ON FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_flow_rule"("p_flow" "text", "p_rule" "text", "p_enabled" boolean, "p_expected_updated_at" timestamp with time zone) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. El trigger de vehicle_states: no se marca una fase con la regla apagada
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_vehicle_state_rule_marks"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  -- Sólo cuando se MARCA (insert con la marca, o falso → verdadero): una edición
  -- cualquiera de una fase que ya la tenía no se frena por esto.
  if new.is_logistics_phase
     and (tg_op = 'INSERT' or not old.is_logistics_phase)
     and not public.flow_rule_enabled('usa', 'logistics') then
    raise exception 'No se puede marcar «%» como fase de logística: la participación en logística está apagada en el flujo de USA.', new.name
      using errcode = '23514',
            hint = 'Encendé la regla en Configuración → Flujos → USA → Ajustes del flujo.';
  end if;
  if new.is_public_listing
     and (tg_op = 'INSERT' or not old.is_public_listing)
     and not public.flow_rule_enabled('usa', 'public_showcase') then
    raise exception 'No se puede marcar «%» como vitrina del sitio: la vitrina está apagada en el flujo de USA.', new.name
      using errcode = '23514',
            hint = 'Encendé la regla en Configuración → Flujos → USA → Ajustes del flujo.';
  end if;
  if new.is_client_visible
     and (tg_op = 'INSERT' or not old.is_client_visible)
     and not public.flow_rule_enabled('usa', 'client_portal') then
    raise exception 'No se puede marcar «%» como visible para el cliente: el portal del cliente está apagado en el flujo de USA.', new.name
      using errcode = '23514',
            hint = 'Encendé la regla en Configuración → Flujos → USA → Ajustes del flujo.';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_vehicle_state_rule_marks"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_vehicle_state_rule_marks"() IS
  'Trigger de vehicle_states: rechaza (23514) MARCAR una fase como logística, vitrina o visible para el cliente cuando la regla correspondiente está apagada en el flujo USA (flow_rule_enabled). La política de la tabla es FOR ALL por clave y deja escribir directo; esto hace que la base cumpla lo que la pantalla dice. DEFINER para no depender de que quien escribe pueda ejecutar las funciones internas. docs/flujos-por-origen.md §4.3.';

REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_rule_marks"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_rule_marks"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_vehicle_state_rule_marks"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_vehicle_state_rule_marks"() TO "service_role";

CREATE TRIGGER "trg_vehicle_states_rule_marks"
  BEFORE INSERT OR UPDATE OF "is_logistics_phase", "is_public_listing", "is_client_visible"
  ON "public"."vehicle_states"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_vehicle_state_rule_marks"();

-- -----------------------------------------------------------------------------
-- 7. El cron de demora toma su umbral de flow_stale_threshold
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20260907123007_remote_schema.sql:3968. Cambian SÓLO el cálculo
-- del umbral (dos líneas, ahora la función) y desaparecen las líneas que sólo
-- existían para alimentarlo (la lectura de app_settings y su variable). Todo lo
-- demás —el filtro de fases, la ventana de 72 h, los destinatarios, el texto— es
-- el de siempre, y lo fija configuracion/lib/stale-threshold.test.ts.

CREATE OR REPLACE FUNCTION "public"."notify_stalled_logistics_vehicles"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_row          record;
  v_profile      record;
begin
  for v_row in
    select v.id,
           v.name,
           vs.name as state_name,
           public.flow_stale_threshold('usa', vs.stale_after_days) as threshold,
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
       -- 0 = opt-out explícito de este estado (ver COMMENT de la columna) o la
       -- alerta por demora apagada en el flujo USA (flow_stale_threshold).
       and public.flow_stale_threshold('usa', vs.stale_after_days) > 0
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

-- Un CREATE OR REPLACE repite su REVOKE (las ACL se conservan, pero la red
-- estática no ve la migración original). Sin EXECUTE para authenticated desde
-- 20260806290000; NO concederle EXECUTE a un rol de aplicación.
REVOKE ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."notify_stalled_logistics_vehicles"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. Catálogo: dónde se hacen cumplir las dos claves
-- -----------------------------------------------------------------------------
-- Metadatos de la fila de `permissions` (mismo tipo de UPDATE que
-- 20261002110000). Idempotente: no agrega dos veces.

UPDATE public.permissions
   SET enforced_at = enforced_at || ', fn:set_flow_rule'
 WHERE key IN ('logistics.state_config.write', 'flows.parts.write')
   AND position('fn:set_flow_rule' in enforced_at) = 0;

COMMIT;
