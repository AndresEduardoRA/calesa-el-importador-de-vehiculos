-- =============================================================================
-- 20261002370000 — Repuestos B10b: aceptar una cotización crea los repuestos en el orden
-- de sus líneas, y el costo 0 cae en el tramo más bajo
-- -----------------------------------------------------------------------------
-- B10b de docs/repuestos-y-flujos.md (§9.2, §9.3). Dos retoques a lo que dejó la base de
-- B10 (20261002360000), sin tablas ni claves nuevas:
--
--   1. accept_part_quote creaba todos los repuestos con el mismo created_at (now() es el
--      instante de la transacción) y la hoja del proyecto ordena por created_at, id: los
--      tres repuestos de una cotización aparecían en el orden de un uuid al azar. Ahora cada
--      INSERT lleva created_at = clock_timestamp() y nacen en el orden de las líneas. El
--      resto del cuerpo es idéntico al de 20261002360000. CREATE OR REPLACE conserva las ACL
--      y repite el REVOKE (CLAUDE.md, «anon siempre cerrado»).
--
--   2. Los comentarios de dos columnas de part_quote_lines decían que un costo exactamente 0
--      «no cae en ningún tramo». Ya no es así: el tramo más bajo incluye su límite inferior
--      (el «0 – 100» de la planilla incluye el 0; una pieza que trae el cliente cuesta 0 y
--      paga logística y caja). El cálculo es del motor TypeScript (suggestLogistics); la base
--      sólo guarda lo sugerido y lo usado, así que sólo cambian los comentarios.
--
-- DATOS: ninguno.
-- REVERSIÓN: volver a aplicar el accept_part_quote y los COMMENT de 20261002360000.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."accept_part_quote"(
  "p_quote_id" "uuid",
  "p_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_quote     public.part_quotes;
  v_project   public.part_projects;
  v_line      record;
  v_item_id   uuid;
  v_item_ids  uuid[] := '{}';
  v_initials  uuid[];
  v_state     uuid;
  v_n         integer;
  v_missing   integer;
  v_first_gap text;
  v_total     numeric := 0;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (public.has_permission('parts.quote.write') and public.has_permission('parts.project.write')) then
    raise exception 'Aceptar una cotización pide poder cotizar y poder editar repuestos.'
      using errcode = '42501';
  end if;

  -- El candado de la cotización serializa dos aceptaciones: la segunda espera, ve
  -- «aceptada» y se rechaza sin crear nada.
  select * into v_quote from public.part_quotes where id = p_quote_id for update;
  if not found then
    raise exception 'La cotización no existe: puede que ya la hayan borrado.'
      using errcode = '23503';
  end if;

  -- PT409 (no 40001): aceptar otra vez no se resuelve reintentando.
  if v_quote.status = 'accepted' then
    raise exception 'La cotización ya fue aceptada: sus repuestos ya están en el proyecto.'
      using errcode = 'PT409';
  end if;
  if v_quote.status <> 'draft' then
    raise exception 'La cotización está descartada: no se puede aceptar.'
      using errcode = '23514';
  end if;

  select * into v_project from public.part_projects where id = v_quote.project_id for update;
  if v_project.closed_at is not null then
    raise exception 'El proyecto «%» está cerrado: reabrilo antes de aceptar la cotización.', v_project.vehicle_label
      using errcode = '23514';
  end if;

  select count(*) into v_n from public.part_quote_lines where quote_id = p_quote_id;
  if v_n = 0 then
    raise exception 'La cotización no tiene líneas.'
      using errcode = '23514';
  end if;

  select count(*), min(description) into v_missing, v_first_gap
    from public.part_quote_lines where quote_id = p_quote_id and total is null;
  if v_missing > 0 then
    raise exception 'Falta el monto de % línea(s), por ejemplo «%»: completá la logística o la caja antes de aceptar.', v_missing, v_first_gap
      using errcode = '23514';
  end if;

  -- La fase inicial: con una sola activa no hay nada que elegir; con varias se pide cuál.
  select coalesce(array_agg(s.id order by s.sort_order, s.name), '{}')
    into v_initials
    from public.part_states s where s.is_initial and s.is_active;
  if coalesce(array_length(v_initials, 1), 0) = 0 then
    raise exception 'El flujo de repuestos no tiene una fase inicial activa: configurala en Flujo de fases antes de aceptar.'
      using errcode = '23514';
  elsif array_length(v_initials, 1) = 1 then
    v_state := v_initials[1];
  elsif p_state_id is not null and p_state_id = any (v_initials) then
    v_state := p_state_id;
  else
    raise exception 'Elegí la fase en la que entran los repuestos.'
      using errcode = '22023';
  end if;

  for v_line in
    select * from public.part_quote_lines where quote_id = p_quote_id order by position, created_at, id
  loop
    -- created_at = clock_timestamp(): dentro de una transacción now() es el mismo instante
    -- para todas, y la hoja ordena los repuestos por created_at, id (un uuid al azar). Con
    -- clock_timestamp() cada repuesto nace después del anterior y la hoja los muestra en el
    -- orden de las líneas de la cotización.
    insert into public.part_items
      (project_id, description, part_type_id, condition_id, quantity, price, price_currency,
       current_state_id, created_by, updated_by, created_at)
    values
      (v_quote.project_id, v_line.description, v_line.part_type_id, v_line.condition_id,
       v_line.quantity, v_line.total, v_quote.currency, v_state, auth.uid(), auth.uid(),
       clock_timestamp())
    returning id into v_item_id;

    update public.part_quote_lines set part_item_id = v_item_id where id = v_line.id;
    v_item_ids := v_item_ids || v_item_id;
    v_total := v_total + v_line.total;
  end loop;

  update public.part_quotes
     set status = 'accepted', accepted_at = now(), accepted_by = auth.uid(), updated_by = auth.uid()
   where id = p_quote_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_quote_accepted', auth.uid(), 'part_quotes', p_quote_id,
    jsonb_build_object('status', 'draft'),
    jsonb_build_object('status', 'accepted',
                       'project_id', v_quote.project_id,
                       'currency', v_quote.currency,
                       'items', v_n,
                       'total', v_total));

  return jsonb_build_object(
    'quote_id', p_quote_id,
    'project_id', v_quote.project_id,
    'item_ids', to_jsonb(v_item_ids));
