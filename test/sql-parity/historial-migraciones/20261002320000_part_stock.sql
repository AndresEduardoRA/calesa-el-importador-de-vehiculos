-- =============================================================================
-- 20261002320000 — Repuestos B8: contenedores y stock
-- -----------------------------------------------------------------------------
-- B8 de docs/repuestos-y-flujos.md (§6.2, §10.2, §12, decisión #6 de §14).
-- /repuestos/contenedores (la hoja «llegada marítima») y /repuestos/stock (los
-- sobrantes, con las dos salidas que decidió el dueño: reasignar a otro proyecto
-- o venderlo suelto).
--
-- QUÉ ENTRA
--   1. part_projects.kind ('vehicle' | 'loose_sale'): un proyecto de VENTA SUELTA
--      no tiene vehículo. Es un cambio de modelo; la forma elegida y su porqué
--      están en docs/DECISIONES.md (B8).
--   2. Stock cerrado por RPC: part_items.surplus_at / surplus_note dejan de ser
--      escribibles por la API (sin GRANT UPDATE), una nota es OBLIGATORIA mientras
--      el repuesto está en stock (CHECK) y el alta no puede nacer en stock.
--      mark_part_item_surplus() lo pasa a stock; move_part_item_to_project() lo saca.
--   3. move_part_item_to_project(): LAS DOS SALIDAS SON LA MISMA OPERACIÓN —mover
--      el ítem a otro proyecto—: a uno existente (reasignar) o a uno de venta suelta
--      (existente o nuevo, con su cliente y el precio y la moneda de la venta).
--      Limpia surplus_at, deja la nota en el historial del repuesto, audita, y LAS
--      COMPRAS LIGADAS AL ÍTEM SE MUEVEN CON ÉL (para que el margen de los dos
--      proyectos quede bien).
--   4. part_container_groups(): los contenedores de la hoja de llegada marítima,
--      paginados por contenedor.
--   5. Borrar una empresa que es proveedor de compras: la FK pasa a RESTRICT, un
--      trigger la traduce a un mensaje legible con la cuenta, y part_company_purchase_count()
--      le da la cuenta al mensaje de impacto de la pantalla de contactos.
--   6. project.vehicle_arrived: un proyecto de venta suelta no tiene vehículo que
--      llegue, así que el requisito se cumple (rama nueva del evaluador).
--   7. parts.project.write suma las dos RPC nuevas a su enforced_at.
--
-- QUIÉN PUEDE QUÉ (el pedido de B8)
--   · pasar a stock, reasignar y vender suelto piden parts.project.write;
--   · mover de FASE (el lote de «llegó») lo sigue pidiendo parts.item.advance: la
--     RPC de stock no toca current_state_id;
--   · lo que toca precios y compras respeta parts.cost.*: las compras se MUEVEN
--     con el ítem aunque quien lo mueve no tenga parts.cost.* (si no, el margen de
--     los dos proyectos quedaría mal), pero la respuesta cuenta cuántas se movieron
--     SÓLO si quien llama tiene parts.cost.read; el precio al cliente es de
--     part_items y lo escribe quien tiene parts.project.write, como la celda de la
--     hoja. Sin parts.cost.read la reasignación funciona igual y no muestra costos.
--
-- LA REGLA QUE NO SE ROMPE: sin parts.cost.read ninguna llamada a la API devuelve un
-- costo. Esta migración nombra part_purchases en tres funciones —el trigger de
-- borrado de empresas, part_company_purchase_count (sólo una CUENTA) y
-- move_part_item_to_project (que sólo cuenta si hay clave)— y las tres están
-- clasificadas en test/sql-parity/cost-readers.ts.
--
-- SIN DATOS: ninguna fila sembrada. part_projects.kind nace con DEFAULT constante
-- ('vehicle'): no reescribe la tabla ni hace falta un UPDATE. Antes de desplegar,
-- esta consulta de SOLO LECTURA tiene que dar 0 (la CHECK de la nota de stock se
-- valida contra las filas existentes):
--
--     select count(*) as sobrantes_sin_nota
--       from public.part_items
--      where surplus_at is not null
--        and btrim(coalesce(surplus_note, '')) = '';
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): REVOKE ALL … FROM anon estático y con
-- firma completa en cada función de este archivo. Toda política que se toca lleva
-- TO authenticated.
--
-- REVERSIÓN: DROP de las cuatro funciones nuevas y del trigger de empresas; la FK
-- de part_purchases vuelve a SET NULL; DROP del CHECK de la nota y de la columna
-- kind (con sus CHECK y su trigger); GRANT UPDATE de surplus_at/surplus_note de
-- vuelta; la política de INSERT de part_items sin surplus_at; el evaluador y el
-- enforced_at de parts.project.write vuelven a los de 20261002300000.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. part_projects.kind: un proyecto puede no tener vehículo
-- -----------------------------------------------------------------------------
-- Dos formas se evaluaron (docs/DECISIONES.md, B8): «vehicle opcional» y una
-- columna kind. vehicle_id YA es opcional (un vehículo externo no lo tiene), así
-- que «no tiene vehículo vinculado» no distingue una venta suelta de un externo, y
-- vehicle_label es NOT NULL para los dos. Una columna con nombre lo dice sin
-- adivinar.

