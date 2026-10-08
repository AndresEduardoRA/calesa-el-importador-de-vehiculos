-- Paso 4 de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §4 y
-- §13): UN DOCUMENTO VENCIDO NO CUENTA. docs/DECISIONES.md, 2026-10-08.
--
-- La decisión del dueño (D6, 2026-10-08): un documento vencido cuenta COMO SI FALTARA. «Bloqueante» es
-- el interruptor de siempre de cada requisito: si el de la fase destino bloquea, el vencido frena con
-- el mensaje de siempre (sin «(vencido)»: lo explica la pantalla); si sólo avisa, avisa. Un documento
-- que vence con el vehículo ya dentro de una fase que lo pide no mueve a nadie ni rechaza nada (el paso
-- del tiempo no es una escritura): el vehículo queda «fuera de regla» (H3), que usa la misma cuenta.
--
-- ESTA MIGRACIÓN NO CAMBIA EL COMPORTAMIENTO DE NINGÚN VEHÍCULO hasta que alguien cargue una fecha: la
-- columna nace NULL en todos los documentos (sin DEFAULT y sin backfill), y con NULL la cuenta da
-- exactamente lo mismo que antes. Lo mide documentos-vencidos-probe.ts contra su golden, capturado sobre
-- la base SIN esta migración.
--
-- Qué deja:
--   1. vehicle_documents.expires_on date, NULL, con CHECK (expires_on is null or issued_at is null or
--      expires_on >= issued_at). Vence al terminar el día D en hora de La Paz: vale todo el día D.
--   2. La línea nueva, idéntica en todas las copias de la cuenta de aprobados vivos:
--        and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
--      Sin current_date: es UTC y a las 20:00 de Bolivia ya es el día siguiente.
--      · change_vehicle_state (CTE doc_reqs), desde el cuerpo del paso 3a (20261008130000).
--      · _vehicle_doc_requirement_counts (H2) y _vehicle_doc_matching_count (H3), desde el aplastado.
--        Quienes las llaman (_vehicle_phase_kept, _vehicle_out_of_rule_missing,
--        _vehicle_requirement_unmet, vehicle_requirement_impact, vehicle_out_of_rule) heredan la regla
--        sin redefinirse; la vista previa corre la RPC real.
--      · Los lectores: logistics_admin_operations_facts y logistics_document_coverage (desde el
--        aplastado), logistics_chain_summary (dos usos) y logistics_inbox_facts (desde el 3a). Sin la
--        línea, la Bandeja y la Cadena dirían «listo para avanzar» de un vehículo que la RPC frena.
--      Cada función redefinida cambia en esa línea y nada más; documentos-vencidos.sql-parity.test.ts
--      fija la diferencia exacta contra su cuerpo anterior. Repuestos y China no cambian (§9).
--   3. Auditoría: trg_vehicle_documents_expiry_audit (AFTER UPDATE OF expires_on, sólo si la fecha
--      cambió) escribe audit_logs con vehicle_updated, target_table = 'vehicle_documents' y la fecha de
--      antes y la de después. expires_on NO entra en el WHEN de los triggers de permanencia (H2), como
--      status: corregir un vencimiento es revisar, no se rechaza (D12).
--
-- Sin GRANT nuevo: authenticated escribe vehicle_documents con el GRANT de tabla de siempre (no hay ACL
-- por columna), bajo las políticas de siempre (logistics.document.write y el alcance del vehículo). No
-- hay tabla, política ni clave de permiso nueva: rbac-smoke --check no cambia.
--
-- change_vehicle_state va con la cabecera entre comillas, como la escribieron S1 y el 3a: así los tests
-- de su historial ven esta redefinición.
--
-- DEPENDE de 20261008100000 (S1), 20261008110000 (llegadas), 20261008120000 (chapería),
-- 20261008130000 (umbral por requisito) y 20261008140000 (chapería como requisito), aplicadas en ese
-- orden y ANTES que ésta: change_vehicle_state, la Cadena y la Bandeja se redefinen desde el cuerpo del
-- 3a, que escribe vehicle_notes y le pasa el umbral al evaluador. Sin ellas, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES de aplicar a mano: documentos vivos con y sin
-- emisión, y que la columna todavía no exista (columna_existe = false; s1_aplicada y paso_3b = true).
--
--   SELECT count(*) FILTER (WHERE deleted_at IS NULL)                            AS documentos_vivos,
--          count(*) FILTER (WHERE deleted_at IS NULL AND issued_at IS NOT NULL)  AS vivos_con_emision,
--          count(*) FILTER (WHERE deleted_at IS NULL AND issued_at IS NULL)      AS vivos_sin_emision,
--          EXISTS (SELECT 1 FROM information_schema.columns
--                   WHERE table_schema = 'public' AND table_name = 'vehicle_documents'
--                     AND column_name = 'expires_on')                            AS columna_existe,
--          to_regclass('public.vehicle_notes') IS NOT NULL                       AS s1_aplicada,
--          to_regprocedure('public.set_state_requirement_threshold(uuid,numeric,numeric)') IS NOT NULL
--                                                                                AS paso_3b
--     FROM public.vehicle_documents;
--
-- Y DESPUÉS: los documentos con fecha tienen que ser 0 (nadie cargó ninguna todavía).
--
--   SELECT count(*) AS con_vencimiento FROM public.vehicle_documents WHERE expires_on IS NOT NULL;

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.vehicle_notes') IS NULL
     OR to_regclass('public.vehicle_bodywork') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'public' AND table_name = 'vehicle_transport'
                       AND column_name = 'workshop_arrived_at') THEN
    RAISE EXCEPTION 'Faltan 20261008100000_vehicle_notes.sql, 20261008110000_llegadas_reales.sql o 20261008120000_chaperia.sql: van antes que ésta.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'vehicle_state_requirements'
                    AND column_name = 'threshold_pct')
     OR to_regprocedure('public.set_state_requirement_threshold(uuid,numeric,numeric)') IS NULL THEN
    RAISE EXCEPTION 'Faltan 20261008130000_umbral_por_requisito.sql o 20261008140000_chaperia_requisito.sql: van antes que ésta (change_vehicle_state, la Cadena y la Bandeja se redefinen desde el cuerpo del 3a).';
  END IF;
