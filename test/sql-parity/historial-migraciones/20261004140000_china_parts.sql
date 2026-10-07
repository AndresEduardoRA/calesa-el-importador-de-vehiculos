-- =============================================================================
-- 20261004140000 — C6: China y Repuestos
-- -----------------------------------------------------------------------------
-- C6 de docs/flujos-por-origen.md (§2.3, §3.1–§3.6, §5.4, §6.3, §7.2–§7.3, §9, §10, §12). C1–C5 dejaron
-- el flujo China con sus unidades, sus contenedores y sus documentos; E1–E3 y T2 dejaron las esperas
-- y el «viaja con el vehículo» entre Repuestos y USA. Este paso conecta China con Repuestos:
--
--   · un proyecto de repuestos puede vincularse a una UNIDAD China (part_projects.china_unit_id),
--     igual que a un vehículo USA;
--   · el proyecto de una unidad ve su llegada con la FASE DE LLEGADA de China
--     (china_unit_states.counts_as_parts_arrival) y project.vehicle_arrived se cumple con ella;
--   · un repuesto de ese proyecto puede VIAJAR con la unidad (usa el transporte de la unidad) y
--     aparece en su contenedor, en /china/contenedores y en /repuestos/contenedores;
--   · una fase de Repuestos puede ESPERAR a una fase de China (part_state_requirements.
--     wait_china_state_id) y una fase de China a una de Repuestos (ya existía; hasta hoy ninguna
--     unidad tenía proyecto, así que no aplicaba nunca);
--   · una unidad con proyecto no se borra.
--
-- QUÉ ENTRA
--   1. china_unit_states.counts_as_parts_arrival + índice único parcial; update_china_unit_state()
--      gana la clave (marcar una desmarca la anterior, como update_vehicle_state en B5).
--   2. part_projects.china_unit_id (FK RESTRICT, única si no es nula, dos CHECK nuevos) y un
--      trigger que exige que quien vincula pueda VER la unidad (más abajo, «decisión»).
--   3. Tres políticas ADITIVAS de lectura sobre china_units, china_unit_transport y
--      china_unit_state_history: quien tiene parts.project.read lee la unidad, su transporte y su
--      historial SÓLO si un proyecto la vincula (como "vehicle_transport: leer desde repuestos", B5).
--   4. part_state_requirements.wait_china_state_id (FK RESTRICT) y el CHECK «exactamente una
--      columna wait_* no nula» (§3.2), con su índice único parcial.
--   5. _china_unit_reached_state() (la tercera función de «llegó», §3.3) y _project_china_wait().
--   6. _china_unit_parts_wait_facts() REEMPLAZADA por la cuenta real (C2 la dejó respondiendo «no
--      aplica»): con eso se encienden la rama de espera de change_china_unit_state y china_unit_waits.
--   7. part_projects_vehicle_status() con la columna `flow` (DROP + CREATE, §3.5, §10.4).
--   8. La rama China en lo que ya existe de Repuestos: part_project_waits(), change_part_item_state()
--      (la espera a una fase de China), add_part_state_wait(), set_/remove_part_state_requirement()
--      (la bitácora nombra «Espera a «X» de China»), delete_china_unit_state() (cuenta las fases de
--      Repuestos que la esperan) y delete_china_unit() (una unidad con proyecto no se borra).
--   9. «Viajar juntos» con una unidad (§5.4): la vista part_item_transport, el trigger
--      enforce_part_item_transport_follows y parts_contact_names() leen también china_unit_transport.
--  10. china_container_groups() suma la cuenta de repuestos que viajan con las unidades del
--      contenedor (§2.3), que C4 dejó pendiente porque hasta hoy ninguno podía viajar.
--
-- LO QUE NO CAMBIA: LOS PROYECTOS DE UN VEHÍCULO USA. Cada objeto de Repuestos y de USA que se toca
-- recibe una rama para China y nada más: para un proyecto vinculado a un vehículo USA, la unidad es
-- NULL y todas las ramas nuevas dan «no aplica» o NULL. La prueba es la del golden de B5 (la sonda
-- part-vehicle-arrival da las mismas fechas, byte a byte), la sección state_transition de
-- rbac-smoke (idéntica), y los tests de Repuestos y de USA, que siguen verdes sin tocarse.
-- china-parts-bodies.test.ts fija, línea por línea, qué conserva y qué agrega cada objeto.
--
-- DECISIÓN — `_part_item_field_is_set` NO CAMBIA. §9 la lista como «project.vehicle_arrived también
-- para China», pero su rama ya llama a part_projects_vehicle_status() y se cumple con `arrived` o
-- `passed`: al cubrir China esa función, el requisito se cumple con la fase de llegada de China sin
-- tocar el evaluador. El transporte lo lee de la vista part_item_transport (T2), que ahora suma la
-- unidad. Un objeto de menos que redefinir.
--
-- DECISIÓN — PARA VINCULAR UNA UNIDAD HAY QUE PODER VERLA. La política aditiva le da a quien tiene
-- parts.project.read la unidad que un proyecto vincula; si cualquiera con parts.project.write
-- pudiera vincular un uuid cualquiera, la política le abriría esa unidad (cliente y teléfono
-- incluidos) a quien nunca tuvo china.unit.read. Como con el lead (B4a), el trigger consulta la
-- unidad con la RLS de quien escribe: «no existe» y «existe pero no la ves» dan el mismo mensaje y el
-- mismo SQLSTATE (42501). Consecuencia dicha: quien crea un proyecto de una unidad China necesita
-- parts.project.write Y china.unit.read (dueño y admin tienen las dos; un rol de repuestos sin la de
-- China no ve el selector de unidades).
--
-- DECISIÓN — add_part_state_wait() CONSERVA SU FIRMA. §3.2 pide que el trío add_*_wait tenga la misma
-- firma (flow-config-twins); para esperar a una fase de China la RPC resuelve a qué flujo pertenece
-- p_wait_state_id mirando vehicle_states y, si no está, china_unit_states (un uuid no está en las
-- dos). Un id que no existe en ninguna da el mismo 23503 de siempre.
--
-- DECISIÓN — EL MOTIVO DE UNA ESPERA HACIA CHINA REUTILIZA _vehicle_wait_label(): «Vehículo en
-- «Embarcada»». Un proyecto está vinculado a un vehículo USA o a una unidad, nunca a las dos, así que
-- a un repuesto sólo le aplican las esperas de UN flujo y el texto no se confunde.
--
-- DECISIÓN — china_container_groups().part_count ES NULL PARA QUIEN NO LEE REPUESTOS. La función
-- sigue siendo SECURITY INVOKER con la RLS de part_items: quien tiene china.unit.read pero no
-- parts.project.read vería 0 en una columna que lee como verdad. Con la clave, cuenta los
-- repuestos EN CURSO (surplus_at IS NULL) que viajan con las unidades que la fila muestra.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): cada función nueva lleva su REVOKE estático con firma
-- completa, y cada CREATE OR REPLACE / DROP + CREATE repite el suyo. La vista y las funciones que
-- llaman lectores INVOKER (_china_unit_reached_state, _project_china_wait) tienen EXECUTE para
-- authenticated y no son un oráculo (ven lo que la RLS de quien llama deja ver); las que sólo
-- llaman funciones DEFINER (_china_unit_parts_wait_facts) no.
--
-- DATOS: ninguno. Las columnas nacen nulas o con DEFAULT constante; sin backfill, sin UUIDs
-- literales. Las claves de permiso no cambian (sólo el texto de enforced_at de parts.project.read).
--
-- REVERSIÓN: volver a aplicar los cuerpos vigentes antes de C6 (los de 20261003170000, 20261003190000,
-- 20261003200000, 20261003210000, 20261003230000, 20261004120000 y 20261004130000 que cita
-- china-parts-bodies.test.ts), DROP de las funciones, políticas, índices, CHECK y columnas nuevas.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La fase de llegada de China (§3.5)
-- -----------------------------------------------------------------------------
-- Una por flujo de vehículos: la de USA es vehicle_states.counts_as_parts_arrival (B5) y ésta es la
-- de China, con el mismo índice único parcial. DEFAULT constante: no reescribe la tabla ni pide
-- UPDATE. Qué fase cuenta se marca desde «Conexiones» de la pestaña China en /configuracion/flujos.

ALTER TABLE "public"."china_unit_states"
    ADD COLUMN "counts_as_parts_arrival" boolean DEFAULT false NOT NULL;

-- A lo sumo una fase marcada: un índice sobre una constante, parcial. No se puede diferir, y por eso
-- update_china_unit_state desmarca antes de marcar.
CREATE UNIQUE INDEX "china_unit_states_parts_arrival_uq" ON "public"."china_unit_states" USING "btree" ((true)) WHERE ("counts_as_parts_arrival");

COMMENT ON COLUMN "public"."china_unit_states"."counts_as_parts_arrival" IS 'true = llegar a esta fase cuenta como «llegó el vehículo» para los proyectos de repuestos de una UNIDAD China (docs/flujos-por-origen.md §3.5). A lo sumo UNA fase (índice único parcial). La fecha de llegada de un proyecto es la primera entrada de china_unit_state_history a ESTA fase exacta, nunca «esta o una posterior»; la estimada, china_unit_transport.eta. Se marca con update_china_unit_state (que desmarca la anterior en la misma transacción) desde «Conexiones» de la pestaña China. Gemela de vehicle_states.counts_as_parts_arrival. Lo lee part_projects_vehicle_status().';

-- update_china_unit_state() gana `counts_as_parts_arrival` en el parche (la clave nueva, su variable,
-- su lectura, su término en «sin cambios», la desmarca de la anterior con su auditoría, su columna en
-- el UPDATE y la clave en los dos conjuntos de auditoría). Cuerpo vigente: 20261003210000 (C1); todo
-- lo demás es suyo línea por línea (china-parts-bodies.test.ts). No está en producción.

