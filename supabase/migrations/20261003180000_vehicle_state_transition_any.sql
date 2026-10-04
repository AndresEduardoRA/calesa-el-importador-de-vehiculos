-- =============================================================================
-- 20261003180000 — R2: «Mover vehículos USA en cualquier fase» como clave aditiva
-- -----------------------------------------------------------------------------
-- docs/flujos-por-origen.md §6.2 y §12 (R2). Hoy el gate de rol de
-- change_vehicle_state() exime a dueño y admin por get_my_role() y a nadie más:
-- un rol aditivo («Encargado de logística») necesita una concesión por fase y
-- otra por transición (A7). Esta migración suma UNA forma más de pasar ese gate:
-- la clave logistics.state.transition.any — el nombre y la semántica que la
-- Fase 6 del RBAC ya le dio (docs/rbac/00-diseno-rbac.md:1197-1200).
--
-- QUÉ ENTRA
--   1. La clave, sembrada SÓLO en dueño y admin (por roles.key, ON CONFLICT DO
--      NOTHING, con el guardián de role_permissions apagado alrededor del
--      INSERT). A qué rol aditivo dársela lo decide el dueño después, desde
--      /configuracion/roles.
--   2. change_vehicle_state(): una rama aditiva. La exención pasa de «dueño o
--      admin» a «dueño, admin o quien tenga la clave».
--
-- QUÉ NO CAMBIA
--   · La rama no reemplaza ninguna línea del cuerpo vigente (el de A7,
--     20261002110000): es un `if` anidado, y su test
--     (src/features/vehiculos/lib/vehicle-transition-any.sql-parity.test.ts) exige
--     que cada línea vigente sobreviva entera y en orden, y que lo agregado sea
--     exactamente la lista de ese archivo.
--   · A quien tiene la clave no se le aplica la lista de la fase ni la de la
--     transición. El GRAFO y los REQUISITOS sí: sin transición configurada, con
--     el destino inactivo, o con un documento o dato bloqueante sin cumplir, el
--     movimiento se rechaza igual y con el mismo mensaje.
--   · La matriz `state_transition` de rbac-smoke queda idéntica: sus actores
--     (el primer perfil de cada rol de sistema) sólo tienen su rol de sistema, y
--     dueño y admin ya estaban exentos; el asesor no recibe la clave.
--   · Mensajes y SQLSTATE de todos los rechazos, historial, auditoría y
--     notificación.
--
-- LA PERSPECTIVA NO ENTRA. has_permission() resuelve los roles REALES de
-- auth.uid() (my_permissions()), no la perspectiva simulada, igual que el
-- `exists` de A7. La perspectiva sólo esconde destinos en la UI
-- (vehiculos/lib/state-targets.ts).
--
-- NO ES UNA CLAVE «PENDIENTE»: nace en la misma migración que su punto de
-- enforcement (docs/rbac/README.md), que es la razón por la que
-- logistics.state.transition, sin `.any`, no se creó nunca. La clave NO es de las
-- protegidas por el guardián (rbac_guard_permission_admin_role_permissions): se
-- puede quitar de dueño y admin sin que nadie pierda la capacidad de
-- administrar permisos, y de todos modos ellos siguen exentos por rol.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): un CREATE OR REPLACE repite su REVOKE
-- estático con firma completa.
--
-- DATOS: ninguno salvo la fila de la clave y sus dos concesiones.
--
-- REVERSIÓN: volver a aplicar el cuerpo de 20261002110000 y
-- DELETE FROM permissions WHERE key = 'logistics.state.transition.any'
-- (role_permissions cae por ON DELETE CASCADE).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La clave de permiso
-- -----------------------------------------------------------------------------
-- Antes que la función: el catálogo ya la tiene cuando la rama la consulta.

INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES
  (
    'logistics.state.transition.any', 'logistics', 'state', 'transition.any',
    'Mover vehículos USA en cualquier fase',
    'Mover un vehículo a cualquier fase del flujo USA sin que cuenten la lista de roles de la fase ni la de la transición. Siguen valiendo el grafo (que exista la transición y que el destino esté activo) y los requisitos bloqueantes del destino: un documento o un dato que falta frena igual. No da acceso a la sección Logística ni a configurar el flujo.',
    'fn:change_vehicle_state',
    72
  )
ON CONFLICT ("key") DO NOTHING;

ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", "m"."permission_key"
FROM (VALUES
  ('owner', 'logistics.state.transition.any'),
  ('admin', 'logistics.state.transition.any')
) AS "m"("role_key", "permission_key")
JOIN "public"."roles" "r" ON "r"."key" = "m"."role_key"
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

-- -----------------------------------------------------------------------------
-- 2. change_vehicle_state(): la rama de la clave (misma firma)
-- -----------------------------------------------------------------------------
-- Cuerpo de 20261002110000 (A7) con dos inserciones: el `if not has_permission`
-- que envuelve el chequeo de listas, y su `end if`.

CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
  v_missing_docs   text;
  v_missing_fields text;
  v_grants_from_transition boolean := false;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if v_vehicle.current_state_id is not null then
    select * into v_transition
      from public.vehicle_state_transitions
      where from_state_id = v_vehicle.current_state_id and to_state_id = p_to_state_id;
    if not found then
      raise exception 'Transición no permitida entre esos estados';
    end if;
    v_allowed_roles := coalesce(v_transition.allowed_roles, v_dest.allowed_roles);
    v_grants_from_transition := v_transition.allowed_roles is not null;
  else
    if not v_dest.is_initial then
      raise exception 'Este estado no puede ser el estado inicial del vehículo';
    end if;
    v_allowed_roles := v_dest.allowed_roles;
  end if;

  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles.
  -- A7 (docs/repuestos-y-flujos.md §4.2): o tener un rol adicional concedido
  -- donde manda la regla — en la transición si tiene lista propia, si no en
  -- la fase destino (el mismo `coalesce` de arriba, ahora para las tablas
  -- puente). Los roles son los REALES de auth.uid(): la perspectiva es
  -- simulación de UI y no llega a la base. Con las dos tablas vacías (así
  -- nacen en producción) el `exists` es falso y el rechazo es el de siempre.
  if v_caller_role not in ('owner', 'admin') then
    -- R2 (docs/flujos-por-origen.md §6.2): quien tiene logistics.state.transition.any
    -- mueve a cualquier fase: no se le aplica ni la lista de la fase ni la de la
    -- transición. El grafo (transición configurada, destino activo) y los
    -- requisitos de más abajo SÍ valen igual. has_permission() resuelve los roles
    -- REALES de auth.uid(), como el `exists` de A7: la perspectiva no llega acá.
    -- Las líneas de adentro no se re-indentan: este cuerpo sólo recibe
    -- inserciones (vehicle-transition-any.sql-parity.test.ts).
    if not public.has_permission('logistics.state.transition.any') then
    if not (v_caller_role = any(v_allowed_roles)) then
      if not exists (
        select 1
          from public.user_roles ur
         where ur.user_id = auth.uid()
           and case
                 when v_grants_from_transition then exists (
                   select 1 from public.vehicle_state_transition_allowed_roles g
                    where g.transition_id = v_transition.id and g.role_id = ur.role_id)
                 else exists (
                   select 1 from public.vehicle_state_allowed_roles g
                    where g.state_id = p_to_state_id and g.role_id = ur.role_id)
               end
      ) then
        raise exception 'Tu rol no tiene permiso para esta transición';
      end if;
    end if;
    end if;
  end if;

  -- Requisitos bloqueantes del estado destino: documentos (cantidad y
  -- formato) y datos (A5b, docs/repuestos-y-flujos.md §2.2). Sólo al ENTRAR
  -- a la fase destino — rechazar un documento o vaciar un dato después no
  -- hace retroceder a nadie, igual que siempre.
  --
  -- doc_reqs cuenta, por requisito, los vehicle_documents aprobados y vivos
  -- cuyo mime_type matchea `allowed_mime_types` (NULL en la columna O en el
  -- requisito = cuenta igual — ver DECISIÓN de mime_type NULL en la cabecera
  -- de esta migración). Para un requisito de la forma de hoy (min_files = 1,
  -- max_files NULL, allowed_mime_types NULL) el CASE de abajo da siempre ''
  -- y el WHERE se reduce a «n_matching < 1», exactamente el `not exists` que
  -- change_vehicle_state usaba antes de A5b — el mensaje para ese caso queda
  -- byte a byte igual.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (req.allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
      left join public.vehicle_documents vd
             on vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Prioridad cuando varias faltas aplican a la vez: tope
             -- excedido primero (es el único caso donde SUBIR más empeora
             -- las cosas), después formato (la causa más probable de un
             -- conteo en cero), después cantidad.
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

  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.vehicle_state_requirements req
    join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._vehicle_field_is_set(p_vehicle_id, req.field_key);

  if v_missing_docs is not null and v_missing_fields is not null then
    raise exception 'Faltan documentos obligatorios para "%": %. Faltan datos obligatorios: %', v_dest.name, v_missing_docs, v_missing_fields;
  elsif v_missing_docs is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing_docs;
  elsif v_missing_fields is not null then
    raise exception 'Faltan datos obligatorios para "%": %', v_dest.name, v_missing_fields;
  end if;

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;

  insert into public.vehicle_state_history
    (vehicle_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'vehicle_state_changed', auth.uid(), 'vehicles', p_vehicle_id,
    jsonb_build_object('state_id', v_vehicle.current_state_id),
    jsonb_build_object('state_id', p_to_state_id, 'note', p_note)
  );

  perform public.notify_vehicle_state_change(p_vehicle_id, v_vehicle.current_state_id, p_to_state_id);
end;
$$;

ALTER FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS
  'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; desde R2, también quien tenga la clave logistics.state.transition.any (a quien la tiene no se le aplica la lista de la fase ni la de la transición; el grafo y los requisitos sí); si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. La clave y A7 miran los roles reales, no la perspectiva. Con las tablas puente vacías y la clave sólo en owner/admin la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7); docs/flujos-por-origen.md §6.2 (R2).';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "service_role";

COMMIT;
