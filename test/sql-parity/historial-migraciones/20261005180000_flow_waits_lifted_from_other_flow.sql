-- =============================================================================
-- 20261005180000 — H10 de la auditoría de coherencia: una espera que se apaga desde el otro flujo
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H10 (sondas d5, d6, d7 y ed4) y docs/flujos-por-origen.md §3.3 y
-- §3.4. Es DISEÑO, no un error: una espera «no aplica» cuando el proyecto de repuestos del vehículo o
-- de la unidad se cerró (`closed_at`) o cuando sus repuestos pasaron a stock (`surplus_at`), y con eso
-- quien tiene `parts.project.write` destraba una entidad de logística o de China sin ninguna clave
-- suya. Eso NO CAMBIA: ninguna espera cambia de veredicto. Lo que faltaba es que quedara DICHO:
--
--   1. LA BITÁCORA (esta migración). Cuando se cierra el proyecto de una entidad en curso, o un
--      repuesto que le faltaba pasa a stock, y con eso una espera BLOQUEANTE deja de frenarla, la
--      bitácora de auditoría guarda una fila por entidad (`flow_wait_lifted`, target_table =
--      'vehicles' | 'china_units', target_id = la entidad): quién, qué causa y —por espera— la fase
--      que la lleva, la fase esperada y cuántos repuestos quedaron sin llegar.
--   2. LA CONFIRMACIÓN. `part_wait_lift_preview` calcula lo mismo ANTES de actuar, para que
--      Repuestos pida confirmar («destraba a X, que espera «Instalado»: 0 de 2»). No es una clave
--      más: no exige permiso nuevo y la base no la pide al escribir.
--   3. LA FICHA. `vehicle_wait_status` y `china_unit_wait_status` devuelven, por espera de una
--      entidad en curso, también las que NO APLICAN con el motivo (proyecto cerrado, repuestos a
--      stock, sin proyecto, sin repuestos), quién y cuándo, y las que ya están cumplidas pero hoy
--      tienen un repuesto pendiente (d7: se agregó o volvió uno después de entrar).
--
-- ⚠ POR QUÉ LA BITÁCORA DE AUDITORÍA Y NO `vehicle_state_history` / `china_unit_state_history`.
-- La ficha de cada entidad muestra el historial de fases con la nota de cada movimiento, y una fila
-- «sin cambio de fase» (from = to, como la de `mark_part_item_surplus` en el historial del
-- repuesto) quedaría ahí a la vista. Pero ese historial es también EL RELOJ DE LA FASE: `state_entered_at`
-- de `logistics_chain_summary`, `days_in_state` de las alertas de demora (USA y China) y las fechas del
-- recorrido leen el `max(changed_at)` de las filas que llegan a la fase actual. Una fila nueva
-- reiniciaría esos relojes justo cuando alguien le destraba la espera a la entidad, escondiendo la
-- demora. Tocar esos lectores sería tocar otros huecos. La bitácora de auditoría no es el reloj de
-- nadie, no se borra y ya es donde esta base guarda «quién hizo qué»; la ficha la lee con un lector
-- DEFINER (sólo owner y admin leen `audit_logs` directo).
--
-- QUÉ ES «UNA ESPERA QUE SE LEVANTA» (la misma definición en la bitácora y en la confirmación)
--   · la entidad está EN CURSO: su fase actual no es final y, si es un vehículo, no está en la papelera;
--   · la espera es BLOQUEANTE (`is_blocking`) y la fase que la lleva está activa;
--   · la entidad todavía NO LLEGÓ a esa fase (`_vehicle_reached_state` / `_china_unit_reached_state`
--     = 'pending'): a una fase que ya pisó o pasó la espera no le importa (eso es d7, abajo);
--   · hoy FRENA: aplica (proyecto abierto con repuestos en curso) y tiene repuestos pendientes;
--   · y la acción la deja sin frenar: cerrar el proyecto la hace no aplicar; pasar a stock el repuesto
--     que faltaba deja a NINGUNO pendiente. Pasar a stock un repuesto que ya llegó, o uno de varios
--     pendientes, no levanta nada y no se registra.
--
-- D7 (la espera que se cumplió y después se agregó un repuesto que no llegó). La espera se evalúa SÓLO al
-- entrar a la fase (§3.2): una vez adentro, un repuesto nuevo no frena a nadie. No se cambia (sería cambiar
-- el veredicto). Lo que se agrega es que la ficha lo diga: una entidad que ya pisó o pasó la fase P, cuya
-- espera BLOQUEANTE de P hoy tiene repuestos pendientes, lo muestra con los números. El texto es neutral
-- (no afirma cuándo se agregó): sirve igual para un repuesto nuevo, uno que volvió del stock, un proyecto
-- reabierto y una espera configurada después de entrar.
--
-- EL ATAJO EN EL OTRO SENTIDO (algo del vehículo o de la unidad que apague la espera de un repuesto).
-- Existe UNO: mandar un vehículo USA a la papelera. Un repuesto cuya fase espera «el vehículo en X» deja
-- de esperar si el vehículo no se puede leer (§3.3: «USA en la papelera, o purgado»), y quien manda a la
-- papelera es dueño o admin (o el asesor creador, si no hay repuestos en curso). No existe para China: una
-- unidad no va a la papelera y `delete_china_unit` rechaza borrar una con proyecto (§2.5). Vincular o
-- desvincular el proyecto lo hace Repuestos, no el vehículo. Se lo trata igual: una fila en la bitácora del
-- vehículo (`vehicle_trashed`: cuántos repuestos, por fase, dejaron de esperarlo) y la misma frase en la
-- confirmación de la papelera (`vehicle_trash_wait_preview`). Restaurar no se registra: las esperas
-- vuelven a aplicar solas.
--
-- QUÉ NO CAMBIA
--   · Las tres RPC de cambio de fase (change_vehicle_state, change_china_unit_state,
--     change_part_item_state) y sus evaluadores: ni una línea. `state_transition` de rbac-smoke, idéntica.
--   · Ninguna espera cambia de veredicto. Cerrar el proyecto y pasar a stock se siguen permitiendo con
--     `parts.project.write`, sin otra clave y sin confirmación del lado de la base (la confirmación es de la
--     pantalla). mark_part_item_surplus y la acción de cerrar no se tocan: la bitácora cuelga de TRIGGERS
--     (`closed_at` se escribe por PATCH directo; `surplus_at` sólo por la RPC, pero un trigger cubre toda
--     puerta).
--   · Nada de datos: sin backfill, sin UUID literales; las filas de bitácora nacen de aquí en adelante.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): cada función nueva lleva su REVOKE estático y con firma
-- completa. Las internas y los triggers no tienen EXECUTE para authenticated; los cuatro lectores sí, con su
-- gate adentro (`can_access_vehicle_logistics`, `china.unit.read`, `parts.project.read`).
--
-- REVERSIÓN: DROP de los tres triggers y de las funciones. Las filas ya escritas en audit_logs quedan.
-- =============================================================================