CREATE OR REPLACE FUNCTION public.update_china_unit_state(p_id uuid, p_patch jsonb, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_old                record;
  v_unknown            text[];
  v_name               text;
  v_description        text;
  v_color              text;
  v_icon               text;
  v_is_initial         boolean;
  v_is_final           boolean;
  v_sort_order         integer;
  v_is_active          boolean;
  v_counts_as_parts_arrival boolean;
  v_prev               record;
  v_prev_set           jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Los cambios de la fase deben ser un objeto.'
      using errcode = '22023';
  end if;

  select array_agg(k order by k) into v_unknown
    from jsonb_object_keys(p_patch) as k
   where k <> all(array[
     'counts_as_parts_arrival',
     'name', 'description', 'color', 'icon', 'is_initial', 'is_final',
     'sort_order', 'is_active'
   ]::text[]);

  if v_unknown is not null then
    raise exception 'Campos no editables en la fase: %.', array_to_string(v_unknown, ', ')
      using errcode = '22023';
  end if;

  -- El candado hace atómico el chequeo optimista: nadie puede cambiar la fila
  -- entre comparar updated_at y escribir el patch.
  select * into v_old
    from public.china_unit_states
   where id = p_id
     for update;
  if not found then
    raise exception 'La fase % no existe.', p_id using errcode = '23503';
  end if;

  -- PT409 (HTTP 409): dos escrituras concurrentes sobre la misma fila y la
  -- segunda perdió. NO es 40001: PostgREST reintenta toda transacción que
  -- termina en 40001 y, como un p_expected_* viejo no se resuelve solo, la
  -- petición quedaba colgada 60 s sin que el mensaje llegara.
  if p_expected_updated_at is not null
     and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception
      'La fase «%» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.',
      v_old.name using errcode = 'PT409';
  end if;

  v_name := case when p_patch ? 'name'
    then nullif(btrim(coalesce(p_patch ->> 'name', '')), '')
    else v_old.name end;
  if v_name is null then
    raise exception 'El nombre de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;

  v_description := case when p_patch ? 'description'
    then nullif(btrim(coalesce(p_patch ->> 'description', '')), '')
    else v_old.description end;
  v_color := case when p_patch ? 'color'
    then nullif(btrim(coalesce(p_patch ->> 'color', '')), '')
    else v_old.color end;
  if v_color is null then
    raise exception 'El color de la fase no puede estar vacío.'
      using errcode = '23514';
  end if;
  v_icon := case when p_patch ? 'icon'
    then nullif(btrim(coalesce(p_patch ->> 'icon', '')), '')
    else v_old.icon end;

  v_is_initial := case when p_patch ? 'is_initial'
    then (p_patch ->> 'is_initial')::boolean else v_old.is_initial end;
  v_is_final := case when p_patch ? 'is_final'
    then (p_patch ->> 'is_final')::boolean else v_old.is_final end;
  v_sort_order := case when p_patch ? 'sort_order'
    then (p_patch ->> 'sort_order')::integer else v_old.sort_order end;
  v_is_active := case when p_patch ? 'is_active'
    then (p_patch ->> 'is_active')::boolean else v_old.is_active end;
  v_counts_as_parts_arrival := case when p_patch ? 'counts_as_parts_arrival'
    then (p_patch ->> 'counts_as_parts_arrival')::boolean
    else v_old.counts_as_parts_arrival end;

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_counts_as_parts_arrival = v_old.counts_as_parts_arrival
     and v_description is not distinct from v_old.description
     and v_color = v_old.color
     and v_icon is not distinct from v_old.icon
     and v_is_initial = v_old.is_initial
     and v_is_final = v_old.is_final
     and v_sort_order = v_old.sort_order
     and v_is_active = v_old.is_active then
    return;
  end if;

  -- C6: a lo sumo una fase cuenta como llegada, y el índice único parcial no se puede diferir:
  -- la que lo estaba se desmarca ANTES de marcar ésta, en la misma transacción, y se audita (su
  -- updated_at también cambia). Gemela de update_vehicle_state (B5).
  if v_counts_as_parts_arrival and not v_old.counts_as_parts_arrival then
    for v_prev in
      update public.china_unit_states
         set counts_as_parts_arrival = false,
             updated_by              = auth.uid()
       where counts_as_parts_arrival and id <> p_id
      returning *
    loop
      v_prev_set := jsonb_build_object(
        'name', v_prev.name, 'description', v_prev.description,
        'color', v_prev.color, 'icon', v_prev.icon,
        'is_initial', v_prev.is_initial, 'is_final', v_prev.is_final,
        'sort_order', v_prev.sort_order, 'is_active', v_prev.is_active,
        'counts_as_parts_arrival', v_prev.counts_as_parts_arrival);
      insert into public.audit_logs
        (action, actor_id, target_table, target_id, old_data, new_data)
      values
        ('state_updated', auth.uid(), 'china_unit_states', v_prev.id,
         v_prev_set || jsonb_build_object('counts_as_parts_arrival', true),
         v_prev_set);
    end loop;
  end if;

  begin
    update public.china_unit_states
       set name        = v_name,
           description = v_description,
           color       = v_color,
           icon        = v_icon,
           is_initial  = v_is_initial,
           is_final    = v_is_final,
           sort_order  = v_sort_order,
           is_active   = v_is_active,
           counts_as_parts_arrival = v_counts_as_parts_arrival,
           updated_by  = auth.uid()
     where id = p_id;
  exception when unique_violation then
    raise exception 'Ya existe una fase de China llamada «%».', v_name
      using errcode = '23505';
  end;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_updated', auth.uid(), 'china_unit_states', p_id,
     jsonb_build_object(
       'counts_as_parts_arrival', v_old.counts_as_parts_arrival,
       'name', v_old.name, 'description', v_old.description,
       'color', v_old.color, 'icon', v_old.icon,
       'is_initial', v_old.is_initial, 'is_final', v_old.is_final,
       'sort_order', v_old.sort_order, 'is_active', v_old.is_active),
     jsonb_build_object(
       'counts_as_parts_arrival', v_counts_as_parts_arrival,
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'sort_order', v_sort_order, 'is_active', v_is_active));
end;
$$;

COMMENT ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted los campos de negocio de china_unit_states (name, description, color, icon, is_initial, is_final, sort_order, is_active y, desde C6, counts_as_parts_arrival: la fase que cuenta como llegada de la unidad para repuestos; marcarla desmarca la anterior en la misma transacción y la audita); ausencia = no tocar y null explícito limpia los anulables. Campo fuera de la lista 22023; duplicado 23505; p_expected_updated_at distinto del actual PT409 (bloqueo optimista, con la fila ya bloqueada). Audita state_updated con juegos completos de old_data/new_data. Gemela de update_part_state y de update_vehicle_state. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. El vínculo proyecto de repuestos <-> unidad China (§3.1)
-- -----------------------------------------------------------------------------
-- Eso es cableado de código (una FK), no configuración. Nace nula en todas las filas (sin backfill):
-- los proyectos de hoy son de un vehículo USA o externos, y siguen igual.

ALTER TABLE "public"."part_projects"
    ADD COLUMN "china_unit_id" "uuid";

COMMENT ON COLUMN "public"."part_projects"."china_unit_id" IS 'La unidad China a la que se vincula el proyecto (docs/flujos-por-origen.md §3.1), o NULL. Única cuando no es nula (un proyecto por unidad). ON DELETE RESTRICT: una unidad con proyecto no se borra (delete_china_unit lo dice con un mensaje legible; la FK es la red). Excluyente con vehicle_id (CHECK) y sólo en un proyecto de kind = vehicle. Vincularla exige poder VER la unidad (trigger enforce_part_project_china_unit). vehicle_label y vin son la foto de la unidad al vincular, como con un vehículo.';

-- RESTRICT, a diferencia de vehicle_id (SET NULL): una unidad no va a la papelera ni se purga, y el
-- proyecto tiene piezas en camino y plata pagada. delete_china_unit cuenta antes de borrar.
ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_china_unit_id_fkey" FOREIGN KEY ("china_unit_id") REFERENCES "public"."china_units"("id") ON DELETE RESTRICT;

-- Un proyecto por unidad; los demás (china_unit_id NULL) no compiten.
CREATE UNIQUE INDEX "part_projects_china_unit_id_key" ON "public"."part_projects" USING "btree" ("china_unit_id") WHERE ("china_unit_id" IS NOT NULL);

-- Dos CHECK NUEVOS; el de B8 (part_projects_loose_sale_no_vehicle_chk) no se toca.
ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_vehicle_or_china_unit_chk" CHECK ((("vehicle_id" IS NULL) OR ("china_unit_id" IS NULL)));

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_china_unit_kind_chk" CHECK ((("kind" = 'vehicle'::"text") OR ("china_unit_id" IS NULL)));

COMMENT ON CONSTRAINT "part_projects_vehicle_or_china_unit_chk" ON "public"."part_projects" IS 'Un proyecto se vincula a un vehículo USA o a una unidad China, no a las dos (docs/flujos-por-origen.md §3.1).';
COMMENT ON CONSTRAINT "part_projects_china_unit_kind_chk" ON "public"."part_projects" IS 'Una venta suelta no tiene vehículo, y tampoco unidad (docs/flujos-por-origen.md §3.1).';

-- Dos comprobaciones al vincular, en este orden y en UNA función para que el orden no dependa de
-- cómo se llamen los disparadores:
--   1. La unidad tiene que ser VISIBLE PARA QUIEN ESCRIBE. SECURITY INVOKER a propósito: la consulta
--      pasa por la RLS de china_units de quien llama (china.unit.read, o la política aditiva de abajo
--      si la unidad ya está vinculada). «No existe» y «existe pero no la ves» dan el MISMO mensaje y
--      el MISMO SQLSTATE (42501): la acción no es un oráculo de existencia. Sin esto, la política
--      aditiva le abriría la unidad (cliente y teléfono) a cualquiera con parts.project.write que
--      conociera un uuid. Va primero: una unidad que no se ve no confirma ni que ya tiene proyecto.
--   2. Una unidad, un proyecto, con un mensaje legible (23505). Si quien escribe no puede leer el otro
--      proyecto, no lo ve y choca con el índice único (el 23505 crudo, que es el respaldo).
-- Sólo mira cuando china_unit_id cambia; quitar el vínculo siempre se puede. Quien corre como
-- postgres o service_role (BYPASSRLS) ve todas las unidades: el guardia protege la API de usuarios.

