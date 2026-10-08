-- Paso 3a de «chapería, llegadas y vencimientos» (docs/diseno-chaperia-llegadas-vencimientos.md §12):
-- UMBRAL POR REQUISITO, sólo la plomería. docs/DECISIONES.md, 2026-10-08.
--
-- El dueño decidió (2026-10-08) que el umbral de «chapería pagada» sea POR FASE: cada requisito de dato
-- puede llevar su propio porcentaje (por ejemplo, 50 % para entrar a «Chaperio» y 100 % para otra fase).
-- Esta migración deja que un requisito de dato lleve ese número y que llegue al evaluador, SIN cambiar el
-- comportamiento de nada: ninguna clave del catálogo toma umbral todavía (las de chapería las suma el
-- paso 3b) y la columna nace NULL en todas las filas.
--
-- Qué deja:
--   1. vehicle_state_requirements.threshold_pct numeric(5,2), NULL, con dos CHECK: 0 < x <= 100, y sólo
--      en un requisito de dato.
--   2. _vehicle_state_requirement_threshold_fields(): las claves del catálogo que toman umbral. Vacía.
--   3. El trigger de forma: una clave que toma umbral lo exige y una que no, lo rechaza (23514).
--   4. El evaluador gana un tercer argumento: _vehicle_field_is_set(p_vehicle_id, p_field_key,
--      p_threshold numeric DEFAULT NULL). DROP de la firma vieja y CREATE de la nueva, con el MISMO
--      cuerpo (el de 20261008110000): sigue SECURITY INVOKER y con el mismo ACL. Una clave que no usa el
--      umbral lo ignora. Las llamadas de dos argumentos (scripts, sondas) siguen andando por el DEFAULT.
--   5. Quien lo llama le pasa el umbral, una línea cada uno. Con la fila del requisito (threshold_pct):
--      change_vehicle_state (desde el cuerpo de S1), _vehicle_phase_kept (H2), _vehicle_out_of_rule_missing
--      (H3), logistics_chain_summary (la Cadena) y logistics_inbox_facts (la Bandeja). Con un candidato
--      (p_threshold_pct nuevo, DROP + CREATE): _vehicle_requirement_unmet y vehicle_requirement_impact.
--   6. El alta: add_state_requirement gana p_threshold_pct, con mensajes legibles antes del CHECK crudo;
--      la auditoría lo suma sólo si lo hay (sin umbral, las claves de siempre). Sus gemelas
--      add_part_state_requirement y add_china_unit_state_requirement ganan el mismo parámetro y rechazan
--      uno no nulo (22023): las tres firmas siguen siendo iguales.
--   No hay RPC que edite un requisito de dato (set_state_requirement_shape rechaza kind = 'field'): no se
--   inventa una.
--
-- change_vehicle_state: la nota de 2000 caracteres, el historial, vehicle_notes, la auditoría y la
-- notificación quedan IDÉNTICOS; cambia una sola línea, y umbral-por-requisito.sql-parity.test.ts fija
-- la diferencia exacta de cada función contra su cuerpo anterior.
--
-- Dos cabeceras van entre comillas a propósito, como las escribieron S1 y C5:
-- change_vehicle_state y add_china_unit_state_requirement (OR REPLACE después del DROP). Así los tests
-- de historial de esas funciones ven esta redefinición.
--
-- DEPENDE de 20261008100000 (S1), 20261008110000 (llegadas reales) y 20261008120000 (chapería),
-- aplicadas en ese orden y ANTES que ésta: change_vehicle_state se redefine desde el cuerpo de S1, que
-- escribe en vehicle_notes, y el evaluador desde el de llegadas. Sin ellas, el DO de abajo aborta.
--
-- VERIFICACIÓN DE SOLO LECTURA — correr en producción ANTES y DESPUÉS de aplicar a mano. Las cuentas
-- tienen que dar lo mismo las dos veces (la migración no agrega, borra ni cambia ningún requisito), y
-- s1_aplicada tiene que ser true antes de aplicar. La segunda consulta, sólo después: tiene que dar 0.
--
--   SELECT count(*) FILTER (WHERE kind = 'field')                 AS requisitos_de_dato,
--          count(*) FILTER (WHERE kind = 'field' AND is_blocking) AS de_dato_bloqueantes,
--          count(*)                                              AS requisitos_total,
--          to_regclass('public.vehicle_notes') IS NOT NULL        AS s1_aplicada
--     FROM public.vehicle_state_requirements;
--
--   SELECT count(*) AS con_umbral FROM public.vehicle_state_requirements WHERE threshold_pct IS NOT NULL;
--
-- No hay tabla, política ni clave de permiso nueva: rbac-smoke --check no cambia.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.vehicle_notes') IS NULL THEN
    RAISE EXCEPTION 'Falta 20261008100000_vehicle_notes.sql (S1): change_vehicle_state se redefine desde su cuerpo, que escribe en vehicle_notes. Aplicala antes que ésta.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'vehicle_transport'
                    AND column_name = 'workshop_arrived_at')
     OR to_regclass('public.vehicle_bodywork') IS NULL THEN
    RAISE EXCEPTION 'Faltan 20261008110000_llegadas_reales.sql o 20261008120000_chaperia.sql: van antes que ésta.';
  END IF;
