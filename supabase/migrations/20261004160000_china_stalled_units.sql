-- =============================================================================
-- 20261004160000 — D1: la demora en China
-- -----------------------------------------------------------------------------
-- D1 de docs/flujos-por-origen.md (§4.2, §4.3, §8, §9, §12). La regla «alerta por
-- demora» de un flujo la soportaba sólo USA. Este paso le da a China su lector: una
-- unidad que pasa más días de los esperados en una fase avisa, con el MISMO umbral
-- efectivo que USA (`flow_stale_threshold`, §4.3), no con una copia.
--
-- QUÉ ENTRA
--
--   1. `china_unit_states.stale_after_days` (gemela de `vehicle_states.stale_after_days`):
--      NULL hereda `app_settings.logistics_stale_days_default`; 0 = nunca alertar por
--      esa fase; N > 0 = umbral propio. Nace nula (aditiva, sin backfill). La edita
--      `update_china_unit_state`, que gana la clave en el parche.
--   2. `_flow_supports('china', 'stale_alert')` pasa a ser verdadera: la regla se puede
--      encender desde /configuracion/flujos. NACE APAGADA (`_flow_rule_default` no
--      cambia): hasta que el dueño la encienda, `flow_stale_threshold('china', …)` da 0
--      para toda fase y el cron de abajo no toma ninguna unidad.
--   3. `notify_stalled_china_units()`: el cron. Mira las unidades en una fase ACTIVA y NO
--      FINAL (China no tiene «fase de logística»: eso es de USA) cuyos días en la fase
--      superan el umbral, y avisa una vez cada 72 h por unidad y por destinatario.
--   4. El job de pg_cron `china-stalled-units` (diario, 08:25 hora Bolivia).
--
-- DECISIÓN — A QUIÉN AVISA: A QUIEN PUEDE MOVER LA UNIDAD DESDE SU FASE ACTUAL (no a dueño
-- y admin por rol, como la de USA). El texto original de §12 decía «las cuentas con
-- `china.unit.advance` que además pasan la lista de roles de esa fase»; leído con la fase
-- ACTUAL eso contradice al código: `china_unit_state_allowed_roles` es la lista de roles
-- que pueden mover una unidad HASTA esa fase (la lee `change_china_unit_state` sobre la
-- fase DESTINO, sin exención por rol), así que la lista de la fase actual dice quién puede
-- LLEGAR a ella, no quién la puede sacar. Se decidió (2026-10-04): recibe el aviso la
-- cuenta ACTIVA y no bloqueada que (a) tiene `china.unit.advance` y (b) tiene al menos UNA
-- transición saliente de la fase actual hacia una fase ACTIVA (a una inactiva
-- `change_china_unit_state` no deja mover) cuya lista de roles está vacía o contiene uno de
-- sus roles. Es exactamente lo que acepta el RPC; los requisitos de la fase destino
-- (documentos, datos, esperas) NO entran: bloquean una unidad concreta, no el permiso.
-- Consecuencia dicha: una unidad en una fase no final sin transición saliente activa no le
-- avisa a nadie (nadie puede moverla); es un error de configuración y la franja «Revisar»
-- de la pestaña China lo marca. Tampoco se exige `china.unit.read`: `change_china_unit_state`
-- no la exige, y quien mueve sin leer es una configuración de roles que no es de este paso.
-- Y el aviso NO lleva el cliente de la unidad (lo ve quien lee unidades): sólo el modelo.
--
-- LO QUE NO CAMBIA: el cron de USA (`notify_stalled_logistics_vehicles`), ni la sonda que
-- lo mide, ni los lectores de TypeScript. `flow_stale_threshold` ya era una función por
-- flujo (§4.3) y no se toca: `flow_rule_enabled('china', 'stale_alert')` sólo cambia porque
-- `_flow_supports` ahora dice que sí.
--
-- `_flow_supports` y `update_china_unit_state` NO están en producción (la tanda de flujos
-- tampoco): se redefinen desde su cuerpo vigente (F1 y C6). `update_china_unit_state` sólo
-- gana inserciones; `_flow_supports` cambia una línea. Los dos los fija
-- configuracion/lib/china-stale-bodies.test.ts línea por línea.
--
-- ACL: `notify_stalled_china_units` sin EXECUTE para anon ni authenticated (la corre
-- pg_cron como postgres, igual que la de USA); `REVOKE` estático repetido en lo redefinido.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. El umbral propio de la fase
-- -----------------------------------------------------------------------------

ALTER TABLE "public"."china_unit_states"
    ADD COLUMN "stale_after_days" integer;

ALTER TABLE "public"."china_unit_states"
    ADD CONSTRAINT "china_unit_states_stale_after_days_chk"
    CHECK ((("stale_after_days" IS NULL) OR ("stale_after_days" >= 0)));

