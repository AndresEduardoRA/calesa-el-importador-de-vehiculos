-- =============================================================================
-- 20261003160000 — La oferta de transporte de cada flujo (T1)
-- -----------------------------------------------------------------------------
-- T1 de docs/flujos-por-origen.md (§5, §9, §10, §12). Hoy los selectores de
-- puerto y de naviera ofrecen TODO: la tarjeta «Transporte» de un vehículo USA y
-- el drawer de un repuesto leen `ports` entero (también los `is_available =
-- false`) y la única categoría de Contactos marcada «Naviera». Esta migración le
-- da a cada flujo su OFERTA: qué puertos de origen, qué puertos de destino y qué
-- navieras ofrecen sus selectores, propia o compartida con otro flujo — sin
-- cambiar NADA mientras nadie la configure.
--
-- QUÉ ENTRA
--
--   1. `flow_transport_ports (flow_key, port_id, role)`, con `role` en
--      `origin | destination`, y `flow_transport_carriers (flow_key, company_id)`.
--      FK a `ports` y a `contact_companies` con ON DELETE CASCADE: borrar un
--      puerto o una empresa la saca sola de toda oferta. Sin política de
--      escritura: la clave depende del `flow_key` de cada fila, así que la
--      oferta se cambia —y se audita— como una sola cosa, por la RPC.
--   2. `flow_settings.transport_offer_from` ya existe (F1, 20261003140000): un
--      TRIGGER nuevo impide encadenar. «Repuestos usa la oferta de USA» es un
--      solo nivel: ni un flujo puede compartir con otro que a su vez comparte, ni
--      compartir mientras otro comparte con él. (El CHECK de F1 ya impide que sea
--      él mismo.)
--   3. `flow_transport_options(flow)`: lo que ofrecen HOY los selectores de ese
--      flujo —`{ originPorts, destinationPorts, carriers, hasMarkedCategory }`,
--      sólo id y nombre—. SECURITY DEFINER, porque las empresas son de admin y
--      dueño por RLS. Gate: la clave de EDITAR el transporte de ese flujo
--      (`logistics.transport.write` USA, `parts.project.write` Repuestos,
--      `china.unit.write` China, que todavía no existe: sin la clave nadie pasa).
--   4. `flow_transport_carrier_candidates(flow)`: las navieras ENTRE LAS QUE se
--      elige al configurar la oferta (las compartidas de la categoría marcada,
--      sin mirar la oferta vigente). El documento no la lista: §5.3 pide un modal
--      que elija entre ellas, y `flow_transport_options` devuelve lo que se ofrece
--      HOY, no las candidatas. Hace falta aparte porque las empresas son de admin
--      y dueño por RLS y quien configura Repuestos puede ser un rol aditivo que no
--      lo es. Gate: la clave de configurar el flujo, o ser dueño o admin (la misma
--      gente que ve la pestaña). Sólo lee: no escribe nada.
--   5. `set_flow_transport_offer(flow, origen, destino, navieras, compartir,
--      expected)`: reemplaza la oferta ENTERA en una transacción. Gate: la clave de
--      CONFIGURAR ese flujo (la misma que `set_flow_rule`). PT409 sobre
--      `flow_settings.updated_at`. Idempotente. Audita con el antes y el después.
--
-- LAS REGLAS DE LA OFERTA (§5.2)
--
--   · UNA LISTA VACÍA NO RESTRINGE: se ofrece todo, como hoy. Por eso no hay
--     backfill y nada cambia hasta que el dueño elige. Cada lista se evalúa por
--     separado (origen, destino y navieras).
--   · COMPARTIDA: con `transport_offer_from` el flujo lee la oferta del otro. Las
--     listas propias que tuviera quedan guardadas (la RPC reemplaza la oferta
--     entera, así que lo que la pantalla mande es lo que queda) pero no se leen
--     mientras comparta: dejar de compartir las recupera.
--   · NUNCA se ofrece un puerto `is_available = false` ni una empresa privada
--     (ni, con una categoría «Naviera» marcada, una que ya no esté en ella).
--   · LO YA GUARDADO SE RESPETA: la oferta filtra lo que se ofrece, no lo que se
--     guardó. Ninguna restricción de la base rechaza un puerto o una naviera que
--     salió de la oferta: cambiarla nunca deja un dato inválido. Esa re-agregación
--     al selector es de la pantalla.
--
-- QUÉ NO SE TOCA. Ni `vehicle_transport_contact_options` ni
-- `parts_contact_options` (la primera queda sin llamadores y no se borra: quitar
-- una función de producción es un paso aparte; la segunda sigue sirviendo a los
-- demás propósitos). Ningún objeto existente cambia de cuerpo.
--
-- SEGURIDAD. `anon` cerrado: cada tabla y función lleva su REVOKE estático con
-- firma completa. Las tres RPC tienen EXECUTE para `authenticated` y gatean adentro;
-- el trigger no se ejecuta desde la API.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Las dos listas de la oferta
-- -----------------------------------------------------------------------------