CREATE OR REPLACE FUNCTION "public"."enforce_part_project_china_unit"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.china_unit_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.china_unit_id is not distinct from old.china_unit_id then
    return new;
  end if;

  if not exists (select 1 from public.china_units u where u.id = new.china_unit_id) then
    raise exception 'No podés vincular esa unidad: no existe o no tenés acceso a ella.'
      using errcode = '42501';
  end if;

  if exists (
    select 1 from public.part_projects p
     where p.china_unit_id = new.china_unit_id and p.id <> new.id
  ) then
    raise exception 'Esa unidad ya tiene un proyecto de repuestos. Cada unidad tiene uno solo: abrí el que existe en vez de crear otro.'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_project_china_unit"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_project_china_unit"() IS 'Trigger de part_projects (BEFORE INSERT OR UPDATE OF china_unit_id): la unidad que se vincula tiene que ser visible para quien escribe, por la RLS de china_units (SECURITY INVOKER a propósito: una DEFINER saltearía esa RLS y la política aditiva de lectura le abriría la unidad a quien no la veía); «no existe» y «existe pero no la ves» dan el mismo mensaje y el mismo SQLSTATE (42501). Después, una unidad tiene un solo proyecto (23505 legible; el índice único part_projects_china_unit_id_key es el respaldo). Sólo mira cuando china_unit_id cambia; quitar el vínculo siempre se puede. docs/flujos-por-origen.md §3.1, §3.6.';

REVOKE ALL ON FUNCTION "public"."enforce_part_project_china_unit"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_project_china_unit"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_project_china_unit"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_project_china_unit"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_part_projects_china_unit" BEFORE INSERT OR UPDATE OF "china_unit_id" ON "public"."part_projects"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_project_china_unit"();

-- -----------------------------------------------------------------------------
-- 3. Tres políticas ADITIVAS de lectura (§3.6)
-- -----------------------------------------------------------------------------
-- Quien tiene parts.project.read lee la unidad, su historial y su transporte SÓLO si un proyecto la
-- vincula. Con eso part_projects_vehicle_status(), _china_unit_reached_state() y la vista
-- part_item_transport siguen siendo INVOKER y los llaman lectores de repuestos sin ser un oráculo
-- (el mismo diseño que "vehicle_transport: leer desde repuestos", B5). Son PERMISIVAS y suman a las de
-- hoy ("… : leer" por china.unit.read); no tocan la escritura. Sólo `authenticated`.
--
-- Qué se abre, dicho: la fila entera de la unidad (modelo, VIN, cliente y su celular, notas) de LA
-- unidad vinculada, y nada de ninguna otra. El proyecto ya guarda el cliente como dato propio
-- (part_projects.client_name y client_phone, que lee cualquiera con parts.project.read), así que no
-- se abre un dato nuevo de la persona; sí el VIN y las notas de la unidad. Ningún precio ni costo vive
-- en la unidad (§2.1). verify:leaks F32 lo mide: con proyecto sí, sin proyecto no, sin la clave no,
-- y ninguna de las tres escribe.

CREATE POLICY "china_units: leer desde repuestos" ON "public"."china_units" FOR SELECT TO "authenticated"
  USING (
    ( SELECT "public"."has_permission"('parts.project.read'::"text") )
    AND (EXISTS ( SELECT 1 FROM "public"."part_projects" "p" WHERE ("p"."china_unit_id" = "china_units"."id")))
  );

CREATE POLICY "china_unit_transport: leer desde repuestos" ON "public"."china_unit_transport" FOR SELECT TO "authenticated"
  USING (
    ( SELECT "public"."has_permission"('parts.project.read'::"text") )
    AND (EXISTS ( SELECT 1 FROM "public"."part_projects" "p" WHERE ("p"."china_unit_id" = "china_unit_transport"."unit_id")))
  );

CREATE POLICY "china_unit_state_history: leer desde repuestos" ON "public"."china_unit_state_history" FOR SELECT TO "authenticated"
  USING (
    ( SELECT "public"."has_permission"('parts.project.read'::"text") )
    AND (EXISTS ( SELECT 1 FROM "public"."part_projects" "p" WHERE ("p"."china_unit_id" = "china_unit_state_history"."unit_id")))
  );

COMMENT ON POLICY "china_units: leer desde repuestos" ON "public"."china_units" IS 'ADITIVA (C6, docs/flujos-por-origen.md §3.6): quien tiene parts.project.read lee la fila de una unidad China SÓLO si un proyecto de repuestos la vincula. Suma a "china_units: leer" (china.unit.read). No toca la escritura.';
COMMENT ON POLICY "china_unit_transport: leer desde repuestos" ON "public"."china_unit_transport" IS 'ADITIVA (C6, §3.6): quien tiene parts.project.read lee el transporte de una unidad SÓLO si un proyecto la vincula (la llegada estimada y el contenedor de la tarjeta del proyecto, y el transporte que un repuesto hereda). Suma a "china_unit_transport: leer". No toca la escritura.';
COMMENT ON POLICY "china_unit_state_history: leer desde repuestos" ON "public"."china_unit_state_history" IS 'ADITIVA (C6, §3.6): quien tiene parts.project.read lee el historial de fases de una unidad SÓLO si un proyecto la vincula (la fecha de llegada es la primera entrada a la fase marcada). Suma a "china_unit_state_history: leer". No toca la escritura.';

-- -----------------------------------------------------------------------------
-- 4. Una fase de Repuestos puede esperar a una fase de China (§3.2)
-- -----------------------------------------------------------------------------
-- La tercera de las columnas `wait_*` de las tablas de requisitos (E1 puso wait_vehicle_state_id).
-- RESTRICT, no CASCADE: la espera es configuración del OTRO flujo, y quien borra la fase esperada puede
-- no tener la clave para tocar la de Repuestos. El mensaje legible lo da delete_china_unit_state; la FK
-- es la red de abajo (un DELETE directo da 23503).

ALTER TABLE "public"."part_state_requirements"
  ADD COLUMN "wait_china_state_id" "uuid";

ALTER TABLE "public"."part_state_requirements"
  ADD CONSTRAINT "part_state_requirements_wait_china_state_id_fkey"
  FOREIGN KEY ("wait_china_state_id") REFERENCES "public"."china_unit_states"("id") ON DELETE RESTRICT;

-- E1 lo anunció: «cuando C6 agregue wait_china_state_id a las de repuestos, el CHECK pasa a
-- "exactamente una"». `kind = 'wait'` ⇔ EXACTAMENTE UNA columna wait_* no nula (§3.2). Mismo nombre
-- (los mensajes de un rechazo siguen diciendo "part_state_requirements_wait_check"). Todas las filas de
-- hoy lo cumplen: una espera a USA tiene wait_vehicle_state_id y las demás ninguna.
ALTER TABLE "public"."part_state_requirements"
  DROP CONSTRAINT "part_state_requirements_wait_check";
ALTER TABLE "public"."part_state_requirements"
  ADD CONSTRAINT "part_state_requirements_wait_check"
  CHECK ((("kind" = 'wait'::"text") = (num_nonnulls("wait_vehicle_state_id", "wait_china_state_id") = 1))
         AND (num_nonnulls("wait_vehicle_state_id", "wait_china_state_id") <= 1));

-- Una fase no espera dos veces a la misma fase de China (parcial: las demás filas no entran), y el
-- índice para el conteo de delete_china_unit_state y para el RESTRICT.
CREATE UNIQUE INDEX "part_state_requirements_state_wait_china_key"
  ON "public"."part_state_requirements" ("state_id", "wait_china_state_id")
  WHERE "wait_china_state_id" IS NOT NULL;
CREATE INDEX "part_state_requirements_wait_china_state_id_idx"
  ON "public"."part_state_requirements" ("wait_china_state_id")
  WHERE "wait_china_state_id" IS NOT NULL;

COMMENT ON COLUMN "public"."part_state_requirements"."kind" IS
  'document: document_type_id manda. field: field_key manda (catálogo: _part_state_requirement_fields()). wait: UNA de wait_vehicle_state_id (una fase del flujo de USA) o wait_china_state_id (una fase del flujo China) manda (docs/flujos-por-origen.md §3.2); la evalúa change_part_item_state (frena al entrar si el vehículo o la unidad del proyecto no llegó a esa fase).';
COMMENT ON COLUMN "public"."part_state_requirements"."wait_china_state_id" IS
  'Sólo kind = wait: la fase de china_unit_states que hay que esperar para entrar a esta fase. FK RESTRICT (la espera es configuración de otro flujo: no se borra la fase esperada, se jubila). Excluyente con wait_vehicle_state_id (CHECK). Sólo aplica al proyecto vinculado a una unidad China.';

-- -----------------------------------------------------------------------------
-- 5. «Llegó» para una unidad China, y la espera de un proyecto a su unidad (§3.3)
-- -----------------------------------------------------------------------------
-- La tabla de casos es la de B5 y E2 (_vehicle_reached_state, _part_item_reached_state), el mismo
-- orden:
--   hay entrada del historial A la fase Q ............ 'arrived' (aunque hoy esté en una final)
--   está EN Q (sin historial) ......................... 'passed'
--   está en una fase FINAL y nunca pisó Q ............. 'ended'  (no importa el orden)
--   está más adelante por sort_order en una NO final .. 'passed'
--   si no ............................................. 'pending'
-- La fecha (`reached_on`, sólo con 'arrived') es la PRIMERA entrada a ESA fase exacta, en el día de
-- Bolivia, nunca «esa o una posterior». Cero filas = «no aplica»: la unidad o la fase no existen (o
-- quien llama no la ve). Una unidad no va a la papelera: no hay filtro de papelera que escribir.
-- SECURITY INVOKER, como las otras dos: ve lo que la RLS de quien llama deja ver, así que puede tener
-- EXECUTE para authenticated (la llaman lectores INVOKER) sin ser un oráculo.