END
$$;

-- ── 1. La columna ───────────────────────────────────────────────────────────────────────────
ALTER TABLE public.vehicle_state_requirements
    ADD COLUMN threshold_pct numeric(5,2),
    ADD CONSTRAINT vehicle_state_requirements_threshold_pct_check
        CHECK (threshold_pct IS NULL OR (threshold_pct > 0 AND threshold_pct <= 100)),
    ADD CONSTRAINT vehicle_state_requirements_threshold_pct_kind_check
        CHECK (threshold_pct IS NULL OR kind = 'field');

COMMENT ON COLUMN public.vehicle_state_requirements.threshold_pct IS 'El umbral de un requisito de dato, en porcentaje (0 < x <= 100), para las claves que lo toman (_vehicle_state_requirement_threshold_fields()): cada fase pide el suyo (decisión del dueño, 2026-10-08). NULL en todo requisito cuya clave no lo toma, y en todo requisito que no es de dato (CHECK). Se lo pasan al evaluador (_vehicle_field_is_set) la RPC de cambio de fase, H2, H3, la Cadena y la Bandeja. 20261008130000.';

-- ── 2. Qué claves toman umbral ──────────────────────────────────────────────────────────────
CREATE FUNCTION public._vehicle_state_requirement_threshold_fields() RETURNS TABLE(field_key text)
    LANGUAGE sql STABLE
    AS $$
  -- Ninguna todavía: el paso 3b suma las de chapería.
  SELECT NULL::text WHERE false
$$;

COMMENT ON FUNCTION public._vehicle_state_requirement_threshold_fields() IS 'Las claves de _vehicle_state_requirement_fields() que toman un umbral por requisito (vehicle_state_requirements.threshold_pct). Fijo por código, como el catálogo: una clave con umbral lo exige y una sin umbral lo rechaza (trigger de forma y add_state_requirement). Vacía en 20261008130000; el paso 3b suma las de chapería.';

REVOKE ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() FROM anon;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_state_requirement_threshold_fields() TO service_role;

-- ── 3. El trigger de forma (cuerpo vigente, de E1, más la regla del umbral) ─────────────────
CREATE OR REPLACE FUNCTION public.enforce_vehicle_state_requirement_shape() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_bucket_mimes text[];
BEGIN
  IF NEW.kind = 'field' AND NOT EXISTS (
    SELECT 1 FROM public._vehicle_state_requirement_fields() f
     WHERE f.field_key = NEW.field_key
  ) THEN
    RAISE EXCEPTION 'El campo "%" no existe en el catálogo de requisitos del flujo de vehículos.', NEW.field_key
      USING ERRCODE = '23514';
  END IF;

  -- 20261008130000 (umbral por requisito): un requisito de dato lleva umbral si y sólo si su clave lo
  -- toma (_vehicle_state_requirement_threshold_fields()). El rango y que sólo un dato lo lleve los
  -- dicen los CHECK de la tabla.
  IF NEW.kind = 'field' THEN
    IF EXISTS (SELECT 1 FROM public._vehicle_state_requirement_threshold_fields() t
                WHERE t.field_key = NEW.field_key) THEN
      IF NEW.threshold_pct IS NULL THEN
        RAISE EXCEPTION 'El dato «%» pide un umbral: un porcentaje mayor que 0 y hasta 100.',
          (SELECT f.label FROM public._vehicle_state_requirement_fields() f WHERE f.field_key = NEW.field_key)
          USING ERRCODE = '23514';
      END IF;
    ELSIF NEW.threshold_pct IS NOT NULL THEN
      RAISE EXCEPTION 'El dato «%» no lleva umbral.',
        (SELECT f.label FROM public._vehicle_state_requirement_fields() f WHERE f.field_key = NEW.field_key)
        USING ERRCODE = '23514';
    END IF;
  END IF;

  -- E1 (docs/flujos-por-origen.md §3.2): una espera no tiene cantidad ni formato.
  -- Los defaults ya lo cumplen; esto es para quien inserta directo (la política
  -- «gestionar» es FOR ALL, y este trigger es la única puerta que no se saltea).
  -- Que la fase esperada exista lo hace la FK; que `kind = 'wait'` y la columna
  -- wait_* vayan juntas, el CHECK.
  IF NEW.kind = 'wait' AND (
       NEW.min_files <> 1 OR NEW.max_files IS NOT NULL OR NEW.allowed_mime_types IS NOT NULL
     ) THEN
    RAISE EXCEPTION 'Una espera no tiene cantidad ni formato: sólo nombra la fase del otro flujo que hay que esperar.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.allowed_mime_types IS NOT NULL THEN
    SELECT b.allowed_mime_types INTO v_bucket_mimes
      FROM storage.buckets b WHERE b.id = 'vehicle-files';

    -- v_bucket_mimes NULL (bucket sin lista, o fila no encontrada) = acepta
    -- cualquier formato: no hay nada contra qué comparar, no se rechaza.
    IF v_bucket_mimes IS NOT NULL AND NOT (NEW.allowed_mime_types <@ v_bucket_mimes) THEN
      RAISE EXCEPTION 'Los formatos admitidos tienen que ser un subconjunto de los del bucket vehicle-files.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_vehicle_state_requirement_shape() IS 'Valida vehicle_state_requirements.field_key contra _vehicle_state_requirement_fields(), allowed_mime_types contra storage.buckets(''vehicle-files'') y que una espera (kind = wait) no traiga cantidad ni formato. SECURITY DEFINER desde A5b: como authenticated no tiene SELECT sobre storage.buckets (RLS sin policies), un trigger plain leía NULL y rechazaba subconjuntos válidos. NULL del bucket = acepta cualquier formato. Ver docs/repuestos-y-flujos.md §2.4, docs/flujos-por-origen.md §3.2 y docs/DECISIONES.md (A5b, E1). 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): un requisito de dato lleva threshold_pct si y sólo si su clave está en _vehicle_state_requirement_threshold_fields() (23514); el rango y el kind los dicen los CHECK.';