END
$$;

-- ── 1. La columna ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.vehicle_documents
  ADD COLUMN expires_on date,
  ADD CONSTRAINT vehicle_documents_expires_on_check
    CHECK (expires_on IS NULL OR issued_at IS NULL OR expires_on >= issued_at);

COMMENT ON COLUMN public.vehicle_documents.expires_on IS 'Vencimiento del documento (opcional en cualquier documento). Vale TODO el día D en hora de La Paz: desde el día siguiente el documento no cuenta para los requisitos de fase (cuenta como si faltara: frena donde el requisito bloquea, avisa donde no, y deja «fuera de regla» al vehículo que ya estaba en la fase). NULL = sin fecha, cuenta como siempre. No puede ser anterior a issued_at (CHECK). Cambiarlo se audita (trg_vehicle_documents_expiry_audit) y no dispara la permanencia de fase (H2). 20261008150000, docs/diseno-chaperia-llegadas-vencimientos.md §13.';

-- ── 2. La cuenta: una línea en cada copia ─────────────────────────────────────────────────
-- change_vehicle_state: desde su cuerpo vigente (el del paso 3a, 20261008130000), UNA línea en el CTE
-- doc_reqs. La nota de 2000 caracteres, el historial, vehicle_notes, la auditoría, la notificación, el
-- umbral por requisito y el mensaje de rechazo no cambian.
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
  v_missing_waits  text;
  v_history_id     uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  -- S1: la nota de la fase se guarda también en vehicle_notes (tope 2000, como
  -- el CHECK de la tabla): se rechaza ACÁ, antes de escribir nada, con un mensaje
  -- legible y no con el de una restricción que abortaría el movimiento a mitad.
  if p_note is not null and char_length(btrim(p_note, E' \t\r\n')) > 2000 then
    raise exception 'La nota admite hasta 2000 caracteres.' using errcode = '23514';
  end if;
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
               and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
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
     and not public._vehicle_field_is_set(p_vehicle_id, req.field_key, req.threshold_pct);

  -- E2 (docs/flujos-por-origen.md §3.2, §3.4): las ESPERAS bloqueantes del destino. Una
  -- espera a una fase de Repuestos se cumple cuando NINGUNO de los repuestos EN CURSO del
  -- proyecto de este vehículo está pendiente de llegar a esa fase (los que terminaron sin
  -- llegar, un «PERDIDO», no frenan: no van a llegar nunca). Sin proyecto, con el proyecto
  -- cerrado o sin repuestos en curso la espera no aplica y se cumple. Corre como DEFINER y
  -- cuenta TODO (no le pide parts.project.read a quien mueve el vehículo); el motivo trae
  -- sólo números, nunca descripciones, precios ni proveedores. Va ANTES de los tres
  -- mensajes de siempre, que no cambian: sin esperas sin cumplir ni se entra a esta rama.
  select string_agg(
           public._parts_wait_label(ps.name, w.total, w.arrived, w.ended),
           ', ' order by ps.name
         )
    into v_missing_waits
    from public.vehicle_state_requirements req
    join public.part_states ps on ps.id = req.wait_part_state_id
   cross join lateral public._vehicle_parts_wait_facts(p_vehicle_id, req.wait_part_state_id) w
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'wait'
     and w.applies
     and w.pending > 0;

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

  update public.vehicles
    set current_state_id = p_to_state_id, updated_by = auth.uid()
    where id = p_vehicle_id;

  insert into public.vehicle_state_history
    (vehicle_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_vehicle_id, v_vehicle.current_state_id, p_to_state_id, auth.uid(), p_note)
  returning id into v_history_id;

  -- S1: la nota que se escribe al cambiar de fase queda en vehicle_notes, vinculada a
  -- su fila del historial, y desde ahí se edita. vehicle_state_history.note y el
  -- audit_logs de abajo NO cambian: son la evidencia de lo que se escribió. El autor
  -- lo pone el trigger de la tabla (auth.uid()); sin nota (o en blanco) no hay fila.
  if p_note is not null and p_note ~ '\S' then
    insert into public.vehicle_notes (vehicle_id, history_id, body)
    values (p_vehicle_id, v_history_id, btrim(p_note, E' \t\r\n'));
  end if;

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

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS 'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; desde R2, también quien tenga la clave logistics.state.transition.any (a quien la tiene no se le aplica la lista de la fase ni la de la transición; el grafo y los requisitos sí); si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. La clave y A7 miran los roles reales, no la perspectiva. Con las tablas puente vacías y la clave sólo en owner/admin la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7); docs/flujos-por-origen.md §6.2 (R2). E2 (docs/flujos-por-origen.md §3.2, §3.4): además evalúa las esperas bloqueantes del destino (kind = wait) a repuestos, con la cuenta SIN gate de _vehicle_parts_wait_facts(): un repuesto en curso del proyecto del vehículo que siga pendiente de llegar a la fase esperada frena con «Faltan esperas obligatorias…» (sólo números). Va antes de los tres mensajes de documentos y datos, que no cambian: sin esperas sin cumplir el mensaje es el de siempre, byte a byte. La clave logistics.state.transition.any no salta una espera. S1 (docs/DECISIONES.md, 2026-10-08): una nota con texto (hasta 2000 caracteres tras recortar; más rechaza con 23514 antes de escribir) también se guarda en vehicle_notes, vinculada a la fila nueva de vehicle_state_history (history_id), y desde ahí se edita; vehicle_state_history.note y el audit_logs no cambian. Sin nota, o en blanco, no hay fila en vehicle_notes. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): un requisito de dato le pasa su threshold_pct al evaluador (_vehicle_field_is_set(…, req.threshold_pct)); con NULL, lo de siempre. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "service_role";