ALTER TABLE "public"."part_projects"
    ADD COLUMN "kind" "text" DEFAULT 'vehicle'::"text" NOT NULL;

ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_kind_chk" CHECK (("kind" = ANY (ARRAY['vehicle'::"text", 'loose_sale'::"text"])));

-- Una venta suelta no tiene vehículo: ni vínculo, ni VIN, ni fecha de llegada.
ALTER TABLE "public"."part_projects"
    ADD CONSTRAINT "part_projects_loose_sale_no_vehicle_chk" CHECK ((
      ("kind" <> 'loose_sale'::"text")
      OR (("vehicle_id" IS NULL) AND ("vin" IS NULL) AND ("vehicle_arrived_on" IS NULL))
    ));

COMMENT ON COLUMN "public"."part_projects"."kind" IS 'vehicle = el bloque de un vehículo (vinculado o externo, el de siempre). loose_sale = VENTA SUELTA (B8, decisión #6): un proyecto SIN vehículo con su propio cliente, adonde va un repuesto que salió del stock y se vende a otra persona. Una venta suelta no tiene vehicle_id, vin ni vehicle_arrived_on (CHECK) y su vehicle_label es el texto fijo «Venta suelta»; las pantallas muestran «Venta suelta» en vez del vehículo. No se cambia después de crear (trigger). Nace con DEFAULT constante.';

-- El tipo no cambia nunca: pasar un vehículo a «venta suelta» (o al revés) dejaría
-- a medias su llegada, su VIN y su vínculo. La tabla da UPDATE a nivel de tabla.
CREATE OR REPLACE FUNCTION "public"."enforce_part_project_kind_immutable"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.kind is distinct from old.kind then
    raise exception 'El tipo de un proyecto de repuestos (vehículo o venta suelta) no se cambia después de crearlo.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_project_kind_immutable"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_project_kind_immutable"() IS 'BEFORE UPDATE OF kind de part_projects: el tipo (vehicle | loose_sale) no cambia después de crear (23514). SECURITY INVOKER; no se llama por la API.';

REVOKE ALL ON FUNCTION "public"."enforce_part_project_kind_immutable"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_project_kind_immutable"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_project_kind_immutable"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_project_kind_immutable"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_part_projects_kind_immutable" BEFORE UPDATE OF "kind" ON "public"."part_projects"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_project_kind_immutable"();

