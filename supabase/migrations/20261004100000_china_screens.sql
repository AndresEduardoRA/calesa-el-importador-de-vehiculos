-- =============================================================================
-- 20261004100000 — C3: las pantallas de China (lo que necesitan de la base)
-- -----------------------------------------------------------------------------
-- C3 de docs/flujos-por-origen.md (§2.2, §2.4, §2.7, §12). Las pantallas son TypeScript; la
-- base pone dos cosas, y las dos son ADITIVAS:
--
--   1. china_flow_counts(): cuántas unidades hay en cada fase y cuántas la tienen en su
--      historial, para la pestaña China de /configuracion/flujos («Cada cambio de acá afecta a
--      las N unidades…» y el diálogo de borrar una fase). Gemela de part_flow_counts (B4a).
--
--   2. create_china_units_from_quote suma un cuarto argumento, p_client_name, para la venta
--      SIN LEAD. §2.4 saca client_name del lead de la cotización y no dice qué pasa si
--      quotes.lead_id es NULL (opcional); C2 lo rechazaba y le pedía a C3 que ofreciera vincular
--      uno. El dueño decidió otra cosa: el cliente es un dato PROPIO de la unidad (decisión #4
--      de §14, «con vínculo opcional al lead»), así que una venta sin lead pide el NOMBRE del
--      cliente en vez de exigir un lead.
--
-- DECISIÓN — CON LEAD SE COMPORTA EXACTAMENTE IGUAL QUE HOY. Si la cotización tiene lead,
-- p_client_name se IGNORA: el nombre sale del lead (§2.4), el celular de get_lead_phone y el
-- vínculo es el lead de la cotización. Ni una línea de esa rama cambia. Sin lead, y sin nombre
-- (nulo o en blanco), el rechazo es el MISMO de C2 (23514, mismo texto): una llamada de tres
-- argumentos —la de C2 y la de todos sus tests— responde igual que antes. Con nombre, la
-- unidad nace con lead_id NULL, client_name = el nombre (sin espacios sobrantes) y
-- client_phone NULL (no hay de dónde sacarlo ni a quién preguntarle si lo puede ver).
-- «En blanco» incluye tabulaciones y saltos de línea (btrim a secas sólo recorta espacios, y un
-- nombre de puro tab pasaría la CHECK de la tabla, que también usa btrim a secas).
-- Un nombre de más de 200 caracteres se rechaza (23514): no hay un tope en la tabla, y un
-- nombre así es un pegado equivocado.
--
-- DECISIÓN — UN CUARTO ARGUMENTO ES OTRA FIRMA, ASÍ QUE SE BORRA LA VIEJA. CREATE OR REPLACE
-- con un parámetro más crea una SEGUNDA función con el mismo nombre, y PostgREST resuelve las
-- llamadas por nombre y argumentos: dos candidatas con los mismos parámetros nombrados dan
-- «Could not choose the best candidate function». Se hace DROP de la de tres argumentos y la
-- nueva los acepta igual (p_client_name tiene DEFAULT NULL): `rpc('create_china_units_from_quote',
-- {p_quote_id, p_count, p_state_id})` y `select create_china_units_from_quote(q, 1, s)` siguen
-- andando sin tocarse. El cuerpo es el de 20261003230000 con sólo la rama del lead partida en
-- dos; china-units-bodies.test.ts lo fija.
--
-- DECISIÓN — china_flow_counts DEVUELVE SÓLO AGREGADOS Y SE ABRE A DOS CLAVES. La pestaña la
-- abre quien tiene flows.china.write, que puede NO tener china.unit.read (un rol aditivo con
-- sólo la clave de flujos es un caso probado): contar por la RLS de china_units le mostraría
-- «0 unidades» a alguien que mueve fases con unidades. Por eso es una RPC DEFINER con gate
-- «flows.china.write O china.unit.read», sin ids de unidad, sin cliente, sin cotización.
-- NO LEE LA PAPELERA: no nombra vehicles, quotes ni catalog_vehicles.
--
--   3. china_contact_names(p_ids): el nombre de la naviera de una unidad para quien sólo LEE
--      unidades. La ficha y la hoja muestran la naviera del transporte, y la RLS de
--      contact_companies es de dueño y admin por rol: un rol aditivo con sólo china.unit.read
--      vería un uuid. Gemela de parts_contact_names (T2): SECURITY DEFINER, gate china.unit.read,
--      devuelve id y name y nada más, y sólo de empresas que alguna unidad referencia Y que vienen
--      en p_ids (no es una forma de volcar el directorio). Sigue nombrando a una empresa que pasó
--      a privada después de usarse. No lee ninguna raíz de la papelera.
--
-- REVERSIÓN: DROP FUNCTION china_flow_counts(); DROP FUNCTION china_contact_names(uuid[]); y volver create_china_units_from_quote a su
-- cuerpo de 20261003230000 (DROP de la de cuatro argumentos y CREATE de la de tres).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. china_flow_counts
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."china_flow_counts"()
RETURNS TABLE("state_id" "uuid", "unit_count" bigint, "history_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (public.has_permission('flows.china.write')
          or public.has_permission('china.unit.read')) then
    raise exception 'No tenés permiso para ver el flujo China.'
      using errcode = '42501';
  end if;

  return query
    select s.id,
           (select count(*) from public.china_units u
             where u.current_state_id = s.id),
           (select count(distinct h.unit_id) from public.china_unit_state_history h
             where h.from_state_id = s.id or h.to_state_id = s.id)
      from public.china_unit_states s;