-- _vehicle_doc_requirement_counts (H2, el CTE doc_reqs de la RPC por requisito): desde su cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid) RETURNS TABLE(requirement_id uuid, doc_name text, min_files integer, max_files integer, allowed_mime_types text[], n_matching bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
    select req.id, dt.name, req.min_files, req.max_files, req.allowed_mime_types,
           count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
               and (req.allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(req.allowed_mime_types))
           )
      from public.vehicle_state_requirements req
      join public.document_types dt on dt.id = req.document_type_id
      left join public.vehicle_documents vd
             on vd.vehicle_id = p_vehicle_id
            and vd.document_type_id = req.document_type_id
     where req.state_id = p_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
$$;

COMMENT ON FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid) IS 'H2: el CTE doc_reqs de change_vehicle_state, igual, por requisito. Un test compara el texto de los dos. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_doc_requirement_counts(p_vehicle_id uuid, p_state_id uuid) TO service_role;

-- _vehicle_doc_matching_count (H3, la cuenta de un tipo): desde su cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[]) RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
    select count(vd.id) filter (
             where vd.status = 'approved' and vd.deleted_at is null
               and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
               and (p_allowed_mime_types is null
                    or vd.mime_type is null
                    or vd.mime_type = any(p_allowed_mime_types))
           )
      from public.vehicle_documents vd
     where vd.vehicle_id = p_vehicle_id
       and vd.document_type_id = p_document_type_id
$$;

COMMENT ON FUNCTION public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[]) IS 'H3: la cuenta de documentos aprobados y vivos de UN tipo y UNA lista de formatos de un vehículo: la expresión del CTE doc_reqs de change_vehicle_state, para evaluar un requisito que todavía no está en la tabla. Interna. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[]) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_doc_matching_count(p_vehicle_id uuid, p_document_type_id uuid, p_allowed_mime_types text[]) TO service_role;