CREATE FUNCTION "public"."_china_unit_reached_state"("p_unit_id" "uuid", "p_state_id" "uuid")
RETURNS TABLE ("status" "text", "reached_on" "date", "ended_in" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT x.status,
         x.reached_on,
         CASE WHEN x.status = 'ended' THEN x.current_name END
    FROM (
      SELECT CASE
               WHEN h.first_at IS NOT NULL THEN 'arrived'
               WHEN u.current_state_id = q.id THEN 'passed'
               -- Terminó en una fase final sin haber pisado Q: no llegó. Va ANTES del orden, que
               -- sólo decide el «pasó» de las no finales.
               WHEN COALESCE(cs.is_final, false) THEN 'ended'
               WHEN cs.sort_order > q.sort_order THEN 'passed'
               ELSE 'pending'
             END AS status,
             (h.first_at AT TIME ZONE 'America/La_Paz')::date AS reached_on,
             cs.name AS current_name
        FROM public.china_units u
        JOIN public.china_unit_states q ON q.id = p_state_id
        LEFT JOIN public.china_unit_states cs ON cs.id = u.current_state_id
        LEFT JOIN LATERAL (
          SELECT min(hh.changed_at) AS first_at
            FROM public.china_unit_state_history hh
           WHERE hh.unit_id = u.id AND hh.to_state_id = q.id
        ) h ON true
       WHERE u.id = p_unit_id
    ) x
$$;

ALTER FUNCTION "public"."_china_unit_reached_state"("p_unit_id" "uuid", "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_reached_state"("p_unit_id" "uuid", "p_state_id" "uuid") IS 'Si una unidad China LLEGÓ a la fase p_state_id del flujo China (docs/flujos-por-origen.md §3.3): la misma regla y los mismos casos que _vehicle_reached_state, sobre china_units, china_unit_states y china_unit_state_history — arrived (entró alguna vez; reached_on es la primera entrada, en el día de Bolivia), passed (está en ella, o más adelante en una fase NO final), ended (terminó en una fase FINAL sin pasar por ella; ended_in es esa fase) o pending. Cumplen arrived y passed. Cero filas = no aplica: la unidad o la fase no existen. La usan part_projects_vehicle_status (con la fase de llegada de China) y la espera de un repuesto a su unidad (_project_china_wait). SECURITY INVOKER: ve lo que la RLS de quien llama deja ver.';

REVOKE ALL ON FUNCTION "public"."_china_unit_reached_state"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_reached_state"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_china_unit_reached_state"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_reached_state"("uuid", "uuid") TO "service_role";

-- Del lado de los repuestos: un proyecto espera a SU unidad. Cero filas = no aplica (el proyecto no
-- existe o no está vinculado a una unidad). INVOKER, como _project_vehicle_wait.
CREATE FUNCTION "public"."_project_china_wait"("p_project_id" "uuid", "p_china_state_id" "uuid")
RETURNS TABLE ("status" "text", "ended_in" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT r.status, r.ended_in
    FROM public.part_projects p
   CROSS JOIN LATERAL public._china_unit_reached_state(p.china_unit_id, p_china_state_id) r
   WHERE p.id = p_project_id
     AND p.china_unit_id IS NOT NULL
$$;

ALTER FUNCTION "public"."_project_china_wait"("p_project_id" "uuid", "p_china_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_project_china_wait"("p_project_id" "uuid", "p_china_state_id" "uuid") IS 'Si la unidad China del proyecto p_project_id llegó a la fase p_china_state_id (docs/flujos-por-origen.md §3.3): status y ended_in de _china_unit_reached_state(). Cero filas = la espera NO APLICA y se cumple sin mirar nada: el proyecto no existe, es externo, de venta suelta o de un vehículo USA (sin china_unit_id). Gemela de _project_vehicle_wait. La usan change_part_item_state (DEFINER, que ve todo) y part_project_waits. SECURITY INVOKER.';

REVOKE ALL ON FUNCTION "public"."_project_china_wait"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_project_china_wait"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_project_china_wait"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_project_china_wait"("uuid", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. Una unidad espera a sus repuestos: la cuenta real (§3.4)
-- -----------------------------------------------------------------------------
-- C2 dejó esta función respondiendo «no aplica» a todo (ninguna unidad tenía proyecto) y dijo que C6 la
-- reemplazaba «sin tocar nada más». Es la cuenta de _vehicle_parts_wait_facts (E2) con el vínculo de la
-- unidad: los repuestos EN CURSO (`surplus_at IS NULL`) del proyecto abierto vinculado a la unidad;
-- los `ended` (un «PERDIDO») no frenan; la espera se cumple cuando NINGUNO está `pending`. Misma
-- firma y mismas columnas: CREATE OR REPLACE conserva las ACL y se repiten igual. SIN GATE: es el
-- cálculo de change_china_unit_state (DEFINER); sin EXECUTE para authenticated.

CREATE OR REPLACE FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid")
RETURNS TABLE ("applies" boolean, "total" integer, "arrived" integer, "ended" integer, "pending" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH s AS (
    SELECT r.status
      FROM public.part_projects p
      JOIN public.part_items i ON i.project_id = p.id AND i.surplus_at IS NULL
      CROSS JOIN LATERAL public._part_item_reached_state(i.id, p_part_state_id) r
     WHERE p.china_unit_id = p_unit_id
       AND p.closed_at IS NULL
  )
  SELECT count(*) > 0,
         count(*)::integer,
         (count(*) FILTER (WHERE s.status IN ('arrived', 'passed')))::integer,
         (count(*) FILTER (WHERE s.status = 'ended'))::integer,
         (count(*) FILTER (WHERE s.status = 'pending'))::integer
    FROM s
$$;

ALTER FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_china_unit_parts_wait_facts"("p_unit_id" "uuid", "p_part_state_id" "uuid") IS 'La cuenta de una espera de una unidad China a sus repuestos (docs/flujos-por-origen.md §3.4): de los repuestos EN CURSO (surplus_at IS NULL) del proyecto abierto vinculado a p_unit_id, cuántos llegaron a la fase p_part_state_id (arrived o passed), cuántos terminaron sin llegar (ended: no frenan) y cuántos siguen pendientes. applies = false si la unidad no tiene proyecto, está cerrado o no tiene repuestos en curso: la espera no aplica y se cumple. Una sola fila. Desde C6 es la cuenta real (C2 la dejó respondiendo siempre «no aplica»). SIN GATE: es el cálculo de change_china_unit_state (DEFINER, que tiene que frenar aunque quien mueve la unidad no lea repuestos); por eso sólo la llaman funciones DEFINER y authenticated no tiene EXECUTE. El lector con el gate de quien mira es china_unit_waits. Gemela de _vehicle_parts_wait_facts.';

REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_china_unit_parts_wait_facts"("uuid", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. part_projects_vehicle_status(): la llegada, también de una unidad China (§3.5)
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261003200000 (E2). Devuelve una columna más, `flow` ('usa' | 'china' | NULL si el
-- proyecto no tiene vínculo): CREATE OR REPLACE no puede cambiar las columnas de una función que
-- devuelve TABLE, así que DROP + CREATE (§10.4), con las ACL de antes repetidas (el DROP se las
-- lleva). Nada depende de ella en pg_depend (el evaluador es LANGUAGE sql con cuerpo de texto).
--
-- LA REGLA, por vínculo:
--   · vehículo USA legible (existe y no está en la papelera) ... _vehicle_reached_state con la fase
--     marcada de USA. TAL CUAL: la rama no cambió ni una línea (el golden de B5).
--   · unidad China ................................................ _china_unit_reached_state con la
--     fase marcada de China. Una unidad no va a la papelera.
--   · externo, purgado o ilegible ................................ la fecha manual (vehicle_arrived_on).
--   · ninguna fase marcada en el flujo del vínculo ................ 'unconfigured'.
-- `phase_name` es la fase marcada del flujo del proyecto; un externo conserva la de USA, como hoy.
-- `eta` sale de vehicle_transport (USA) o china_unit_transport (China), sólo de lo legible.

DROP FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]);

CREATE FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "status" "text",
  "basis" "text",
  "arrived_on" "date",
  "eta" "date",
  "phase_name" "text",
  "ended_in" "text",
  "flow" "text"
)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  WITH mark AS (
    SELECT s.id, s.name
      FROM public.vehicle_states s
     WHERE s.counts_as_parts_arrival
  ),
  cmark AS (
    SELECT cs.id, cs.name
      FROM public.china_unit_states cs
     WHERE cs.counts_as_parts_arrival
  ),
  base AS (
    SELECT p.id AS project_id,
           p.vehicle_arrived_on,
           v.id AS vehicle_id,
           u.id AS unit_id
      FROM public.part_projects p
      LEFT JOIN public.vehicles v
             ON v.id = p.vehicle_id AND v.deleted_at IS NULL
      LEFT JOIN public.china_units u
             ON u.id = p.china_unit_id
     WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
  ),
  calc AS (
    SELECT b.project_id,
           b.vehicle_id,
           b.unit_id,
           b.vehicle_arrived_on,
           CASE WHEN b.unit_id IS NOT NULL THEN cm.name ELSE m.name END AS phase_name,
           CASE WHEN b.unit_id IS NOT NULL THEN cr.reached_on ELSE r.reached_on END AS reached_on,
           CASE WHEN b.unit_id IS NOT NULL THEN cr.ended_in ELSE r.ended_in END AS ended_in,
           CASE
             WHEN b.unit_id IS NOT NULL THEN
               CASE WHEN cm.id IS NULL THEN 'unconfigured' ELSE cr.status END
             WHEN b.vehicle_id IS NULL THEN
               CASE WHEN b.vehicle_arrived_on IS NOT NULL THEN 'arrived' ELSE 'pending' END
             WHEN m.id IS NULL THEN 'unconfigured'
             -- La regla común de §3.3 contra la fase de llegada.
             ELSE r.status
           END AS status
      FROM base b
      LEFT JOIN mark m ON true
      LEFT JOIN cmark cm ON true
      LEFT JOIN LATERAL public._vehicle_reached_state(b.vehicle_id, m.id) r ON true
      LEFT JOIN LATERAL public._china_unit_reached_state(b.unit_id, cm.id) cr ON true
  )
  SELECT c.project_id,
         c.status,
         CASE WHEN c.vehicle_id IS NULL AND c.unit_id IS NULL THEN 'manual' ELSE 'history' END,
         CASE
           WHEN c.vehicle_id IS NULL AND c.unit_id IS NULL THEN c.vehicle_arrived_on
           ELSE c.reached_on
         END,
         COALESCE(t.eta, ct.eta),
         c.phase_name,
         CASE WHEN c.status = 'ended' THEN c.ended_in END,
         CASE WHEN c.unit_id IS NOT NULL THEN 'china' WHEN c.vehicle_id IS NOT NULL THEN 'usa' END
    FROM calc c
    LEFT JOIN public.vehicle_transport t ON t.vehicle_id = c.vehicle_id
    LEFT JOIN public.china_unit_transport ct ON ct.unit_id = c.unit_id
$$;

ALTER FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) IS 'La llegada del vehículo (o de la unidad China) de cada proyecto de repuestos (§8 de docs/repuestos-y-flujos.md, §3.5 de docs/flujos-por-origen.md), acotada a los ids que se le pasan. status: arrived (hay fecha), passed (está en la fase marcada, o más adelante en una fase NO final, sin haberla pisado: llegó sin fecha registrada), ended (terminó en una fase FINAL sin haber pisado nunca la de llegada: no llegó; ended_in trae el nombre de esa fase), pending, unconfigured (ninguna fase marcada en el flujo del vínculo). flow: usa (vehículo vinculado y legible), china (unidad vinculada) o NULL (externo, purgado, ilegible o venta suelta). Vehículo USA legible (no en la papelera): la regla es la de _vehicle_reached_state() contra la fase con vehicle_states.counts_as_parts_arrival; unidad China: la de _china_unit_reached_state() contra china_unit_states.counts_as_parts_arrival; la fecha es la PRIMERA entrada del historial a esa fase, en el día de Bolivia, nunca «esa o una posterior». Externo, purgado o ilegible: la fecha manual part_projects.vehicle_arrived_on. eta = vehicle_transport.eta o china_unit_transport.eta de lo legible. El requisito project.vehicle_arrived se cumple con arrived o passed, nunca con ended. SECURITY INVOKER: sólo devuelve lo que la RLS de quien llama deja ver; el filtro de la papelera está escrito en el cuerpo para que dé lo mismo cuando la llama el evaluador de change_part_item_state (que corre como postgres).';

REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. La rama China en lo que ya existe (Repuestos y China)
-- -----------------------------------------------------------------------------
-- Cada función parte de su cuerpo vigente en `main` (§10.2) y recibe lo mínimo para China:
-- china-parts-bodies.test.ts fija línea por línea qué conserva, qué quita y qué agrega cada una. Ninguna
-- está en producción (la tanda de flujos tampoco), pero la forma de garantizar que el comportamiento
-- para un proyecto de un vehículo USA no cambió es la de E2 y C5.

-- part_project_waits(): las esperas de un proyecto a SU vehículo o a SU unidad (E2 + C6). Mismas
-- columnas: CREATE OR REPLACE conserva las ACL y se repiten igual.
CREATE OR REPLACE FUNCTION "public"."part_project_waits"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "status" "text",
  "ended_in" "text",
  "label" "text"
)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT p.id,
         r.id,
         r.state_id,
         r.wait_vehicle_state_id,
         vs.name,
         r.is_blocking,
         w.status,
         w.ended_in,
         public._vehicle_wait_label(vs.name, w.status, w.ended_in)
    FROM public.part_projects p
    JOIN public.part_state_requirements r ON r.kind = 'wait'
    JOIN public.vehicle_states vs ON vs.id = r.wait_vehicle_state_id
   CROSS JOIN LATERAL public._project_vehicle_wait(p.id, r.wait_vehicle_state_id) w
   WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
  -- C6 (docs/flujos-por-origen.md §3.2, §3.3): las esperas a una fase de CHINA. Un proyecto está
  -- vinculado a un vehículo USA o a una unidad, nunca a las dos, así que a cada proyecto le aplica a
  -- lo sumo una de las dos mitades. `wait_state_id` es la fase esperada del flujo que corresponda; el
  -- texto del motivo es el mismo de siempre («Vehículo en «X»»).
  UNION ALL
  SELECT p.id,
         r.id,
         r.state_id,
         r.wait_china_state_id,
         cs.name,
         r.is_blocking,
         w.status,
         w.ended_in,
         public._vehicle_wait_label(cs.name, w.status, w.ended_in)
    FROM public.part_projects p
    JOIN public.part_state_requirements r ON r.kind = 'wait'
    JOIN public.china_unit_states cs ON cs.id = r.wait_china_state_id
   CROSS JOIN LATERAL public._project_china_wait(p.id, r.wait_china_state_id) w
   WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