REVOKE ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_vehicle_state_requirement_shape() FROM anon;

-- ── 4. El evaluador: tercer argumento, mismo cuerpo (el de 20261008110000) ─────────────────
DROP FUNCTION public._vehicle_field_is_set(uuid, text);

CREATE FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL::numeric) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'transport.carrier'           THEN vt.carrier_company_id IS NOT NULL
      WHEN 'transport.origin_port'       THEN vt.origin_port_id IS NOT NULL
      WHEN 'transport.destination_port'  THEN vt.destination_port_id IS NOT NULL
      WHEN 'transport.container_number'  THEN NULLIF(BTRIM(vt.container_number), '') IS NOT NULL
      WHEN 'transport.booking_reference' THEN NULLIF(BTRIM(vt.booking_reference), '') IS NOT NULL
      WHEN 'transport.departed_at'       THEN vt.departed_at IS NOT NULL
      WHEN 'transport.eta'               THEN vt.eta IS NOT NULL
      WHEN 'transport.chile_arrived_at'    THEN vt.chile_arrived_at IS NOT NULL
      WHEN 'transport.workshop_arrived_at' THEN vt.workshop_arrived_at IS NOT NULL
      WHEN 'vehicle.vin'                 THEN NULLIF(BTRIM(v.vin), '') IS NOT NULL
      WHEN 'vehicle.current_lead'        THEN v.current_lead_id IS NOT NULL
      WHEN 'customs.dui'                 THEN public._vehicle_customs_fact(v.id, 'customs.dui')
      WHEN 'customs.taxes_paid'          THEN public._vehicle_customs_fact(v.id, 'customs.taxes_paid')
      ELSE false
    END
    FROM public.vehicles v
    LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id
    WHERE v.id = p_vehicle_id
      AND v.deleted_at IS NULL
  ), false)
$$;

COMMENT ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) IS 'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY INVOKER desde 20261001170000: la RLS de vehicle_transport y de vehicles decide qué ve cada llamante; change_vehicle_state() ve todo por ser DEFINER. H8 (20261005160000): customs.dui y customs.taxes_paid se delegan en _vehicle_customs_fact(), que sólo da true a quien ve la logística del vehículo (también dentro de la RPC: sin oráculo). 20261008110000: transport.chile_arrived_at y transport.workshop_arrived_at leen vt (vehicle_transport), no v: la lista UPDATE OF de los triggers de permanencia de vehicles no cambia. Un vehículo sin fila de transporte da false. docs/repuestos-y-flujos.md §2.2, §2.3; docs/DECISIONES.md (A5b-fix, paso de Nacionalización, llegadas reales). 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold (DEFAULT NULL): el umbral del requisito, que le pasan quienes tienen la fila (o el candidato). Una clave que no lo usa lo ignora; las que lo toman las lista _vehicle_state_requirement_threshold_fields(). Mismo cuerpo, mismo ACL y sigue INVOKER.';

REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(p_vehicle_id uuid, p_field_key text, p_threshold numeric) TO service_role;