-- logistics_admin_operations_facts (el panel de operaciones del admin): desde su cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer DEFAULT 200) RETURNS TABLE(vehicle_id uuid, lot text, name text, current_state_id uuid, created_at timestamp with time zone, state_entered_at timestamp with time zone, pending_docs_count bigint, approved_document_type_ids uuid[], total_in_phase bigint)
    LANGUAGE sql STABLE
    AS $$
  with board as (
    -- `is_logistics_phase ∧ is_active ∧ ¬is_final`: las fases de tablero,
    -- espejo textual de isBoardPhaseState() (lib/board-phases.ts) y del mismo
    -- CTE `board` que ya usan logistics_chain_summary(), logistics_inbox_facts()
    -- y logistics_document_task_facts().
    select vs.id
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  total as (
    select count(*)::bigint as n
      from public.logistics_vehicles lv
     where lv.deleted_at is null
       and lv.current_state_id in (select id from board)
  ),
  -- El universo: hasta `p_scan_limit` vehículos en fase de tablero, los más
  -- recientemente actualizados primero, con desempate por id.
  scan as (
    select lv.id, lv.lot, lv.name, lv.current_state_id, lv.created_at,
           lv.state_entered_at, lv.pending_docs_count, v.updated_at
      from public.logistics_vehicles lv
      join public.vehicles v on v.id = lv.id
     where lv.deleted_at is null
       and lv.current_state_id in (select id from board)
     order by v.updated_at desc, lv.id
     limit greatest(p_scan_limit, 0)
  ),
  approved as (
    -- Tipos de documento con ALGÚN documento aprobado y no borrado — mismo
    -- predicado que lib/document-progress.ts. Acotado al universo ya resuelto
    -- por `scan`, no a una lista de ids que viaja desde TypeScript.
    select vd.vehicle_id, array_agg(distinct vd.document_type_id) as document_type_ids
      from public.vehicle_documents vd
      join scan s on s.id = vd.vehicle_id
     where vd.status = 'approved' and vd.deleted_at is null
       and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
     group by vd.vehicle_id
  )
  select
    s.id, s.lot, s.name, s.current_state_id, s.created_at,
    s.state_entered_at, s.pending_docs_count,
    coalesce(a.document_type_ids, '{}'),
    t.n
  from scan s
  left join approved a on a.vehicle_id = s.id
  cross join total t
  order by s.updated_at desc, s.id;
$$;

COMMENT ON FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer) IS 'Universo escaneado por el panel de operaciones del admin (dashboard/queries/admin-operations.ts#getAdminOperations): hasta p_scan_limit vehiculos en fase de tablero, los mas recientemente actualizados primero, con estado actual, entrada a fase y documentos pendientes/aprobados ya resueltos. total_in_phase va en cada fila y es cuantos vehiculos hay en fase de tablero en TOTAL, no solo los escaneados: es lo que alimenta scanTruncated.

Desde 20261005210000 (H19) no trae embarque ni declaracion: las seis columnas shipment_* leian shipments, congelada, y las cuatro declaration_* no tenian lector. getAdminOperations nunca proyecto ninguna de las diez.

NO decide ninguna senal (blocked/stale) ni corre computeTransitionBlock: esa regla de negocio se queda en TypeScript, con un solo dueno.

REEMPLAZA UN ESCANEO QUE SOBREVIVIA POR POCO (20260908130000): getAdminOperations resolvia el universo en TypeScript y hacia CINCO `.in(vehicle_id, <200 uuids>)`, contra un techo de ~8 KiB de linea de request. Un `.rpc()` viaja por POST con los argumentos en el body, asi que la request es de tamano constante.

SECURITY INVOKER: corre sobre logistics_vehicles (security_invoker), la MISMA definicion que usan La cadena, la Bandeja del dia y Archivos por tareas; vehicles y vehicle_documents se leen directo y su RLS decide sola que ve el llamante. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_admin_operations_facts(p_scan_limit integer) TO service_role;

-- logistics_document_coverage (la cobertura documental por etapa): desde su cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public.logistics_document_coverage(p_scoped boolean DEFAULT true, p_q text DEFAULT NULL::text, p_min_days integer DEFAULT NULL::integer, p_shipment_id text DEFAULT NULL::text, p_declaration_id text DEFAULT NULL::text, p_aforo text[] DEFAULT NULL::text[], p_pending_docs_only boolean DEFAULT NULL::boolean, p_state_ids uuid[] DEFAULT NULL::uuid[]) RETURNS TABLE(state_id uuid, vehicles bigint, expected_docs bigint, approved_docs bigint, scope_vehicles bigint)
    LANGUAGE sql STABLE
    AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(
             p_scoped, p_q, p_min_days, p_shipment_id,
             p_declaration_id, p_aforo, p_pending_docs_only, p_state_ids) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  reqs as (
    -- Las etapas que la tarjeta reporta son las MISMAS que el filtro dejó en
    -- pie, igual que hacía la versión en TypeScript: `visible` alimentaba a la
    -- vez el universo de vehículos y la lista de filas.
    -- document_type_id is not null (A5a): mismo motivo que en
    -- logistics_chain_summary — un requisito `kind = 'field'` todavía no se
    -- evalúa (A5b) y no debe inflar expected_docs.
    select r.id, r.state_id as stage_id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where (p_state_ids is null or r.state_id = any(p_state_ids))
       and r.document_type_id is not null
  ),
  approved as (
    select vd.vehicle_id, vd.document_type_id
      from public.vehicle_documents vd
     where vd.status = 'approved'
       and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
       and vd.deleted_at is null
       and vd.vehicle_id in (select v.vehicle_id from veh v)
     group by vd.vehicle_id, vd.document_type_id
  ),
  -- Vehículos «alcanzados» por cada etapa: los únicos a los que se les puede
  -- exigir su documentación. Un vehículo en fase jubilada no alcanza ninguna
  -- (no entra en `board`) y por eso no infla ningún denominador.
  reached as (
    select rq.stage_id, rq.id as req_id, rq.document_type_id, v.vehicle_id
      from reqs rq
      join veh v on true
      join board bs on bs.id = v.vehicle_state_id and bs.sort_order >= rq.sort_order
  )
  select
    rc.stage_id                                        as state_id,
    count(distinct rc.vehicle_id)::bigint              as vehicles,
    count(*)::bigint                                   as expected_docs,
    count(a.vehicle_id)::bigint                        as approved_docs,
    (select count(*) from veh)::bigint                 as scope_vehicles
  from reached rc
  left join approved a
         on a.vehicle_id = rc.vehicle_id
        and a.document_type_id = rc.document_type_id
  group by rc.stage_id;
