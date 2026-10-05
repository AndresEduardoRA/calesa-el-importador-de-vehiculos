-- =============================================================================
-- 20261005120000 — H9 de la auditoría de coherencia: en qué fases se puede asignar un contenedor
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H9 (sondas b3, eb1, eb3, rb1) y la decisión del dueño del
-- 2026-10-04 (docs/DECISIONES.md, «Las tres respuestas del dueño…», #3): un interruptor POR FASE
-- dice si en esa fase se puede asignar un contenedor (y, en USA, la referencia de embarque), en
-- los tres flujos. Fuera de esas fases el contenedor no se pone, no se cambia ni se vacía; lo que
-- la entidad ya tenía se conserva.
--
-- LA MARCA. `allows_container_assignment boolean NOT NULL DEFAULT true` en vehicle_states,
-- china_unit_states y part_states. Una marca más de la fase, como `counts_as_parts_arrival` o
-- `is_public_listing`, que se enciende y se apaga en el inspector de /configuracion/flujos.
--
--   VALOR INICIAL: TRUE EN TODAS (las fases que hay y las que se creen). Es el único valor con
--   el que ninguna asignación que hoy pasa empieza a fallar sin que alguien toque la configuración:
--   producción tiene vehículos con contenedor en cualquier fase (sonda b3: «En subasta» y
--   «Entregado» pasan), y cualquier otro valor inicial los dejaría de golpe fuera de regla. El
--   dueño RESTRINGE apagando la marca de las fases donde no quiere que se asigne.
--
-- QUÉ HACE CUMPLIR LA BASE (todo con 23514 y un mensaje que nombra la fase):
--   USA        vehicle_transport.container_number y .booking_reference: poner (NULL → valor),
--              cambiar y vaciar, por INSERT, UPDATE y DELETE de la fila, mientras el vehículo
--              está en una fase con la marca apagada. Trigger BEFORE.
--   China      china_unit_transport.container_number, igual. Más set_china_container_transport
--              (C4): el contenedor entero toca a TODAS sus unidades en curso, así que si UNA está
--              en una fase con la marca apagada se rechaza el cambio entero nombrándola, antes de
--              escribir ninguna.
--   Repuestos  el CONTENEDOR EFECTIVO del repuesto (el propio, o el de su vehículo si viaja con
--              él: part_item_transport). Se compara el de antes con el de después: poner,
--              cambiar o vaciar. Pasar «Viaja con el vehículo» (T2) o separarlo lo cambia, y lo
--              gobierna la fase DEL REPUESTO. Trigger BEFORE sobre part_items.
--
-- QUÉ NO HACE CUMPLIR (a propósito):
--   · El transporte HEREDADO que cambia el vehículo o la unidad. Es una escritura sobre
--     vehicle_transport / china_unit_transport, que sólo mira a la entidad dueña de la fila: la
--     fase del repuesto que viaja con él no la frena (mismo criterio que H2, decisión #10).
--   · Un cambio que no toca el contenedor (naviera, puertos, fechas, notas): sigue como siempre.
--   · La referencia (booking / BL) de China: el dueño habló de «la referencia de embarque» en
--     USA. En China existe la misma columna y NO se gobierna; sumarla es una línea del trigger.
--   · Las acciones referenciales (CASCADE de la entidad, SET NULL de un puerto), la papelera y la
--     purga: corren dentro de otro trigger (pg_trigger_depth() > 1). Un vehículo en la papelera
--     no tiene fase que gobernar, y un repuesto en stock (surplus_at) está fuera del flujo.
--   · Un vehículo sin fase (current_state_id NULL): no hay marca que leer.
--   · shipments y shipment_vehicles (H4 se cierra en el paso de Embarques) y las tres RPC de
--     cambio de fase: no se tocan.
--
-- LA RPC. `set_phase_container_window(flow, fase, permitir, updated_at esperado)` escribe la marca
-- con PT409, su gate por flujo y una fila `state_updated` en la bitácora. Es una RPC PROPIA y no
-- una clave más de update_vehicle_state / update_china_unit_state / update_part_state: las tres
-- fijan su cuerpo con tests de «sólo inserciones» (vehicle-state-arrival, china-stale-bodies) que
-- esta marca no tiene por qué reabrir.
--
-- ⚠ ESTA MIGRACIÓN AGREGA UNA COLUMNA A vehicle_states Y TRIGGERS A vehicle_transport Y part_items,
-- TABLAS EN PRODUCCIÓN. La columna lleva DEFAULT constante (en Postgres 11+ no reescribe la tabla)
-- y los triggers no rechazan nada con la marca encendida, que es como nace. Reemplaza el cuerpo de
-- UNA función que ya existía —set_china_container_transport, de C4, todavía sin desplegar— con una
-- inserción (la comprobación de la marca, después del PT409 y antes de escribir).
--
-- ⚠ ORDEN DE TRIGGERS EN part_items. Postgres dispara los BEFORE del mismo evento por orden alfabético
-- del nombre. `trg_part_items_window_container` tiene que ir DESPUÉS de `trg_part_items_transport_follows`
-- (T2), que completa NEW al pasar o quitar «Viaja con el vehículo»: este trigger compara con lo que
-- de verdad se va a escribir. Un test del repo fija el orden.
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. La marca, en las tres tablas de fases
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.vehicle_states
  ADD COLUMN allows_container_assignment boolean DEFAULT true NOT NULL;
ALTER TABLE public.china_unit_states
  ADD COLUMN allows_container_assignment boolean DEFAULT true NOT NULL;
ALTER TABLE public.part_states
  ADD COLUMN allows_container_assignment boolean DEFAULT true NOT NULL;

COMMENT ON COLUMN public.vehicle_states.allows_container_assignment IS
  'H9: true = en esta fase se puede asignar contenedor y referencia de embarque (vehicle_transport.container_number y .booking_reference). false = ahí no se ponen, no se cambian ni se vacían; lo que el vehículo ya tenía se conserva. Nace true: ninguna asignación que hoy pasa empieza a fallar. Se marca desde el inspector de /configuracion/flujos con set_phase_container_window(). Lo hace cumplir el trigger trg_vehicle_transport_container_window.';
COMMENT ON COLUMN public.china_unit_states.allows_container_assignment IS
  'H9: true = en esta fase se puede asignar contenedor (china_unit_transport.container_number). false = ahí no se pone, no se cambia ni se vacía, y set_china_container_transport rechaza editar un contenedor que tiene una unidad en esta fase. Nace true. Se marca con set_phase_container_window().';
COMMENT ON COLUMN public.part_states.allows_container_assignment IS
  'H9: true = en esta fase se puede asignar contenedor a un repuesto (el propio, o el del vehículo al pasar o quitar «Viaja con el vehículo»). false = ahí el contenedor efectivo (part_item_transport.container_number) no se pone, no se cambia ni se vacía. Nace true. Se marca con set_phase_container_window().';

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Piezas comunes: qué le pasa al contenedor, y el mensaje
-- ─────────────────────────────────────────────────────────────────────────────

-- 'poner' (sin contenedor → con), 'cambiar', 'vaciar', o NULL si no cambia. Compara recortado y
-- sin distinguir NULL de vacío: reenviar el formulario con lo mismo no es un cambio.
CREATE OR REPLACE FUNCTION public._container_window_verb(p_old text, p_new text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  select case
    when nullif(btrim(p_old), '') is not distinct from nullif(btrim(p_new), '') then null
    when nullif(btrim(p_old), '') is null then 'poner'
    when nullif(btrim(p_new), '') is null then 'vaciar'
    else 'cambiar'
  end
$$;

-- El mensaje único de los tres flujos. p_subject es quién («el vehículo «X» (lote N)»), p_state el
-- nombre de la fase, p_actions lo que se intentó («poner el contenedor»…) y p_pron el pronombre de
-- quien se mueve de fase ('lo' / 'la').
CREATE OR REPLACE FUNCTION public._container_window_message(
  p_subject text, p_state text, p_actions text[], p_pron text
)
RETURNS text
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
  select format(
    '%s está en «%s», una fase donde no se asigna contenedor: no se puede %s. Lo que ya tiene se conserva. No se guardó el cambio. Pasa%s a una fase donde se pueda, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).',
    p_subject, p_state, array_to_string(p_actions, ' ni '), p_pron)
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. USA: vehicle_transport
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.vehicle_container_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_vehicle uuid;
  v_old_c   text;
  v_new_c   text;
  v_old_b   text;
  v_new_b   text;
  v_actions text[] := '{}';
  v_verb    text;
  v_name    text;
  v_lot     text;
  v_state   text;
  v_allows  boolean;
begin
  -- Una acción referencial (el CASCADE del vehículo, el SET NULL de un puerto) corre dentro de otro
  -- trigger: no es «asignar un contenedor».
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_vehicle := new.vehicle_id;
    -- Un upsert (INSERT … ON CONFLICT DO UPDATE, lo que hace «Guardar» en la tarjeta de transporte)
    -- dispara ESTE BEFORE con la fila propuesta aunque la fila ya exista: lo que importa entonces es
    -- el BEFORE UPDATE de la fila vigente, que compara con lo que tenía. Acá sólo cuenta el alta.
    if exists (select 1 from public.vehicle_transport t where t.vehicle_id = new.vehicle_id) then
      return new;
    end if;
    v_new_c := new.container_number;
    v_new_b := new.booking_reference;
  elsif tg_op = 'UPDATE' then
    v_vehicle := new.vehicle_id;
    v_old_c := old.container_number;
    v_old_b := old.booking_reference;
    v_new_c := new.container_number;
    v_new_b := new.booking_reference;
  else
    v_vehicle := old.vehicle_id;
    v_old_c := old.container_number;
    v_old_b := old.booking_reference;
  end if;

  v_verb := public._container_window_verb(v_old_c, v_new_c);
  if v_verb is not null then
    v_actions := v_actions || (v_verb || ' el contenedor');
  end if;
  v_verb := public._container_window_verb(v_old_b, v_new_b);
  if v_verb is not null then
    v_actions := v_actions || (v_verb || ' la referencia (booking / BL)');
  end if;

  if cardinality(v_actions) > 0 then
    -- Un vehículo en la papelera o sin fase no tiene marca que leer.
    select v.name, v.lot, s.name, s.allows_container_assignment
      into v_name, v_lot, v_state, v_allows
      from public.vehicles v
      join public.vehicle_states s on s.id = v.current_state_id
     where v.id = v_vehicle and v.deleted_at is null;
    if found and not v_allows then
      raise exception '%', public._container_window_message(
        format('El vehículo «%s» (lote %s)', v_name, v_lot), v_state, v_actions, 'lo')
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

CREATE TRIGGER trg_vehicle_transport_container_window
  BEFORE INSERT OR UPDATE OR DELETE ON public.vehicle_transport
  FOR EACH ROW EXECUTE FUNCTION public.vehicle_container_window();

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. China: china_unit_transport
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.china_unit_container_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_unit   uuid;
  v_old_c  text;
  v_new_c  text;
  v_verb   text;
  v_model  text;
  v_vin    text;
  v_state  text;
  v_allows boolean;
begin
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_unit := new.unit_id;
    -- Igual que en USA: el upsert dispara el BEFORE INSERT aunque la fila exista.
    if exists (select 1 from public.china_unit_transport t where t.unit_id = new.unit_id) then
      return new;
    end if;
    v_new_c := new.container_number;
  elsif tg_op = 'UPDATE' then
    v_unit := new.unit_id;
    v_old_c := old.container_number;
    v_new_c := new.container_number;
  else
    v_unit := old.unit_id;
    v_old_c := old.container_number;
  end if;

  v_verb := public._container_window_verb(v_old_c, v_new_c);
  if v_verb is not null then
    select u.model_label, u.vin, s.name, s.allows_container_assignment
      into v_model, v_vin, v_state, v_allows
      from public.china_units u
      join public.china_unit_states s on s.id = u.current_state_id
     where u.id = v_unit;
    if found and not v_allows then
      raise exception '%', public._container_window_message(
        format('La unidad «%s»%s', v_model,
               case when v_vin is null then '' else ' (VIN ' || v_vin || ')' end),
        v_state, array[v_verb || ' el contenedor'], 'la')
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

CREATE TRIGGER trg_china_unit_transport_container_window
  BEFORE INSERT OR UPDATE OR DELETE ON public.china_unit_transport
  FOR EACH ROW EXECUTE FUNCTION public.china_unit_container_window();

-- set_china_container_transport (C4): una inserción —la comprobación de la marca, después del PT409 y
-- antes de escribir—. El resto del cuerpo es el vigente, línea por línea.
CREATE OR REPLACE FUNCTION public.set_china_container_transport(p_container text, p_patch jsonb, p_expected_updated_at timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_allowed       constant text[] := array[
    'carrier_company_id', 'origin_port_id', 'destination_port_id',
    'booking_reference', 'departed_at', 'eta'];
  v_key           text;
  v_norm          text := lower(btrim(coalesce(p_container, '')));
  v_has_carrier   boolean;
  v_has_origin    boolean;
  v_has_dest      boolean;
  v_has_booking   boolean;
  v_has_departed  boolean;
  v_has_eta       boolean;
  v_carrier       uuid;
  v_origin        uuid;
  v_dest          uuid;
  v_booking       text;
  v_departed      date;
  v_eta           date;
  v_n             integer;
  v_max           timestamptz;
  v_written       integer := 0;
  r               record;
  n_carrier       uuid;
  n_origin        uuid;
  n_dest          uuid;
  n_booking       text;
  n_departed      date;
  n_eta           date;
  v_old           jsonb;
  v_new           jsonb;
  v_off_n         integer;
  v_off_list      text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para editar el transporte de las unidades China.'
      using errcode = '42501';
  end if;
  if not public.has_permission('china.unit.read') then
    raise exception 'No tenés permiso para ver las unidades China: sin verlas no se editan.'
      using errcode = '42501';
  end if;

  if v_norm = '' then
    raise exception 'Falta el número de contenedor.'
      using errcode = '22023';
  end if;
  if p_expected_updated_at is null then
    raise exception 'Falta la fecha de la última edición que viste del contenedor: sin ella no se puede saber si alguien lo cambió.'
      using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'No hay nada que cambiar: el cambio viene vacío.'
      using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'El transporte de un contenedor no cambia «%»; se acepta: naviera, puertos, referencia y fechas (%).',
        v_key, array_to_string(v_allowed, ', ')
        using errcode = '22023';
    end if;
  end loop;

  v_has_carrier  := p_patch ? 'carrier_company_id';
  v_has_origin   := p_patch ? 'origin_port_id';
  v_has_dest     := p_patch ? 'destination_port_id';
  v_has_booking  := p_patch ? 'booking_reference';
  v_has_departed := p_patch ? 'departed_at';
  v_has_eta      := p_patch ? 'eta';

  begin
    if v_has_carrier then
      v_carrier := nullif(btrim(p_patch ->> 'carrier_company_id'), '')::uuid;
    end if;
    if v_has_origin then
      v_origin := nullif(btrim(p_patch ->> 'origin_port_id'), '')::uuid;
    end if;
    if v_has_dest then
      v_dest := nullif(btrim(p_patch ->> 'destination_port_id'), '')::uuid;
    end if;
    if v_has_booking then
      v_booking := nullif(btrim(p_patch ->> 'booking_reference'), '');
    end if;
    if v_has_departed then
      v_departed := nullif(btrim(p_patch ->> 'departed_at'), '')::date;
    end if;
    if v_has_eta then
      v_eta := nullif(btrim(p_patch ->> 'eta'), '')::date;
    end if;
  exception
    when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception 'Un valor del cambio no es válido (un id, o una fecha con la forma AAAA-MM-DD).'
        using errcode = '22023';
  end;

  if v_carrier is not null
     and not exists (select 1 from public.contact_companies c where c.id = v_carrier) then
    raise exception 'La naviera elegida ya no existe.' using errcode = '23503';
  end if;
  if v_origin is not null
     and not exists (select 1 from public.ports p where p.id = v_origin) then
    raise exception 'El puerto de origen elegido ya no existe.' using errcode = '23503';
  end if;
  if v_dest is not null
     and not exists (select 1 from public.ports p where p.id = v_dest) then
    raise exception 'El puerto de destino elegido ya no existe.' using errcode = '23503';
  end if;

  -- Los candados de fila de TODO el grupo, en orden de unidad y de una vez: dos ediciones del
  -- mismo contenedor se serializan acá, y nada se compara antes de tenerlos.
  perform 1
     from public.china_unit_transport tr
     join public.china_units u on u.id = tr.unit_id
     join public.china_unit_states s on s.id = u.current_state_id
    where lower(btrim(tr.container_number)) = v_norm
      and not s.is_final
    order by tr.unit_id
      for update of tr;

  -- Sentencia aparte: en READ COMMITTED toma una foto nueva y ve lo que otra transacción dejó
  -- antes de soltar sus candados.
  select count(*), max(tr.updated_at)
    into v_n, v_max
    from public.china_unit_transport tr
    join public.china_units u on u.id = tr.unit_id
    join public.china_unit_states s on s.id = u.current_state_id
   where lower(btrim(tr.container_number)) = v_norm
     and not s.is_final;

  -- PT409 (HTTP 409), nunca 40001: PostgREST reintenta toda transacción que termina en 40001 y
  -- un valor esperado viejo no se resuelve reintentando. Nada se escribió todavía.
  if v_n = 0 then
    raise exception 'El contenedor "%" ya no tiene unidades en curso: cambió mientras lo editabas. Recargá la hoja.', btrim(p_container)
      using errcode = 'PT409';
  end if;
  if v_max is distinct from p_expected_updated_at then
    raise exception 'El contenedor "%" cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la hoja para ver cómo quedó.', btrim(p_container)
      using errcode = 'PT409';
  end if;

  -- H9 (docs/auditoria-coherencia.md): editar el contenedor entero toca a TODAS sus unidades en
  -- curso, así que ninguna puede estar en una fase donde no se asigna contenedor
  -- (china_unit_states.allows_container_assignment). Se rechaza el cambio entero nombrando las
  -- unidades y la fase; como todavía no se escribió nada, ninguna unidad queda tocada. Va DESPUÉS
  -- del PT409: quien miraba una hoja vieja primero tiene que recargarla.
  select count(*),
         string_agg(x.label, ', ' order by x.unit_id) filter (where x.rn <= 3)
    into v_off_n, v_off_list
    from (
      select tr.unit_id,
             format('«%s»%s en «%s»', u.model_label,
                    case when u.vin is null then '' else ' (VIN ' || u.vin || ')' end, s.name) as label,
             row_number() over (order by tr.unit_id) as rn
        from public.china_unit_transport tr
        join public.china_units u on u.id = tr.unit_id
        join public.china_unit_states s on s.id = u.current_state_id
       where lower(btrim(tr.container_number)) = v_norm
         and not s.is_final
         and not s.allows_container_assignment
    ) x;
  if v_off_n > 0 then
    raise exception 'No se pudo editar el contenedor "%": % en una fase donde no se asigna contenedor (%). Editarlo entero toca a todas sus unidades, y en esa fase el contenedor no se pone, no se cambia ni se vacía. No se cambió ninguna unidad. Pasá % a otra fase, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).',
      btrim(p_container),
      case when v_off_n = 1 then 'hay 1 unidad' else 'hay ' || v_off_n || ' unidades' end,
      v_off_list || case when v_off_n > 3 then ' y ' || (v_off_n - 3) || ' más' else '' end,
      case when v_off_n = 1 then 'esa unidad' else 'esas unidades' end
      using errcode = '23514';
  end if;

  for r in
    select tr.unit_id, tr.container_number, tr.carrier_company_id, tr.origin_port_id,
           tr.destination_port_id, tr.booking_reference, tr.departed_at, tr.eta,
           u.model_label, u.vin
      from public.china_unit_transport tr
      join public.china_units u on u.id = tr.unit_id
      join public.china_unit_states s on s.id = u.current_state_id
     where lower(btrim(tr.container_number)) = v_norm
       and not s.is_final
     order by tr.unit_id
  loop
    n_carrier  := case when v_has_carrier  then v_carrier  else r.carrier_company_id  end;
    n_origin   := case when v_has_origin   then v_origin   else r.origin_port_id      end;
    n_dest     := case when v_has_dest     then v_dest     else r.destination_port_id end;
    n_booking  := case when v_has_booking  then v_booking  else r.booking_reference   end;
    n_departed := case when v_has_departed then v_departed else r.departed_at         end;
    n_eta      := case when v_has_eta      then v_eta      else r.eta                 end;

    -- Sólo si el cambio TOCA una fecha: una unidad que ya tenía las fechas al revés no frena
    -- un cambio de naviera.
    if (v_has_departed or v_has_eta)
       and n_departed is not null and n_eta is not null and n_eta < n_departed then
      raise exception 'La llegada estimada no puede ser anterior a la salida: pasaría en «%»%. No se cambió ninguna unidad.',
        r.model_label, case when r.vin is null then '' else ' (VIN ' || r.vin || ')' end
        using errcode = '23514';
    end if;

    -- Una unidad que ya tiene lo pedido no se escribe ni se audita.
    if n_carrier  is not distinct from r.carrier_company_id
       and n_origin   is not distinct from r.origin_port_id
       and n_dest     is not distinct from r.destination_port_id
       and n_booking  is not distinct from r.booking_reference
       and n_departed is not distinct from r.departed_at
       and n_eta      is not distinct from r.eta then
      continue;
    end if;

    -- La auditoría lleva el contenedor y SÓLO lo que cambió, con nombres (la fila de la
    -- bitácora es una foto: un puerto que se borre después no la deja ilegible).
    v_old := jsonb_build_object('container_number', r.container_number);
    v_new := v_old;
    if n_carrier is distinct from r.carrier_company_id then
      v_old := v_old || jsonb_build_object('carrier',
        (select c.name from public.contact_companies c where c.id = r.carrier_company_id));
      v_new := v_new || jsonb_build_object('carrier',
        (select c.name from public.contact_companies c where c.id = n_carrier));
    end if;
    if n_origin is distinct from r.origin_port_id then
      v_old := v_old || jsonb_build_object('origin_port',
        (select p.name from public.ports p where p.id = r.origin_port_id));
      v_new := v_new || jsonb_build_object('origin_port',
        (select p.name from public.ports p where p.id = n_origin));
    end if;
    if n_dest is distinct from r.destination_port_id then
      v_old := v_old || jsonb_build_object('destination_port',
        (select p.name from public.ports p where p.id = r.destination_port_id));
      v_new := v_new || jsonb_build_object('destination_port',
        (select p.name from public.ports p where p.id = n_dest));
    end if;
    if n_booking is distinct from r.booking_reference then
      v_old := v_old || jsonb_build_object('booking_reference', r.booking_reference);
      v_new := v_new || jsonb_build_object('booking_reference', n_booking);
    end if;
    if n_departed is distinct from r.departed_at then
      v_old := v_old || jsonb_build_object('departed_at', r.departed_at);
      v_new := v_new || jsonb_build_object('departed_at', n_departed);
    end if;
    if n_eta is distinct from r.eta then
      v_old := v_old || jsonb_build_object('eta', r.eta);
      v_new := v_new || jsonb_build_object('eta', n_eta);
    end if;

    update public.china_unit_transport
       set carrier_company_id  = n_carrier,
           origin_port_id      = n_origin,
           destination_port_id = n_dest,
           booking_reference   = n_booking,
           departed_at         = n_departed,
           eta                 = n_eta,
           updated_by          = auth.uid()
     where unit_id = r.unit_id;

    insert into public.audit_logs
      (action, actor_id, target_table, target_id, old_data, new_data)
    values
      ('china_container_transport_updated', auth.uid(), 'china_unit_transport', r.unit_id,
       v_old, v_new);

    v_written := v_written + 1;
  end loop;

  return v_written;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Repuestos: part_items (el contenedor EFECTIVO, T2)
-- ─────────────────────────────────────────────────────────────────────────────

-- El contenedor del vehículo o de la unidad de un proyecto: lo que ve un repuesto que viaja con él.
-- Es el JOIN de la vista part_item_transport (el vehículo en la papelera no cuenta), para una fila
-- que todavía no se escribió. Un test lo compara con la vista.
CREATE OR REPLACE FUNCTION public._part_project_container(p_project_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  select coalesce(t.container_number, ct.container_number)
    from public.part_projects p
    left join public.vehicle_transport t
      on t.vehicle_id = p.vehicle_id
     and not exists (select 1 from public.vehicles v where v.id = p.vehicle_id and v.deleted_at is not null)
    left join public.china_unit_transport ct on ct.unit_id = p.china_unit_id
   where p.id = p_project_id
$$;

CREATE OR REPLACE FUNCTION public.part_item_container_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_before  text;
  v_after   text;
  v_verb    text;
  v_state   text;
  v_allows  boolean;
  v_project text;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  -- Un repuesto en stock está fuera del flujo: no tiene fase que lo gobierne (como en H2).
  if new.surplus_at is not null then
    return new;
  end if;

  -- ANTES: lo que el repuesto ve hoy (la vista lee la fila que todavía no se escribió).
  if tg_op = 'INSERT' then
    v_before := null;
  else
    select t.container_number into v_before
      from public.part_item_transport t
     where t.item_id = old.id;
  end if;

  -- DESPUÉS: con lo que se va a escribir (NEW ya trae lo que completó trg_part_items_transport_follows).
  if new.transport_follows = 'own' then
    v_after := new.container_number;
  elsif tg_op = 'UPDATE'
        and old.transport_follows = 'vehicle'
        and new.project_id is not distinct from old.project_id then
    -- Sigue al mismo vehículo: esta escritura no cambia lo que ve.
    v_after := v_before;
  else
    v_after := public._part_project_container(new.project_id);
  end if;

  v_verb := public._container_window_verb(v_before, v_after);
  if v_verb is null then
    return new;
  end if;

  select s.name, s.allows_container_assignment into v_state, v_allows
    from public.part_states s
   where s.id = new.current_state_id;
  if found and not v_allows then
    select p.vehicle_label into v_project from public.part_projects p where p.id = new.project_id;
    raise exception '%', public._container_window_message(
      format('El repuesto «%s»%s', new.description,
             case when v_project is null or btrim(v_project) = '' then '' else ' (' || v_project || ')' end),
      v_state, array[v_verb || ' el contenedor'], 'lo')
      using errcode = '23514';
  end if;
  return new;
end;
$$;

CREATE TRIGGER trg_part_items_window_container
  BEFORE INSERT OR UPDATE OF container_number, transport_follows, project_id ON public.part_items
  FOR EACH ROW EXECUTE FUNCTION public.part_item_container_window();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. La RPC que enciende y apaga la marca
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.set_phase_container_window(
  p_flow text,
  p_state_id uuid,
  p_allows boolean,
  p_expected_updated_at timestamp with time zone DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_key        text;
  v_flow_label text;
  v_table      text;
  v_found      boolean;
  v_name       text;
  v_updated_at timestamptz;
  v_current    boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_flow is null or p_flow not in ('usa', 'china', 'parts') then
    raise exception 'El flujo «%» no existe.', coalesce(p_flow, 'null')
      using errcode = '22023';
  end if;
  if p_allows is null then
    raise exception 'Falta indicar si en la fase se puede asignar contenedor.'
      using errcode = '22023';
  end if;

  -- El mismo gate que configurar las fases de cada flujo.
  v_key := case p_flow
             when 'usa'   then 'logistics.state_config.write'
             when 'parts' then 'flows.parts.write'
             else 'flows.china.write'
           end;
  v_flow_label := case p_flow when 'usa' then 'USA' when 'parts' then 'Repuestos' else 'China' end;
  v_table := case p_flow
               when 'usa'   then 'vehicle_states'
               when 'parts' then 'part_states'
               else 'china_unit_states'
             end;
  if not public.has_permission(v_key) then
    raise exception 'No tenés permiso para configurar el flujo de %.', v_flow_label
      using errcode = '42501';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie cambia la fila entre comparar updated_at y escribir.
  if p_flow = 'usa' then
    select s.name, s.updated_at, s.allows_container_assignment
      into v_name, v_updated_at, v_current
      from public.vehicle_states s where s.id = p_state_id for update;
  elsif p_flow = 'china' then
    select s.name, s.updated_at, s.allows_container_assignment
      into v_name, v_updated_at, v_current
      from public.china_unit_states s where s.id = p_state_id for update;
  else
    select s.name, s.updated_at, s.allows_container_assignment
      into v_name, v_updated_at, v_current
      from public.part_states s where s.id = p_state_id for update;
  end if;
  v_found := found;
  if not v_found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  -- PT409 (HTTP 409), nunca 40001: PostgREST reintenta toda transacción que termina en 40001.
  if p_expected_updated_at is not null and v_updated_at is distinct from p_expected_updated_at then
    raise exception 'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.', v_name
      using errcode = 'PT409';
  end if;

  -- Sin cambio real ⇒ sin escritura ni fila de bitácora.
  if v_current = p_allows then
    return;
  end if;

  if p_flow = 'usa' then
    update public.vehicle_states
       set allows_container_assignment = p_allows, updated_by = auth.uid()
     where id = p_state_id;
  elsif p_flow = 'china' then
    update public.china_unit_states
       set allows_container_assignment = p_allows, updated_by = auth.uid()
     where id = p_state_id;
  else
    update public.part_states
       set allows_container_assignment = p_allows, updated_by = auth.uid()
     where id = p_state_id;
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), v_table, p_state_id,
     jsonb_build_object('name', v_name, 'allows_container_assignment', v_current),
     jsonb_build_object('name', v_name, 'allows_container_assignment', p_allows));
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Comentarios, dueño y permisos
-- ─────────────────────────────────────────────────────────────────────────────

COMMENT ON FUNCTION public._container_window_verb(text, text) IS
  'H9: qué le pasa al contenedor entre dos valores: poner (sin → con), cambiar, vaciar, o NULL si no cambia. Recorta y no distingue NULL de vacío.';
COMMENT ON FUNCTION public._container_window_message(text, text, text[], text) IS
  'H9: el mensaje único de los tres flujos cuando una fase no deja asignar contenedor. Nombra a quién, la fase y lo que se intentó, dice que lo que ya tiene se conserva y cómo salir (otra fase, o encender la marca).';
COMMENT ON FUNCTION public.vehicle_container_window() IS
  'H9, USA: trigger BEFORE INSERT/UPDATE/DELETE de vehicle_transport. Con el vehículo en una fase con allows_container_assignment apagada, rechaza (23514) poner, cambiar o vaciar container_number y booking_reference. No mira naviera, puertos ni fechas. Un upsert sobre una fila existente lo decide el BEFORE UPDATE. Una acción referencial (pg_trigger_depth() > 1), un vehículo en la papelera o sin fase no se rechazan.';
COMMENT ON FUNCTION public.china_unit_container_window() IS
  'H9, China: trigger BEFORE INSERT/UPDATE/DELETE de china_unit_transport. Con la unidad en una fase con allows_container_assignment apagada, rechaza (23514) poner, cambiar o vaciar container_number. No mira la referencia (booking / BL) ni lo demás.';
COMMENT ON FUNCTION public.part_item_container_window() IS
  'H9, Repuestos: trigger BEFORE INSERT/UPDATE OF container_number, transport_follows, project_id de part_items. Compara el contenedor EFECTIVO (part_item_transport) de antes con el de después; si cambia y la fase del repuesto tiene allows_container_assignment apagada, 23514. Pasar o quitar «Viaja con el vehículo» lo cambia y lo gobierna la fase del repuesto; el transporte heredado que cambia el vehículo no pasa por acá. Un repuesto en stock no se rechaza. Tiene que dispararse DESPUÉS de trg_part_items_transport_follows (el orden es el alfabético del nombre).';
COMMENT ON FUNCTION public._part_project_container(uuid) IS
  'H9: el contenedor del vehículo o de la unidad de un proyecto de repuestos, el mismo JOIN de la vista part_item_transport (un vehículo en la papelera no cuenta). Es lo que vería un repuesto que viaja con él.';
COMMENT ON FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) IS
  'H9: enciende o apaga allows_container_assignment de una fase de USA (p_flow = usa), China (china) o Repuestos (parts). Gate: el de configurar las fases de ese flujo (logistics.state_config.write, flows.china.write, flows.parts.write), 42501. p_expected_updated_at es el de la fase tal como la vio la pantalla: si cambió, PT409. Sin cambio real no escribe ni audita; con cambio deja una fila state_updated con el nombre de la fase (como update_vehicle_state, para que el historial se lea solo) y la marca vieja y la nueva. SECURITY DEFINER.';
COMMENT ON FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) IS
  'Edita el transporte de un contenedor China (C4, §2.3): aplica el parche p_patch (carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at, eta; una clave con null limpia el campo, una ausente no lo toca; otra clave 22023) a TODAS las unidades EN CURSO (fase no final) con ese número de contenedor (sin distinguir mayúsculas ni espacios), en una transacción, y devuelve cuántas escribió. Una unidad que ya tenía lo pedido no se escribe ni se audita. Deja UNA fila de auditoría china_container_transport_updated por unidad escrita (target_table china_unit_transport, target_id la unidad, el contenedor y sólo lo que cambió, con nombres). p_expected_updated_at es el mayor updated_at del transporte del grupo tal como lo vio la pantalla (last_updated_at de china_container_groups): si cambió —alguien tocó una unidad, o una entró—, PT409 y no se escribe ninguna; un contenedor sin unidades en curso también. Se compara con las filas bloqueadas (FOR UPDATE en orden de unidad). La oferta de transporte no se exige; un puerto o una naviera inexistentes 23503; fechas al revés en alguna unidad 23514 sin escribir ninguna. H9: si UNA unidad en curso del contenedor está en una fase con allows_container_assignment apagada, 23514 nombrándola y sin escribir ninguna (se comprueba después del PT409). Gate: china.unit.write Y china.unit.read (42501): sin ver las unidades no se editan. SECURITY DEFINER. docs/flujos-por-origen.md §2.3.';

ALTER FUNCTION public._container_window_verb(text, text) OWNER TO postgres;
ALTER FUNCTION public._container_window_message(text, text, text[], text) OWNER TO postgres;
ALTER FUNCTION public.vehicle_container_window() OWNER TO postgres;
ALTER FUNCTION public.china_unit_container_window() OWNER TO postgres;
ALTER FUNCTION public.part_item_container_window() OWNER TO postgres;
ALTER FUNCTION public._part_project_container(uuid) OWNER TO postgres;
ALTER FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) OWNER TO postgres;
ALTER FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) OWNER TO postgres;