-- ── 5. Quien lo llama le pasa el umbral ────────────────────────────────────────────────────
-- change_vehicle_state: desde su cuerpo vigente (S1, 20261008100000), cambia UNA línea, la llamada al
-- evaluador. La firma, el gate de rol, los requisitos, la nota, el historial, vehicle_notes, la
-- auditoría y la notificación no cambian.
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

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS 'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; desde R2, también quien tenga la clave logistics.state.transition.any (a quien la tiene no se le aplica la lista de la fase ni la de la transición; el grafo y los requisitos sí); si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. La clave y A7 miran los roles reales, no la perspectiva. Con las tablas puente vacías y la clave sólo en owner/admin la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7); docs/flujos-por-origen.md §6.2 (R2). E2 (docs/flujos-por-origen.md §3.2, §3.4): además evalúa las esperas bloqueantes del destino (kind = wait) a repuestos, con la cuenta SIN gate de _vehicle_parts_wait_facts(): un repuesto en curso del proyecto del vehículo que siga pendiente de llegar a la fase esperada frena con «Faltan esperas obligatorias…» (sólo números). Va antes de los tres mensajes de documentos y datos, que no cambian: sin esperas sin cumplir el mensaje es el de siempre, byte a byte. La clave logistics.state.transition.any no salta una espera. S1 (docs/DECISIONES.md, 2026-10-08): una nota con texto (hasta 2000 caracteres tras recortar; más rechaza con 23514 antes de escribir) también se guarda en vehicle_notes, vinculada a la fila nueva de vehicle_state_history (history_id), y desde ahí se edita; vehicle_state_history.note y el audit_logs no cambian. Sin nota, o en blanco, no hay fila en vehicle_notes. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): un requisito de dato le pasa su threshold_pct al evaluador (_vehicle_field_is_set(…, req.threshold_pct)); con NULL, lo de siempre.';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "service_role";

-- _vehicle_phase_kept (H2): desde el cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_state uuid;
  v_kept  uuid[];
begin
  select v.current_state_id into v_state
    from public.vehicles v
   where v.id = p_vehicle_id and v.deleted_at is null;
  if not found or v_state is null then
    return null;
  end if;
  select coalesce(array_agg(k.id order by k.id), '{}') into v_kept
    from (
      select req.id
        from public.vehicle_state_requirements req
        join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v_state
         and req.is_blocking
         and req.kind = 'field'
         and public._vehicle_field_is_set(p_vehicle_id, req.field_key, req.threshold_pct)
      union all
      select dc.requirement_id
        from public._vehicle_doc_requirement_counts(p_vehicle_id, v_state) dc
       where dc.n_matching >= dc.min_files
    ) k;
  return jsonb_build_object('state', v_state, 'kept', to_jsonb(v_kept));
end;
$$;

COMMENT ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) IS 'H2: los requisitos bloqueantes (dato y documento) de la fase actual del vehículo que hoy se cumplen, con el MISMO evaluador que change_vehicle_state. NULL = sin fase o no vivo. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito.';

REVOKE ALL ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_phase_kept(p_vehicle_id uuid) FROM anon;

-- _vehicle_out_of_rule_missing (H3): desde el cuerpo vigente (el aplastado), una línea.
CREATE OR REPLACE FUNCTION public._vehicle_out_of_rule_missing(p_vehicle_id uuid) RETURNS TABLE(missing_fields text[], missing_docs text[])
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select
    coalesce((
      select array_agg(cat.label order by cat.label)
        from public.vehicle_state_requirements req
        join public._vehicle_state_requirement_fields() cat on cat.field_key = req.field_key
       where req.state_id = v.current_state_id
         and req.is_blocking
         and req.kind = 'field'
         and not public._vehicle_field_is_set(v.id, req.field_key, req.threshold_pct)
    ), '{}'::text[]),
    coalesce((
      select array_agg(
               public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types)
               order by dc.doc_name)
        from public._vehicle_doc_requirement_counts(v.id, v.current_state_id) dc
       where public._doc_requirement_shortfall(dc.doc_name, dc.n_matching, dc.min_files, dc.max_files, dc.allowed_mime_types) is not null
    ), '{}'::text[])
    from public.vehicles v
   where v.id = p_vehicle_id
     and v.deleted_at is null
     and v.current_state_id is not null
$$;

COMMENT ON FUNCTION public._vehicle_out_of_rule_missing(p_vehicle_id uuid) IS 'H3: las etiquetas de los datos y los documentos de los requisitos bloqueantes de la fase ACTUAL que el vehículo no cumple, con LOS MISMOS evaluadores que change_vehicle_state (_vehicle_field_is_set y la cuenta de H2). Sin gate: interna, sin EXECUTE para authenticated. Ninguna fila si el vehículo no está vivo. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito.';