$$;

COMMENT ON FUNCTION public.logistics_document_coverage(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) IS 'Cobertura documental por ETAPA para la tarjeta del panel (metrica #5): aprobados vs. esperados, donde esperado = nº de requisitos de la etapa x nº de vehiculos que ya la alcanzaron. Espeja el predicado de computeDocumentProgress (lib/document-progress.ts) — un requisito de la etapa S cuenta para el vehiculo V si S.sort_order <= sort_order del estado actual de V, y un tipo cuenta como aprobado si existe algun documento aprobado y no borrado de ese tipo. Incluye los requisitos NO bloqueantes: lo esperado es el checklist completo.

REEMPLAZA UN ESCANEO QUE NO PODIA FUNCIONAR. Hasta 20260907170000 esto se resolvia en TypeScript listando hasta COVERAGE_SCAN_LIMIT = 500 vehiculos y pidiendo sus documentos con .in(vehicle_id, <500 uuids>): ~18,5 KB de URL contra un techo de 208 (209 dan 414 Request-URI Too Large en Kong). El tope de 500 era inalcanzable y el aviso scanTruncated nunca podia dispararse porque el 414 llegaba primero. Agregado en SQL, la cifra es exacta a cualquier N y no queda ninguna cota que avisar.

scope_vehicles va en cada fila y es el mismo numero en todas: cuantos vehiculos dejo el filtro en pie. Sirve para distinguir "ningun vehiculo entra en este filtro" de "estas etapas no piden documentos", que son dos mensajes distintos y la UI tiene que decir cual es (README de logistica, "Cero no es lo mismo que no se"). Sin el, un filtro angosto se lee como un catalogo vacio. Una etapa sin requisitos no devuelve fila.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' todavia no se evalua (A5b) y no debe contarse como documento esperado. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public.logistics_document_coverage(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_document_coverage(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_document_coverage(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_document_coverage(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) TO service_role;