CREATE TABLE "public"."flow_transport_ports" (
  "flow_key" "text" NOT NULL,
  "port_id"  "uuid" NOT NULL,
  "role"     "text" NOT NULL,
  CONSTRAINT "flow_transport_ports_pkey" PRIMARY KEY ("flow_key", "port_id", "role"),
  CONSTRAINT "flow_transport_ports_flow_key_chk"
    CHECK ("flow_key" IN ('usa', 'china', 'parts')),
  CONSTRAINT "flow_transport_ports_role_chk"
    CHECK ("role" IN ('origin', 'destination')),
  CONSTRAINT "flow_transport_ports_port_id_fkey"
    FOREIGN KEY ("port_id") REFERENCES "public"."ports"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."flow_transport_ports" OWNER TO "postgres";

-- La FK al puerto: sin este índice borrar un puerto recorre la tabla entera.
CREATE INDEX "idx_flow_transport_ports_port" ON "public"."flow_transport_ports" ("port_id");

COMMENT ON TABLE "public"."flow_transport_ports" IS
  'Los puertos de origen y de destino que ofrecen los selectores de un flujo (usa, china, parts). Una lista VACÍA para un role no restringe: se ofrece todo. Sólo se escribe por set_flow_transport_offer(); sin política de escritura. docs/flujos-por-origen.md §5.2.';

ALTER TABLE "public"."flow_transport_ports" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flow_transport_ports: leer" ON "public"."flow_transport_ports"
  FOR SELECT TO "authenticated" USING (true);

REVOKE ALL ON TABLE "public"."flow_transport_ports" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."flow_transport_ports" FROM "anon";
REVOKE ALL ON TABLE "public"."flow_transport_ports" FROM "authenticated";
GRANT SELECT ON TABLE "public"."flow_transport_ports" TO "authenticated";
GRANT ALL ON TABLE "public"."flow_transport_ports" TO "service_role";

CREATE TABLE "public"."flow_transport_carriers" (
  "flow_key"   "text" NOT NULL,
  "company_id" "uuid" NOT NULL,
  CONSTRAINT "flow_transport_carriers_pkey" PRIMARY KEY ("flow_key", "company_id"),
  CONSTRAINT "flow_transport_carriers_flow_key_chk"
    CHECK ("flow_key" IN ('usa', 'china', 'parts')),
  CONSTRAINT "flow_transport_carriers_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "public"."contact_companies"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."flow_transport_carriers" OWNER TO "postgres";

CREATE INDEX "idx_flow_transport_carriers_company" ON "public"."flow_transport_carriers" ("company_id");

COMMENT ON TABLE "public"."flow_transport_carriers" IS
  'Las navieras (empresas compartidas de Contactos) que ofrecen los selectores de un flujo. Una lista VACÍA no restringe: se ofrece todo lo de la categoría marcada «Naviera». Sólo se escribe por set_flow_transport_offer(); sin política de escritura. docs/flujos-por-origen.md §5.2.';

ALTER TABLE "public"."flow_transport_carriers" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "flow_transport_carriers: leer" ON "public"."flow_transport_carriers"
  FOR SELECT TO "authenticated" USING (true);

REVOKE ALL ON TABLE "public"."flow_transport_carriers" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."flow_transport_carriers" FROM "anon";
REVOKE ALL ON TABLE "public"."flow_transport_carriers" FROM "authenticated";
GRANT SELECT ON TABLE "public"."flow_transport_carriers" TO "authenticated";
GRANT ALL ON TABLE "public"."flow_transport_carriers" TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. Compartir es de un solo nivel
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_flow_offer_no_chain"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.transport_offer_from is null then
    return new;
  end if;
  if exists (
    select 1 from public.flow_settings s
     where s.flow_key = new.transport_offer_from
       and s.transport_offer_from is not null
  ) then
    raise exception 'No se puede compartir la oferta de transporte con el flujo «%»: él ya usa la de otro.', new.transport_offer_from
      using errcode = '23514',
            hint = 'La oferta compartida es de un solo nivel: un flujo usa la de otro, y ése tiene la suya.';
  end if;
  if exists (
    select 1 from public.flow_settings s
     where s.transport_offer_from = new.flow_key
       and s.flow_key <> new.flow_key
  ) then
    raise exception 'El flujo «%» no puede usar la oferta de otro: otro flujo ya usa la suya.', new.flow_key
      using errcode = '23514',
            hint = 'La oferta compartida es de un solo nivel: un flujo usa la de otro, y ése tiene la suya.';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_flow_offer_no_chain"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_flow_offer_no_chain"() IS
  'Trigger de flow_settings: la oferta de transporte compartida (transport_offer_from) es de UN solo nivel. Rechaza (23514) compartir con un flujo que a su vez comparte, y compartir mientras otro flujo comparte con éste. El CHECK de la tabla ya impide que sea él mismo. docs/flujos-por-origen.md §5.2.';

REVOKE ALL ON FUNCTION "public"."enforce_flow_offer_no_chain"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_flow_offer_no_chain"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_flow_offer_no_chain"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_flow_offer_no_chain"() TO "service_role";

CREATE TRIGGER "trg_flow_settings_offer_no_chain"
  BEFORE INSERT OR UPDATE OF "transport_offer_from"
  ON "public"."flow_settings"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_flow_offer_no_chain"();

-- -----------------------------------------------------------------------------
-- 3. flow_transport_options(): lo que ofrecen HOY los selectores de un flujo
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."flow_transport_options"("p_flow" "text")
RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key         text;
  v_flow_label  text;
  v_source      text;
  v_has_origin  boolean;
  v_has_dest    boolean;
  v_has_carrier boolean;
  v_category_id uuid;
  v_origin      jsonb;
  v_dest        jsonb;
  v_carriers    jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;

  v_key := case p_flow
             when 'usa'   then 'logistics.transport.write'
             when 'parts' then 'parts.project.write'
             else 'china.unit.write'
           end;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;

  if not public.has_permission(v_key) then
    raise exception 'No tenés permiso para editar el transporte del flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  -- De quién es la oferta: la propia, o la del flujo con el que se comparte (un
  -- solo nivel, lo garantiza el trigger).
  select s.transport_offer_from into v_source
    from public.flow_settings s where s.flow_key = p_flow;
  v_source := coalesce(v_source, p_flow);

  v_has_origin := exists (select 1 from public.flow_transport_ports f
                           where f.flow_key = v_source and f.role = 'origin');
  v_has_dest := exists (select 1 from public.flow_transport_ports f
                         where f.flow_key = v_source and f.role = 'destination');
  v_has_carrier := exists (select 1 from public.flow_transport_carriers f
                            where f.flow_key = v_source);

  -- Puertos: los disponibles; con lista, sólo los de la lista.
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name), '[]'::jsonb)
    into v_origin
    from public.ports p
   where p.is_available
     and (not v_has_origin
          or exists (select 1 from public.flow_transport_ports f
                      where f.flow_key = v_source and f.role = 'origin' and f.port_id = p.id));

  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name), '[]'::jsonb)
    into v_dest
    from public.ports p
   where p.is_available
     and (not v_has_dest
          or exists (select 1 from public.flow_transport_ports f
                      where f.flow_key = v_source and f.role = 'destination' and f.port_id = p.id));

  -- Navieras: las compartidas de la categoría marcada «Naviera» (o todas las
  -- compartidas si ninguna está marcada, como hoy); con lista, sólo las de la lista.
  select cc.id into v_category_id
    from public.contact_categories cc
   where cc.is_active and cc.purpose_key = 'naviera'
   limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name), '[]'::jsonb)
    into v_carriers
    from public.contact_companies c
   where c.visibility = 'shared'
     and (v_category_id is null
          or exists (select 1 from public.contact_company_categories ccc
                      where ccc.company_id = c.id and ccc.category_id = v_category_id))
     and (not v_has_carrier
          or exists (select 1 from public.flow_transport_carriers f
                      where f.flow_key = v_source and f.company_id = c.id));

  return jsonb_build_object(
    'originPorts', v_origin,
    'destinationPorts', v_dest,
    'carriers', v_carriers,
    'hasMarkedCategory', v_category_id is not null);