$$;

COMMENT ON FUNCTION "public"."part_project_waits"("p_project_ids" "uuid"[]) IS 'Las esperas de los proyectos de repuestos que se le pasan a SU vehículo o a SU unidad China (docs/flujos-por-origen.md §3.3): por proyecto y por requisito kind = wait de las fases de repuestos que APLICA (el proyecto tiene un vehículo que se puede leer, o una unidad China), la fase de repuestos que la lleva (state_id), la fase esperada de USA o de China (wait_state_id), si bloquea, el estado de «llegó» (arrived, passed, ended, pending; cumplen arrived y passed) y el texto del motivo. Una espera que no aplica no devuelve fila. SECURITY INVOKER: la RLS de quien llama recorta proyectos, vehículos y unidades (la aditiva "…: leer desde repuestos" deja leer la unidad vinculada). Acotada a los ids que se le pasan.';

REVOKE ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) TO "service_role";

-- change_part_item_state(): la espera a una fase de China, una inserción sobre el cuerpo de E2.
CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(
  "p_item_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item           public.part_items;
  v_dest           public.part_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_docs   text;
  v_missing_fields text;
  v_missing_waits  text;
  v_missing_china_waits text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos del mismo ítem
  -- se serializan acá, y el segundo relee el ítem ya movido.
  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'Repuesto no encontrado';
  end if;

  -- PT409 (HTTP 409): otro movimiento (u otra pestaña) ganó. NO es 40001:
  -- PostgREST reintenta toda transacción que termina en 40001 y un
  -- p_expected_state_id viejo no se resuelve solo (la petición quedaba colgada
  -- 60 s). Ver la cabecera de esta migración.
  if p_expected_state_id is not null
     and v_item.current_state_id is distinct from p_expected_state_id then
    raise exception
      'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = 'PT409';
  end if;

  select * into v_dest from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.part_state_transitions t
     where t.from_state_id = v_item.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§4.3). Sin filas = cualquiera con la clave; con
  -- filas = además uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.part_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.part_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover repuestos hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DOCUMENTOS (B6) — la cuenta real, con las MISMAS reglas que
  -- change_vehicle_state (A5b): un requisito se cumple si la cantidad de
  -- archivos APROBADOS, VIVOS, del tipo pedido y de un formato admitido está entre
  -- min_files y max_files. Subido-sin-aprobar no cuenta; pasarse del tope también
  -- deja el requisito sin cumplir. Un archivo con mime_type NULL cuenta para
  -- CUALQUIER lista de formatos: no se lo excluye por falta de dato, sólo si su
  -- mime_type está presente Y no está en la lista.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (req.allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.part_state_requirements req
      join public.part_document_types dt on dt.id = req.document_type_id
      left join public.part_item_documents pd
             on pd.item_id = p_item_id
            and pd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Misma prioridad que en vehículos cuando varias faltas aplican a la
             -- vez: tope excedido, después formato, después cantidad.
             when max_files is not null and n_matching > max_files
               then format(' (hay %s, máx. %s)', n_matching, max_files)
             when allowed_mime_types is not null
               then format(' (sólo %s)', array_to_string(allowed_mime_types, '/'))
             when min_files > 1
               then format(' (%s de %s)', n_matching, min_files)
             else ''
           end,
           ', ' order by doc_name
         )
    into v_missing_docs
    from doc_reqs
   where n_matching < min_files or (max_files is not null and n_matching > max_files);

  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no
  -- bloquea (no hay etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._part_item_field_is_set(p_item_id, req.field_key);

  -- ESPERAS (E2, docs/flujos-por-origen.md §3.2, §3.3): el destino puede esperar a una fase
  -- de USA. Se cumple cuando el vehículo del proyecto de este repuesto LLEGÓ a ella (la
  -- regla común de _vehicle_reached_state: entró alguna vez, está en ella o más adelante
  -- en una fase no final; terminar en una final sin pasar por ella NO es llegar). No aplica
  -- —se cumple sin mirar nada— si el proyecto es externo, es una venta suelta o su
  -- vehículo ya no se puede leer (papelera o purgado). Corre como DEFINER y ve todo.
  -- Va ANTES de los tres mensajes de siempre, que no cambian.
  select string_agg(
           public._vehicle_wait_label(vs.name, w.status, w.ended_in),
           ', ' order by vs.name
         )
    into v_missing_waits
    from public.part_state_requirements req
    join public.vehicle_states vs on vs.id = req.wait_vehicle_state_id
   cross join lateral public._project_vehicle_wait(v_item.project_id, req.wait_vehicle_state_id) w
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'wait'
     and w.status in ('pending', 'ended');

  -- C6 (docs/flujos-por-origen.md §3.2, §3.3): el destino también puede esperar a una fase de CHINA. Se
  -- cumple cuando la unidad del proyecto de este repuesto LLEGÓ a ella (la regla común de
  -- _china_unit_reached_state). No aplica —se cumple sin mirar nada— si el proyecto no está vinculado
  -- a una unidad (es de un vehículo USA, externo o una venta suelta). Un proyecto tiene UN vínculo,
  -- así que a lo sumo aplica una de las dos esperas (a USA o a China) y las dos listas no se mezclan.
  select string_agg(
           public._vehicle_wait_label(cs.name, w.status, w.ended_in),
           ', ' order by cs.name
         )
    into v_missing_china_waits
    from public.part_state_requirements req
    join public.china_unit_states cs on cs.id = req.wait_china_state_id
   cross join lateral public._project_china_wait(v_item.project_id, req.wait_china_state_id) w
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'wait'
     and w.status in ('pending', 'ended');

  if v_missing_china_waits is not null then
    v_missing_waits := coalesce(v_missing_waits || ', ', '') || v_missing_china_waits;
  end if;

  if v_missing_waits is not null then
    if v_missing_docs is not null and v_missing_fields is not null then
      raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_fields, v_missing_waits;
    elsif v_missing_docs is not null then
      raise exception 'Faltan documentos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_docs, v_missing_waits;
    elsif v_missing_fields is not null then
      raise exception 'Faltan datos obligatorios para "%": %. Faltan esperas obligatorias: %', v_dest.name, v_missing_fields, v_missing_waits;
    else
      raise exception 'Faltan esperas obligatorias para "%": %', v_dest.name, v_missing_waits;
    end if;
  end if;

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  select name into v_from_name from public.part_states where id = v_item.current_state_id;

  update public.part_items
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_state_changed', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('state_id', v_item.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'project_id', v_item.project_id)
  );