COMMENT ON COLUMN "public"."china_unit_states"."stale_after_days" IS 'Días que una unidad China puede permanecer en ESTA fase antes de que notify_stalled_china_units() la reporte como trabada (docs/flujos-por-origen.md §12, D1). NULL = usar app_settings.logistics_stale_days_default (caso normal). 0 = nunca alertar por esta fase (opt-out explícito). N > 0 = umbral propio. El umbral EFECTIVO lo decide flow_stale_threshold(''china'', stale_after_days), el mismo lugar que USA: con la regla «alerta por demora» de China apagada (como nace) da 0 para toda fase. Sólo tiene efecto sobre fases con is_active = true y is_final = false. Gemela de vehicle_states.stale_after_days.';

-- -----------------------------------------------------------------------------
-- 2. update_china_unit_state() gana `stale_after_days` en el parche
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261004140000 (C6). Sólo se INSERTAN líneas: la clave nueva, su variable, su
-- lectura, su término en «sin cambios», su valor en el conjunto de la fase que se desmarca, su columna
-- en el UPDATE y la clave en los dos conjuntos de auditoría (como update_vehicle_state). Lo fija
-- configuracion/lib/china-stale-bodies.test.ts.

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
  v_stale_after_days   integer;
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
     'stale_after_days',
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
  v_stale_after_days := case when p_patch ? 'stale_after_days'
    then (p_patch ->> 'stale_after_days')::integer
    else v_old.stale_after_days end;

  -- Sin cambio real ⇒ sin fila de auditoría.
  if v_name = v_old.name
     and v_counts_as_parts_arrival = v_old.counts_as_parts_arrival
     and v_stale_after_days is not distinct from v_old.stale_after_days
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
        'stale_after_days', v_prev.stale_after_days,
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
           stale_after_days = v_stale_after_days,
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
       'stale_after_days', v_old.stale_after_days,
       'sort_order', v_old.sort_order, 'is_active', v_old.is_active),
     jsonb_build_object(
       'counts_as_parts_arrival', v_counts_as_parts_arrival,
       'name', v_name, 'description', v_description,
       'color', v_color, 'icon', v_icon,
       'is_initial', v_is_initial, 'is_final', v_is_final,
       'stale_after_days', v_stale_after_days,
       'sort_order', v_sort_order, 'is_active', v_is_active));
end;
$$;

COMMENT ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) IS 'Edita mediante patch JSON allowlisted los campos de negocio de china_unit_states (name, description, color, icon, is_initial, is_final, sort_order, is_active, counts_as_parts_arrival —la fase que cuenta como llegada de la unidad para repuestos; marcarla desmarca la anterior en la misma transacción y la audita— y, desde D1, stale_after_days —el umbral propio de la alerta por demora: NULL hereda el de configuración, 0 la desactiva para esa fase—); ausencia = no tocar y null explícito limpia los anulables. Campo fuera de la lista 22023; duplicado 23505; p_expected_updated_at distinto del actual PT409 (bloqueo optimista, con la fila ya bloqueada). Audita state_updated con juegos completos de old_data/new_data. Gemela de update_part_state y de update_vehicle_state. Gate: flows.china.write.';

REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) FROM "anon";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_china_unit_state"("p_id" "uuid", "p_patch" "jsonb", "p_expected_updated_at" timestamp with time zone) TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. La demora de China es soportada
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261003140000 (F1). Cambia la única línea que decía «sólo USA»: ahora USA con
-- las cuatro y China con la demora. Espejo de FLOW_SUPPORT (configuracion/lib/flow-rules.ts); la
-- sonda de sql-parity fija que coinciden. Nace apagada: `_flow_rule_default` no cambia.

CREATE OR REPLACE FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text")
RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  -- Sólo USA tiene las cuatro columnas por fase y un lector de cada una. China suma la demora
  -- (D1: `china_unit_states.stale_after_days` y el cron notify_stalled_china_units) y Repuestos
  -- no la tiene (el dueño decidió no avisarla, §13); una regla que nadie lee no se puede encender.
  select (p_flow = 'usa'
          and p_rule in ('logistics', 'stale_alert', 'public_showcase', 'client_portal'))
      or (p_flow = 'china' and p_rule = 'stale_alert');
$$;

COMMENT ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") IS
  'Si el código sabe hacer la regla en ese flujo (hoy: las cuatro en usa y la demora en china, desde D1). Espejo de FLOW_SUPPORT (configuracion/lib/flow-rules.ts); una sonda de sql-parity fija que coinciden. docs/flujos-por-origen.md §4.1.';

REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_flow_supports"("p_flow" "text", "p_rule" "text") TO "service_role";

COMMENT ON FUNCTION "public"."flow_stale_threshold"("p_flow" "text", "p_own" integer) IS
  'El umbral de demora efectivo de una fase de ese flujo, en días; 0 = sin alerta (regla apagada u opt-out de la fase). Es el ÚNICO lugar donde se decide: lo llaman los crons notify_stalled_logistics_vehicles (usa) y notify_stalled_china_units (china, desde D1) y lo espeja effectiveStaleThreshold (configuracion/lib/stale-policy.ts) para el dashboard, el panel de logística, el cuello de botella y el explicador. Sin EXECUTE para authenticated.';