-- Las funciones internas y los triggers no son para nadie desde la API: sólo las ejecuta el motor.
REVOKE ALL ON FUNCTION public._container_window_verb(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._container_window_verb(text, text) FROM anon;
REVOKE ALL ON FUNCTION public._container_window_verb(text, text) FROM authenticated;
GRANT ALL ON FUNCTION public._container_window_verb(text, text) TO service_role;
REVOKE ALL ON FUNCTION public._container_window_message(text, text, text[], text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._container_window_message(text, text, text[], text) FROM anon;
REVOKE ALL ON FUNCTION public._container_window_message(text, text, text[], text) FROM authenticated;
GRANT ALL ON FUNCTION public._container_window_message(text, text, text[], text) TO service_role;
REVOKE ALL ON FUNCTION public.vehicle_container_window() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_container_window() FROM anon;
REVOKE ALL ON FUNCTION public.vehicle_container_window() FROM authenticated;
GRANT ALL ON FUNCTION public.vehicle_container_window() TO service_role;
REVOKE ALL ON FUNCTION public.china_unit_container_window() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.china_unit_container_window() FROM anon;
REVOKE ALL ON FUNCTION public.china_unit_container_window() FROM authenticated;
GRANT ALL ON FUNCTION public.china_unit_container_window() TO service_role;
REVOKE ALL ON FUNCTION public.part_item_container_window() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.part_item_container_window() FROM anon;
REVOKE ALL ON FUNCTION public.part_item_container_window() FROM authenticated;
GRANT ALL ON FUNCTION public.part_item_container_window() TO service_role;
REVOKE ALL ON FUNCTION public._part_project_container(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._part_project_container(uuid) FROM anon;
REVOKE ALL ON FUNCTION public._part_project_container(uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._part_project_container(uuid) TO service_role;

-- Las dos RPC de la API: con EXECUTE para authenticated (cada una vuelve a exigir su permiso).
REVOKE ALL ON FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) FROM anon;
GRANT ALL ON FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_phase_container_window(text, uuid, boolean, timestamp with time zone) TO service_role;
-- Un CREATE OR REPLACE repite su REVOKE: la red de anon no ve la migración original.
REVOKE ALL ON FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) FROM anon;
GRANT ALL ON FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) TO authenticated;
GRANT ALL ON FUNCTION public.set_china_container_transport(text, jsonb, timestamp with time zone) TO service_role;

COMMIT;