-- logistics_chain_summary (la Cadena: aprobados/esperados y «bloqueado»): desde su cuerpo vigente (el del paso 3a, 20261008130000), una línea en cada uno de sus 2 usos.
CREATE OR REPLACE FUNCTION public.logistics_chain_summary(p_scoped boolean DEFAULT true, p_q text DEFAULT NULL::text, p_min_days integer DEFAULT NULL::integer, p_shipment_id text DEFAULT NULL::text, p_declaration_id text DEFAULT NULL::text, p_aforo text[] DEFAULT NULL::text[], p_pending_docs_only boolean DEFAULT NULL::boolean, p_state_ids uuid[] DEFAULT NULL::uuid[]) RETURNS TABLE(state_id uuid, vehicle_count bigint, blocked_count bigint, expected_docs bigint, approved_docs bigint)
    LANGUAGE sql STABLE
    AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(
             p_scoped, p_q, p_min_days, p_shipment_id,
             p_declaration_id, p_aforo, p_pending_docs_only, p_state_ids) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz: la fase de tablero alcanzable con el menor
    -- sort_order mayor al actual. Espeja lib/next-phase.ts. `to_id` NULL = fin
    -- de la cadena (o sin transición hacia adelante configurada), que NO es lo
    -- mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  reqs as (
    -- El catálogo completo, bloqueantes y no: «lo esperado» es el checklist
    -- entero, igual que computeDocumentProgress, que a propósito no filtra por
    -- is_blocking. Acotado a fases de tablero, que es lo que cubre el
    -- `stateSortOrder` que esa función recibe.
    -- document_type_id is not null (A5a, docs/repuestos-y-flujos.md §2.6):
    -- un requisito `kind = 'field'` no es un documento esperado — contarlo acá
    -- inflaría expected_docs con algo que nunca se aprueba por esta vía.
    select r.id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where r.document_type_id is not null
  ),
  approved as (
    -- «Aprobado» = existe ALGÚN documento aprobado y no borrado de ese tipo.
    -- Predicado único del progreso documental (lib/document-progress.ts) y el
    -- mismo que valida change_vehicle_state(). Una re-subida encima de un
    -- aprobado no des-aprueba lo ya revisado.
    -- ⚠ Qué documentos entran acá lo decide la RLS de vehicle_documents, o sea
    -- `has_permission('logistics.read.all') OR can_access_vehicle_logistics()`,
    -- porque estas funciones son SECURITY INVOKER. Para un asesor ese conjunto
    -- NO es idéntico al de logistics_vehicles_scoped: la vista tiene la rama
    -- `created_by = auth.uid()` y can_access_vehicle_logistics() no (§E.3 del
    -- rediseño). Un vehículo que el asesor registró pero cuyo lead no le
    -- pertenece quedaría dentro de sus filas y fuera de sus documentos, y
    -- contaría 0 aprobados. Hoy es inalcanzable —el layout de (logistica) no
    -- deja entrar a ningún asesor— y unificar los dos conjuntos es una
    -- decisión de proyecto, no un parche acá; queda medido en
    -- scripts/verify-chain-scale.ts.
    select vd.vehicle_id, vd.document_type_id
      from public.vehicle_documents vd
     where vd.status = 'approved'
       and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
       and vd.deleted_at is null
       and vd.vehicle_id in (select v.vehicle_id from veh v)
     group by vd.vehicle_id, vd.document_type_id
  ),
  cover as (
    -- Un requisito de la etapa S cuenta para el vehículo V si
    -- `S.sort_order <= sort_order del estado actual de V`. Se cuenta POR FILA
    -- de requisito y no por tipo distinto: dos filas del mismo document_type
    -- en fases distintas suman dos, exactamente como el `for` de
    -- computeDocumentProgress. El `join board` deja afuera a los vehículos en
    -- estado jubilado, que dan 0/0 a propósito (la UI lo pinta «—»).
    select v.vehicle_id as cover_vehicle_id,
           count(rq.id)        as expected,
           count(a.vehicle_id) as approved
      from veh v
      join board bs on bs.id = v.vehicle_state_id
      left join reqs rq on rq.sort_order <= bs.sort_order
      left join approved a
             on a.vehicle_id = v.vehicle_id
            and a.document_type_id = rq.document_type_id
     group by v.vehicle_id
  ),
  blocked as (
    -- «Bloqueado» = no puede avanzar al destino del camino feliz porque le
    -- falta un requisito BLOQUEANTE de ESE destino. Es el mismo orden de
    -- validación que change_vehicle_state() y el mismo criterio que
    -- computeTransitionBlock(), así que el conteo del encabezado de grupo y el
    -- motivo que muestra cada fila son el mismo número. A5b: se evalúa tanto
    -- un documento (existencia, no cantidad/formato) como un dato
    -- (_vehicle_field_is_set()).
    select v.vehicle_id as blocked_vehicle_id
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id
     where np.to_id is not null
       and (
         exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.document_type_id is not null
              and not exists (
                select 1
                  from public.vehicle_documents vd
                 where vd.vehicle_id = v.vehicle_id
                   and vd.document_type_id = r.document_type_id
                   and vd.status = 'approved'
                   and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
                   and vd.deleted_at is null))
         or exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.kind = 'field'
              and not public._vehicle_field_is_set(v.vehicle_id, r.field_key, r.threshold_pct))
         -- E2 (docs/flujos-por-origen.md §3.2, §3.4): una espera bloqueante a repuestos sin
         -- cumplir también bloquea. La cuenta es la de _vehicle_parts_wait (con el gate de
         -- quien mira, sólo números); una espera que no aplica no devuelve fila.
         or exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.kind = 'wait'
              and exists (
                select 1
                  from public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w
                 where w.applies and w.pending > 0))
       )
  )
  select
    g.group_state_id                     as state_id,
    count(*)::bigint                     as vehicle_count,
    count(bl.blocked_vehicle_id)::bigint as blocked_count,
    coalesce(sum(c.expected), 0)::bigint as expected_docs,
    coalesce(sum(c.approved), 0)::bigint as approved_docs
  from (
    select v.vehicle_id,
           case when exists (select 1 from board b where b.id = v.vehicle_state_id)
                then v.vehicle_state_id
           end as group_state_id
      from veh v
  ) g
  left join cover   c  on c.cover_vehicle_id    = g.vehicle_id
  left join blocked bl on bl.blocked_vehicle_id = g.vehicle_id
  group by g.group_state_id;
$$;

COMMENT ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) IS 'Agregado por fase de la pantalla «La cadena» (/logistica/cadena): por cada fase logistica, cuantos vehiculos hay, cuantos no pueden avanzar por un documento o dato bloqueante del destino siguiente, y el aprobados/esperados de documentacion. Una fila con state_id NULL agrupa los vehiculos en fase jubilada («Fuera de la cadena», §E.1). Una fase sin vehiculos NO devuelve fila: el llamante completa los ceros con el catalogo, que ya tiene.

POR QUE EXISTE: getDocumentCoverage listaba hasta 500 vehiculos y preguntaba sus documentos con .in(vehicle_id, <500 uuids>) — ~18,5 KB de URL contra un techo medido de 208 uuids (209 dan 414 Request-URI Too Large; el limite es el buffer de ~8 KiB de la linea de request de nginx dentro de Kong, no nada de PostgREST). El tope de 500 era inalcanzable y scanTruncated avisaba de un recorte que nunca ocurria. Un .rpc() viaja por POST con los argumentos en el body, asi que la request pasa a ser de tamano constante y el techo deja de estar en el camino. Ademas el conteo pasa a ser exacto a cualquier N: no hay cota que avisar.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.