BEGIN;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Qué espera deja de frenar: el cálculo común
-- ─────────────────────────────────────────────────────────────────────────────
-- p_item_id NULL = «se cierra el proyecto» (toda espera que hoy frena deja de aplicar);
-- p_item_id = un repuesto = «ese repuesto pasa a stock» (sólo se levanta la espera que frenaba ÚNICAMENTE
-- ese repuesto). Los números son los de ANTES de actuar: «0 de 2». DEFINER y sin gate porque la llaman el
-- trigger (que corre en la transacción de quien actúa) y los lectores, que ponen el suyo.

CREATE FUNCTION "public"."_parts_wait_lift_rows"("p_project_id" "uuid", "p_item_id" "uuid")
RETURNS TABLE (
  "entity_kind" "text",
  "entity_id" "uuid",
  "entity_label" "text",
  "state_id" "uuid",
  "state_name" "text",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "total" integer,
  "arrived" integer,
  "ended" integer,
  "pending" integer
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT 'vehicle'::text,
         v.id,
         concat_ws(' · ', v.name, v.lot)::text,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         f.total,
         f.arrived,
         f.ended,
         f.pending
    FROM public.part_projects p
    JOIN public.vehicles v ON v.id = p.vehicle_id AND v.deleted_at IS NULL
    JOIN public.vehicle_states cs ON cs.id = v.current_state_id AND NOT cs.is_final
    JOIN public.vehicle_state_requirements r ON r.kind = 'wait' AND r.is_blocking
    JOIN public.vehicle_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._vehicle_parts_wait_facts(v.id, r.wait_part_state_id) f
   WHERE p.id = p_project_id
     AND f.applies
     AND f.pending > 0
     AND COALESCE((SELECT x.status FROM public._vehicle_reached_state(v.id, r.state_id) x), 'pending') = 'pending'
     AND (p_item_id IS NULL
          OR NOT EXISTS (
            SELECT 1
              FROM public.part_items i2
             WHERE i2.project_id = p.id
               AND i2.surplus_at IS NULL
               AND i2.id <> p_item_id
               AND COALESCE((SELECT x.status FROM public._part_item_reached_state(i2.id, r.wait_part_state_id) x), 'pending') = 'pending'))
  UNION ALL
  SELECT 'china_unit'::text,
         u.id,
         (u.model_label || ' (' || u.client_name || ')')::text,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         f.total,
         f.arrived,
         f.ended,
         f.pending
    FROM public.part_projects p
    JOIN public.china_units u ON u.id = p.china_unit_id
    JOIN public.china_unit_states cs ON cs.id = u.current_state_id AND NOT cs.is_final
    JOIN public.china_unit_state_requirements r ON r.kind = 'wait' AND r.is_blocking
    JOIN public.china_unit_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._china_unit_parts_wait_facts(u.id, r.wait_part_state_id) f
   WHERE p.id = p_project_id
     AND f.applies
     AND f.pending > 0
     AND COALESCE((SELECT x.status FROM public._china_unit_reached_state(u.id, r.state_id) x), 'pending') = 'pending'
     AND (p_item_id IS NULL
          OR NOT EXISTS (
            SELECT 1
              FROM public.part_items i2
             WHERE i2.project_id = p.id
               AND i2.surplus_at IS NULL
               AND i2.id <> p_item_id
               AND COALESCE((SELECT x.status FROM public._part_item_reached_state(i2.id, r.wait_part_state_id) x), 'pending') = 'pending'))
   ORDER BY 1, 2, 5, 7
$$;

ALTER FUNCTION "public"."_parts_wait_lift_rows"("p_project_id" "uuid", "p_item_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_parts_wait_lift_rows"("p_project_id" "uuid", "p_item_id" "uuid") IS 'H10: las esperas BLOQUEANTES de una entidad en curso (vehículo USA fuera de la papelera, o unidad China; fase actual no final) que HOY frenan —aplican y tienen repuestos pendientes— y que cerrar el proyecto p_project_id (p_item_id NULL) o pasar a stock el repuesto p_item_id dejaría sin frenar, sobre una fase activa a la que la entidad todavía no llegó. Una fila por espera, con los números de ANTES de actuar. Es lo que escriben los triggers en la bitácora y lo que muestra la confirmación de Repuestos. SIN GATE (sólo la llaman funciones DEFINER); authenticated no tiene EXECUTE.';

REVOKE ALL ON FUNCTION "public"."_parts_wait_lift_rows"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_parts_wait_lift_rows"("uuid", "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_parts_wait_lift_rows"("uuid", "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_parts_wait_lift_rows"("uuid", "uuid") TO "service_role";

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. La fila de bitácora, una por entidad, y los dos triggers que la escriben
-- ─────────────────────────────────────────────────────────────────────────────

CREATE FUNCTION "public"."_log_parts_wait_lift"(
  "p_project_id" "uuid", "p_cause" "text", "p_item_id" "uuid", "p_extra" "jsonb"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_row record;
begin
  for v_row in
    select r.entity_kind,
           r.entity_id,
           max(r.entity_label) as label,
           jsonb_agg(
             jsonb_build_object(
               'state', r.state_name,
               'waits_for', r.wait_state_name,
               'total', r.total,
               'arrived', r.arrived,
               'ended', r.ended,
               'pending', r.pending)
             order by r.state_name, r.wait_state_name) as waits
      from public._parts_wait_lift_rows(p_project_id, p_item_id) r
     group by r.entity_kind, r.entity_id
  loop
    insert into public.audit_logs
      (action, actor_id, target_table, target_id, new_data)
    values (
      'flow_wait_lifted', auth.uid(),
      case v_row.entity_kind when 'vehicle' then 'vehicles' else 'china_units' end,
      v_row.entity_id,
      jsonb_build_object('cause', p_cause,
                         'project_id', p_project_id,
                         'label', v_row.label,
                         'waits', v_row.waits)
        || coalesce(p_extra, '{}'::jsonb)
    );
  end loop;
end;
$$;

ALTER FUNCTION "public"."_log_parts_wait_lift"("p_project_id" "uuid", "p_cause" "text", "p_item_id" "uuid", "p_extra" "jsonb") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_log_parts_wait_lift"("p_project_id" "uuid", "p_cause" "text", "p_item_id" "uuid", "p_extra" "jsonb") IS 'H10: escribe en audit_logs una fila flow_wait_lifted por entidad cuyas esperas deja de frenar la acción p_cause (project_closed | parts_to_stock) sobre p_project_id. new_data: cause, project_id, label y waits (por espera: state = la fase que la lleva, waits_for = la fase de Repuestos esperada, y total, arrived, ended, pending de ANTES de actuar), más p_extra (closed_at, o item_id y note). Sin esperas que levantar no escribe nada. Se llama desde los triggers BEFORE, así que los números son los de antes. Sin EXECUTE para authenticated.';

REVOKE ALL ON FUNCTION "public"."_log_parts_wait_lift"("uuid", "text", "uuid", "jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_log_parts_wait_lift"("uuid", "text", "uuid", "jsonb") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_log_parts_wait_lift"("uuid", "text", "uuid", "jsonb") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_log_parts_wait_lift"("uuid", "text", "uuid", "jsonb") TO "service_role";

-- BEFORE y no AFTER: los números tienen que ser los de antes de la acción, y los lectores de la cuenta
-- (`closed_at IS NULL`, `surplus_at IS NULL`) ven todavía la fila vieja. La fila de bitácora nace en la
-- misma transacción: si el UPDATE se rechaza (RLS, otro trigger) se va con él.
CREATE FUNCTION "public"."trg_part_projects_wait_lift"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if old.closed_at is null and new.closed_at is not null then
    perform public._log_parts_wait_lift(
      new.id, 'project_closed', null,
      jsonb_build_object('closed_at', new.closed_at));
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."trg_part_projects_wait_lift"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."trg_part_projects_wait_lift"() IS 'H10: BEFORE UPDATE OF closed_at sobre part_projects. Al CERRAR un proyecto (closed_at NULL → valor) deja en la bitácora de cada entidad en curso que pierde una espera bloqueante la fila flow_wait_lifted (cause project_closed). Reabrir no escribe nada: las esperas vuelven a aplicar solas. No rechaza nada.';

REVOKE ALL ON FUNCTION "public"."trg_part_projects_wait_lift"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trg_part_projects_wait_lift"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."trg_part_projects_wait_lift"() FROM "authenticated";

CREATE TRIGGER "trg_part_projects_wait_lift" BEFORE UPDATE OF "closed_at" ON "public"."part_projects"
  FOR EACH ROW EXECUTE FUNCTION "public"."trg_part_projects_wait_lift"();

CREATE FUNCTION "public"."trg_part_items_wait_lift"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if old.surplus_at is null and new.surplus_at is not null then
    perform public._log_parts_wait_lift(
      old.project_id, 'parts_to_stock', old.id,
      jsonb_build_object('item_id', old.id, 'note', new.surplus_note));
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."trg_part_items_wait_lift"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."trg_part_items_wait_lift"() IS 'H10: BEFORE UPDATE OF surplus_at sobre part_items. Al pasar un repuesto a stock (surplus_at NULL → valor) deja en la bitácora de cada entidad en curso cuya espera bloqueante frenaba SÓLO ese repuesto la fila flow_wait_lifted (cause parts_to_stock, con el item_id y la nota). Salir del stock no escribe nada. No rechaza nada.';

REVOKE ALL ON FUNCTION "public"."trg_part_items_wait_lift"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trg_part_items_wait_lift"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."trg_part_items_wait_lift"() FROM "authenticated";

CREATE TRIGGER "trg_part_items_wait_lift" BEFORE UPDATE OF "surplus_at" ON "public"."part_items"
  FOR EACH ROW EXECUTE FUNCTION "public"."trg_part_items_wait_lift"();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. La confirmación de Repuestos: lo mismo, antes de actuar
-- ─────────────────────────────────────────────────────────────────────────────
-- `label` es el motivo redactado por la base (`_parts_wait_label`), el mismo de «Falta …» y del rechazo
-- de una RPC de cambio de fase: sólo números. Gate: `parts.project.read` (quien ve el proyecto ya ve el
-- vehículo y los repuestos que se cuentan). No exige permiso de escritura: la confirmación es de la pantalla
-- y quien no puede escribir no llega a ella.

CREATE FUNCTION "public"."part_wait_lift_preview"("p_project_id" "uuid", "p_item_id" "uuid" DEFAULT NULL)
RETURNS TABLE (
  "entity_kind" "text",
  "entity_id" "uuid",
  "entity_label" "text",
  "state_name" "text",
  "wait_state_name" "text",
  "total" integer,
  "arrived" integer,
  "pending" integer,
  "label" "text"
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    raise exception 'No tenés permiso para ver los proyectos de repuestos.'
      using errcode = '42501';
  end if;

  if p_item_id is not null
     and not exists (select 1 from public.part_items i
                      where i.id = p_item_id and i.project_id = p_project_id) then
    raise exception 'Ese repuesto no es de ese proyecto.'
      using errcode = '23514';
  end if;

  return query
    select r.entity_kind, r.entity_id, r.entity_label, r.state_name, r.wait_state_name,
           r.total, r.arrived, r.pending,
           public._parts_wait_label(r.wait_state_name, r.total, r.arrived, r.ended)
      from public._parts_wait_lift_rows(p_project_id, p_item_id) r;
end;
$$;

ALTER FUNCTION "public"."part_wait_lift_preview"("p_project_id" "uuid", "p_item_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_wait_lift_preview"("p_project_id" "uuid", "p_item_id" "uuid") IS 'H10: qué esperas bloqueantes de una entidad en curso (vehículo USA o unidad China del proyecto) dejaría sin frenar CERRAR el proyecto p_project_id (p_item_id NULL) o pasar a stock el repuesto p_item_id: una fila por espera, con la entidad, la fase que la lleva, la fase de Repuestos esperada y los números de ahora (llegaron de total) más el motivo redactado por la base. Cero filas = no destraba a nadie (o el proyecto ya está cerrado). Es el cálculo que la bitácora (flow_wait_lifted) guarda al actuar. No escribe nada. Gate: parts.project.read (42501). Un repuesto de otro proyecto: 23514.';

REVOKE ALL ON FUNCTION "public"."part_wait_lift_preview"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_wait_lift_preview"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."part_wait_lift_preview"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_wait_lift_preview"("uuid", "uuid") TO "service_role";

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. La ficha: todas las esperas que importan, con el motivo de las que no aplican
-- ─────────────────────────────────────────────────────────────────────────────
-- `vehicle_waits` / `china_unit_waits` (E2, C2) no se tocan: devuelven sólo las que APLICAN y los lectores
-- de la cadena las leen como «cumplida» si no hay fila. Estos dos son un lector aparte, para el panel de la
-- ficha de UNA entidad (acotado a los ids que se le pasan), con las mismas puertas de quien mira.
--
-- Filas: toda espera de una fase ACTIVA de una entidad EN CURSO que (a) la entidad todavía no pisó —el
-- panel dice si frena, si ya se cumple o si NO APLICA y por qué—, o (b) ya pisó o pasó pero es bloqueante y
-- hoy tiene repuestos pendientes (d7).
--
--   reached  arrived | passed | pending (la entidad frente a la fase que lleva la espera)
--   applies  la espera se evalúa hoy (proyecto abierto con repuestos en curso)
--   reason   NULL si aplica; si no, no_project | closed | all_stock | no_parts
--   closed_at / closed_by_name   (closed) cuándo, y quién si la bitácora lo guardó (sólo si al cerrar se
--                                levantó una espera: un cierre que no destrabó a nadie no se audita)
--   stock_count                  repuestos del proyecto que pasaron a stock
--   event_at / event_by_name     (all_stock) el último repuesto que pasó a stock, y quién
-- Los nombres vienen de `profiles` (legible por todo autenticado) y los hechos de `audit_logs`, que sólo
-- leen owner y admin: por eso el lector es DEFINER, con el gate de la entidad.

CREATE FUNCTION "public"."vehicle_wait_status"("p_vehicle_ids" "uuid"[])
RETURNS TABLE (
  "vehicle_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "state_name" "text",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "reached" "text",
  "applies" boolean,
  "reason" "text",
  "total" integer,
  "arrived" integer,
  "ended" integer,
  "pending" integer,
  "label" "text",
  "closed_at" timestamp with time zone,
  "closed_by_name" "text",
  "stock_count" integer,
  "event_at" timestamp with time zone,
  "event_by_name" "text"
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT v.id,
         r.id,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         COALESCE(rs.status, 'pending'),
         f.applies,
         CASE WHEN f.applies THEN NULL
              WHEN pj.id IS NULL THEN 'no_project'
              WHEN pj.closed_at IS NOT NULL THEN 'closed'
              WHEN pj.items_stock > 0 THEN 'all_stock'
              ELSE 'no_parts' END,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         CASE WHEN f.applies THEN public._parts_wait_label(ps.name, f.total, f.arrived, f.ended) END,
         pj.closed_at,
         cb.full_name,
         COALESCE(pj.items_stock, 0)::integer,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN pj.last_stock_at END,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN sb.full_name END
    FROM public.vehicles v
    JOIN public.vehicle_states cs ON cs.id = v.current_state_id AND NOT cs.is_final
    JOIN public.vehicle_state_requirements r ON r.kind = 'wait'
    JOIN public.vehicle_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._vehicle_parts_wait_facts(v.id, r.wait_part_state_id) f
    LEFT JOIN LATERAL public._vehicle_reached_state(v.id, r.state_id) rs ON true
    LEFT JOIN LATERAL (
      SELECT p.id,
             p.closed_at,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NULL) AS items_live,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS items_stock,
             (SELECT max(i.surplus_at) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS last_stock_at
        FROM public.part_projects p
       WHERE p.vehicle_id = v.id
    ) pj ON true
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.audit_logs a
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE a.action = 'flow_wait_lifted'
         AND a.target_table = 'vehicles'
         AND a.target_id = v.id
         AND a.new_data ->> 'cause' = 'project_closed'
         AND a.new_data ->> 'project_id' = pj.id::text
         AND (a.new_data ->> 'closed_at')::timestamptz = pj.closed_at
       ORDER BY a.id DESC
       LIMIT 1
    ) cb ON pj.closed_at IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.part_items i
        JOIN public.audit_logs a
          ON a.action = 'part_item_surplus_marked' AND a.target_table = 'part_items' AND a.target_id = i.id
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE i.project_id = pj.id AND i.surplus_at IS NOT NULL
       ORDER BY i.surplus_at DESC, a.id DESC
       LIMIT 1
    ) sb ON pj.items_live = 0 AND pj.items_stock > 0
   WHERE v.id = ANY (COALESCE(p_vehicle_ids, ARRAY[]::uuid[]))
     AND v.deleted_at IS NULL
     AND public.can_access_vehicle_logistics(v.id)
     AND (COALESCE(rs.status, 'pending') = 'pending'
          OR (r.is_blocking AND f.applies AND f.pending > 0))
   ORDER BY v.id, s.sort_order, ps.name, r.id
$$;

ALTER FUNCTION "public"."vehicle_wait_status"("p_vehicle_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_wait_status"("p_vehicle_ids" "uuid"[]) IS 'H10: el panel de esperas de la ficha de un vehículo USA en curso. Por espera de una fase activa que el vehículo todavía no pisó —frena, se cumple, o NO APLICA con su motivo (no_project | closed | all_stock | no_parts), quién y cuándo (closed_at y closed_by_name si el cierre levantó una espera y la bitácora lo guardó; event_at y event_by_name del último repuesto que pasó a stock)—, y por espera bloqueante de una fase que ya pisó o pasó y hoy tiene repuestos pendientes (d7: se agregó o volvió uno después de entrar). Sólo números y nombres de personas: nunca descripciones, precios ni proveedores. vehicle_waits no se toca. SECURITY DEFINER (lee repuestos y audit_logs ajenos a quien mira); gate: can_access_vehicle_logistics del vehículo. No devuelve vehículos en la papelera ni en una fase final. Acotada a los ids que se le pasan.';

REVOKE ALL ON FUNCTION "public"."vehicle_wait_status"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_wait_status"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_wait_status"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_wait_status"("uuid"[]) TO "service_role";

CREATE FUNCTION "public"."china_unit_wait_status"("p_unit_ids" "uuid"[])
RETURNS TABLE (
  "unit_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "state_name" "text",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "reached" "text",
  "applies" boolean,
  "reason" "text",
  "total" integer,
  "arrived" integer,
  "ended" integer,
  "pending" integer,
  "label" "text",
  "closed_at" timestamp with time zone,
  "closed_by_name" "text",
  "stock_count" integer,
  "event_at" timestamp with time zone,
  "event_by_name" "text"
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT u.id,
         r.id,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         COALESCE(rs.status, 'pending'),
         f.applies,
         CASE WHEN f.applies THEN NULL
              WHEN pj.id IS NULL THEN 'no_project'
              WHEN pj.closed_at IS NOT NULL THEN 'closed'
              WHEN pj.items_stock > 0 THEN 'all_stock'
              ELSE 'no_parts' END,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         CASE WHEN f.applies THEN public._parts_wait_label(ps.name, f.total, f.arrived, f.ended) END,
         pj.closed_at,
         cb.full_name,
         COALESCE(pj.items_stock, 0)::integer,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN pj.last_stock_at END,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN sb.full_name END
    FROM public.china_units u
    JOIN public.china_unit_states cs ON cs.id = u.current_state_id AND NOT cs.is_final
    JOIN public.china_unit_state_requirements r ON r.kind = 'wait'
    JOIN public.china_unit_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._china_unit_parts_wait_facts(u.id, r.wait_part_state_id) f
    LEFT JOIN LATERAL public._china_unit_reached_state(u.id, r.state_id) rs ON true
    LEFT JOIN LATERAL (
      SELECT p.id,
             p.closed_at,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NULL) AS items_live,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS items_stock,
             (SELECT max(i.surplus_at) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS last_stock_at
        FROM public.part_projects p
       WHERE p.china_unit_id = u.id
    ) pj ON true
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.audit_logs a
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE a.action = 'flow_wait_lifted'
         AND a.target_table = 'china_units'
         AND a.target_id = u.id
         AND a.new_data ->> 'cause' = 'project_closed'
         AND a.new_data ->> 'project_id' = pj.id::text
         AND (a.new_data ->> 'closed_at')::timestamptz = pj.closed_at
       ORDER BY a.id DESC
       LIMIT 1
    ) cb ON pj.closed_at IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.part_items i
        JOIN public.audit_logs a
          ON a.action = 'part_item_surplus_marked' AND a.target_table = 'part_items' AND a.target_id = i.id
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE i.project_id = pj.id AND i.surplus_at IS NOT NULL
       ORDER BY i.surplus_at DESC, a.id DESC
       LIMIT 1
    ) sb ON pj.items_live = 0 AND pj.items_stock > 0
   WHERE u.id = ANY (COALESCE(p_unit_ids, ARRAY[]::uuid[]))
     AND public.has_permission('china.unit.read')
     AND (COALESCE(rs.status, 'pending') = 'pending'
          OR (r.is_blocking AND f.applies AND f.pending > 0))
   ORDER BY u.id, s.sort_order, ps.name, r.id
$$;

ALTER FUNCTION "public"."china_unit_wait_status"("p_unit_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."china_unit_wait_status"("p_unit_ids" "uuid"[]) IS 'H10: el panel de esperas de la ficha de una unidad China en curso. Gemela de vehicle_wait_status: por espera de una fase activa que la unidad todavía no pisó —frena, se cumple, o NO APLICA con su motivo (no_project | closed | all_stock | no_parts), quién y cuándo— y por espera bloqueante de una fase que ya pisó o pasó y hoy tiene repuestos pendientes (d7). Sólo números y nombres de personas. china_unit_waits no se toca. SECURITY DEFINER; gate: china.unit.read. No devuelve unidades en una fase final. Acotada a los ids que se le pasan.';

REVOKE ALL ON FUNCTION "public"."china_unit_wait_status"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."china_unit_wait_status"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."china_unit_wait_status"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."china_unit_wait_status"("uuid"[]) TO "service_role";

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. El atajo en el otro sentido: mandar un vehículo USA a la papelera
-- ─────────────────────────────────────────────────────────────────────────────
-- Los repuestos EN CURSO del vehículo cuya fase espera una fase del vehículo que éste todavía no cumple
-- (pending | ended) y que todavía no llegaron a la fase que lleva la espera. Con el vehículo en la papelera
-- esas esperas no aplican (§3.3). Una fila por (fase de Repuestos que la lleva, fase del vehículo esperada),
-- con cuántos repuestos. Sólo cuenta un vehículo vivo: uno que ya está en la papelera no pasa por acá.

CREATE FUNCTION "public"."_vehicle_trash_wait_lift_rows"("p_vehicle_id" "uuid")
RETURNS TABLE (
  "state_name" "text",
  "wait_state_name" "text",
  "items" integer
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT ps.name,
         vs.name,
         (count(DISTINCT i.id))::integer
    FROM public.part_projects p
    JOIN public.vehicles v ON v.id = p.vehicle_id AND v.deleted_at IS NULL
    JOIN public.part_items i ON i.project_id = p.id AND i.surplus_at IS NULL
    JOIN public.part_states cur ON cur.id = i.current_state_id AND NOT cur.is_final
    JOIN public.part_state_requirements r
      ON r.kind = 'wait' AND r.is_blocking AND r.wait_vehicle_state_id IS NOT NULL
    JOIN public.part_states ps ON ps.id = r.state_id AND ps.is_active
    JOIN public.vehicle_states vs ON vs.id = r.wait_vehicle_state_id
   WHERE p.vehicle_id = p_vehicle_id
     AND COALESCE((SELECT x.status FROM public._vehicle_reached_state(v.id, r.wait_vehicle_state_id) x), 'pending') IN ('pending', 'ended')
     AND COALESCE((SELECT x.status FROM public._part_item_reached_state(i.id, r.state_id) x), 'pending') = 'pending'
   GROUP BY ps.id, ps.name, ps.sort_order, vs.id, vs.name
   ORDER BY ps.sort_order, ps.name, vs.name
$$;

ALTER FUNCTION "public"."_vehicle_trash_wait_lift_rows"("p_vehicle_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_vehicle_trash_wait_lift_rows"("p_vehicle_id" "uuid") IS 'H10: los repuestos en curso (fuera de stock, en una fase no final) del proyecto de un vehículo USA vivo cuya fase espera —de forma bloqueante— una fase del vehículo que éste todavía no cumple (pending o ended) y que no llegaron a la fase que lleva la espera: dejarían de esperar si el vehículo va a la papelera (docs/flujos-por-origen.md §3.3). Una fila por (fase de Repuestos, fase del vehículo esperada) con la cantidad. Un vehículo que ya está en la papelera no devuelve nada. SIN GATE (sólo la llaman funciones DEFINER); authenticated no tiene EXECUTE.';

REVOKE ALL ON FUNCTION "public"."_vehicle_trash_wait_lift_rows"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_trash_wait_lift_rows"("uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_vehicle_trash_wait_lift_rows"("uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_vehicle_trash_wait_lift_rows"("uuid") TO "service_role";

CREATE FUNCTION "public"."trg_vehicles_trash_wait_lift"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_waits jsonb;
begin
  if old.deleted_at is null and new.deleted_at is not null then
    select jsonb_agg(
             jsonb_build_object('state', r.state_name, 'waits_for', r.wait_state_name, 'items', r.items)
             order by r.state_name, r.wait_state_name)
      into v_waits
      from public._vehicle_trash_wait_lift_rows(new.id) r;
    if v_waits is not null then
      insert into public.audit_logs
        (action, actor_id, target_table, target_id, new_data)
      values (
        'flow_wait_lifted', auth.uid(), 'vehicles', new.id,
        jsonb_build_object('cause', 'vehicle_trashed',
                           'label', concat_ws(' · ', new.name, new.lot),
                           'waits', v_waits));
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."trg_vehicles_trash_wait_lift"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."trg_vehicles_trash_wait_lift"() IS 'H10: BEFORE UPDATE OF deleted_at sobre vehicles. Al mandar un vehículo a la papelera (deleted_at NULL → valor) con repuestos en curso que lo esperaban deja en SU bitácora la fila flow_wait_lifted (cause vehicle_trashed): por fase de Repuestos, qué fase del vehículo esperaban y cuántos repuestos. Restaurar no escribe nada. No rechaza nada.';

REVOKE ALL ON FUNCTION "public"."trg_vehicles_trash_wait_lift"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."trg_vehicles_trash_wait_lift"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."trg_vehicles_trash_wait_lift"() FROM "authenticated";

CREATE TRIGGER "trg_vehicles_trash_wait_lift" BEFORE UPDATE OF "deleted_at" ON "public"."vehicles"
  FOR EACH ROW EXECUTE FUNCTION "public"."trg_vehicles_trash_wait_lift"();

-- La confirmación de la papelera: lo mismo, antes de mandar. Gate: parts.project.read (el aviso
-- `repuestos_en_curso` de trash_preview ya nombra los repuestos; esto agrega sólo cuántos dejan de esperar).
CREATE FUNCTION "public"."vehicle_trash_wait_preview"("p_vehicle_ids" "uuid"[])
RETURNS TABLE (
  "vehicle_id" "uuid",
  "state_name" "text",
  "wait_state_name" "text",
  "items" integer
)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.read') then
    return;
  end if;

  return query
    select v.id, r.state_name, r.wait_state_name, r.items
      from public.vehicles v
     cross join lateral public._vehicle_trash_wait_lift_rows(v.id) r
     where v.id = any (coalesce(p_vehicle_ids, array[]::uuid[]))
       and v.deleted_at is null
     order by v.id, r.state_name, r.wait_state_name;
end;
$$;

ALTER FUNCTION "public"."vehicle_trash_wait_preview"("p_vehicle_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_trash_wait_preview"("p_vehicle_ids" "uuid"[]) IS 'H10: por vehículo USA vivo de la lista, cuántos repuestos en curso dejarían de esperar a una fase suyo si se manda a la papelera (por fase de Repuestos que espera y fase del vehículo esperada). Lo que muestra la confirmación de la papelera y lo que guarda la bitácora (flow_wait_lifted, vehicle_trashed). Sin parts.project.read devuelve vacío (no hay nada que mostrar). No lee vehículos en la papelera. No escribe nada. Acotada a los ids que se le pasan.';

REVOKE ALL ON FUNCTION "public"."vehicle_trash_wait_preview"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_trash_wait_preview"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_trash_wait_preview"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_trash_wait_preview"("uuid"[]) TO "service_role";

COMMIT;