REVOKE ALL ON FUNCTION public._vehicle_out_of_rule_missing(p_vehicle_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_out_of_rule_missing(p_vehicle_id uuid) FROM anon;

-- logistics_chain_summary (la Cadena): desde el cuerpo vigente (el aplastado), una línea.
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

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' no es un documento esperado, no infla expected_docs. A5b: blocked tambien cuenta un requisito kind = ''field'' bloqueante no satisfecho (via _vehicle_field_is_set()), ademas del de documento de siempre (existencia, no cantidad/formato — ese detalle solo lo evalua change_vehicle_state()). E2 (docs/flujos-por-origen.md §3.2, §3.4): blocked tambien cuenta una espera bloqueante a repuestos sin cumplir (un repuesto en curso del proyecto del vehiculo, pendiente de llegar a la fase esperada), con la cuenta de _vehicle_parts_wait() — gate de quien mira, solo numeros —, ademas del documento y el dato de siempre. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito de dato del destino.';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_chain_summary(p_scoped boolean, p_q text, p_min_days integer, p_shipment_id text, p_declaration_id text, p_aforo text[], p_pending_docs_only boolean, p_state_ids uuid[]) FROM anon;

-- logistics_inbox_facts (la Bandeja): desde el cuerpo vigente (el aplastado), una línea.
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

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status(). E2 (docs/flujos-por-origen.md §3.2, §3.4): is_blocked y missing_blocking_docs cuentan tambien una espera bloqueante a repuestos sin cumplir, con la etiqueta de _parts_wait_label() («Repuestos en «Instalado» (llegaron 2 de 3)»), despues de los documentos y los datos; la cuenta es la de _vehicle_parts_wait() (gate de quien mira, solo numeros). 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): el evaluador recibe el threshold_pct de cada requisito de dato del destino.';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_facts(p_scoped boolean, p_today date, p_eta_warn_days integer) FROM anon;

-- _vehicle_requirement_unmet (H3, un requisito existente o candidato): gana p_threshold_pct.
DROP FUNCTION public._vehicle_requirement_unmet(uuid, text, text, uuid, integer, integer, text[]);

CREATE FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric DEFAULT NULL::numeric) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select case p_kind
    when 'field' then (
      select cat.label
        from public._vehicle_state_requirement_fields() cat
       where cat.field_key = p_field_key
         and not public._vehicle_field_is_set(p_vehicle_id, p_field_key, p_threshold_pct)
    )
    when 'document' then (
      select public._doc_requirement_shortfall(
               dt.name,
               public._vehicle_doc_matching_count(p_vehicle_id, dt.id, p_allowed_mime_types),
               p_min_files, p_max_files, p_allowed_mime_types)
        from public.document_types dt
       where dt.id = p_document_type_id
    )
  end
$$;

COMMENT ON FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) IS 'H3: ¿el vehículo NO cumpliría este requisito (existente o candidato)? NULL = lo cumple o no se evalúa; si no, su etiqueta como la redacta la RPC. Interna. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold_pct (DEFAULT NULL), el umbral del candidato, y se lo pasa al evaluador.';

REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM anon;
REVOKE ALL ON FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM authenticated;
GRANT ALL ON FUNCTION public._vehicle_requirement_unmet(p_vehicle_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO service_role;

-- vehicle_requirement_impact (H3, «cuántos quedarían»): gana p_threshold_pct.
DROP FUNCTION public.vehicle_requirement_impact(uuid, text, text, uuid, integer, integer, text[]);

CREATE FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text DEFAULT NULL::text, p_document_type_id uuid DEFAULT NULL::uuid, p_min_files integer DEFAULT 1, p_max_files integer DEFAULT NULL::integer, p_allowed_mime_types text[] DEFAULT NULL::text[], p_threshold_pct numeric DEFAULT NULL::numeric) RETURNS TABLE(checked bigint, unmet bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  if p_kind is distinct from 'field' and p_kind is distinct from 'document' then
    raise exception 'El requisito tiene que ser de dato o de documento.'
      using errcode = '22023';
  end if;

  return query
  select count(*)::bigint,
         (count(*) filter (
            where public._vehicle_requirement_unmet(
                    v.id, p_kind, p_field_key, p_document_type_id,
                    p_min_files, p_max_files, p_allowed_mime_types, p_threshold_pct) is not null))::bigint
    from public.vehicles v
   where v.current_state_id = p_state_id
     and v.deleted_at is null
     and public.can_access_vehicle_logistics(v.id);
end;
$$;

COMMENT ON FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) IS 'H3: de los vehículos que quien mira puede ver en la fase p_state_id (checked), cuántos NO cumplirían este requisito si la fase lo pidiera de forma bloqueante (unmet). Para un requisito existente que se vuelve bloqueante o cambia de forma, o uno que se va a agregar. Siempre una fila. SECURITY DEFINER; mismo gate que vehicle_out_of_rule. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold_pct (DEFAULT NULL), el umbral del candidato, y se lo pasa a _vehicle_requirement_unmet.';