La agrupacion es por FASE ACTUAL del vehiculo. logistics_document_coverage() descompone los mismos vehiculos por ETAPA EXIGIDA, que es otra pregunta; los totales coinciden, las filas no.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' no es un documento esperado, no infla expected_docs. A5b: blocked tambien cuenta un requisito kind = ''field'' bloqueante no satisfecho (via _vehicle_field_is_set()), ademas del de documento de siempre (existencia, no cantidad/formato — ese detalle solo lo evalua change_vehicle_state()). E2 (docs/flujos-por-origen.md §3.2, §3.4): blocked tambien cuenta una espera bloqueante a repuestos sin cumplir (un repuesto en curso del proyecto del vehiculo, pendiente de llegar a la fase esperada), con la cuenta de _vehicle_parts_wait() — gate de quien mira, solo numeros —, ademas del documento y el dato de siempre. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito de dato del destino. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) TO service_role;

-- logistics_inbox_facts (la Bandeja): desde su cuerpo vigente (el del paso 3a, 20261008130000), una línea.
CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(p_scoped boolean DEFAULT true, p_today date DEFAULT CURRENT_DATE, p_eta_warn_days integer DEFAULT 3) RETURNS TABLE(vehicle_id uuid, lot text, name text, state_id uuid, state_name text, state_color text, state_entered_at timestamp with time zone, in_chain boolean, has_next boolean, next_state_id uuid, next_state_name text, missing_blocking_docs text[], is_blocked boolean)
    LANGUAGE sql STABLE
    AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(p_scoped) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz. Es EL MISMO CTE que logistics_chain_summary(),
    -- que a su vez espeja lib/next-phase.ts (`nextBoardPhase`): la fase de
    -- tablero alcanzable con el menor sort_order mayor al actual, desempatada
    -- por id. G6 comparte esta resolución con G4, no la forkea.
    -- `to_id` NULL = fin de la cadena, que NO es lo mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  missing as (
    -- Los requisitos BLOQUEANTES del destino que no tienen un documento
    -- aprobado y no borrado. `r.is_blocking` es lo que garantiza que los 5
    -- requisitos que sembró G3 —todos is_blocking = false— no puedan mandar a
    -- nadie al grupo de bloqueados: no llegan hasta acá.
    -- Mismo criterio y mismo orden de validación que change_vehicle_state() y
    -- que computeTransitionBlock(), así que el conteo del encabezado y el
    -- motivo que muestra la fila son el mismo hecho.
    select v.vehicle_id as mv_id,
           array_agg(dt.name order by dt.name) as docs
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking
      join public.document_types dt on dt.id = r.document_type_id
     where not exists (
             select 1
               from public.vehicle_documents vd
              where vd.vehicle_id = v.vehicle_id
                and vd.document_type_id = r.document_type_id
                and vd.status = 'approved'
                and (vd.expires_on is null or vd.expires_on >= (now() at time zone 'America/La_Paz')::date)
                and vd.deleted_at is null)
     group by v.vehicle_id
  ),
  -- E2 (docs/flujos-por-origen.md §3.2, §3.4): las esperas bloqueantes del destino a
  -- repuestos, no cumplidas. La cuenta es la de _vehicle_parts_wait (gate de quien mira, sólo
  -- números) y la etiqueta la de _parts_wait_label; una espera que no aplica no devuelve fila.
  missing_waits as (
    select v.vehicle_id as mv_id,
           array_agg(public._parts_wait_label(ps.name, w.total, w.arrived, w.ended) order by ps.name) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'wait'
      join public.part_states ps on ps.id = r.wait_part_state_id
     cross join lateral public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w
     where w.applies and w.pending > 0
     group by v.vehicle_id
  ),
  -- A5b: requisitos de dato bloqueantes del destino, no satisfechos. El
  -- `missing` de arriba ya deja afuera una fila `kind = 'field'` por su
  -- INNER JOIN a document_types (document_type_id NULL nunca matchea) —
  -- este CTE es el complemento que SÍ la evalúa.
  missing_fields as (
    select v.vehicle_id as mv_id,
           array_agg(cat.label order by cat.label) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'field'
      join public._vehicle_state_requirement_fields() cat on cat.field_key = r.field_key
     where not public._vehicle_field_is_set(v.vehicle_id, r.field_key, r.threshold_pct)
     group by v.vehicle_id
  )
  select
    lv.id,
    lv.lot,
    lv.name,
    lv.current_state_id,
    vs.name,
    vs.color,
    lv.state_entered_at,
    (b.id is not null)                                      as in_chain,
    (np.to_id is not null)                                  as has_next,
    np.to_id,
    nb.name,
    coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])
                                                          || coalesce(mw.labels, '{}'::text[])
                                                             as missing_blocking_docs,
    (cardinality(coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])) > 0)
    or cardinality(coalesce(mw.labels, '{}'::text[])) > 0
                                                             as is_blocked
  from veh v
  join public.logistics_vehicles lv on lv.id = v.vehicle_id
  join public.vehicle_states vs     on vs.id = lv.current_state_id
  left join board b                 on b.id = lv.current_state_id
  left join next_phase np           on np.from_id = lv.current_state_id
  left join public.vehicle_states nb on nb.id = np.to_id
  left join missing m                on m.mv_id = lv.id
  left join missing_fields mf        on mf.mv_id = lv.id
  left join missing_waits mw         on mw.mv_id = lv.id;