end;
$$;

ALTER FUNCTION "public"."flow_transport_options"("p_flow" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."flow_transport_options"("p_flow" "text") IS
  'Lo que ofrecen HOY los selectores de transporte de un flujo: {originPorts, destinationPorts, carriers, hasMarkedCategory}, sólo id y nombre. Sin lista (o sin fila) se ofrece todo lo disponible —puertos is_available y navieras compartidas de la categoría marcada—; con lista, sólo ella; con transport_offer_from, la del otro flujo. Gate: la clave de editar el transporte de ESE flujo (logistics.transport.write, parts.project.write, china.unit.write), 42501. Flujo inexistente 22023. DEFINER porque las empresas son de admin y dueño por RLS. docs/flujos-por-origen.md §5.2.';

REVOKE ALL ON FUNCTION "public"."flow_transport_options"("p_flow" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."flow_transport_options"("p_flow" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."flow_transport_options"("p_flow" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."flow_transport_options"("p_flow" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3b. flow_transport_carrier_candidates(): entre quiénes se elige
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text")
RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key         text;
  v_flow_label  text;
  v_category_id uuid;
  v_options     jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;

  v_key := case p_flow
             when 'usa'   then 'logistics.state_config.write'
             when 'parts' then 'flows.parts.write'
             else 'flows.china.write'
           end;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;

  -- Quien configura el flujo, o quien ve su pestaña por rol (dueño y admin).
  if not (public.has_permission(v_key)
          or public.get_my_role() in ('owner', 'admin')) then
    raise exception 'No tenés permiso para ver la configuración del flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  select cc.id into v_category_id
    from public.contact_categories cc
   where cc.is_active and cc.purpose_key = 'naviera'
   limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name), '[]'::jsonb)
    into v_options
    from public.contact_companies c
   where c.visibility = 'shared'
     and (v_category_id is null
          or exists (select 1 from public.contact_company_categories ccc
                      where ccc.company_id = c.id and ccc.category_id = v_category_id));

  return jsonb_build_object('options', v_options, 'hasMarkedCategory', v_category_id is not null);
end;
$$;

ALTER FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") IS
  'Las navieras ENTRE LAS QUE se elige al configurar la oferta de un flujo: {options, hasMarkedCategory}, sólo id y nombre de las empresas compartidas de la categoría marcada «Naviera» (todas las compartidas si ninguna está marcada), sin mirar la oferta vigente. Gate: la clave de configurar el flujo, o ser dueño o admin (42501). DEFINER porque las empresas son de admin y dueño por RLS y quien configura Repuestos puede ser un rol aditivo. docs/flujos-por-origen.md §5.3 (el documento no la lista: ver docs/DECISIONES.md, T1).';

REVOKE ALL ON FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."flow_transport_carrier_candidates"("p_flow" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. set_flow_transport_offer(): reemplazar la oferta entera
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."set_flow_transport_offer"(
  "p_flow" "text",
  "p_origin_port_ids" "uuid"[],
  "p_destination_port_ids" "uuid"[],
  "p_carrier_ids" "uuid"[],
  "p_share_from" "text" DEFAULT NULL,
  "p_expected_updated_at" timestamp with time zone DEFAULT NULL
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_key         text;
  v_flow_label  text;
  v_share_label text;
  v_row         public.flow_settings;
  v_found       boolean;
  v_origin      uuid[];
  v_dest        uuid[];
  v_carriers    uuid[];
  v_old_origin  uuid[];
  v_old_dest    uuid[];
  v_old_carr    uuid[];
  v_old_share   text;
  v_old         jsonb;
  v_new         jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;

  v_key := case p_flow
             when 'usa'   then 'logistics.state_config.write'
             when 'parts' then 'flows.parts.write'
             else 'flows.china.write'
           end;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;

  if not public.has_permission(v_key) then
    raise exception 'No tenés permiso para configurar el flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  if p_share_from is not null then
    if p_share_from not in ('usa', 'china', 'parts') then
      raise exception 'El flujo «%» no existe.', p_share_from using errcode = '22023';
    end if;
    if p_share_from = p_flow then
      raise exception 'El flujo de % no puede usar su propia oferta.', v_flow_label
        using errcode = '22023';
    end if;
    v_share_label := case p_share_from when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;
  end if;

  -- Listas normalizadas: sin nulos, sin repetidos, en un orden fijo (así dos
  -- ofertas iguales se comparan como iguales).
  v_origin := array(select x from (select distinct u as x from unnest(coalesce(p_origin_port_ids, '{}'::uuid[])) u where u is not null) q order by x);
  v_dest := array(select x from (select distinct u as x from unnest(coalesce(p_destination_port_ids, '{}'::uuid[])) u where u is not null) q order by x);
  v_carriers := array(select x from (select distinct u as x from unnest(coalesce(p_carrier_ids, '{}'::uuid[])) u where u is not null) q order by x);

  if exists (select 1 from unnest(v_origin || v_dest) x
              where not exists (select 1 from public.ports p where p.id = x)) then
    raise exception 'Uno de los puertos de la oferta ya no existe. Recargá la pantalla para ver cómo quedó.'
      using errcode = '22023';
  end if;
  -- Nunca se ofrece una empresa privada: una naviera de la oferta es una empresa compartida.
  if exists (select 1 from unnest(v_carriers) x
              where not exists (select 1 from public.contact_companies c
                                 where c.id = x and c.visibility = 'shared')) then
    raise exception 'Una de las navieras de la oferta ya no existe o dejó de ser compartida. Recargá la pantalla para ver cómo quedó.'
      using errcode = '22023';
  end if;

  -- Serializa a quien comparte con quien cambia de lado: el chequeo de «un solo
  -- nivel» de abajo (y el del trigger) lee flow_settings entera, así que dos
  -- escrituras a la vez podrían, cada una, no ver a la otra. La tabla tiene a lo
  -- sumo tres filas y esto es raro.
  lock table public.flow_settings in share row exclusive mode;

  select * into v_row from public.flow_settings where flow_key = p_flow for update;
  v_found := found;

  if p_expected_updated_at is not null
     and (not v_found or v_row.updated_at is distinct from p_expected_updated_at) then
    raise exception 'La oferta de transporte del flujo de % cambió en otra pestaña o por otra persona mientras la mirabas. Recargá la pantalla para ver cómo quedó.', v_flow_label
      using errcode = 'PT409';
  end if;

  if p_share_from is not null then
    if exists (select 1 from public.flow_settings s
                where s.flow_key = p_share_from and s.transport_offer_from is not null) then
      raise exception 'No se puede usar la oferta del flujo de %: él ya usa la de otro.', v_share_label
        using errcode = '23514',
              hint = 'La oferta compartida es de un solo nivel: un flujo usa la de otro, y ése tiene la suya.';
    end if;
    if exists (select 1 from public.flow_settings s
                where s.transport_offer_from = p_flow and s.flow_key <> p_flow) then
      raise exception 'El flujo de % no puede usar la oferta de otro: otro flujo ya usa la suya.', v_flow_label
        using errcode = '23514',
              hint = 'La oferta compartida es de un solo nivel: un flujo usa la de otro, y ése tiene la suya.';
    end if;
  end if;

  v_old_share := case when v_found then v_row.transport_offer_from else null end;
  v_old_origin := array(select f.port_id from public.flow_transport_ports f
                         where f.flow_key = p_flow and f.role = 'origin' order by f.port_id);
  v_old_dest := array(select f.port_id from public.flow_transport_ports f
                       where f.flow_key = p_flow and f.role = 'destination' order by f.port_id);
  v_old_carr := array(select f.company_id from public.flow_transport_carriers f
                       where f.flow_key = p_flow order by f.company_id);

  if v_old_share is not distinct from p_share_from
     and v_old_origin = v_origin and v_old_dest = v_dest and v_old_carr = v_carriers then
    return;  -- idempotente: nada cambia, nada se escribe ni se audita
  end if;

  -- El antes y el después, por NOMBRE: se lee años después y un nombre dice más
  -- que un uuid.
  v_old := jsonb_build_object(
    'flow', p_flow,
    'share_from', v_old_share,
    'origin_ports', (select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) from public.ports p where p.id = any (v_old_origin)),
    'destination_ports', (select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) from public.ports p where p.id = any (v_old_dest)),
    'carriers', (select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb) from public.contact_companies c where c.id = any (v_old_carr)));
  v_new := jsonb_build_object(
    'flow', p_flow,
    'share_from', p_share_from,
    'origin_ports', (select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) from public.ports p where p.id = any (v_origin)),
    'destination_ports', (select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) from public.ports p where p.id = any (v_dest)),
    'carriers', (select coalesce(jsonb_agg(c.name order by c.name), '[]'::jsonb) from public.contact_companies c where c.id = any (v_carriers)));

  -- La primera fila del flujo nace con los valores vigentes de sus reglas (los
  -- de hoy): lo mismo que hace set_flow_rule. Si ya existe, sólo cambia la oferta
  -- compartida y quién y cuándo.
  insert into public.flow_settings
    (flow_key, logistics, stale_alert, public_showcase, client_portal,
     transport_offer_from, updated_by, updated_at)
  values
    (p_flow,
     public._flow_rule_default(p_flow, 'logistics'),
     public._flow_rule_default(p_flow, 'stale_alert'),
     public._flow_rule_default(p_flow, 'public_showcase'),
     public._flow_rule_default(p_flow, 'client_portal'),
     p_share_from, auth.uid(), now())
  on conflict (flow_key) do update
     set transport_offer_from = excluded.transport_offer_from,
         updated_by           = excluded.updated_by,
         updated_at           = now();

  delete from public.flow_transport_ports where flow_key = p_flow;
  insert into public.flow_transport_ports (flow_key, port_id, role)
    select p_flow, x, 'origin' from unnest(v_origin) x
    union all
    select p_flow, x, 'destination' from unnest(v_dest) x;

  delete from public.flow_transport_carriers where flow_key = p_flow;
  insert into public.flow_transport_carriers (flow_key, company_id)
    select p_flow, x from unnest(v_carriers) x;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('flow_transport_offer_updated', auth.uid(), 'flow_settings', null, v_old, v_new);