REVOKE ALL ON FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM anon;
GRANT ALL ON FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.vehicle_requirement_impact(p_state_id uuid, p_kind text, p_field_key text, p_document_type_id uuid, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO service_role;

-- ── 6. El alta y sus dos gemelas ───────────────────────────────────────────────────────────
-- add_state_requirement: desde el cuerpo vigente (el aplastado). Un documento rechaza un umbral; un
-- dato lo exige o lo rechaza según su clave, con mensajes legibles antes del CHECK crudo; la fila lo
-- guarda y la auditoría lo suma sólo si lo hay.
DROP FUNCTION public.add_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);

CREATE FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text DEFAULT 'document'::text, p_document_type_id uuid DEFAULT NULL::uuid, p_field_key text DEFAULT NULL::text, p_is_blocking boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_min_files integer DEFAULT 1, p_max_files integer DEFAULT NULL::integer, p_allowed_mime_types text[] DEFAULT NULL::text[], p_threshold_pct numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;  -- nombre de documento O etiqueta de dato, según kind
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_doc_id     uuid;
  v_field_key  text;
  v_min_files  integer := coalesce(p_min_files, 1);
  v_max_files  integer := p_max_files;
  v_mimes      text[]  := p_allowed_mime_types;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.state_config.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  select name into v_state_name from public.vehicle_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    -- 20261008130000: un documento no lleva umbral (también lo dice el CHECK de la tabla).
    if p_threshold_pct is not null then
      raise exception 'Un requisito de documento no lleva umbral.' using errcode = '22023';
    end if;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.document_types where id = v_doc_id;
    if not found then
      raise exception 'El tipo de documento % no existe.', v_doc_id
        using errcode = '23503';
    end if;

    if v_min_files < 1 then
      raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
    end if;
    if v_max_files is not null and v_max_files < v_min_files then
      raise exception 'El máximo no puede ser menor que el mínimo.'
        using errcode = '23514';
    end if;
    if v_mimes is not null and cardinality(v_mimes) = 0 then
      raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
        using errcode = '23514';
    end if;

    -- Un mismo tipo dos veces en la misma fase rompe el medidor
    -- aprobados/esperados (§C.3 regla 2, comentario original de esta RPC).
    if exists (select 1 from public.vehicle_state_requirements
                where state_id = p_state_id and document_type_id = v_doc_id) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;
  else
    v_doc_id    := null;
    v_field_key := p_field_key;

    if v_field_key is null then
      raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
    end if;

    select label into v_doc_name from public._vehicle_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo de vehículos.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.vehicle_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- 20261008130000: el umbral, sólo en un dato cuya clave lo toma, y mayor que 0 y hasta 100.
    if exists (select 1 from public._vehicle_state_requirement_threshold_fields() t
                where t.field_key = v_field_key) then
      if p_threshold_pct is null then
        raise exception '«%» pide un umbral: un porcentaje mayor que 0 y hasta 100.', v_doc_name
          using errcode = '23502';
      end if;
      if round(p_threshold_pct, 2) <= 0 or round(p_threshold_pct, 2) > 100 then
        raise exception 'El umbral tiene que ser mayor que 0 y como mucho 100.' using errcode = '23514';
      end if;
    elsif p_threshold_pct is not null then
      raise exception '«%» no lleva umbral.', v_doc_name using errcode = '22023';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.vehicle_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, threshold_pct, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, round(p_threshold_pct, 2), auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'vehicle_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'document_type_id', v_doc_id,
       'document_type_name', case when p_kind = 'document' then v_doc_name end,
       'field_key', v_field_key,
       'field_label', case when p_kind = 'field' then v_doc_name end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes,
       'min_files', v_min_files, 'max_files', v_max_files,
       'allowed_mime_types', v_mimes)
     -- 20261008130000: el umbral, sólo si lo hay (sin umbral, las claves de siempre).
     || case when p_threshold_pct is not null
             then jsonb_build_object('threshold_pct', round(p_threshold_pct, 2))
             else '{}'::jsonb end);

  return v_id;
end;
$$;

COMMENT ON FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) IS 'Agrega un vehicle_state_requirements de documento o de dato y audita state_requirement_created con nombre legible (nunca NULL). Valida kind, el identificador exigido por kind, min_files <= max_files, allowed_mime_types no vacío y duplicado (por document_type_id o por field_key según kind) con mensajes legibles antes de depender del CHECK/UNIQUE crudo. El trigger enforce_vehicle_state_requirement_shape() revalida field_key y el subconjunto del bucket igual. Gate: has_permission(logistics.state_config.write). A6, docs/repuestos-y-flujos.md §2.1, §2.4. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold_pct (DEFAULT NULL): un documento lo rechaza (22023); un dato lo exige si su clave lo toma (23502, y 23514 fuera de 0 < x <= 100) y lo rechaza si no (22023). La fila lo guarda redondeado a dos decimales y la auditoría lo suma sólo si lo hay. Misma firma que sus gemelas de repuestos y China.';