-- -----------------------------------------------------------------------------
-- 2. El stock se escribe sólo por RPC
-- -----------------------------------------------------------------------------
-- B3a dejó surplus_at / surplus_note con GRANT UPDATE (la columna existía; la
-- pantalla es de B8). Con ese GRANT la API marcaría un sobrante sin historial ni
-- auditoría ni la nota obligatoria. Se cierra como current_state_id: la única
-- puerta son las dos RPC de abajo (DEFINER). El alta tampoco puede nacer en stock.

REVOKE UPDATE ("surplus_at") ON TABLE "public"."part_items" FROM "authenticated";
REVOKE UPDATE ("surplus_note") ON TABLE "public"."part_items" FROM "authenticated";

ALTER TABLE "public"."part_items"
    ADD CONSTRAINT "part_items_surplus_note_chk" CHECK ((("surplus_at" IS NULL) OR ("btrim"(COALESCE("surplus_note", ''::"text")) <> ''::"text")));

COMMENT ON COLUMN "public"."part_items"."surplus_at" IS 'Marca de sobrante (stock, B8): cuándo pasó a stock. NULL = no es un sobrante. Sólo la escriben mark_part_item_surplus (la pone) y move_part_item_to_project (la limpia): authenticated no tiene GRANT UPDATE de la columna, y el alta no puede traerla (política de INSERT). Mientras está puesta, surplus_note no puede estar vacía (CHECK).';
COMMENT ON COLUMN "public"."part_items"."surplus_note" IS 'Por qué es un sobrante (OBLIGATORIA mientras surplus_at esté puesta: CHECK). Se escribe junto con surplus_at por mark_part_item_surplus; al salir del stock se limpia (la nota queda en el historial del repuesto y en la auditoría).';

ALTER POLICY "part_items: insertar" ON "public"."part_items"
  WITH CHECK (
    ( SELECT "public"."has_permission"('parts.project.write'::"text") )
    AND ("surplus_at" IS NULL)
    AND (EXISTS ( SELECT 1 FROM "public"."part_states" "s" WHERE (("s"."id" = "part_items"."current_state_id") AND "s"."is_initial" AND "s"."is_active")))
  );