-- -----------------------------------------------------------------------------
-- 4. El cron: notify_stalled_china_units()
-- -----------------------------------------------------------------------------
-- La gemela de notify_stalled_logistics_vehicles (20261003140000), con tres diferencias que son
-- el diseño de D1: (a) sin «fase de logística» (mira toda fase activa y no final); (b) el
-- destinatario no es «admin u owner por rol» sino quien PUEDE MOVER la unidad desde su fase
-- actual (ver la cabecera); (c) el aviso apunta a china_units y no nombra al cliente. La
-- ventana de 72 h y el cálculo de los días son los de USA.

CREATE OR REPLACE FUNCTION "public"."notify_stalled_china_units"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_row          record;
  v_profile      record;
begin
  for v_row in
    select u.id,
           u.model_label,
           u.current_state_id as state_id,
           cs.name as state_name,
           public.flow_stale_threshold('china', cs.stale_after_days) as threshold,
           extract(day from now() - coalesce(
             (select max(h.changed_at)
                from public.china_unit_state_history h
               where h.unit_id = u.id
                 and h.to_state_id = u.current_state_id),
             u.created_at
           ))::int as days_in_state
      from public.china_units u
      join public.china_unit_states cs on cs.id = u.current_state_id
     where cs.is_active
       and not cs.is_final
       -- 0 = opt-out explícito de esta fase (ver COMMENT de la columna) o la
       -- alerta por demora apagada en el flujo China (flow_stale_threshold).
       and public.flow_stale_threshold('china', cs.stale_after_days) > 0
  loop
    continue when v_row.days_in_state <= v_row.threshold;

    -- Quien puede mover la unidad desde su fase actual: china.unit.advance y al menos una
    -- transición saliente hacia una fase ACTIVA cuya lista de roles esté vacía o contenga uno
    -- de sus roles (lo que change_china_unit_state acepta, sin exención por dueño ni admin).
    for v_profile in
      select p.id
        from public.profiles p
       where p.is_active
         and not p.is_blocked
         and exists (
           select 1
             from public.user_roles ur
             join public.role_permissions rp on rp.role_id = ur.role_id
            where ur.user_id = p.id
              and rp.permission_key = 'china.unit.advance'
         )
         and exists (
           select 1
             from public.china_unit_state_transitions t
             join public.china_unit_states d on d.id = t.to_state_id and d.is_active
            where t.from_state_id = v_row.state_id
              and (
                not exists (
                  select 1 from public.china_unit_state_allowed_roles g
                   where g.state_id = d.id
                )
                or exists (
                  select 1
                    from public.china_unit_state_allowed_roles g
                    join public.user_roles ur2 on ur2.role_id = g.role_id
                   where g.state_id = d.id
                     and ur2.user_id = p.id
                )
              )
         )
    loop
      -- Ventana de 72 h, como la de USA: una unidad trabada está, por definición, sin
      -- cambios, y recordarlo todos los días es la alerta que la gente aprende a ignorar.
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'china_unit_stalled'
          and ref_id       = v_row.id
          and created_at   > now() - interval '72 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id,
          'china_unit_stalled',
          'Unidad China trabada',
          'La unidad "' || v_row.model_label || '" lleva ' || v_row.days_in_state ||
            ' días en "' || v_row.state_name || '" (límite: ' ||
            v_row.threshold || ').',
          'china_units',
          v_row.id
        );
      end if;
    end loop;
  end loop;
end;
$$;

ALTER FUNCTION "public"."notify_stalled_china_units"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."notify_stalled_china_units"() IS 'Trabajo de pg_cron (china-stalled-units, diario). D1 de docs/flujos-por-origen.md. Avisa (china_unit_stalled, una vez cada 72 h por unidad y destinatario) de las unidades China con más días en su fase ACTIVA y NO FINAL que el umbral de flow_stale_threshold(''china'', stale_after_days); con la regla «alerta por demora» de China apagada (como nace) no toma ninguna. Destinatario: la cuenta activa y no bloqueada con china.unit.advance y al menos una transición saliente hacia una fase activa cuya lista de roles esté vacía o contenga uno de sus roles —quien PUEDE mover la unidad desde su fase actual, no dueño y admin por rol—. Una unidad sin transición saliente activa no avisa a nadie. El aviso no nombra al cliente. Sin EXECUTE para anon ni authenticated: NO concederle EXECUTE a un rol de aplicación.';

REVOKE ALL ON FUNCTION "public"."notify_stalled_china_units"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."notify_stalled_china_units"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."notify_stalled_china_units"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."notify_stalled_china_units"() TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. El job de pg_cron
-- -----------------------------------------------------------------------------
-- Diario, 08:25 hora Bolivia (12:25 UTC), cinco minutos después del de USA. Activo desde el
-- deploy y sin efecto hasta que el dueño encienda la regla: sin ella la función no toma nada.
-- `cron.schedule(nombre, …)` hace upsert por nombre: aplicarla de nuevo no duplica el job.

SELECT cron.schedule(
  'china-stalled-units',
  '25 12 * * *',
  $$SELECT public.notify_stalled_china_units();$$
);

COMMIT;