REVOKE ALL ON FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM anon;
GRANT ALL ON FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.add_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO service_role;

-- add_part_state_requirement: la misma firma que su gemela de USA; rechaza un umbral (22023).
DROP FUNCTION public.add_part_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);

CREATE FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text DEFAULT 'document'::text, p_document_type_id uuid DEFAULT NULL::uuid, p_field_key text DEFAULT NULL::text, p_is_blocking boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_min_files integer DEFAULT 1, p_max_files integer DEFAULT NULL::integer, p_allowed_mime_types text[] DEFAULT NULL::text[], p_threshold_pct numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;  -- nombre de documento O etiqueta de dato, según kind
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_doc_id     uuid;
  v_field_key  text;
  v_min_files  integer := coalesce(p_min_files, 1);
  v_max_files  integer := p_max_files;
  v_mimes      text[]  := p_allowed_mime_types;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de repuestos.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  -- 20261008130000: la firma es la de su gemela de USA (add_state_requirement), que ganó el umbral de
  -- un requisito de dato; en este flujo ninguna clave lo toma.
  if p_threshold_pct is not null then
    raise exception 'Un requisito de este flujo no lleva umbral.' using errcode = '22023';
  end if;

  select name into v_state_name from public.part_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.part_document_types where id = v_doc_id;
    if not found then
      raise exception 'El tipo de documento % no existe.', v_doc_id
        using errcode = '23503';
    end if;

    if v_min_files < 1 then
      raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
    end if;
    if v_max_files is not null and v_max_files < v_min_files then
      raise exception 'El máximo no puede ser menor que el mínimo.'
        using errcode = '23514';
    end if;
    if v_mimes is not null and cardinality(v_mimes) = 0 then
      raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
        using errcode = '23514';
    end if;

    -- Un mismo tipo dos veces en la misma fase rompería el medidor
    -- aprobados/esperados.
    if exists (select 1 from public.part_state_requirements
                where state_id = p_state_id and document_type_id = v_doc_id) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;
  else
    v_doc_id    := null;
    v_field_key := p_field_key;

    if v_field_key is null then
      raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
    end if;

    select label into v_doc_name from public._part_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo de repuestos.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.part_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.part_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'part_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'document_type_id', v_doc_id,
       'document_type_name', case when p_kind = 'document' then v_doc_name end,
       'field_key', v_field_key,
       'field_label', case when p_kind = 'field' then v_doc_name end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes,
       'min_files', v_min_files, 'max_files', v_max_files,
       'allowed_mime_types', v_mimes));

  return v_id;
end;
$$;

COMMENT ON FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) IS 'Agrega un part_state_requirements de documento (contra part_document_types) o de dato (contra _part_state_requirement_fields(): las claves item.* desde B3b y project.vehicle_arrived desde B5; una clave fuera del catálogo da 23514) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. Gemela de add_state_requirement. Gate: flows.parts.write. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold_pct para tener la firma de su gemela de USA, y rechaza uno no nulo (22023): ninguna clave de este flujo toma umbral.';

REVOKE ALL ON FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM anon;
GRANT ALL ON FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.add_part_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO service_role;

-- add_china_unit_state_requirement: ídem. Cabecera entre comillas y OR REPLACE, como la escribió C5.
DROP FUNCTION public.add_china_unit_state_requirement(uuid, text, uuid, text, boolean, text, integer, integer, text[]);