end;
$$;

COMMENT ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UN repuesto a otra fase del flujo de repuestos. Secuencia de §2.2 con los códigos de change_vehicle_state (destino inexistente, inactivo, transición inexistente y requisitos: los mismos mensajes, P0001): sesión y bloqueo; parts.item.advance (42501); el ítem FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino (documentos: la cuenta de archivos aprobados, vivos y de formato admitido de part_item_documents entre min_files y max_files, con las mismas reglas que change_vehicle_state — un mime_type NULL cuenta —; datos: _part_item_field_is_set). Después, en la misma transacción: UPDATE de current_state_id, part_item_state_history con la nota y auditoría part_item_state_changed. Sin notificación (§13). Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: parts.item.advance. docs/repuestos-y-flujos.md §2.2, §4.3, §6.8. E2 (docs/flujos-por-origen.md §3.2, §3.3): además evalúa las esperas bloqueantes del destino (kind = wait) a una fase de USA: el vehículo del proyecto del repuesto tiene que haber llegado a ella (_vehicle_reached_state); no aplica a un proyecto externo, de venta suelta o con el vehículo ilegible. C6: también las esperas a una fase de CHINA (wait_china_state_id): la unidad del proyecto tiene que haber llegado a ella (_china_unit_reached_state); no aplica a un proyecto que no esté vinculado a una unidad. Van antes de los tres mensajes de documentos y datos, que no cambian. change_part_items_state la llama por ítem, así que el lote la evalúa igual.';

REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "service_role";

-- La bitácora nombra una espera a China: «Espera a «X» de China», sólo una inserción en cada una.
CREATE OR REPLACE FUNCTION "public"."set_part_state_requirement_blocking"(
  "p_id" "uuid",
  "p_is_blocking" boolean
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  if v_old.is_blocking = p_is_blocking then
    return;  -- sin cambio real ⇒ sin fila
  end if;

  select name into v_state_name from public.part_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de USA' into v_doc_name
      from public.vehicle_states ox where ox.id = v_old.wait_vehicle_state_id;
    if v_old.wait_china_state_id is not null then
      select 'Espera a «' || ox.name || '» de China' into v_doc_name
        from public.china_unit_states ox where ox.id = v_old.wait_china_state_id;
    end if;
  else
    select name into v_doc_name from public.part_document_types where id = v_old.document_type_id;
  end if;

  update public.part_state_requirements
     set is_blocking = p_is_blocking
   where id = p_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values
    ('state_requirement_updated', auth.uid(), 'part_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', v_old.is_blocking),
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'is_blocking', p_is_blocking));
end;
$$;

COMMENT ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) IS 'Togglea part_state_requirements.is_blocking y audita state_requirement_updated con un nombre legible (documento, dato o espera a una fase de USA o de China, nunca NULL). Sin cambio real no escribe ni audita. Inexistente 23503. Gemela de set_state_requirement_blocking. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) FROM "anon";
GRANT ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_part_state_requirement_blocking"("p_id" "uuid", "p_is_blocking" boolean) TO "service_role";

CREATE OR REPLACE FUNCTION "public"."remove_part_state_requirement"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old        record;
  v_state_name text;
  v_doc_name   text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select * into v_old from public.part_state_requirements where id = p_id;
  if not found then
    raise exception 'El requisito % no existe.', p_id using errcode = '23503';
  end if;

  select name into v_state_name from public.part_states where id = v_old.state_id;

  if v_old.kind = 'field' then
    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_old.field_key;
  elsif v_old.kind = 'wait' then
    -- E1: una espera se nombra por la fase del otro flujo que espera.
    select 'Espera a «' || ox.name || '» de USA' into v_doc_name
      from public.vehicle_states ox where ox.id = v_old.wait_vehicle_state_id;
    if v_old.wait_china_state_id is not null then
      select 'Espera a «' || ox.name || '» de China' into v_doc_name
        from public.china_unit_states ox where ox.id = v_old.wait_china_state_id;
    end if;
  else
    select name into v_doc_name from public.part_document_types where id = v_old.document_type_id;
  end if;

  -- Antes del delete: después la fila ya no se puede leer.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_requirement_deleted', auth.uid(), 'part_state_requirements', p_id,
     jsonb_build_object(
       'name', coalesce(v_doc_name, v_old.field_key, '?') || ' → ' || coalesce(v_state_name, '?'),
       'state_id', v_old.state_id, 'state_name', v_state_name,
       'document_type_id', v_old.document_type_id, 'document_type_name', v_doc_name,
       'is_blocking', v_old.is_blocking,
       'notes', v_old.notes));

  delete from public.part_state_requirements where id = p_id;
end;
$$;

COMMENT ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") IS 'Borra un part_state_requirements y audita state_requirement_deleted con un nombre legible (documento, dato o espera a una fase de USA o de China, nunca NULL). El insert de auditoría va ANTES del delete. Inexistente 23503. Gemela de remove_state_requirement. Gate: flows.parts.write.';

REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_part_state_requirement"("p_id" "uuid") TO "service_role";

-- add_part_state_wait(): la fase esperada puede ser de USA o de China (misma firma, ver la cabecera).
CREATE OR REPLACE FUNCTION "public"."add_part_state_wait"(
  "p_state_id" "uuid",
  "p_wait_state_id" "uuid",
  "p_is_blocking" boolean DEFAULT false,
  "p_notes" "text" DEFAULT NULL::"text"
) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_state_name text;
  v_wait_name  text;
  v_is_china   boolean := false;
  v_label      text;
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  select name into v_state_name from public.part_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  select name into v_wait_name from public.vehicle_states where id = p_wait_state_id;
  if not found then
    -- C6: la fase esperada puede ser de CHINA. p_wait_state_id es un uuid (no está en las dos tablas):
    -- se resuelve a qué flujo pertenece mirando china_unit_states cuando no es de USA. Si no existe en
    -- ninguna, el rechazo de abajo es el de siempre. FOUND queda en lo que dio la última búsqueda.
    select name into v_wait_name from public.china_unit_states where id = p_wait_state_id;
    v_is_china := found;
  end if;
  if not found then
    raise exception 'La fase % del flujo USA no existe.', p_wait_state_id
      using errcode = '23503';
  end if;

  v_label := 'Espera a «' || v_wait_name || '» de ' || case when v_is_china then 'China' else 'USA' end;

  if exists (select 1 from public.part_state_requirements
              where state_id = p_state_id
                and (wait_vehicle_state_id = p_wait_state_id or wait_china_state_id = p_wait_state_id)) then
    raise exception '«%» de % ya es una espera de «%».', v_wait_name,
      case when v_is_china then 'China' else 'USA' end, v_state_name
      using errcode = '23505';
  end if;

  if v_is_china then
    insert into public.part_state_requirements
      (state_id, kind, wait_china_state_id, is_blocking, notes, created_by)
    values
      (p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
    returning id into v_id;
  else
    insert into public.part_state_requirements
      (state_id, kind, wait_vehicle_state_id, is_blocking, notes, created_by)
    values
      (p_state_id, 'wait', p_wait_state_id, coalesce(p_is_blocking, false), v_notes, auth.uid())
    returning id into v_id;
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'part_state_requirements', v_id,
     jsonb_build_object(
       'name', v_label || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', 'wait',
       'wait_state_id', p_wait_state_id,
       'wait_state_name', v_wait_name,
       'wait_flow', case when v_is_china then 'China' else 'USA' end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes));

  return v_id;
end;
$$;

COMMENT ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de Repuestos una espera (part_state_requirements, kind = wait) a una fase del flujo de USA o del flujo China y audita state_requirement_created con nombre legible (wait_flow = USA | China). La fase esperada se resuelve por id: vehicle_states primero y, si no está, china_unit_states; un id que no existe en ninguna da el 23503 de siempre. Autenticado y no bloqueado, gate has_permission(flows.parts.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. La evalúa change_part_item_state (frena al entrar mientras el vehículo —o la unidad— del proyecto no haya llegado a la fase esperada). Gemela de add_vehicle_state_wait. docs/flujos-por-origen.md §3.2.';

REVOKE ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") TO "service_role";

-- delete_china_unit_state(): cuenta las fases de Repuestos que la esperan (lo que C2 dejó marcado).
CREATE OR REPLACE FUNCTION "public"."delete_china_unit_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_unit_count         integer;
  v_history_count      integer;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_wait_count         integer;
  v_wait_names         text;
  v_extra_roles        jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar el flujo China.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.china_unit_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_unit_count
    from public.china_units where current_state_id = p_id;
  if v_unit_count > 0 then
    raise exception 'No se puede borrar «%»: % unidad(es) están en esta fase ahora mismo.',
      v_old.name, v_unit_count using errcode = '23514';
  end if;

  select count(distinct unit_id) into v_history_count
    from public.china_unit_state_history
   where from_state_id = p_id or to_state_id = p_id;
  if v_history_count > 0 then
    raise exception 'No se puede borrar «%»: % unidad(es) la tienen en su historial.',
      v_old.name, v_history_count using errcode = '23514';
  end if;

  -- C6 (docs/flujos-por-origen.md §3.2): una fase que otro flujo ESPERA no se borra. La FK de
  -- part_state_requirements.wait_china_state_id es RESTRICT y daría un 23503 crudo; acá se cuenta y se
  -- dice cuál es. No cascadea: la espera es configuración del otro flujo y quien borra esta fase
  -- puede no tener la clave para tocarla.
  select count(*), string_agg('«' || ow.name || '»', ', ' order by ow.name)
    into v_wait_count, v_wait_names
    from public.part_state_requirements wr
    join public.part_states ow on ow.id = wr.state_id
   where wr.wait_china_state_id = p_id;
  if v_wait_count = 1 then
    raise exception 'No se puede borrar «%»: la fase % del flujo Repuestos espera a ésta. Quitá esa espera o jubilá esta fase.',
      v_old.name, v_wait_names using errcode = '23514';
  elsif v_wait_count > 1 then
    raise exception 'No se puede borrar «%»: % fases del flujo Repuestos esperan a ésta (%). Quitá esas esperas o jubilá esta fase.',
      v_old.name, v_wait_count, v_wait_names using errcode = '23514';
  end if;

  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, toda unidad nueva entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.china_unit_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.china_unit_state_requirements
   where state_id = p_id;

  select coalesce(jsonb_agg(r.name order by r.name), '[]'::jsonb)
    into v_extra_roles
    from public.china_unit_state_allowed_roles g
    join public.roles r on r.id = g.role_id
   where g.state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer, y los
  -- conteos de lo que se va en cascada tampoco (mismo orden y mismas claves que
  -- delete_part_state). Los roles concedidos quedan por nombre.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'china_unit_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count,
       'extra_roles', v_extra_roles));

  delete from public.china_unit_states where id = p_id;