end;
$$;

ALTER FUNCTION "public"."accept_part_quote"("p_quote_id" "uuid", "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."accept_part_quote"("p_quote_id" "uuid", "p_state_id" "uuid") IS 'Acepta una cotización de repuestos: crea un part_items por línea, EN EL ORDEN DE LAS LÍNEAS, en la fase inicial (precio = total de la línea, price_currency = la de la cotización, cantidad/tipo/condición de la línea), guarda en cada línea el ítem que creó, marca la cotización accepted y audita part_quote_accepted, todo en una transacción. IDEMPOTENTE: el candado de la cotización serializa dos llamadas y la segunda recibe PT409 «ya fue aceptada» sin crear nada. Rechaza (23514) una cotización sin líneas, con una línea sin total, descartada, de un proyecto cerrado o sin fase inicial activa; con varias fases iniciales pide p_state_id (22023). Devuelve {quote_id, project_id, item_ids}. Gate: parts.quote.write Y parts.project.write (42501).';

REVOKE ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."accept_part_quote"("uuid", "uuid") TO "service_role";

COMMENT ON COLUMN "public"."part_quote_lines"."cost" IS 'El costo de la línea, en la moneda de la cotización. Un costo exactamente 0 (una pieza que trae el cliente) es válido y cae en el tramo más bajo, que incluye su límite inferior: paga logística y caja.';
COMMENT ON COLUMN "public"."part_quote_lines"."logistics_suggested" IS 'La logística que daba la tabla de tramos del snapshot para este costo (el tramo más bajo incluye su límite inferior, así que un costo 0 tiene sugerencia); NULL si no había: por encima del último tramo.';

COMMIT;