end;
$$;

ALTER FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) IS
  'Reemplaza la oferta de transporte ENTERA de un flujo (puertos de origen, de destino, navieras y con quién se comparte) en una transacción. Gate: la clave de configurar ESE flujo (la misma que set_flow_rule), 42501. Flujo inexistente o que se comparte consigo mismo 22023; puerto o naviera que no existe (o naviera privada) 22023; compartir con un flujo que ya comparte, o mientras otro comparte con éste, 23514; p_expected_updated_at distinto del actual PT409 (null = sin control). Una lista vacía NO restringe. Idempotente: sin cambio no escribe ni audita; con cambio audita flow_transport_offer_updated con el antes y el después, por nombre. Crea la fila del flujo en flow_settings la primera vez. docs/flujos-por-origen.md §5.2.';

REVOKE ALL ON FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_flow_transport_offer"("p_flow" "text", "p_origin_port_ids" "uuid"[], "p_destination_port_ids" "uuid"[], "p_carrier_ids" "uuid"[], "p_share_from" "text", "p_expected_updated_at" timestamp with time zone) TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. Catálogo: dónde se hacen cumplir las claves
-- -----------------------------------------------------------------------------
-- Metadatos de la fila de `permissions` (mismo tipo de UPDATE que F1,
-- 20261003140000). Idempotente: no agrega dos veces.

UPDATE public.permissions
   SET enforced_at = enforced_at || ', fn:set_flow_transport_offer'
 WHERE key IN ('logistics.state_config.write', 'flows.parts.write')
   AND position('fn:set_flow_transport_offer' in enforced_at) = 0;

UPDATE public.permissions
   SET enforced_at = enforced_at || ', fn:flow_transport_options'
 WHERE key IN ('logistics.transport.write', 'parts.project.write')
   AND position('fn:flow_transport_options' in enforced_at) = 0;

COMMIT;
