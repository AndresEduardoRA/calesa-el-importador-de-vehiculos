-- =============================================================================
-- 20261003170000 — Un repuesto viaja con su vehículo (T2)
-- -----------------------------------------------------------------------------
-- T2 de docs/flujos-por-origen.md (§5.4, §9, §10, §12). Hoy un repuesto lleva su
-- propio transporte (naviera, puertos, contenedor, salida y llegada estimada) y
-- nada lo ata al del vehículo de su proyecto: una pieza que viaja en el mismo
-- contenedor que el auto se carga dos veces, y la llegada estimada de una se
-- desincroniza la primera vez que cambia la de la otra. Esta migración deja que un
-- repuesto USE el transporte de su vehículo USA — lo LEE, no lo copia — y que se
-- separe cuando deje de viajar con él.
--
-- QUÉ ENTRA
--
--   1. `part_items.transport_follows text NOT NULL DEFAULT 'own'`, con CHECK
--      `own | vehicle`. Constante: no reescribe la tabla ni pide backfill.
--      `authenticated` gana UPDATE sobre la columna (los grants de `part_items` son
--      por columna desde B3a).
--   2. UN CHECK: con `vehicle`, las seis columnas propias —naviera, puerto de
--      origen, puerto de destino, contenedor, salida y llegada estimada— están
--      vacías. Hay UNA fuente. Vía, transportista, tracking y bodega siguen siendo
--      del repuesto: el tramo hasta el puerto es suyo.
--   3. UN TRIGGER (`enforce_part_item_transport_follows`), que es el que hace el
--      trabajo de las transiciones, para que no dependa de quién escribe:
--        · pasar a `vehicle` exige un proyecto con vehículo («este proyecto no tiene
--          vehículo con el que viajar»: externo o venta suelta, 23514) y VACÍA las
--          seis columnas en la misma escritura;
--        · volver a `own` COPIA el transporte vigente del vehículo como punto de
--          partida (si quien escribe no mandó valores propios);
--        · mover el repuesto a otro proyecto —de otro vehículo, o sin vehículo: la venta
--          suelta del stock, B8; cada vehículo tiene UN solo proyecto— lo separa con la
--          misma copia, porque ya no viaja con aquél. (El documento no lo dice: sin
--          esto, `move_part_item_to_project` dejaría un `vehicle` sin vehículo o con el
--          de otro, que el propio trigger prohíbe.)
--   4. LA VISTA `part_item_transport` (`security_invoker`, como `logistics_vehicles`):
--      por repuesto, las seis columnas RESUELTAS y de dónde salen (`source`: `own`,
--      `usa` o `missing`; `china` llega con C6). Es la que leen TODOS los lectores de
--      transporte del repuesto. `missing` = viaja con el vehículo y no hay de dónde
--      leer: el vínculo desapareció (la purga de un vehículo USA), el vehículo está en
--      la papelera, no tiene transporte cargado o quien lee no puede verlo.
--   5. SE REDEFINEN, desde su cuerpo vigente en `main` (§10.2), tres funciones de la
--      tanda de repuestos sin desplegar (no se edita ninguna de sus migraciones):
--        · `_part_item_field_is_set`: las seis claves `item.*` de transporte leen la
--          vista. Un requisito `item.container_number` se cumple con el contenedor
--          HEREDADO. Cambian SIETE líneas (el `FROM` y las seis claves);
--        · `part_container_groups`: la hoja de llegada marítima lee la vista, así un
--          repuesto que viaja con su vehículo aparece en el contenedor del vehículo y
--          sigue su llegada estimada. Cambia UNA línea (el `FROM`, con el mismo alias);
--        · `parts_contact_names`: nombra también las navieras que los repuestos HEREDAN
--          de su vehículo (una rama más, sólo inserciones).
--      Cada una lleva su test, que lista exactamente qué se quita y qué se agrega
--      (`part-item-transport-bodies.test.ts`).
--
-- LA PAPELERA Y EL EVALUADOR. El evaluador de requisitos corre como postgres (lo llama
-- `change_part_item_state`, DEFINER) y una vista `security_invoker` evaluada como
-- postgres NO pasa por la RLS: la política RESTRICTIVE de `vehicle_transport`
-- («vehículo fuera de la papelera») no la protegería. Por eso la vista escribe el
-- filtro de la papelera en su cuerpo —el mismo criterio que
-- `part_projects_vehicle_status`—: un vehículo en la papelera no presta su transporte
-- a nadie, tampoco al evaluador.
--
-- SEGURIDAD. `anon` cerrado: la vista y las tres funciones llevan su REVOKE estático
-- con firma completa. La vista la lee `authenticated` con la RLS de quien mira
-- (`part_items: leer` y las políticas de lectura de `vehicle_transport`, entre ellas
-- la aditiva de B5 «leer desde repuestos»). El trigger no se ejecuta desde la API.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La columna y sus dos CHECK
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."part_items"
  ADD COLUMN "transport_follows" "text" DEFAULT 'own' NOT NULL;