CREATE OR REPLACE FUNCTION "public"."add_china_unit_state_requirement"(p_state_id uuid, p_kind text DEFAULT 'document'::text, p_document_type_id uuid DEFAULT NULL::uuid, p_field_key text DEFAULT NULL::text, p_is_blocking boolean DEFAULT false, p_notes text DEFAULT NULL::text, p_min_files integer DEFAULT 1, p_max_files integer DEFAULT NULL::integer, p_allowed_mime_types text[] DEFAULT NULL::text[], p_threshold_pct numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_state_name text;
  v_doc_name   text;  -- nombre de documento O etiqueta de dato, según kind
  v_notes      text := nullif(btrim(coalesce(p_notes, '')), '');
  v_doc_id     uuid;
  v_field_key  text;
  v_min_files  integer := coalesce(p_min_files, 1);
  v_max_files  integer := p_max_files;
  v_mimes      text[]  := p_allowed_mime_types;
  v_id         uuid;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.china.write') then
    raise exception 'No tenés permiso para configurar los requisitos de una fase de China.'
      using errcode = '42501';
  end if;

  if p_kind not in ('document', 'field') then
    raise exception 'El tipo de requisito tiene que ser "document" o "field".'
      using errcode = '22023';
  end if;

  -- 20261008130000: la firma es la de su gemela de USA (add_state_requirement), que ganó el umbral de
  -- un requisito de dato; en este flujo ninguna clave lo toma.
  if p_threshold_pct is not null then
    raise exception 'Un requisito de este flujo no lleva umbral.' using errcode = '22023';
  end if;

  select name into v_state_name from public.china_unit_states where id = p_state_id;
  if not found then
    raise exception 'La fase % no existe.', p_state_id using errcode = '23503';
  end if;

  if p_kind = 'document' then
    v_doc_id    := p_document_type_id;
    v_field_key := null;

    if v_doc_id is null then
      raise exception 'Elegí qué documento pide este requisito.'
        using errcode = '23502';
    end if;

    select name into v_doc_name from public.china_document_types where id = v_doc_id;
    if not found then
      raise exception 'El tipo de documento % no existe.', v_doc_id
        using errcode = '23503';
    end if;

    if v_min_files < 1 then
      raise exception 'El mínimo tiene que ser 1 o más.' using errcode = '23514';
    end if;
    if v_max_files is not null and v_max_files < v_min_files then
      raise exception 'El máximo no puede ser menor que el mínimo.'
        using errcode = '23514';
    end if;
    if v_mimes is not null and cardinality(v_mimes) = 0 then
      raise exception 'Elegí al menos un formato, o ninguno para aceptar los que admite el sistema.'
        using errcode = '23514';
    end if;

    -- Un mismo tipo dos veces en la misma fase rompería el medidor aprobados/esperados.
    if exists (select 1 from public.china_unit_state_requirements
                where state_id = p_state_id and document_type_id = v_doc_id) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;
  else
    v_doc_id    := null;
    v_field_key := p_field_key;

    if v_field_key is null then
      raise exception 'Elegí qué dato pide este requisito.' using errcode = '23502';
    end if;

    select label into v_doc_name from public._china_unit_state_requirement_fields()
     where field_key = v_field_key;
    if not found then
      raise exception 'El campo "%" no existe en el catálogo de requisitos del flujo China.', v_field_key
        using errcode = '23514';
    end if;

    if exists (select 1 from public.china_unit_state_requirements
                where state_id = p_state_id and field_key = v_field_key) then
      raise exception '«%» ya es requisito de «%».', v_doc_name, v_state_name
        using errcode = '23505';
    end if;

    -- Un dato no tiene cantidad ni formato: siempre la forma de siempre.
    v_min_files := 1;
    v_max_files := null;
    v_mimes     := null;
  end if;

  insert into public.china_unit_state_requirements
    (state_id, kind, document_type_id, field_key, is_blocking, notes,
     min_files, max_files, allowed_mime_types, created_by)
  values
    (p_state_id, p_kind, v_doc_id, v_field_key, coalesce(p_is_blocking, false), v_notes,
     v_min_files, v_max_files, v_mimes, auth.uid())
  returning id into v_id;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, new_data)
  values
    ('state_requirement_created', auth.uid(), 'china_unit_state_requirements', v_id,
     jsonb_build_object(
       'name', v_doc_name || ' → ' || v_state_name,
       'state_id', p_state_id, 'state_name', v_state_name,
       'kind', p_kind,
       'document_type_id', v_doc_id,
       'document_type_name', case when p_kind = 'document' then v_doc_name end,
       'field_key', v_field_key,
       'field_label', case when p_kind = 'field' then v_doc_name end,
       'is_blocking', coalesce(p_is_blocking, false),
       'notes', v_notes,
       'min_files', v_min_files, 'max_files', v_max_files,
       'allowed_mime_types', v_mimes));

  return v_id;
end;
$$;

COMMENT ON FUNCTION public.add_china_unit_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) IS 'Agrega un china_unit_state_requirements de documento (contra china_document_types) o de dato (contra _china_unit_state_requirement_fields()) y audita state_requirement_created con nombre legible. Valida kind 22023, identificador exigido por kind 23502, existencia 23503, min <= max y formatos no vacíos 23514, duplicado 23505. El trigger de forma revalida field_key y el subconjunto del bucket. La espera tiene su RPC (add_china_unit_state_wait). Gemela de add_part_state_requirement. Gate: flows.china.write. 20261008130000 (umbral por requisito, docs/diseno-chaperia-llegadas-vencimientos.md §12): gana p_threshold_pct para tener la firma de su gemela de USA, y rechaza uno no nulo (22023): ninguna clave de este flujo toma umbral.';

REVOKE ALL ON FUNCTION public.add_china_unit_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_china_unit_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) FROM anon;
GRANT ALL ON FUNCTION public.add_china_unit_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO authenticated;
GRANT ALL ON FUNCTION public.add_china_unit_state_requirement(p_state_id uuid, p_kind text, p_document_type_id uuid, p_field_key text, p_is_blocking boolean, p_notes text, p_min_files integer, p_max_files integer, p_allowed_mime_types text[], p_threshold_pct numeric) TO service_role;

COMMIT;