$$;

COMMENT ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) IS 'Un renglon por vehiculo de la cadena con los HECHOS que la Bandeja del dia necesita, sin ninguna opinion sobre grupos: la regla de precedencia vive en lib/inbox-buckets.ts y es su unico lugar.

Desde 20261005190000 ya no devuelve las ocho columnas de aduana y embarque (customs_overdue, customs_declaration_id, customs_dui_number, customs_tax_due_date, shipment_pending, shipment_id, shipment_reference, shipment_eta): la Bandeja dejo de leerlas cuando la politica del 2026-09-23 saco «Vencido en aduana» y «Embarque por cerrar», y la revocacion de esa politica no las devuelve (la Bandeja sigue sin proyectar embarques ni declaraciones, por ahora). Conserva p_eta_warn_days en la firma, sin usarlo: quitarlo cambia la firma que llaman las otras dos.

missing_blocking_docs trae documentos Y datos faltantes mezclados (A5b, docs/repuestos-y-flujos.md §2, §12): un requisito kind = ''field'' bloqueante no satisfecho suma su etiqueta (_vehicle_state_requirement_fields().label) a la misma lista, no a una columna aparte — hoy no existe ninguno fuera de una insercion manual, y cuando A6 permita crearlos de verdad, lib/inbox-buckets.ts decide si el label "Subir X" sigue siendo el correcto para un dato.

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status(). E2 (docs/flujos-por-origen.md §3.2, §3.4): is_blocked y missing_blocking_docs cuentan tambien una espera bloqueante a repuestos sin cumplir, con la etiqueta de _parts_wait_label() («Repuestos en «Instalado» (llegaron 2 de 3)»), despues de los documentos y los datos; la cuenta es la de _vehicle_parts_wait() (gate de quien mira, solo numeros). 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito de dato del destino. 20261008150000 (documento vencido, docs/diseno-chaperia-llegadas-vencimientos.md §13; decisión del dueño D6, 2026-10-08): un vehicle_documents con expires_on anterior a hoy EN LA PAZ no cuenta (cuenta como si faltara); vence al terminar el día D en hora de La Paz, y sin fecha cuenta como siempre. Una línea, la misma en todas las copias de la cuenta.';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) TO service_role;

-- ── 3. La auditoría del vencimiento ─────────────────────────────────────────────────────────
-- vehicle_documents no tenía auditoría. Cargar la fecha al subir (un INSERT) no se audita, como hoy no
-- se audita la subida; cambiarla (corregir, cargarla después, quitarla) sí, con el antes y el después.
CREATE FUNCTION public.log_vehicle_document_expiry_change() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('vehicle_updated', auth.uid(), 'vehicle_documents', new.id,
          jsonb_build_object('vehicle_id', old.vehicle_id, 'document_type_id', old.document_type_id,
                             'expires_on', old.expires_on),
          jsonb_build_object('vehicle_id', new.vehicle_id, 'document_type_id', new.document_type_id,
                             'expires_on', new.expires_on));
  return null;
end;
$$;

ALTER FUNCTION public.log_vehicle_document_expiry_change() OWNER TO postgres;

COMMENT ON FUNCTION public.log_vehicle_document_expiry_change() IS 'Audita un cambio de vehicle_documents.expires_on: vehicle_updated con target_table = vehicle_documents, target_id = el documento, y en old_data/new_data el vehículo, el tipo y la fecha de antes y la de después. Trigger AFTER UPDATE OF expires_on, sólo si la fecha cambió. SECURITY DEFINER: el cliente no inserta en audit_logs. 20261008150000, docs/diseno-chaperia-llegadas-vencimientos.md §13.';

REVOKE ALL ON FUNCTION public.log_vehicle_document_expiry_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_vehicle_document_expiry_change() FROM anon;
GRANT ALL ON FUNCTION public.log_vehicle_document_expiry_change() TO service_role;

CREATE TRIGGER trg_vehicle_documents_expiry_audit
  AFTER UPDATE OF expires_on ON public.vehicle_documents
  FOR EACH ROW WHEN (old.expires_on IS DISTINCT FROM new.expires_on)
  EXECUTE FUNCTION public.log_vehicle_document_expiry_change();

COMMIT;