-- -----------------------------------------------------------------------------
-- 3. mark_part_item_surplus: pasar un repuesto a stock
-- -----------------------------------------------------------------------------
-- No toca la fase ni el proyecto: el repuesto sigue en su proyecto (donde fue
-- comprado y donde están sus compras) hasta que salga por move_part_item_to_project.
-- El historial recibe una fila con from = to = la fase actual ("sin cambio de
-- fase") para que la línea de tiempo del repuesto cuente que pasó a stock, con su
-- nota; esa tabla no se borra nunca, a diferencia de una nota suelta.

CREATE OR REPLACE FUNCTION "public"."mark_part_item_surplus"(
  "p_item_id" "uuid",
  "p_note" "text"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item  public.part_items;
  v_note  text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.write') then
    raise exception 'No tenés permiso para editar repuestos.'
      using errcode = '42501';
  end if;

  if v_note is null then
    raise exception 'Escribí por qué el repuesto pasa a stock: la nota es obligatoria.'
      using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'La nota es demasiado larga (máximo 1000 caracteres).'
      using errcode = '22023';
  end if;

  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'El repuesto % no existe: puede que ya lo hayan borrado.', p_item_id
      using errcode = '23503';
  end if;

  if v_item.surplus_at is not null then
    raise exception 'Ese repuesto ya está en stock.'
      using errcode = '23514';
  end if;

  update public.part_items
     set surplus_at = now(), surplus_note = v_note, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, v_item.current_state_id, auth.uid(),
     'Pasó a stock: ' || v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values (
    'part_item_surplus_marked', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('project_id', v_item.project_id,
                       'description', v_item.description,
                       'note', v_note)
  );
end;
$$;

ALTER FUNCTION "public"."mark_part_item_surplus"("p_item_id" "uuid", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."mark_part_item_surplus"("p_item_id" "uuid", "p_note" "text") IS 'Pasa un repuesto a stock (B8, decisión #6 de §14): pone surplus_at = now() y surplus_note = la nota, que es OBLIGATORIA (22023). Deja una fila en part_item_state_history con from = to = la fase actual («Pasó a stock: …», sin cambio de fase) y audita part_item_surplus_marked, todo en una transacción y con el repuesto bloqueado. No toca la fase ni el proyecto. Ya en stock: 23514. Es la única puerta de surplus_at/surplus_note (authenticated no tiene GRANT UPDATE de esas columnas). Gate: parts.project.write (42501).';

REVOKE ALL ON FUNCTION "public"."mark_part_item_surplus"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."mark_part_item_surplus"("uuid", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."mark_part_item_surplus"("uuid", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_part_item_surplus"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. move_part_item_to_project: las dos salidas del stock
-- -----------------------------------------------------------------------------
-- UNA operación: mover el repuesto a otro proyecto. El destino es UNO de:
--   · p_target_project_id   un proyecto existente (reasignar a un proyecto de
--                           vehículo, o vender a una venta suelta ya abierta);
--   · p_new_client_name     crea un proyecto de VENTA SUELTA nuevo con ese cliente
--                           (y p_new_client_phone), en la misma transacción.
-- Un destino de venta suelta (existente o nuevo) exige el precio (y su moneda).
-- Hacia un proyecto de vehículo el precio es opcional: sin él se conserva el que
-- tenía el repuesto.
--
-- p_target_project_id puede ser el proyecto de origen: sacar un repuesto del stock
-- sin moverlo (por ejemplo, se pasó a stock por error). No mueve compras.
--
-- LAS COMPRAS LIGADAS AL ÍTEM (part_purchases.item_id) SE MUEVEN CON ÉL: es la
-- plata que costó ESE repuesto, y el margen de cada proyecto es precios menos
-- compras. Los pagos del cliente (part_project_payments) NO: son del proyecto, no
-- del repuesto. El ítem se mueve ANTES que sus compras porque el trigger
-- trg_part_purchases_item_project exige que el ítem de una compra sea del mismo
-- proyecto que la compra.
--
-- p_expected_project_id es el bloqueo optimista: el proyecto en el que quien llama
-- vio el repuesto. Si otra persona ya lo movió, PT409 (no 40001, que PostgREST
-- reintenta: CLAUDE.md), y no se escribe nada.

CREATE OR REPLACE FUNCTION "public"."move_part_item_to_project"(
  "p_item_id" "uuid",
  "p_expected_project_id" "uuid",
  "p_target_project_id" "uuid" DEFAULT NULL::"uuid",
  "p_new_client_name" "text" DEFAULT NULL::"text",
  "p_new_client_phone" "text" DEFAULT NULL::"text",
  "p_note" "text" DEFAULT NULL::"text",
  "p_price" numeric DEFAULT NULL::numeric,
  "p_price_currency" "text" DEFAULT NULL::"text"
) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item      public.part_items;
  v_target    public.part_projects;
  v_note      text := nullif(btrim(coalesce(p_note, '')), '');
  v_cname     text := nullif(btrim(coalesce(p_new_client_name, '')), '');
  v_cphone    text := nullif(btrim(coalesce(p_new_client_phone, '')), '');
  v_created   boolean := false;
  v_is_sale   boolean;
  v_moved     integer := 0;
  v_dest_text text;
  v_trace     text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.write') then
    raise exception 'No tenés permiso para editar repuestos.'
      using errcode = '42501';
  end if;

  if (p_target_project_id is null) = (v_cname is null) then
    raise exception 'Elegí un proyecto existente o escribí el cliente de una venta suelta nueva (uno solo de los dos).'
      using errcode = '22023';
  end if;
  if p_price is not null and p_price < 0 then
    raise exception 'El precio no puede ser negativo.'
      using errcode = '22023';
  end if;
  if p_price is null and p_price_currency is not null then
    raise exception 'La moneda va con el precio: escribí el precio o dejá la moneda vacía.'
      using errcode = '22023';
  end if;
  if p_price_currency is not null and p_price_currency not in ('USD', 'BOB') then
    raise exception 'La moneda tiene que ser USD o BOB.'
      using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'La nota es demasiado larga (máximo 1000 caracteres).'
      using errcode = '22023';
  end if;

  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'El repuesto % no existe: puede que ya lo hayan borrado.', p_item_id
      using errcode = '23503';
  end if;

  -- PT409 (no 40001): un valor esperado viejo no se resuelve reintentando.
  if p_expected_project_id is distinct from v_item.project_id then
    raise exception
      'El repuesto cambió de proyecto mientras lo movías: ya no está donde lo veías. Recargá para ver dónde está ahora.'
      using errcode = 'PT409';
  end if;

  if v_item.surplus_at is null then
    raise exception 'Sólo se mueve un repuesto que está en stock. Pasalo a stock primero.'
      using errcode = '23514';
  end if;

  v_is_sale := true;
  if p_target_project_id is not null then
    select * into v_target from public.part_projects where id = p_target_project_id for update;
    if not found then
      raise exception 'El proyecto elegido no existe: puede que ya lo hayan borrado.'
        using errcode = '23503';
    end if;
    if v_target.closed_at is not null and v_target.id <> v_item.project_id then
      raise exception 'El proyecto «%» está cerrado: reabrilo antes de mover un repuesto ahí.', v_target.vehicle_label
        using errcode = '23514';
    end if;
    v_is_sale := v_target.kind = 'loose_sale' and v_target.id <> v_item.project_id;
  end if;

  -- Una venta suelta (existente o nueva) es una venta: sin precio no hay venta.
  if v_is_sale and p_price is null then
    raise exception 'Una venta suelta necesita el precio de la venta.'
      using errcode = '22023';
  end if;

  if p_target_project_id is null then
    insert into public.part_projects
      (kind, vehicle_label, client_name, client_phone, created_by, updated_by)
    values
      ('loose_sale', 'Venta suelta', v_cname, v_cphone, auth.uid(), auth.uid())
    returning * into v_target;
    v_created := true;
  end if;

  -- El ítem primero, sus compras después (ver el encabezado).
  update public.part_items
     set project_id     = v_target.id,
         surplus_at     = null,
         surplus_note   = null,
         price          = case when p_price is not null then p_price else price end,
         price_currency = case when p_price is not null then coalesce(p_price_currency, price_currency) else price_currency end,
         updated_by     = auth.uid()
   where id = p_item_id;

  if v_target.id <> v_item.project_id then
    update public.part_purchases set project_id = v_target.id where item_id = p_item_id;
    get diagnostics v_moved = row_count;
  end if;

  v_dest_text := case
    when v_target.id = v_item.project_id then 'volvió a su proyecto «' || v_target.vehicle_label || '» (cliente ' || v_target.client_name || ')'
    when v_target.kind = 'loose_sale' then 'vendido suelto a ' || v_target.client_name
    else 'reasignado al proyecto «' || v_target.vehicle_label || '» (cliente ' || v_target.client_name || ')'
  end;
  v_trace := 'Salió del stock: ' || v_dest_text || coalesce('. ' || v_note, '');

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, v_item.current_state_id, auth.uid(), v_trace);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_project_moved', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('project_id', v_item.project_id,
                       'surplus_note', v_item.surplus_note),
    jsonb_build_object('project_id', v_target.id,
                       'project_kind', v_target.kind,
                       'created_project', v_created,
                       'description', v_item.description,
                       'note', v_note,
                       'purchases_moved', v_moved)
  );

  -- Sólo con parts.cost.read se cuenta cuántas compras se movieron: la respuesta
  -- de la RPC no devuelve nada de costos a quien no puede verlos.
  return jsonb_build_object(
    'project_id', v_target.id,
    'created_project', v_created,
    'purchases_moved', case when public.has_permission('parts.cost.read') then v_moved else null end
  );
end;
$$;

ALTER FUNCTION "public"."move_part_item_to_project"("p_item_id" "uuid", "p_expected_project_id" "uuid", "p_target_project_id" "uuid", "p_new_client_name" "text", "p_new_client_phone" "text", "p_note" "text", "p_price" numeric, "p_price_currency" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."move_part_item_to_project"("p_item_id" "uuid", "p_expected_project_id" "uuid", "p_target_project_id" "uuid", "p_new_client_name" "text", "p_new_client_phone" "text", "p_note" "text", "p_price" numeric, "p_price_currency" "text") IS 'Saca un repuesto del stock moviéndolo a OTRO proyecto (B8, decisión #6 de §14): reasignar a un proyecto existente o vender suelto (a una venta suelta existente, o creando una con p_new_client_name). Un destino de venta suelta exige precio (y p_price_currency USD|BOB; sin moneda conserva la del repuesto). Limpia surplus_at/surplus_note, mueve CON EL ÍTEM sus compras (part_purchases.item_id) —no los pagos del cliente—, deja en el historial del repuesto «Salió del stock: …» (+ la nota) y audita part_item_project_moved, todo en una transacción. p_expected_project_id viejo: PT409. Sólo un repuesto en stock (23514); un proyecto cerrado no recibe (23514, salvo el de origen). Devuelve {project_id, created_project, purchases_moved}: purchases_moved es NULL sin parts.cost.read. Gate: parts.project.write (42501); la fase no se toca (eso es parts.item.advance).';

REVOKE ALL ON FUNCTION "public"."move_part_item_to_project"("uuid", "uuid", "uuid", "text", "text", "text", numeric, "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."move_part_item_to_project"("uuid", "uuid", "uuid", "text", "text", "text", numeric, "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."move_part_item_to_project"("uuid", "uuid", "uuid", "text", "text", "text", numeric, "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."move_part_item_to_project"("uuid", "uuid", "uuid", "text", "text", "text", numeric, "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. part_container_groups: la hoja de llegada marítima
-- -----------------------------------------------------------------------------
-- Una fila por contenedor (el número se agrupa sin distinguir mayúsculas ni
-- espacios), con los repuestos que cumplen p_state_ids (las fases que la pantalla
-- quiere ver) y p_pattern (un ILIKE ya escapado, o NULL). Paginada por contenedor:
-- un contenedor nunca queda partido entre dos páginas. `numbers` son las
-- escrituras reales del número, para que la pantalla pida los repuestos con ellas.
-- SECURITY INVOKER: manda la RLS de part_items (parts.project.read); el gate
-- también está en el cuerpo para dar 42501 y no una página vacía.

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
      from public.part_items i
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

COMMENT ON FUNCTION "public"."part_container_groups"("p_state_ids" "uuid"[], "p_pattern" "text", "p_limit" integer, "p_offset" integer) IS 'Los contenedores de la hoja de llegada marítima (B8, §10.2): una fila por número de contenedor (agrupado sin distinguir mayúsculas ni espacios), con cuántos repuestos trae en las fases p_state_ids, su salida (primera y última) y su llegada estimada (primera y última), más total_count (cuántos contenedores en total, para paginar). numbers = las escrituras reales del número. p_pattern es un ILIKE ya escapado o NULL. Orden: llegada estimada más próxima primero, sin fecha al final. Paginada por contenedor (límite 1–100). SECURITY INVOKER: manda la RLS de part_items; el gate (parts.project.read, 42501) está además en el cuerpo.';

REVOKE ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_container_groups"("uuid"[], "text", integer, integer) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. Borrar una empresa que es proveedor de compras
-- -----------------------------------------------------------------------------
-- La FK part_purchases.supplier_company_id era ON DELETE SET NULL (B7): borrar la
-- empresa dejaba cada compra sin saber a quién se le compró, EN SILENCIO. El
-- historial de compras es plata gastada y «a quién» es parte de ella. Se cambia a
-- RESTRICT —la empresa no se borra mientras sea proveedor de compras— y un trigger
-- BEFORE DELETE da el mensaje legible con la cuenta en vez del 23503 crudo de la
-- FK («update or delete on table … violates foreign key constraint …»). La FK
-- sigue ahí de respaldo.
--
-- Quien resuelve el bloqueo cambia el proveedor de esas compras (hoja de compras,
-- parts.cost.write). El admin no ve compras (parts.cost.read es del dueño): el
-- mensaje se lo dice.

ALTER TABLE "public"."part_purchases"
    DROP CONSTRAINT "part_purchases_supplier_company_id_fkey";
ALTER TABLE "public"."part_purchases"
    ADD CONSTRAINT "part_purchases_supplier_company_id_fkey" FOREIGN KEY ("supplier_company_id") REFERENCES "public"."contact_companies"("id") ON DELETE RESTRICT;

COMMENT ON COLUMN "public"."part_purchases"."supplier_company_id" IS 'A quién se le compró: una empresa de contact_companies (propósito proveedor_repuestos, §3.3). ON DELETE RESTRICT (B8; era SET NULL): una empresa que es proveedor de compras no se borra —el historial de compras no pierde en silencio a quién se le compró—; el trigger trg_contact_companies_no_part_purchases da el mensaje legible con la cuenta. Su nombre lo resuelve parts_contact_names(), que sólo nombra a un proveedor de compras a quien tiene parts.cost.read.';

CREATE OR REPLACE FUNCTION "public"."enforce_contact_company_no_part_purchases"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_count integer;
begin
  select count(*) into v_count
    from public.part_purchases pu
   where pu.supplier_company_id = old.id;

  if v_count > 0 then
    raise exception
      'No se puede eliminar «%»: es el proveedor de % compra(s) de repuestos. Cambiá el proveedor de esas compras antes (lo hace quien administra los costos de repuestos): así el historial de compras no pierde a quién se le compró.',
      old.name, v_count
      using errcode = '23503';
  end if;
  return old;
end;
$$;

ALTER FUNCTION "public"."enforce_contact_company_no_part_purchases"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_contact_company_no_part_purchases"() IS 'BEFORE DELETE de contact_companies: una empresa que es proveedor de compras de repuestos no se borra (23503 con un mensaje legible que cuenta las compras; la FK part_purchases_supplier_company_id_fkey RESTRICT es el respaldo). Sólo cuenta —nunca devuelve un monto—. SECURITY DEFINER para contar sin depender de la RLS de part_purchases (parts.cost.read): quien borra empresas es admin/owner y puede no tener esa clave. No se llama por la API.';

REVOKE ALL ON FUNCTION "public"."enforce_contact_company_no_part_purchases"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_contact_company_no_part_purchases"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_contact_company_no_part_purchases"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_contact_company_no_part_purchases"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_contact_companies_no_part_purchases" BEFORE DELETE ON "public"."contact_companies"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_contact_company_no_part_purchases"();

-- La cuenta para el mensaje de impacto de la pantalla de contactos. Sólo una
-- CUENTA —nunca un monto, un proveedor ni una fecha—, y sólo para quien puede
-- gestionar esa empresa (can_access_contact_company: admin/owner y la empresa es
-- compartida o suya): no es una forma de preguntar por empresas ajenas.

CREATE OR REPLACE FUNCTION "public"."part_company_purchase_count"("p_company_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.can_access_contact_company(p_company_id) then
    raise exception 'No tenés acceso a esa empresa.'
      using errcode = '42501';
  end if;

  return (
    select count(*)::integer
      from public.part_purchases pu
     where pu.supplier_company_id = p_company_id
  );
end;
$$;

ALTER FUNCTION "public"."part_company_purchase_count"("p_company_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_company_purchase_count"("p_company_id" "uuid") IS 'Cuántas compras de repuestos tienen a esta empresa como proveedor (B8): el número del mensaje de impacto al borrar una empresa. Sólo una CUENTA, nunca un monto: no es un costo. SECURITY DEFINER porque quien borra empresas (admin/owner) puede no tener parts.cost.read; el gate es can_access_contact_company (42501): sólo se cuenta lo de una empresa que quien llama puede gestionar.';

REVOKE ALL ON FUNCTION "public"."part_company_purchase_count"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_company_purchase_count"("uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."part_company_purchase_count"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_company_purchase_count"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 7. project.vehicle_arrived en una venta suelta
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002300000 con UNA condición más en la rama de la llegada: una
-- venta suelta no tiene vehículo que llegue, así que el requisito se cumple (si no,
-- un repuesto vendido suelto quedaría trabado para siempre en una fase que lo pide,
-- sin forma de cargar una llegada que no existe).

CREATE OR REPLACE FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text")
RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'item.supplier'            THEN i.supplier_company_id IS NOT NULL
      WHEN 'item.courier'             THEN i.courier_company_id IS NOT NULL
      WHEN 'item.carrier'             THEN i.carrier_company_id IS NOT NULL
      WHEN 'item.workshop'            THEN i.workshop_company_id IS NOT NULL
      WHEN 'item.us_warehouse'        THEN i.us_warehouse_company_id IS NOT NULL
      WHEN 'item.tracking_number'     THEN NULLIF(BTRIM(i.tracking_number), '') IS NOT NULL
      WHEN 'item.container_number'    THEN NULLIF(BTRIM(i.container_number), '') IS NOT NULL
      WHEN 'item.transport_mode'      THEN i.transport_mode_id IS NOT NULL
      WHEN 'item.origin_port'         THEN i.origin_port_id IS NOT NULL
      WHEN 'item.destination_port'    THEN i.destination_port_id IS NOT NULL
      WHEN 'item.departed_at'         THEN i.departed_at IS NOT NULL
      WHEN 'item.eta'                 THEN i.eta IS NOT NULL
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
    FROM public.part_items i
    WHERE i.id = p_item_id
  ), false)
$$;

ALTER FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_field_is_set"("p_item_id" "uuid", "p_field_key" "text") IS 'Evalúa si un dato de un repuesto (part_items) está cargado — no nulo y, si es texto, no en blanco — para un requisito kind = field del flujo de repuestos. Catálogo de claves en _part_state_requirement_fields(); una clave fuera de él da false. Una FK con ON DELETE SET NULL (la empresa o el puerto borrados) deja el dato sin cargar sola. project.vehicle_arrived (B5) es la regla de la llegada de part_projects_vehicle_status(): se cumple con status arrived o passed (§8), y (B8) siempre en un proyecto de VENTA SUELTA, que no tiene vehículo que llegue. project.client_paid (B7) se cumple con AL MENOS UN part_project_payments del proyecto, de cualquier monto y moneda: lo lee como DEFINER (sin pedirle parts.cost.read a quien mueve el repuesto) y devuelve sólo un booleano — no filtra montos. SECURITY INVOKER y SIN EXECUTE para authenticated: sólo la llaman change_part_item_state y change_part_items_state (DEFINER), así que no es un oráculo de datos de ítems ni de pagos ajenos. docs/repuestos-y-flujos.md §2.2, §2.3, §6.5, §8.';

REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_field_is_set"("uuid", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 8. parts.project.write: las RPC nuevas en su enforced_at
-- -----------------------------------------------------------------------------
-- UPDATE de metadatos del catálogo (precedente: 20260912110000), idempotente.
UPDATE "public"."permissions"
   SET "enforced_at" = "enforced_at" || ', fn:mark_part_item_surplus, fn:move_part_item_to_project'
 WHERE "key" = 'parts.project.write'
   AND position('fn:move_part_item_to_project' in "enforced_at") = 0;

COMMIT;
