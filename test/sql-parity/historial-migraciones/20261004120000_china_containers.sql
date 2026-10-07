-- =============================================================================
-- 20261004120000 — C4: los contenedores de China
-- -----------------------------------------------------------------------------
-- C4 de docs/flujos-por-origen.md (§2.3, §12). «Agrupable por contenedor» es una VISTA, no una
-- entidad: las unidades con el mismo china_unit_transport.container_number (sin distinguir
-- mayúsculas ni espacios) forman un grupo, como la hoja de llegada marítima de repuestos
-- (part_container_groups, B8). No hay tabla china_containers (§2.3, «Alternativa descartada»).
-- La base pone dos funciones y las dos son ADITIVAS (ninguna tabla, ninguna política, ninguna
-- clave nueva; no se redefine nada que exista):
--
--   1. china_container_groups(p_state_ids, p_pattern, p_limit, p_offset): una fila por
--      contenedor, paginada por contenedor, con cuántas unidades trae en las fases pedidas, su
--      salida y su llegada estimada, y lo que hace falta para EDITARlo (más abajo).
--      SECURITY INVOKER: manda la RLS de china_units y china_unit_transport (china.unit.read);
--      el gate está además en el cuerpo para dar 42501 y no una página vacía. Gemela de
--      part_container_groups.
--
--   2. set_china_container_transport(p_container, p_patch, p_expected_updated_at): aplica
--      naviera, puertos, booking y fechas a todas las unidades en curso del contenedor en UNA
--      transacción, con PT409 si alguna cambió mientras tanto, y audita una fila por unidad.
--
-- «Marcar llegó» NO necesita nada nuevo: es mover por lote las unidades del contenedor con
-- change_china_units_state (C2), unidad por unidad, como change_part_items_state en B8.
--
-- DECISIÓN — «SUS UNIDADES» SON LAS QUE NO TERMINARON. Editar un contenedor cambia las unidades
-- con ese número que NO están en una fase final. El documento dice «todas sus unidades» y no
-- distingue; pero un número de contenedor se REUSA en cada viaje, y reescribir naviera, puertos
-- y fechas de una unidad ya entregada cambiaría en silencio la historia de un viaje anterior.
-- La hoja esconde por defecto lo terminado (como B8), así que lo que la persona ve y lo que se
-- escribe coinciden; una unidad terminada se corrige desde su ficha. (Con una fase puntual
-- elegida en el filtro la hoja muestra menos que lo que se escribe: por eso la función devuelve
-- cuántas se escriben, editable_count, aparte de las que muestra, unit_count.)
--
-- DECISIÓN — EL PT409 ES SOBRE EL MÁXIMO DE updated_at DEL GRUPO. La firma del documento trae UN
-- p_expected_updated_at para varias unidades: es el MAYOR updated_at de china_unit_transport
-- entre las unidades en curso del contenedor, tal como lo vio la pantalla
-- (last_updated_at de china_container_groups). Si alguien tocó el transporte de cualquiera de
-- ellas —o una unidad entró al contenedor— después, el máximo sube y la función da PT409 sin
-- escribir ninguna. Se compara DESPUÉS de tomar los candados de fila (FOR UPDATE, en orden de
-- unidad), y cada sentencia de un plpgsql toma una foto nueva: dos ediciones simultáneas se
-- serializan y la segunda ve lo que dejó la primera. Una unidad que SALIÓ del contenedor no se
-- detecta si no era la última en cambiar: no se escribe en ella (ya no es del contenedor) y la
-- auditoría nombra las que sí. Un contenedor sin unidades en curso también da PT409: es lo que
-- ve quien lo editaba cuando todas terminaron o se fueron mientras tanto.
--
-- DECISIÓN — QUÉ SE PUEDE ESCRIBIR POR CONTENEDOR. Sólo lo que el documento nombra:
-- carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at y
-- eta. NO container_number (renombrarlo fusionaría o partiría el grupo: es del transporte de
-- cada unidad) ni notes (son de cada unidad). Una clave de más se rechaza (22023) diciendo
-- cuáles se aceptan. Una clave presente con null LIMPIA el campo en todas; una ausente no lo
-- toca. Cada unidad conserva lo que el parche no menciona (dos unidades del mismo contenedor
-- pueden tener fechas distintas y un parche de naviera no las pisa).
--
-- DECISIÓN — LA OFERTA NO SE EXIGE. Como en la ficha de una unidad (§5.2): la oferta filtra lo
-- que se ofrece, no lo que se guarda, y ninguna restricción de la base rechaza un puerto o una
-- naviera por no estar en ella. Sí se rechaza una que ya no existe (23503, con mensaje).
--
-- DECISIÓN — QUIEN ESCRIBE TAMBIÉN TIENE QUE LEER. set_china_container_transport es DEFINER
-- (audita en audit_logs y escribe sin la política de cada fila), y exige china.unit.write Y
-- china.unit.read: una unidad se edita desde su ficha sólo si se la ve (C2, «quien escribe
-- unidades sin poder leerlas no las edita»), y una función que edita POR NÚMERO DE CONTENEDOR
-- le permitiría a quien sólo escribe tocar, a ciegas, unidades que no puede ver. El documento
-- (§6.3) la lista bajo china.unit.write; la lectura es el candado extra.
--
-- DECISIÓN — LA CUENTA DE REPUESTOS QUE VIAJAN CON LAS UNIDADES (§2.3, «cuántos repuestos
-- viajan con ellas») NO ESTÁ ACÁ. Un repuesto viaja con una unidad por part_projects.china_unit_id
-- y part_items.transport_follows, que son de C6 (§12). Hoy ninguno puede hacerlo y una columna
-- que valiera 0 siempre sería dato falso. C6 agrega la columna con DROP + CREATE de esta función
-- (§10.4, «columnas de salida»), como hizo con part_projects_vehicle_status.
--
-- No lee ninguna raíz de la papelera (no nombra vehicles, quotes ni catalog_vehicles): nada
-- que clasificar en trash-readers.ts.
--
-- REVERSIÓN: DROP FUNCTION china_container_groups(uuid[], text, integer, integer);
-- DROP FUNCTION set_china_container_transport(text, jsonb, timestamptz).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. china_container_groups
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."china_container_groups"(
  "p_state_ids" "uuid"[],
  "p_pattern" "text",
  "p_limit" integer,
  "p_offset" integer
)
RETURNS TABLE (
  "container" "text",
  "numbers" "text"[],
  "unit_count" integer,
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

  if not public.has_permission('china.unit.read') then
    raise exception 'No tenés permiso para ver las unidades China.'
      using errcode = '42501';
  end if;

  return query
  with t as (
    select lower(btrim(tr.container_number)) as grp,
           tr.container_number               as raw_number,
           tr.departed_at                    as departed_at,
           tr.eta                            as eta,
           tr.updated_at                     as updated_at,
           (u.current_state_id = any (coalesce(p_state_ids, array[]::uuid[]))) as shown,
           s.is_final                        as is_final
      from public.china_unit_transport tr
      join public.china_units u on u.id = tr.unit_id
      join public.china_unit_states s on s.id = u.current_state_id
     where nullif(btrim(tr.container_number), '') is not null
       and (p_pattern is null or tr.container_number ilike p_pattern)
  ),
  g as (
    select t.grp,
           min(btrim(t.raw_number))                             as disp,
           array_agg(distinct t.raw_number)                     as nums,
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
  select g.disp, g.nums, g.n, g.fd, g.ld, g.fe, g.le, g.ed, g.lu, count(*) over ()
    from g
   order by g.fe nulls last, g.disp
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

ALTER FUNCTION "public"."china_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) IS 'Los contenedores de /china/contenedores (C4, §2.3): una fila por número de contenedor (agrupado sin distinguir mayúsculas ni espacios) con las unidades que están en las fases p_state_ids (unit_count), su salida y su llegada estimada (primera y última), más total_count (cuántos contenedores en total, para paginar). numbers = las escrituras reales del número. p_pattern es un ILIKE ya escapado o NULL. editable_count = cuántas unidades EN CURSO (fase no final) tiene el contenedor, sin mirar p_state_ids: las que set_china_container_transport escribe. last_updated_at = el mayor updated_at del transporte de ésas: es el p_expected_updated_at de esa función. Orden: llegada estimada más próxima primero, sin fecha al final. Paginada por contenedor (límite 1–100). SECURITY INVOKER: manda la RLS (china.unit.read); el gate (42501) está además en el cuerpo. Gemela de part_container_groups; sin la cuenta de repuestos que viajan, que es de C6.';

REVOKE ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. set_china_container_transport
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."set_china_container_transport"(
  "p_container" "text",
  "p_patch" "jsonb",
  "p_expected_updated_at" timestamp with time zone
) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."set_china_container_transport"("p_container" "text", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."set_china_container_transport"("p_container" "text", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita el transporte de un contenedor China (C4, §2.3): aplica el parche p_patch (carrier_company_id, origin_port_id, destination_port_id, booking_reference, departed_at, eta; una clave con null limpia el campo, una ausente no lo toca; otra clave 22023) a TODAS las unidades EN CURSO (fase no final) con ese número de contenedor (sin distinguir mayúsculas ni espacios), en una transacción, y devuelve cuántas escribió. Una unidad que ya tenía lo pedido no se escribe ni se audita. Deja UNA fila de auditoría china_container_transport_updated por unidad escrita (target_table china_unit_transport, target_id la unidad, el contenedor y sólo lo que cambió, con nombres). p_expected_updated_at es el mayor updated_at del transporte del grupo tal como lo vio la pantalla (last_updated_at de china_container_groups): si cambió —alguien tocó una unidad, o una entró—, PT409 y no se escribe ninguna; un contenedor sin unidades en curso también. Se compara con las filas bloqueadas (FOR UPDATE en orden de unidad). La oferta de transporte no se exige; un puerto o una naviera inexistentes 23503; fechas al revés en alguna unidad 23514 sin escribir ninguna. Gate: china.unit.write Y china.unit.read (42501): sin ver las unidades no se editan. SECURITY DEFINER. docs/flujos-por-origen.md §2.3.';

REVOKE ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_china_container_transport"("text", "jsonb", timestamp with time zone) TO "service_role";

COMMIT;