ALTER TABLE "public"."part_items"
  ADD CONSTRAINT "part_items_transport_follows_chk"
  CHECK ("transport_follows" IN ('own', 'vehicle'));

ALTER TABLE "public"."part_items"
  ADD CONSTRAINT "part_items_transport_follows_empty_chk"
  CHECK (
    "transport_follows" = 'own'
    OR (
      "carrier_company_id" IS NULL
      AND "origin_port_id" IS NULL
      AND "destination_port_id" IS NULL
      AND "container_number" IS NULL
      AND "departed_at" IS NULL
      AND "eta" IS NULL
    )
  );

COMMENT ON COLUMN "public"."part_items"."transport_follows" IS
  'own = el repuesto lleva su propio transporte (naviera, puertos, contenedor, salida y llegada estimada: las seis columnas de este mismo registro). vehicle = viaja con el vehículo de su proyecto y USA el transporte de éste, que se LEE (la vista part_item_transport), no se copia; un CHECK exige que las seis columnas propias estén vacías: hay una sola fuente. Pasar a vehicle las vacía y exige un proyecto con vehículo (23514); volver a own copia el transporte vigente del vehículo como punto de partida (trigger enforce_part_item_transport_follows). Vía, transportista, tracking y bodega siguen siendo del repuesto. docs/flujos-por-origen.md §5.4.';

GRANT UPDATE ("transport_follows") ON TABLE "public"."part_items" TO "authenticated";

-- -----------------------------------------------------------------------------
-- 2. El transporte efectivo: la vista que leen todos los lectores
-- -----------------------------------------------------------------------------
-- Con `own`, las seis columnas del propio repuesto. Con `vehicle`, las del
-- `vehicle_transport` del vehículo de su proyecto, salvo que el vehículo esté en
-- la papelera (el filtro va escrito acá: ver la cabecera). Sin de dónde leer, las
-- seis columnas son nulas y `source` dice `missing`. `china` (C6) suma su rama.

CREATE VIEW "public"."part_item_transport" WITH ("security_invoker" = 'on') AS
SELECT
  i."id"                 AS "item_id",
  i."project_id"         AS "project_id",
  i."current_state_id"   AS "current_state_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."carrier_company_id" ELSE i."carrier_company_id" END
                         AS "carrier_company_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."origin_port_id" ELSE i."origin_port_id" END
                         AS "origin_port_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."destination_port_id" ELSE i."destination_port_id" END
                         AS "destination_port_id",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."container_number" ELSE i."container_number" END
                         AS "container_number",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."departed_at" ELSE i."departed_at" END
                         AS "departed_at",
  CASE WHEN i."transport_follows" = 'vehicle' THEN t."eta" ELSE i."eta" END
                         AS "eta",
  CASE
    WHEN i."transport_follows" = 'own' THEN 'own'
    WHEN t."vehicle_id" IS NOT NULL THEN 'usa'
    ELSE 'missing'
  END                    AS "source"
FROM "public"."part_items" i
LEFT JOIN "public"."part_projects" p
       ON p."id" = i."project_id" AND i."transport_follows" = 'vehicle'
LEFT JOIN "public"."vehicle_transport" t
       ON t."vehicle_id" = p."vehicle_id"
      AND NOT EXISTS (
        SELECT 1 FROM "public"."vehicles" v
         WHERE v."id" = p."vehicle_id" AND v."deleted_at" IS NOT NULL);

ALTER VIEW "public"."part_item_transport" OWNER TO "postgres";

