-- =============================================================================
-- 20261005140000 — Embarques: una vista sobre el transporte, no una entidad (H4, H5, H6, H7)
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md (H4–H7) y la decisión del dueño del 2026-10-04 (docs/DECISIONES.md,
-- «Las tres respuestas del dueño…», #1): /logistica/embarques deja de ser la entidad `shipments`
-- y pasa a ser una VISTA sobre `vehicle_transport`, como /china/contenedores (C4) y
-- /repuestos/contenedores (B8). Una sola fuente de naviera, puertos y fechas.
--
-- UN EMBARQUE ES EL GRUPO DE VEHÍCULOS USA CON LA MISMA REFERENCIA DE EMBARQUE
-- (vehicle_transport.booking_reference, sin distinguir mayúsculas ni espacios). No el contenedor:
-- producción no tiene contenedores USA (A3 los dejó vacíos al copiar el embarque) y un número de
-- contenedor se reusa en cada viaje (C4), mientras que un booking / BL nombra un viaje. El
-- contenedor se ve por vehículo dentro del grupo.
--
-- QUÉ ENTRA
--   1. vehicle_shipment_groups(p_state_ids, p_pattern, p_limit, p_offset): una fila por referencia,
--      paginada por grupo. SECURITY INVOKER: manda la RLS de vehicle_transport y de vehicles
--      (logistics.read.all o can_access_vehicle_logistics). Gemela de china_container_groups.
--   2. set_vehicle_shipment_transport(p_reference, p_patch, p_expected_updated_at): naviera,
--      puertos y fechas de TODOS los vehículos en curso del grupo, todo o nada. Gemela de
--      set_china_container_transport, con H9 desde el nacimiento y H2 por los triggers de
--      vehicle_transport (cada UPDATE los dispara: el primero que rechaza deshace la transacción
--      entera).
--   3. shipments y shipment_vehicles CONGELADAS: sin INSERT, UPDATE, DELETE ni TRUNCATE para
--      authenticated ni service_role, y sin sus seis políticas de escritura. La lectura no cambia;
--      los datos no se borran. postgres (dueño) conserva todo: la seed, las acciones de las FK
--      (el CASCADE al purgar un vehículo, el SET NULL de un puerto o una empresa) y las migraciones.
--   4. China: el trigger de H9 de china_unit_transport gobierna también la referencia
--      (booking / BL), como en USA. Decisión del dueño posterior a H9 (que la había dejado afuera,
--      su decisión 9). set_china_container_transport NO se redefine: ya rechaza el contenedor
--      entero cuando una unidad en curso está en una fase sin asignación, toque lo que toque.
--
-- QUÉ NO ENTRA
--   · Meter o sacar un vehículo de un embarque es escribir o vaciar su booking_reference: lo
--     gobierna el trigger de H9 (trg_vehicle_transport_container_window) y lo protege el de H2.
--     No hace falta una función nueva.
--   · «Marcar llegó» es change_vehicle_state por vehículo, sin tocar su cuerpo: state_transition
--     queda idéntica.
--   · La papelera sigue leyendo shipment_vehicles (el aviso «embarque activo» y la regla de
--     candidatos), la alerta shipment_eta_due, los filtros ?embarque= y las columnas shipment_* de
--     la bandeja: anotados en H11/H12 de la auditoría, no se tocan acá.
--
-- QUÉ ES UN VEHÍCULO «EN CURSO» DEL GRUPO: fase no final y fuera de la papelera. Es el mismo
-- criterio que C4: una referencia se puede reusar (o corregir) y reescribir el transporte de un
-- vehículo ya entregado cambiaría en silencio la historia de un viaje anterior. Un vehículo sin
-- fase (current_state_id NULL) no entra: no hay fase que mirar.
--
-- QUIEN ESCRIBE TAMBIÉN TIENE QUE VER. set_vehicle_shipment_transport es DEFINER (audita y escribe
-- sin la política de cada fila). En USA la lectura es POR VEHÍCULO (un asesor ve sólo los suyos),
-- así que no alcanza con una clave: si UN vehículo en curso del grupo no lo ve quien edita
-- (can_access_vehicle_logistics), se rechaza (42501) sin escribir ninguno.
--
-- Lee vehicles (raíz de la papelera): clasificada en test/sql-parity/trash-readers.ts.
--
-- REVERSIÓN: DROP FUNCTION vehicle_shipment_groups(uuid[], text, integer, integer);
-- DROP FUNCTION set_vehicle_shipment_transport(text, jsonb, timestamptz); los GRANT y las seis
-- políticas de 20260907123007_remote_schema.sql; el cuerpo de china_unit_container_window de
-- 20261005120000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. vehicle_shipment_groups
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."vehicle_shipment_groups"(
  "p_state_ids" "uuid"[],
  "p_pattern" "text",
  "p_limit" integer,
  "p_offset" integer
)
RETURNS TABLE (
  "reference" "text",
  "refs" "text"[],
  "vehicle_count" integer,
  "first_departed" "date",
  "last_departed" "date",
  "first_eta" "date",
  "last_eta" "date",
  "editable_count" integer,
  "last_updated_at" timestamp with time zone,
  "total_count" bigint
)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();

  return query
  with t as (
    select lower(btrim(vt.booking_reference)) as grp,
           vt.booking_reference              as raw_ref,
           vt.departed_at                    as departed_at,
           vt.eta                            as eta,
           vt.updated_at                     as updated_at,
           (v.current_state_id = any (coalesce(p_state_ids, array[]::uuid[]))) as shown,
           s.is_final                        as is_final
      from public.vehicle_transport vt
      join public.vehicles v on v.id = vt.vehicle_id
      join public.vehicle_states s on s.id = v.current_state_id
     where nullif(btrim(vt.booking_reference), '') is not null
       and v.deleted_at is null
       and (p_pattern is null or vt.booking_reference ilike p_pattern)
  ),
  g as (
    select t.grp,
           min(btrim(t.raw_ref))                                as disp,
           array_agg(distinct t.raw_ref)                        as rs,
           (count(*) filter (where t.shown))::integer           as n,
           min(t.departed_at) filter (where t.shown)            as fd,
           max(t.departed_at) filter (where t.shown)            as ld,
           min(t.eta) filter (where t.shown)                    as fe,
           max(t.eta) filter (where t.shown)                    as le,
           (count(*) filter (where not t.is_final))::integer    as ed,
           max(t.updated_at) filter (where not t.is_final)      as lu
      from t
     group by t.grp
    having count(*) filter (where t.shown) > 0
  )
  select g.disp, g.rs, g.n, g.fd, g.ld, g.fe, g.le, g.ed, g.lu, count(*) over ()
    from g
   order by g.fe nulls last, g.disp
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

ALTER FUNCTION "public"."vehicle_shipment_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_shipment_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) IS 'Los embarques de /logistica/embarques (paso de Embarques, H4–H7 de docs/auditoria-coherencia.md): una fila por referencia de embarque (vehicle_transport.booking_reference, agrupada sin distinguir mayúsculas ni espacios) con los vehículos que están en las fases p_state_ids (vehicle_count), su salida y su llegada estimada (primera y última), más total_count (cuántos grupos en total, para paginar). refs = las escrituras reales de la referencia. p_pattern es un ILIKE ya escapado o NULL. editable_count = cuántos vehículos EN CURSO (fase no final, fuera de la papelera) tiene el grupo, sin mirar p_state_ids: los que set_vehicle_shipment_transport escribe. last_updated_at = el mayor updated_at del transporte de ésos: es el p_expected_updated_at de esa función. Orden: llegada estimada más próxima primero, sin fecha al final. Paginada por grupo (límite 1–100). SECURITY INVOKER: manda la RLS (logistics.read.all o can_access_vehicle_logistics). Gemela de china_container_groups.';

REVOKE ALL ON FUNCTION "public"."vehicle_shipment_groups"("uuid"[], "text", integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_shipment_groups"("uuid"[], "text", integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_shipment_groups"("uuid"[], "text", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_shipment_groups"("uuid"[], "text", integer, integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. set_vehicle_shipment_transport
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."set_vehicle_shipment_transport"(
  "p_reference" "text",
  "p_patch" "jsonb",
  "p_expected_updated_at" timestamp with time zone
) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_allowed       constant text[] := array[
    'carrier_company_id', 'origin_port_id', 'destination_port_id', 'departed_at', 'eta'];
  v_key           text;
  v_norm          text := lower(btrim(coalesce(p_reference, '')));
  v_has_carrier   boolean;
  v_has_origin    boolean;
  v_has_dest      boolean;
  v_has_departed  boolean;
  v_has_eta       boolean;
  v_carrier       uuid;
  v_origin        uuid;
  v_dest          uuid;
  v_departed      date;
  v_eta           date;
  v_n             integer;
  v_max           timestamptz;
  v_hidden        integer;
  v_off_n         integer;
  v_off_list      text;
  v_written       integer := 0;
  r               record;
  n_carrier       uuid;
  n_origin        uuid;
  n_dest          uuid;
  n_departed      date;
  n_eta           date;
  v_old           jsonb;
  v_new           jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.transport.write') then
    raise exception 'No tenés permiso para editar el transporte de los vehículos.'
      using errcode = '42501';
  end if;

  if v_norm = '' then
    raise exception 'Falta la referencia del embarque.'
      using errcode = '22023';
  end if;
  if p_expected_updated_at is null then
    raise exception 'Falta la fecha de la última edición que viste del embarque: sin ella no se puede saber si alguien lo cambió.'
      using errcode = '22023';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    raise exception 'No hay nada que cambiar: el cambio viene vacío.'
      using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'El transporte de un embarque no cambia «%»; se acepta: naviera, puertos y fechas (%). La referencia es la del embarque y el contenedor es de cada vehículo.',
        v_key, array_to_string(v_allowed, ', ')
        using errcode = '22023';
    end if;
  end loop;

  v_has_carrier  := p_patch ? 'carrier_company_id';
  v_has_origin   := p_patch ? 'origin_port_id';
  v_has_dest     := p_patch ? 'destination_port_id';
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

  -- Los candados de fila de TODO el grupo, en orden de vehículo y de una vez: dos ediciones del
  -- mismo embarque se serializan acá, y nada se compara antes de tenerlos.
  perform 1
     from public.vehicle_transport vt
     join public.vehicles v on v.id = vt.vehicle_id
     join public.vehicle_states s on s.id = v.current_state_id
    where lower(btrim(vt.booking_reference)) = v_norm
      and v.deleted_at is null
      and not s.is_final
    order by vt.vehicle_id
      for update of vt;

  -- Sentencia aparte: en READ COMMITTED toma una foto nueva y ve lo que otra transacción dejó
  -- antes de soltar sus candados.
  select count(*), max(vt.updated_at),
         count(*) filter (where not public.can_access_vehicle_logistics(v.id))
    into v_n, v_max, v_hidden
    from public.vehicle_transport vt
    join public.vehicles v on v.id = vt.vehicle_id
    join public.vehicle_states s on s.id = v.current_state_id
   where lower(btrim(vt.booking_reference)) = v_norm
     and v.deleted_at is null
     and not s.is_final;

  -- Quien escribe también tiene que ver: en USA la lectura es por vehículo.
  if v_hidden > 0 then
    raise exception 'No se pudo editar el embarque "%": tiene % que no podés ver, y editarlo entero los tocaría. No se cambió ningún vehículo.',
      btrim(p_reference),
      case when v_hidden = 1 then '1 vehículo en curso' else v_hidden || ' vehículos en curso' end
      using errcode = '42501';
  end if;

  -- PT409 (HTTP 409), nunca 40001: PostgREST reintenta toda transacción que termina en 40001 y
  -- un valor esperado viejo no se resuelve reintentando. Nada se escribió todavía.
  if v_n = 0 then
    raise exception 'El embarque "%" ya no tiene vehículos en curso: cambió mientras lo editabas. Recargá la página.', btrim(p_reference)
      using errcode = 'PT409';
  end if;
  if v_max is distinct from p_expected_updated_at then
    raise exception 'El embarque "%" cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la página para ver cómo quedó.', btrim(p_reference)
      using errcode = 'PT409';
  end if;

  -- H9 (docs/auditoria-coherencia.md): editar el embarque entero toca a TODOS sus vehículos en
  -- curso, así que ninguno puede estar en una fase donde no se asigna contenedor ni referencia
  -- (vehicle_states.allows_container_assignment). Se rechaza el cambio entero nombrando los
  -- vehículos y la fase, como set_china_container_transport; ninguno queda tocado.
  select count(*),
         string_agg(x.label, ', ' order by x.vehicle_id) filter (where x.rn <= 3)
    into v_off_n, v_off_list
    from (
      select vt.vehicle_id,
             format('«%s» (lote %s) en «%s»', v.name, v.lot, s.name) as label,
             row_number() over (order by vt.vehicle_id) as rn
        from public.vehicle_transport vt
        join public.vehicles v on v.id = vt.vehicle_id
        join public.vehicle_states s on s.id = v.current_state_id
       where lower(btrim(vt.booking_reference)) = v_norm
         and v.deleted_at is null
         and not s.is_final
         and not s.allows_container_assignment
    ) x;
  if v_off_n > 0 then
    raise exception 'No se pudo editar el embarque "%": % en una fase donde no se asigna contenedor ni referencia (%). Editarlo entero toca a todos sus vehículos en curso. No se cambió ningún vehículo. Pasá % a otra fase, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).',
      btrim(p_reference),
      case when v_off_n = 1 then 'hay 1 vehículo' else 'hay ' || v_off_n || ' vehículos' end,
      v_off_list || case when v_off_n > 3 then ' y ' || (v_off_n - 3) || ' más' else '' end,
      case when v_off_n = 1 then 'ese vehículo' else 'esos vehículos' end
      using errcode = '23514';
  end if;

  for r in
    select vt.vehicle_id, vt.booking_reference, vt.carrier_company_id, vt.origin_port_id,
           vt.destination_port_id, vt.departed_at, vt.eta, v.name, v.lot
      from public.vehicle_transport vt
      join public.vehicles v on v.id = vt.vehicle_id
      join public.vehicle_states s on s.id = v.current_state_id
     where lower(btrim(vt.booking_reference)) = v_norm
       and v.deleted_at is null
       and not s.is_final
     order by vt.vehicle_id
  loop
    n_carrier  := case when v_has_carrier  then v_carrier  else r.carrier_company_id  end;
    n_origin   := case when v_has_origin   then v_origin   else r.origin_port_id      end;
    n_dest     := case when v_has_dest     then v_dest     else r.destination_port_id end;
    n_departed := case when v_has_departed then v_departed else r.departed_at         end;
    n_eta      := case when v_has_eta      then v_eta      else r.eta                 end;

    -- Sólo si el cambio TOCA una fecha: un vehículo que ya tenía las fechas al revés no frena un
    -- cambio de naviera.
    if (v_has_departed or v_has_eta)
       and n_departed is not null and n_eta is not null and n_eta < n_departed then
      raise exception 'La llegada estimada no puede ser anterior a la salida: pasaría en «%» (lote %). No se cambió ningún vehículo.',
        r.name, r.lot
        using errcode = '23514';
    end if;

    -- Un vehículo que ya tiene lo pedido no se escribe ni se audita.
    if n_carrier  is not distinct from r.carrier_company_id
       and n_origin   is not distinct from r.origin_port_id
       and n_dest     is not distinct from r.destination_port_id
       and n_departed is not distinct from r.departed_at
       and n_eta      is not distinct from r.eta then
      continue;
    end if;

    -- La auditoría lleva la referencia y SÓLO lo que cambió, con nombres (la fila de la bitácora es
    -- una foto: un puerto que se borre después no la deja ilegible).
    v_old := jsonb_build_object('booking_reference', r.booking_reference);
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
    if n_departed is distinct from r.departed_at then
      v_old := v_old || jsonb_build_object('departed_at', r.departed_at);
      v_new := v_new || jsonb_build_object('departed_at', n_departed);
    end if;
    if n_eta is distinct from r.eta then
      v_old := v_old || jsonb_build_object('eta', r.eta);
      v_new := v_new || jsonb_build_object('eta', n_eta);
    end if;

    -- H2: los triggers de permanencia de vehicle_transport se disparan con este UPDATE. Si la fase
    -- del vehículo pide de forma bloqueante un dato que el cambio vacía, rechazan con su mensaje y
    -- la transacción entera se deshace: ningún vehículo queda escrito.
    update public.vehicle_transport
       set carrier_company_id  = n_carrier,
           origin_port_id      = n_origin,
           destination_port_id = n_dest,
           departed_at         = n_departed,
           eta                 = n_eta,
           updated_by          = auth.uid()
     where vehicle_id = r.vehicle_id;

    insert into public.audit_logs
      (action, actor_id, target_table, target_id, old_data, new_data)
    values
      ('vehicle_shipment_transport_updated', auth.uid(), 'vehicle_transport', r.vehicle_id,
       v_old, v_new);

    v_written := v_written + 1;
  end loop;

  return v_written;
end;
$$;

ALTER FUNCTION "public"."set_vehicle_shipment_transport"("p_reference" "text", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_vehicle_shipment_transport"("p_reference" "text", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita el transporte de un embarque USA (paso de Embarques, H5/H7 de docs/auditoria-coherencia.md): aplica el parche p_patch (carrier_company_id, origin_port_id, destination_port_id, departed_at, eta; una clave con null limpia el campo, una ausente no lo toca; otra clave —también la referencia o el contenedor— 22023) a TODOS los vehículos EN CURSO (fase no final, fuera de la papelera) con esa referencia de embarque (vehicle_transport.booking_reference, sin distinguir mayúsculas ni espacios), en una transacción, y devuelve cuántos escribió. Un vehículo que ya tenía lo pedido no se escribe ni se audita. Deja UNA fila de auditoría vehicle_shipment_transport_updated por vehículo escrito (target_table vehicle_transport, target_id el vehículo, la referencia y sólo lo que cambió, con nombres). p_expected_updated_at es el mayor updated_at del transporte del grupo tal como lo vio la pantalla (last_updated_at de vehicle_shipment_groups): si cambió, PT409 y no se escribe ninguno; un grupo sin vehículos en curso también. Rechaza el cambio entero (23514) si un vehículo en curso está en una fase sin «Se puede asignar contenedor» (H9), y lo rechazan los triggers de permanencia (H2) si vacía lo que la fase de alguno pide. Gate: logistics.transport.write (42501), y quien edita tiene que ver TODOS los vehículos en curso del grupo (can_access_vehicle_logistics; si no, 42501 sin escribir ninguno). La oferta de transporte no se exige; un puerto o una naviera inexistentes 23503; fechas al revés en algún vehículo 23514 sin escribir ninguno. SECURITY DEFINER. Gemela de set_china_container_transport.';

REVOKE ALL ON FUNCTION "public"."set_vehicle_shipment_transport"("text", "jsonb", timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_vehicle_shipment_transport"("text", "jsonb", timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_vehicle_shipment_transport"("text", "jsonb", timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_vehicle_shipment_transport"("text", "jsonb", timestamp with time zone) TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. shipments y shipment_vehicles: congeladas
-- -----------------------------------------------------------------------------
-- Ninguna escritura desde la app ni por la API. Se confirmó antes de revocar a service_role que
-- ningún código del servidor, script, función edge ni cron las escribe con esa clave: las únicas
-- escrituras eran las acciones de la app (como authenticated) y la seed y las migraciones (como
-- postgres). La lectura y sus dos políticas («leer» y la RESTRICTIVE de la papelera) no cambian.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE "public"."shipments" FROM "authenticated";
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE "public"."shipments" FROM "service_role";
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE "public"."shipment_vehicles" FROM "authenticated";
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE "public"."shipment_vehicles" FROM "service_role";

DROP POLICY "shipments: insertar" ON "public"."shipments";
DROP POLICY "shipments: editar" ON "public"."shipments";
DROP POLICY "shipments: eliminar" ON "public"."shipments";
DROP POLICY "shipment_vehicles: insertar" ON "public"."shipment_vehicles";
DROP POLICY "shipment_vehicles: editar" ON "public"."shipment_vehicles";
DROP POLICY "shipment_vehicles: eliminar" ON "public"."shipment_vehicles";

COMMENT ON TABLE "public"."shipments" IS 'CONGELADA (2026-10-05, paso de Embarques de docs/auditoria-coherencia.md): consolidados de embarque de antes de que /logistica/embarques pasara a ser una vista sobre vehicle_transport (agrupada por booking_reference). Sin escrituras para authenticated ni service_role; se conserva para leer la historia y para que los enlaces viejos a /logistica/embarques/[id] lleguen al grupo de su referencia.';
COMMENT ON TABLE "public"."shipment_vehicles" IS 'CONGELADA (2026-10-05, paso de Embarques de docs/auditoria-coherencia.md): qué vehículo estaba en qué embarque de shipments. Sin escrituras para authenticated ni service_role; la papelera todavía la lee (aviso «embarque activo» y regla de candidatos, anotado en H12).';

-- -----------------------------------------------------------------------------
-- 4. China: la referencia (booking / BL) también la gobierna la marca de H9
-- -----------------------------------------------------------------------------
-- El cuerpo vigente (20261005120000) con la referencia sumada como en USA: poner, cambiar o vaciar
-- china_unit_transport.booking_reference en una fase con la marca apagada se rechaza, y el mensaje
-- nombra las dos cosas cuando cambian juntas.
CREATE OR REPLACE FUNCTION public.china_unit_container_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
declare
  v_unit    uuid;
  v_old_c   text;
  v_new_c   text;
  v_old_b   text;
  v_new_b   text;
  v_actions text[] := '{}';
  v_verb    text;
  v_model   text;
  v_vin     text;
  v_state   text;
  v_allows  boolean;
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
    v_new_b := new.booking_reference;
  elsif tg_op = 'UPDATE' then
    v_unit := new.unit_id;
    v_old_c := old.container_number;
    v_old_b := old.booking_reference;
    v_new_c := new.container_number;
    v_new_b := new.booking_reference;
  else
    v_unit := old.unit_id;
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
    select u.model_label, u.vin, s.name, s.allows_container_assignment
      into v_model, v_vin, v_state, v_allows
      from public.china_units u
      join public.china_unit_states s on s.id = u.current_state_id
     where u.id = v_unit;
    if found and not v_allows then
      raise exception '%', public._container_window_message(
        format('La unidad «%s»%s', v_model,
               case when v_vin is null then '' else ' (VIN ' || v_vin || ')' end),
        v_state, v_actions, 'la')
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

COMMENT ON COLUMN public.china_unit_states.allows_container_assignment IS
  'H9: true = en esta fase se puede asignar contenedor y referencia (booking / BL) (china_unit_transport.container_number y .booking_reference; la referencia desde el paso de Embarques, 2026-10-05). false = ahí no se ponen, no se cambian ni se vacían, y set_china_container_transport rechaza editar un contenedor que tiene una unidad en esta fase. Nace true. Se marca con set_phase_container_window().';

COMMIT;