end;
$$;

ALTER FUNCTION "public"."china_flow_counts"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_flow_counts"() IS 'Por cada fase del flujo China: cuántas unidades hay paradas en ella (unit_count) y cuántas la tienen en su historial por cualquiera de los dos lados (history_count; la entrada de alta cuenta). Los mismos números con los que delete_china_unit_state rechaza. Sólo agregados: ningún id de unidad, ni cliente, ni cotización. Gate: flows.china.write O china.unit.read (la pestaña de flujos la abre quien puede no leer unidades, y la RLS le daría ceros falsos). C3 de docs/flujos-por-origen.md, gemela de part_flow_counts.';

REVOKE ALL ON FUNCTION "public"."china_flow_counts"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_flow_counts"() FROM "anon";
GRANT ALL ON FUNCTION "public"."china_flow_counts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_flow_counts"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. create_china_units_from_quote con el nombre del cliente de una venta sin lead
-- -----------------------------------------------------------------------------
DROP FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid");

CREATE OR REPLACE FUNCTION "public"."create_china_units_from_quote"(
  "p_quote_id" "uuid",
  "p_count" integer,
  "p_state_id" "uuid" DEFAULT NULL::"uuid",
  "p_client_name" "text" DEFAULT NULL::"text"
) RETURNS "uuid"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_quote     record;
  v_blocker   text;
  v_catalog   record;
  v_lead      record;
  v_state     public.china_unit_states;
  v_initials  integer;
  v_label     text;
  v_name      text;
  v_phone     text;
  v_n         integer;
  v_have      integer;
  v_left      integer;
  v_id        uuid;
  v_ids       uuid[] := ARRAY[]::uuid[];
  v_i         integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para crear unidades China.'
      using errcode = '42501';
  end if;

  if p_count is null or p_count < 1 then
    raise exception 'La cantidad de unidades a crear tiene que ser al menos 1.'
      using errcode = '23514';
  end if;

  -- La venta, con candado: el mismo que toman set_china_quote_units y la cota del INSERT.
  select q.import_source, q.kind, q.status, q.catalog_vehicle_id, q.office_vehicle_id,
         q.lead_id, q.deleted_at
    into v_quote
    from public.quotes q
   where q.id = p_quote_id
     for update;
  if not found then
    raise exception 'La cotización % no existe.', p_quote_id
      using errcode = '23503';
  end if;

  if v_quote.deleted_at is not null then
    raise exception 'La cotización está en la papelera: restaurala antes de crear unidades.'
      using errcode = '23514';
  end if;

  v_blocker := public._china_quote_units_blocker(
    v_quote.import_source, v_quote.kind, v_quote.status, v_quote.office_vehicle_id);
  if v_blocker is not null then
    raise exception 'No se pueden crear unidades China: la cotización %.', v_blocker
      using errcode = '23514';
  end if;

  select cv.brand, cv.model, cv.year, cv.description, cv.deleted_at
    into v_catalog
    from public.catalog_vehicles cv
   where cv.id = v_quote.catalog_vehicle_id;
  if not found then
    raise exception 'La cotización no tiene un modelo del catálogo China: no hay qué crear.'
      using errcode = '23514';
  end if;
  if v_catalog.deleted_at is not null then
    raise exception 'El modelo de esta venta está en la papelera: restauralo antes de crear unidades.'
      using errcode = '23514';
  end if;

  -- El cliente: dato propio (§2.4, decisión #4). CON LEAD, el de siempre —nombre del lead,
  -- celular de get_lead_phone— y p_client_name se ignora. SIN LEAD, el nombre que tecleó
  -- quien crea las unidades (C3); sin nombre, el mismo rechazo de C2.
  if v_quote.lead_id is null then
    v_name := nullif(btrim(coalesce(p_client_name, ''), E' \t\r\n'), '');
    if v_name is null then
      raise exception 'La cotización no tiene un cliente (lead) vinculado: vinculalo antes de crear unidades, porque cada unidad lleva el nombre de su cliente.'
        using errcode = '23514';
    end if;
    if char_length(v_name) > 200 then
      raise exception 'El nombre del cliente es demasiado largo (máximo 200 caracteres).'
        using errcode = '23514';
    end if;
    -- No hay lead de dónde sacar el celular ni a quién preguntarle si lo puede ver.
    v_phone := null;
  else
    select l.full_name, l.primary_phone into v_lead
      from public.leads l
     where l.id = v_quote.lead_id;
    if not found then
      raise exception 'El cliente (lead) de la cotización ya no existe: vinculá otro antes de crear unidades.'
        using errcode = '23514';
    end if;
    v_name := v_lead.full_name;

    -- El celular sólo viaja si quien crea lo puede ver: get_lead_phone lo devuelve entero a quien
    -- tiene acceso activo al lead y enmascarado a los demás (también dueño y admin). Una RPC
    -- DEFINER que lo copiara sin mirar eso se lo mostraría a todo el que ve unidades.
    v_phone := public.get_lead_phone(v_quote.lead_id);
    if v_phone is distinct from v_lead.primary_phone then
      v_phone := null;
    end if;
  end if;

  -- Cuántas cubre la venta, cuántas tiene y cuántas se pueden crear.
  v_n := coalesce(
    (select cq.units_count from public.china_quote_units cq where cq.quote_id = p_quote_id),
    1);
  select count(*) into v_have from public.china_units u where u.quote_id = p_quote_id;
  v_left := v_n - v_have;

  if v_left <= 0 then
    raise exception 'Esta venta ya tiene %',
      case when v_n = 1 then 'su unidad' else 'sus ' || v_n || ' unidades' end
      using errcode = '23514';
  end if;
  if p_count > v_left then
    raise exception 'Esta venta cubre % % y ya tiene %: se puede crear % más',
      v_n, case when v_n = 1 then 'unidad' else 'unidades' end, v_have, v_left
      using errcode = '23514';
  end if;

  -- La fase: inicial y activa; si hay más de una inicial, p_state_id es obligatorio.
  if p_state_id is null then
    select count(*) into v_initials
      from public.china_unit_states s
     where s.is_initial and s.is_active;
    if v_initials = 0 then
      raise exception 'El flujo China no tiene una fase inicial activa: configurala en Configuración → Flujos antes de crear unidades.'
        using errcode = '23514';
    elsif v_initials > 1 then
      raise exception 'Hay más de una fase inicial activa: elegí en cuál entran las unidades.'
        using errcode = '23502';
    end if;
    select * into v_state
      from public.china_unit_states s
     where s.is_initial and s.is_active;
  else
    select * into v_state from public.china_unit_states s where s.id = p_state_id;
    if not found then
      raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
    end if;
    if not (v_state.is_initial and v_state.is_active) then
      raise exception 'La fase «%» no es una fase inicial activa: las unidades nuevas sólo entran por una.', v_state.name
        using errcode = '23514';
    end if;
  end if;

  v_label := nullif(btrim(concat_ws(' ', nullif(btrim(v_catalog.brand), ''), nullif(btrim(v_catalog.model), ''))), '');
  if v_label is null then
    v_label := btrim(v_catalog.description);
  end if;
  if v_catalog.year is not null then
    v_label := v_label || ' ' || v_catalog.year;
  end if;

  for v_i in 1 .. p_count loop
    insert into public.china_units
      (quote_id, catalog_vehicle_id, model_label, lead_id, client_name, client_phone,
       current_state_id, created_by, updated_by)
    values
      (p_quote_id, v_quote.catalog_vehicle_id, v_label, v_quote.lead_id, v_name,
       v_phone, v_state.id, auth.uid(), auth.uid())
    returning id into v_id;

    insert into public.china_unit_state_history
      (unit_id, from_state_id, to_state_id, changed_by, note)
    values
      (v_id, null, v_state.id, auth.uid(), null);

    insert into public.audit_logs
      (action, actor_id, target_table, target_id, new_data)
    values
      ('china_unit_created', auth.uid(), 'china_units', v_id,
       jsonb_build_object(
         'name', v_label,
         'quote_id', p_quote_id,
         'state_id', v_state.id,
         'state_name', v_state.name,
         'ordinal', v_have + v_i,
         'units_count', v_n));

    v_ids := v_ids || v_id;
  end loop;

  return v_ids;
end;
$$;

ALTER FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") IS 'Crea p_count unidades China de una venta, en UNA transacción (todo o nada), y devuelve sus ids en orden de alta. Gate: china.unit.write (42501). La cotización (FOR UPDATE) tiene que existir (23503), estar fuera de la papelera, ser import_source = china, kind = final, status = active, no tener office_vehicle_id y tener modelo del catálogo (fuera de la papelera) y cliente (23514, con el motivo). El CLIENTE: con lead, el de la cotización —nombre del lead, celular sólo si quien crea lo puede ver (get_lead_phone) y vínculo al lead— y p_client_name se IGNORA; SIN lead, p_client_name (sin espacios sobrantes, hasta 200 caracteres; la unidad nace sin lead_id ni celular), y sin nombre el rechazo de siempre. p_count entre 1 y lo que falta (N de china_quote_units, o 1 sin fila, menos las que ya tiene): si no, 23514 con los números («Esta venta cubre 3 unidades y ya tiene 2: se puede crear 1 más»; «Esta venta ya tiene sus 3 unidades»), así que un doble clic no duplica nada. La fase es inicial y activa; con más de una inicial p_state_id es obligatorio (23502). Cada unidad copia la foto del modelo (marca, modelo, año). Escribe la unidad, su entrada del historial y la auditoría china_unit_created, una fila por unidad. docs/flujos-por-origen.md §2.2, §2.4.';

REVOKE ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_china_units_from_quote"("p_quote_id" "uuid", "p_count" integer, "p_state_id" "uuid", "p_client_name" "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. china_contact_names
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."china_contact_names"("p_ids" "uuid"[])
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.read') then
    raise exception 'No tenés permiso para ver las unidades China.'
      using errcode = '42501';
  end if;

  -- Sólo empresas que alguna unidad referencia como naviera Y que vienen en p_ids.
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any (coalesce(p_ids, '{}'::uuid[]))
       and exists (
         select 1
           from public.china_unit_transport t
          where t.carrier_company_id = c.id
       )
     order by c.name;
end;
$$;

ALTER FUNCTION "public"."china_contact_names"("p_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que alguna unidad China referencia como naviera, con china.unit.read. Acotada a los ids que se le pasan (no vuelca el directorio) y sigue nombrando a una empresa que pasó a privada después de usarse. SECURITY DEFINER: la RLS de contactos es de dueño y admin por rol, y un rol aditivo con sólo china.unit.read vería un uuid en vez de la naviera. Gemela de parts_contact_names. C3 de docs/flujos-por-origen.md.';

REVOKE ALL ON FUNCTION "public"."china_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."china_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_contact_names"("uuid"[]) TO "service_role";

COMMIT;