end;
$$;

COMMENT ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") IS 'Borra de verdad una china_unit_states y audita state_deleted (target_table china_unit_states). Rechaza con 23514 y un mensaje legible si hay unidades paradas en la fase, si hay unidades que la tienen en su historial, si una fase del flujo Repuestos la espera (C6: la FK de part_state_requirements.wait_china_state_id es RESTRICT) o si es la fase inicial (en ese orden, como delete_part_state). Transiciones, requisitos y concesiones de rol se van en CASCADE (las FK lo hacen); sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría porque después del delete ya no se pueden releer. Las FK de china_units y del historial hacia china_unit_states son RESTRICT: una unidad nunca se va con su fase. FOR UPDATE antes de chequear nada. Gemela de delete_part_state. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit_state"("p_id" "uuid") TO "service_role";

-- delete_china_unit(): una unidad con proyecto de repuestos no se borra (§2.5).
CREATE OR REPLACE FUNCTION "public"."delete_china_unit"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old       record;
  v_history   integer;
  v_documents integer;
  v_projects  integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('china.unit.write') then
    raise exception 'No tenés permiso para borrar unidades China.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de contar: dos borrados simultáneos se serializan y un movimiento
  -- que entra mientras tanto no se cuela entre el conteo y el delete.
  select u.id, u.model_label, u.client_name, u.vin, u.quote_id, u.current_state_id
    into v_old
    from public.china_units u
   where u.id = p_id
     for update;
  if not found then
    raise exception 'La unidad % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  -- Sólo se borra una unidad que no se movió: su historial es el de su alta (una entrada).
  select count(*) into v_history
    from public.china_unit_state_history h
   where h.unit_id = p_id;
  if v_history > 1 then
    raise exception 'No se puede borrar la unidad «%»: ya se movió de fase (% %). Seguí su flujo hasta una fase final.',
      v_old.model_label, v_history - 1,
      case when v_history - 1 = 1 then 'movimiento' else 'movimientos' end
      using errcode = '23514';
  end if;

  -- Ni se borra una unidad con documentos (C5, §2.5): son evidencia, y los de borrado suave
  -- también cuentan (la fila y el archivo se conservan).
  select count(*) into v_documents
    from public.china_unit_documents d
   where d.unit_id = p_id;
  if v_documents > 0 then
    raise exception 'No se puede borrar la unidad «%»: tiene % %. Los documentos son respaldo y se conservan; seguí su flujo hasta una fase final.',
      v_old.model_label, v_documents,
      case when v_documents = 1 then 'documento' else 'documentos' end
      using errcode = '23514';
  end if;

  -- Ni se borra una unidad con un proyecto de repuestos (C6, §2.5): tiene piezas en camino y plata
  -- pagada. La FK RESTRICT de part_projects.china_unit_id es la red; acá se dice el motivo.
  select count(*) into v_projects
    from public.part_projects pp
   where pp.china_unit_id = p_id;
  if v_projects > 0 then
    raise exception 'No se puede borrar la unidad «%»: tiene un proyecto de repuestos. Las piezas y los pagos del proyecto dependen de ella; seguí su flujo hasta una fase final.',
      v_old.model_label using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('china_unit_deleted', auth.uid(), 'china_units', p_id,
     jsonb_build_object(
       'name', v_old.model_label,
       'client_name', v_old.client_name,
       'vin', v_old.vin,
       'quote_id', v_old.quote_id,
       'state_id', v_old.current_state_id));

  begin
    delete from public.china_units where id = p_id;
  exception when foreign_key_violation then
    -- Cualquier otro dato que dependa de la unidad y que esta función no conozca: la FK lo frena.
    raise exception 'No se puede borrar la unidad «%»: todavía tiene datos que dependen de ella.',
      v_old.model_label using errcode = '23514';
  end;
end;
$$;

COMMENT ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") IS 'Borra de verdad una unidad China y audita china_unit_deleted. Sólo si no tiene más historial que el de su alta (23514, con el número de movimientos), ningún documento (C5: 23514, con la cantidad; los de borrado suave también cuentan) y ningún proyecto de repuestos (C6: 23514; la FK RESTRICT de part_projects.china_unit_id es la red). Su transporte e historial se van en CASCADE. Borrar devuelve su lugar a la venta: la cota cuenta las unidades que existen. Es la única puerta: china_units no tiene política ni GRANT de DELETE. FOR UPDATE antes de contar. Gate: china.unit.write. docs/flujos-por-origen.md §2.5.';

REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_china_unit"("p_id" "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 9. Viajar juntos con una unidad (§5.4)
-- -----------------------------------------------------------------------------
-- `transport_follows = 'vehicle'` ya existe (T2) y su significado se extiende: el repuesto usa el
-- transporte del vehículo de su proyecto —vehicle_transport si es USA, china_unit_transport si es
-- China—. El CHECK de las seis columnas vacías no cambia.

-- La vista: las seis columnas RESUELTAS y de dónde salen (`source`: own | usa | china | missing). CREATE
-- OR REPLACE VIEW (mismas columnas, mismos tipos, mismo orden). Un proyecto tiene UN vínculo, así que a
-- lo sumo uno de los dos LEFT JOIN trae fila. La unidad no va a la papelera: no hay filtro que escribir.
CREATE OR REPLACE VIEW "public"."part_item_transport" WITH ("security_invoker" = 'on') AS
SELECT
  i."id"                 AS "item_id",
  i."project_id"         AS "project_id",
  i."current_state_id"   AS "current_state_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."carrier_company_id", ct."carrier_company_id") ELSE i."carrier_company_id" END
                         AS "carrier_company_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."origin_port_id", ct."origin_port_id") ELSE i."origin_port_id" END
                         AS "origin_port_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."destination_port_id", ct."destination_port_id") ELSE i."destination_port_id" END
                         AS "destination_port_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."container_number", ct."container_number") ELSE i."container_number" END
                         AS "container_number",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."departed_at", ct."departed_at") ELSE i."departed_at" END
                         AS "departed_at",
  CASE WHEN i."transport_follows" = 'vehicle' THEN COALESCE(t."eta", ct."eta") ELSE i."eta" END
                         AS "eta",
  CASE
    WHEN i."transport_follows" = 'own' THEN 'own'
    WHEN t."vehicle_id" IS NOT NULL THEN 'usa'
    WHEN ct."unit_id" IS NOT NULL THEN 'china'
    ELSE 'missing'
  END                    AS "source"
FROM "public"."part_items" i
LEFT JOIN "public"."part_projects" p
       ON p."id" = i."project_id" AND i."transport_follows" = 'vehicle'
LEFT JOIN "public"."vehicle_transport" t
       ON t."vehicle_id" = p."vehicle_id"
      AND NOT EXISTS (
        SELECT 1 FROM "public"."vehicles" v
         WHERE v."id" = p."vehicle_id" AND v."deleted_at" IS NOT NULL)
LEFT JOIN "public"."china_unit_transport" ct
       ON ct."unit_id" = p."china_unit_id";

COMMENT ON VIEW "public"."part_item_transport" IS
  'El transporte EFECTIVO de cada repuesto (docs/flujos-por-origen.md §5.4): naviera, puerto de origen, puerto de destino, contenedor, salida y llegada estimada, resueltos, y de dónde salen (source: own = del propio repuesto, usa = del vehículo USA de su proyecto, china = de la unidad China de su proyecto (C6), missing = viaja con el vehículo y no hay de dónde leer: vínculo purgado, vehículo en la papelera, sin transporte cargado, o quien lee no puede verlo). Un proyecto tiene un solo vínculo, así que a lo sumo uno de los dos transportes aplica. security_invoker: manda la RLS de quien mira (part_items y las políticas de lectura de vehicle_transport y de china_unit_transport, incluidas las aditivas de repuestos); el filtro de la papelera del vehículo está escrito en el cuerpo para que dé lo mismo cuando la lee el evaluador de requisitos, que corre como postgres (una unidad no va a la papelera). La leen el evaluador de item.*, part_container_groups, parts_contact_names y la pantalla.';

REVOKE ALL ON TABLE "public"."part_item_transport" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_item_transport" FROM "anon";
REVOKE ALL ON TABLE "public"."part_item_transport" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_item_transport" TO "authenticated";
GRANT ALL ON TABLE "public"."part_item_transport" TO "service_role";