COMMENT ON VIEW "public"."part_item_transport" IS
  'El transporte EFECTIVO de cada repuesto (docs/flujos-por-origen.md §5.4): naviera, puerto de origen, puerto de destino, contenedor, salida y llegada estimada, resueltos, y de dónde salen (source: own = del propio repuesto, usa = del vehículo de su proyecto, missing = viaja con el vehículo y no hay de dónde leer: vínculo purgado, vehículo en la papelera o sin transporte cargado, o quien lee no puede verlo). security_invoker: manda la RLS de quien mira (part_items y las políticas de lectura de vehicle_transport, incluida la aditiva de B5); el filtro de la papelera está escrito en el cuerpo para que dé lo mismo cuando la lee el evaluador de requisitos, que corre como postgres. La leen el evaluador de item.*, part_container_groups, parts_contact_names y la pantalla.';

REVOKE ALL ON TABLE "public"."part_item_transport" FROM PUBLIC;
REVOKE ALL ON TABLE "public"."part_item_transport" FROM "anon";
REVOKE ALL ON TABLE "public"."part_item_transport" FROM "authenticated";
GRANT SELECT ON TABLE "public"."part_item_transport" TO "authenticated";
GRANT ALL ON TABLE "public"."part_item_transport" TO "service_role";

-- La vista no tiene una FK que PostgREST pueda seguir desde `part_items`, y la hoja
-- de pedidos necesita pedir, del MISMO repuesto, sus datos y su transporte efectivo
-- (y filtrar por los dos a la vez). Una relación computada la da: `part_items` →
-- `part_item_transport`, uno a uno. SECURITY INVOKER (la RLS de quien mira), sin
-- escribir nada.

CREATE OR REPLACE FUNCTION "public"."part_item_transport"("public"."part_items")
RETURNS SETOF "public"."part_item_transport"
    LANGUAGE "sql" STABLE ROWS 1
    SET "search_path" TO 'public'
    AS $$
  SELECT t.* FROM public.part_item_transport t WHERE t.item_id = $1.id
$$;

ALTER FUNCTION "public"."part_item_transport"("public"."part_items") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_item_transport"("public"."part_items") IS
  'Relación computada de PostgREST: part_items → part_item_transport (uno a uno). Deja pedir, del mismo repuesto, sus datos y su transporte efectivo en una sola lectura, y filtrar por los dos a la vez (la hoja de pedidos). SECURITY INVOKER: manda la RLS de quien mira. docs/flujos-por-origen.md §5.4.';

REVOKE ALL ON FUNCTION "public"."part_item_transport"("public"."part_items") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_item_transport"("public"."part_items") FROM "anon";
GRANT ALL ON FUNCTION "public"."part_item_transport"("public"."part_items") TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_item_transport"("public"."part_items") TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. El trigger: pasar a `vehicle`, volver a `own`, cambiar de proyecto
-- -----------------------------------------------------------------------------
-- SECURITY DEFINER: la consistencia no puede depender de que quien escribe lea el
-- proyecto o el vehículo. Lo único que copia al separar es el transporte de un
-- vehículo —lo mismo que ya le muestra la vista a quien lo puede leer— y sólo si
-- `source = 'usa'` (la vista ya excluye la papelera). No nombra `vehicles`.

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
    select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source = 'usa';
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
    select p.vehicle_id into v_new_vehicle from public.part_projects p where p.id = new.project_id;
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
    select * into v_t from public.part_item_transport x where x.item_id = old.id and x.source = 'usa';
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

ALTER FUNCTION "public"."enforce_part_item_transport_follows"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_item_transport_follows"() IS
  'Trigger de part_items (BEFORE INSERT OR UPDATE OF transport_follows, project_id): pasar a vehicle exige un proyecto con vehículo (23514, «Este proyecto no tiene vehículo con el que viajar.») y vacía las seis columnas de transporte propias; volver a own copia el transporte vigente del vehículo (la vista part_item_transport, sólo source = usa) si quien escribe no mandó transporte propio; mover un repuesto que viaja con su vehículo a otro proyecto (cada vehículo tiene uno solo: otro vehículo, o ninguno) lo separa con la misma copia. DEFINER para no depender de que quien escribe lea el proyecto o el vehículo. No se llama por la API. docs/flujos-por-origen.md §5.4.';

REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_item_transport_follows"() TO "service_role";

CREATE TRIGGER "trg_part_items_transport_follows"
  BEFORE INSERT OR UPDATE OF "transport_follows", "project_id" ON "public"."part_items"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_item_transport_follows"();

-- -----------------------------------------------------------------------------
-- 4. `_part_item_field_is_set`: las seis claves de transporte leen la vista
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261002320000 (B8, sección 7). Cambian SIETE líneas: el FROM
-- (suma la vista con un LEFT JOIN) y las seis claves item.* de transporte, que pasan
-- de `i.<columna>` a `t.<columna>`. Todo lo demás —las otras ocho claves de `item.*`,
-- `project.vehicle_arrived`, `project.client_paid`, el gate, el REVOKE— es el de
-- siempre, y lo fija part-item-transport-bodies.test.ts línea por línea.

CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'item.supplier'            THEN i.supplier_company_id IS NOT NULL
      WHEN 'item.courier'             THEN i.courier_company_id IS NOT NULL
      WHEN 'item.carrier'             THEN t.carrier_company_id IS NOT NULL
      WHEN 'item.workshop'            THEN i.workshop_company_id IS NOT NULL
      WHEN 'item.us_warehouse'        THEN i.us_warehouse_company_id IS NOT NULL
      WHEN 'item.tracking_number'     THEN NULLIF(BTRIM(i.tracking_number), '') IS NOT NULL
      WHEN 'item.container_number'    THEN NULLIF(BTRIM(t.container_number), '') IS NOT NULL
      WHEN 'item.transport_mode'      THEN i.transport_mode_id IS NOT NULL
      WHEN 'item.origin_port'         THEN t.origin_port_id IS NOT NULL
      WHEN 'item.destination_port'    THEN t.destination_port_id IS NOT NULL
      WHEN 'item.departed_at'         THEN t.departed_at IS NOT NULL
      WHEN 'item.eta'                 THEN t.eta IS NOT NULL
      WHEN 'item.workshop_arrived_at' THEN i.workshop_arrived_at IS NOT NULL
      WHEN 'item.price'               THEN i.price IS NOT NULL
      WHEN 'project.vehicle_arrived'  THEN EXISTS (
        SELECT 1
          FROM public.part_projects pr
         WHERE pr.id = i.project_id AND pr.kind = 'loose_sale')
        OR EXISTS (
        SELECT 1
          FROM public.part_projects_vehicle_status(ARRAY[i.project_id]) s
         WHERE s.status IN ('arrived', 'passed'))
      WHEN 'project.client_paid'      THEN EXISTS (
        SELECT 1 FROM public.part_project_payments pp WHERE pp.project_id = i.project_id)
      ELSE false
    END
    FROM public.part_items i LEFT JOIN public.part_item_transport t ON t.item_id = i.id
    WHERE i.id = p_item_id
  ), false)
$$;

ALTER FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de un repuesto (part_items) está cargado — no nulo y, si es texto, no en blanco — para un requisito kind = field del flujo de repuestos. Catálogo de claves en _part_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. T2: las seis claves de transporte (item.carrier, item.origin_port, item.destination_port, item.container_number, item.departed_at, item.eta) leen el transporte EFECTIVO (la vista part_item_transport): un repuesto que viaja con su vehículo las cumple con las del vehículo, y uno que no lo hace, con las suyas, como siempre. project.vehicle_arrived (B5) es la regla de la llegada de part_projects_vehicle_status(): se cumple con status arrived o passed (§8), y (B8) siempre en un proyecto de VENTA SUELTA, que no tiene vehículo que llegue. project.client_paid (B7) se cumple con AL MENOS UN part_project_payments del proyecto, de cualquier monto y moneda: lo lee como DEFINER (sin pedirle parts.cost.read a quien mueve el repuesto) y devuelve sólo un booleano — no filtra montos. SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_part_item_state y change_part_items_state (DEFINER), así que no es un oráculo de datos de ítems ni de pagos ajenos. docs/repuestos-y-flujos.md §2.2, §2.3, §6.5, §8; docs/flujos-por-origen.md §5.4.';

REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. `part_container_groups`: la hoja de llegada marítima lee la vista
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261002320000 (B8, sección 5). Cambia UNA línea: `from
-- public.part_items i` pasa a `from public.part_item_transport i` — la vista tiene
-- las mismas columnas (container_number, departed_at, eta, current_state_id) y se
-- conserva el alias, así que el resto es literalmente el de siempre. Un repuesto que
-- viaja con su vehículo aparece en el contenedor del vehículo y sigue su llegada.

CREATE OR REPLACE FUNCTION "public"."part_container_groups"(
  "p_state_ids" "uuid"[],
  "p_pattern" "text",
  "p_limit" integer,
  "p_offset" integer
)
RETURNS TABLE (
  "container" "text",
  "numbers" "text"[],
  "item_count" integer,
  "first_departed" "date",
  "last_departed" "date",
  "first_eta" "date",
  "last_eta" "date",
  "total_count" bigint
)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_column
begin
  perform public.assert_authenticated();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los repuestos.'
      using errcode = '42501';
  end if;

  return query
  with g as (
    select upper(btrim(i.container_number))     as grp,
           min(btrim(i.container_number))       as disp,
           array_agg(distinct i.container_number) as nums,
           count(*)::integer                    as n,
           min(i.departed_at)                   as fd,
           max(i.departed_at)                   as ld,
           min(i.eta)                           as fe,
           max(i.eta)                           as le
      from public.part_item_transport i
     where nullif(btrim(i.container_number), '') is not null
       and i.current_state_id = any (coalesce(p_state_ids, array[]::uuid[]))
       and (p_pattern is null or i.container_number ilike p_pattern)
     group by upper(btrim(i.container_number))
  )
  select g.disp, g.nums, g.n, g.fd, g.ld, g.fe, g.le, count(*) over ()
    from g
   order by g.fe nulls last, g.disp
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

ALTER FUNCTION "public"."part_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) IS 'Los contenedores de la hoja de llegada marítima (B8, §10.2): una fila por número de contenedor (agrupado sin distinguir mayúsculas ni espacios), con cuántos repuestos trae en las fases p_state_ids, su salida (primera y última) y su llegada estimada (primera y última), más total_count (cuántos contenedores en total, para paginar). numbers = las escrituras reales del número. p_pattern es un ILIKE ya escapado o NULL. Orden: llegada estimada más próxima primero, sin fecha al final. Paginada por contenedor (límite 1–100). T2: lee el transporte EFECTIVO de cada repuesto (la vista part_item_transport): uno que viaja con su vehículo cuenta en el contenedor del vehículo y con su llegada estimada. SECURITY INVOKER: manda la RLS de part_items (y de vehicle_transport, para los que viajan con su vehículo); el gate (parts.project.read, 42501) está además en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. `parts_contact_names`: también las navieras que un repuesto hereda
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261003100000 (sección 4) con UNA rama más, sólo inserciones:
-- una empresa que es la naviera del vehículo de un repuesto que viaja con él. Un
-- repuesto así tiene `carrier_company_id` nulo, así que la primera rama no la
-- encontraba y la pantalla mostraría un id sin nombre. La función es DEFINER: la
-- vista corre como el dueño, con el filtro de la papelera escrito en su cuerpo.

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
            where t.source = 'usa'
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

ALTER FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."parts_contact_names"("p_ids" "uuid"[]) IS 'Nombre (id y name, nada más) de las empresas de p_ids que algún repuesto referencia como proveedor, bodega EEUU, transportista, naviera o taller, con parts.project.read; T2: también la naviera que un repuesto que viaja con su vehículo hereda de él (vista part_item_transport, source = usa); las que referencia una compra como proveedor, sólo para quien además tiene parts.cost.read (B7); y las que una cotización tiene de bodega de origen, sólo para quien además tiene parts.quote.write o parts.cost.read. Acotada a los ids que se le pasan (no vuelca el directorio) y sigue nombrando a una empresa que pasó a privada después de usarse (§3.4). SECURITY DEFINER: la RLS de contactos es de admin/owner por rol, y la de part_purchases y part_quotes de claves de costo y de cotizar — por eso el gate de esas ramas está en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."parts_contact_names"("uuid"[]) TO "service_role";

COMMIT;