-- El trigger: pasar a `vehicle` exige un proyecto con vehículo O con unidad, y separar copia el
-- transporte vigente de cualquiera de los dos. Cuerpo vigente: 20261003170000 (T2).
CREATE OR REPLACE FUNCTION "public"."enforce_part_item_transport_follows"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_new_vehicle uuid;
  v_t           record;
  v_all_empty   boolean;
begin
  v_all_empty := new.carrier_company_id is null
             and new.origin_port_id is null
             and new.destination_port_id is null
             and new.container_number is null
             and new.departed_at is null
             and new.eta is null;

  -- 1. Un repuesto que viaja con el vehículo y cambia de proyecto se separa: cada
  --    vehículo tiene UN solo proyecto de repuestos (enforce_part_project_vehicle_unique),
  --    así que otro proyecto es de otro vehículo o de ninguno (la venta suelta del
  --    stock), y ya no viaja con aquél. Se lleva el transporte que tenía (la vista,
  --    todavía con el proyecto viejo).
  if tg_op = 'UPDATE'
     and old.transport_follows = 'vehicle'
     and new.transport_follows = 'vehicle'
     and new.project_id is distinct from old.project_id then
    new.transport_follows := 'own';
    select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source in ('usa', 'china');
    if found then
      new.carrier_company_id   := v_t.carrier_company_id;
      new.origin_port_id       := v_t.origin_port_id;
      new.destination_port_id  := v_t.destination_port_id;
      new.container_number     := v_t.container_number;
      new.departed_at          := v_t.departed_at;
      new.eta                  := v_t.eta;
    end if;
    return new;
  end if;

  -- 2. Pasar a `vehicle`: sólo con un proyecto que tenga vehículo, y vaciando las
  --    seis columnas propias en la misma escritura.
  if new.transport_follows = 'vehicle'
     and (tg_op = 'INSERT' or old.transport_follows is distinct from 'vehicle') then
    select coalesce(p.vehicle_id, p.china_unit_id) into v_new_vehicle from public.part_projects p where p.id = new.project_id;
    if v_new_vehicle is null then
      raise exception 'Este proyecto no tiene vehículo con el que viajar.'
        using errcode = '23514',
              hint = 'Sólo un proyecto con un vehículo del sistema puede tener repuestos que viajan con él (no uno externo ni una venta suelta).';
    end if;
    new.carrier_company_id  := null;
    new.origin_port_id      := null;
    new.destination_port_id := null;
    new.container_number    := null;
    new.departed_at         := null;
    new.eta                 := null;
    return new;
  end if;

  -- 3. Volver a `own` («separarlo»): si quien escribe no mandó transporte propio,
  --    se parte de lo que el repuesto venía usando, el del vehículo.
  if tg_op = 'UPDATE'
     and old.transport_follows = 'vehicle'
     and new.transport_follows = 'own'
     and v_all_empty then
    select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source in ('usa', 'china');
    if found then
      new.carrier_company_id   := v_t.carrier_company_id;
      new.origin_port_id       := v_t.origin_port_id;
      new.destination_port_id  := v_t.destination_port_id;
      new.container_number     := v_t.container_number;
      new.departed_at          := v_t.departed_at;
      new.eta                  := v_t.eta;
    end if;
  end if;

  return new;
end;
$$;

COMMENT ON FUNCTION "public"."enforce_part_item_transport_follows"() IS
  'Trigger de part_items (BEFORE INSERT OR UPDATE OF transport_follows, project_id): pasar a vehicle exige un proyecto con vehículo USA o con unidad China (23514, «Este proyecto no tiene vehículo con el que viajar.») y vacía las seis columnas de transporte propias; volver a own copia el transporte vigente del vehículo o de la unidad (la vista part_item_transport, source = usa o china) si quien escribe no mandó transporte propio; mover un repuesto que viaja con su vehículo o su unidad a otro proyecto (cada uno tiene uno solo: otro vehículo o unidad, o ninguno) lo separa con la misma copia. DEFINER para no depender de que quien escribe lea el proyecto, el vehículo o la unidad. No se llama por la API. docs/flujos-por-origen.md §5.4.';

REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() TO "service_role";

-- parts_contact_names(): también la naviera que un repuesto hereda de una unidad. Una sola línea
-- cambia: `source = 'usa'` pasa a `source in ('usa', 'china')`.
CREATE OR REPLACE FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[])
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  -- Sólo empresas que algún repuesto referencia Y que vienen en p_ids: no es una
  -- forma de volcar el directorio. Sigue nombrando una empresa que pasó a
  -- privada después de usarse (§3.4). Las que sólo referencia una compra (B7) se
  -- nombran únicamente con parts.cost.read, y las que sólo referencia una
  -- cotización (la bodega de origen), con parts.quote.write o parts.cost.read.
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any (coalesce(p_ids, '{}'::uuid[]))
       and (
         exists (
           select 1
             from public.part_items i
            where i.supplier_company_id = c.id
               or i.us_warehouse_company_id = c.id
               or i.courier_company_id = c.id
               or i.carrier_company_id = c.id
               or i.workshop_company_id = c.id
         )
         or exists (
           select 1
             from public.part_item_transport t
            where t.source in ('usa', 'china')
              and t.carrier_company_id = c.id
         )
         or (
           public.has_permission('parts.cost.read')
           and exists (
             select 1
               from public.part_purchases pu
              where pu.supplier_company_id = c.id
           )
         )
         or (
           (public.has_permission('parts.quote.write') or public.has_permission('parts.cost.read'))
           and exists (
             select 1
               from public.part_quotes q
              where q.warehouse_company_id = c.id
           )
         )
       )
     order by c.name;
end;
$$;

COMMENT ON FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que algún repuesto referencia como proveedor, bodega EEUU, transportista, naviera o taller, con parts.project.read; T2: también la naviera que un repuesto que viaja con su vehículo hereda de él (vista part_item_transport, source = usa); C6: o de su unidad China (source = china); las que referencia una compra como proveedor, sólo para quien además tiene parts.cost.read (B7); y las que una cotización tiene de bodega de origen, sólo para quien además tiene parts.quote.write o parts.cost.read. Acotada a los ids que se le pasan (no vuelca el directorio) y sigue nombrando a una empresa que pasó a privada después de usarse (§3.4). SECURITY DEFINER: la RLS de contactos es de admin/owner por rol, y la de part_purchases y part_quotes de claves de costo y de cotizar — por eso el gate de esas ramas está en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 10. china_container_groups(): cuántos repuestos viajan con las unidades del contenedor (§2.3)
-- -----------------------------------------------------------------------------
-- C4 la dejó sin esta columna: depende de part_projects.china_unit_id y de transport_follows con una
-- unidad, que son de este paso. DROP + CREATE (columnas de salida, §10.4) con las ACL de antes.
--
-- `part_count`: los repuestos EN CURSO (surplus_at IS NULL) que viajan con una unidad (transport_follows
-- = 'vehicle') de las que la fila MUESTRA (las de las fases pedidas), por contenedor. SECURITY INVOKER:
-- cuenta con la RLS de part_items de quien mira, y NULL —no 0— sin parts.project.read: un 0 sería un
-- dato falso para quien tiene china.unit.read pero no lee repuestos. Se calcula sobre la página ya
-- recortada (no sobre todos los contenedores), acotada a los números que devolvió.

DROP FUNCTION "public"."china_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer);

CREATE FUNCTION "public"."china_container_groups"(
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
  "part_count" integer,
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
           tr.unit_id                        as unit_id,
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
  ),
  pg as (
    select g.*, count(*) over () as total
      from g
     order by g.fe nulls last, g.disp
     limit least(greatest(coalesce(p_limit, 25), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0)
  ),
  pc as (
    select t.grp, count(i.id)::integer as parts
      from t
      join pg on pg.grp = t.grp
      join public.part_projects pp on pp.china_unit_id = t.unit_id
      join public.part_items i
        on i.project_id = pp.id
       and i.surplus_at is null
       and i.transport_follows = 'vehicle'
     where t.shown
     group by t.grp
  )
  select pg.disp, pg.nums, pg.n, pg.fd, pg.ld, pg.fe, pg.le, pg.ed, pg.lu,
         case when public.has_permission('parts.project.read') then coalesce(pc.parts, 0) end,
         pg.total
    from pg
    left join pc on pc.grp = pg.grp
   order by pg.fe nulls last, pg.disp;
end;
$$;

ALTER FUNCTION "public"."china_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) IS 'Los contenedores de /china/contenedores (C4, §2.3): una fila por número de contenedor (agrupado sin distinguir mayúsculas ni espacios) con las unidades que están en las fases p_state_ids (unit_count), su salida y su llegada estimada (primera y última), más total_count (cuántos contenedores en total, para paginar). numbers = las escrituras reales del número. p_pattern es un ILIKE ya escapado o NULL. editable_count = cuántas unidades EN CURSO (fase no final) tiene el contenedor, sin mirar p_state_ids: las que set_china_container_transport escribe. last_updated_at = el mayor updated_at del transporte de ésas: es el p_expected_updated_at de esa función. C6: part_count = cuántos repuestos EN CURSO (surplus_at IS NULL) viajan con las unidades que la fila muestra (part_items.transport_follows = vehicle, de los proyectos vinculados a esas unidades); NULL sin parts.project.read (con la RLS de part_items de quien mira, un 0 sería un dato falso). Orden: llegada estimada más próxima primero, sin fecha al final. Paginada por contenedor (límite 1–100). SECURITY INVOKER: manda la RLS (china.unit.read); el gate (42501) está además en el cuerpo. Gemela de part_container_groups.';

REVOKE ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_container_groups"("uuid"[], "text", integer, integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 11. Metadatos de las claves: dónde se hace cumplir cada una (§6.6)
-- -----------------------------------------------------------------------------
-- parts.project.read suma las tres políticas aditivas sobre la unidad. Sólo texto: ninguna clave nueva,
-- ninguna concesión. El texto vigente se conserva entero y lo nuevo va al final.
UPDATE "public"."permissions"
   SET "enforced_at" = "enforced_at" || ', rls:china_units(select, sólo la unidad que un proyecto vincula), rls:china_unit_transport(select, ídem), rls:china_unit_state_history(select, ídem)'
 WHERE "key" = 'parts.project.read';

COMMIT;
