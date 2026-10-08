-- S1 — Bloc de notas por vehículo USA: la BASE (tabla, políticas, vínculo con documentos y
-- la nota de cambio de fase). La pantalla de /logistica/vehiculo/[id] viene aparte.
-- docs/DECISIONES.md, 2026-10-08.
--
-- Qué deja esta migración:
--   1. vehicle_notes: notas de texto de un vehículo, con autor y fecha. Sólo su autor las edita
--      o las borra (borrado SUAVE) y lo exige la base (trigger, 42501), no sólo la action.
--   2. vehicle_note_documents: el vínculo nota ↔ documento del vehículo. Los documentos son
--      vehicle_documents normales (mismo bucket, mismo prefijo, nacen «por revisar»); borrar la
--      nota no borra el documento. Tabla aparte y no una columna en vehicle_documents: esa tabla
--      tiene el evaluador de fases, los triggers de permanencia y el refcount de Storage encima,
--      y esto no cambia nada de eso.
--   3. change_vehicle_state guarda la nota del cambio de fase también en vehicle_notes,
--      vinculada a su fila de vehicle_state_history (history_id). Sólo agrega: el resto del
--      cuerpo, vehicle_state_history.note y el audit_logs quedan como estaban.
--
-- Permisos: leer como «vehicle_documents: leer» (logistics.read.all o can_access_vehicle_logistics);
-- escribir, quien ve la logística del vehículo; adjuntar exige además logistics.document.write.
-- No hay clave nueva. La nota automática de process_ended_auctions NO se toca: no es editable.

BEGIN;

-- ── vehicle_notes ───────────────────────────────────────────────────────────────────────────
CREATE TABLE public.vehicle_notes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vehicle_id uuid NOT NULL,
    history_id uuid,
    body text NOT NULL,
    created_by uuid,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    CONSTRAINT vehicle_notes_pkey PRIMARY KEY (id),
    CONSTRAINT vehicle_notes_body_chk CHECK (((body ~ '\S'::text) AND (char_length(body) <= 2000))),
    CONSTRAINT vehicle_notes_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE,
    CONSTRAINT vehicle_notes_history_id_fkey FOREIGN KEY (history_id) REFERENCES public.vehicle_state_history(id) ON DELETE CASCADE,
    CONSTRAINT vehicle_notes_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT vehicle_notes_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT vehicle_notes_deleted_by_fkey FOREIGN KEY (deleted_by) REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.vehicle_notes OWNER TO postgres;

COMMENT ON TABLE public.vehicle_notes IS 'Bloc de notas de un vehículo USA (docs/DECISIONES.md, 2026-10-08). Dos orígenes: la nota suelta (history_id NULL) y la que se escribió al cambiar de fase (history_id = su fila de vehicle_state_history, puesta sólo por change_vehicle_state: el cliente no tiene GRANT de esa columna). Sólo su autor edita (body) o borra (deleted_at) una nota: trg_vehicle_notes_author, 42501, aunque se llame a la API directo. Borrado SUAVE: la política de lectura NO filtra deleted_at (un UPDATE de deleted_at con RETURNING fallaría contra una SELECT que lo esconde, igual que part_item_notes); los lectores filtran deleted_at IS NULL, y una nota de fase borrada NO vuelve a mostrarse con el texto de vehicle_state_history.note. Una nota borrada no se modifica más. created_by/updated_by/deleted_by los pone el trigger con auth.uid(): el cliente no los escribe. vehicle_state_history.note y audit_logs son la evidencia de lo escrito y esta tabla no los toca; la nota automática de process_ended_auctions no tiene fila acá (no es editable). Lectura: como vehicle_documents (logistics.read.all o can_access_vehicle_logistics); escritura: can_access_vehicle_logistics. Hija de vehicles: la esconde la RESTRICTIVE «vehicle_notes: vehículo fuera de la papelera» y viaja con el padre.';
COMMENT ON COLUMN public.vehicle_notes.history_id IS 'La fila de vehicle_state_history cuya nota es ésta (a lo sumo una nota por fila, índice único parcial). NULL = nota suelta. Sólo la escribe change_vehicle_state.';
COMMENT ON COLUMN public.vehicle_notes.body IS 'El texto: de 1 a 2000 caracteres y con algo que no sea espacio en blanco (espacios, tabs y saltos de línea). OJO: btrim(body) <> '''' NO alcanza, sólo recorta espacios y deja pasar una nota hecha de saltos de línea.';

CREATE UNIQUE INDEX vehicle_notes_history_id_key ON public.vehicle_notes USING btree (history_id) WHERE (history_id IS NOT NULL);
CREATE INDEX vehicle_notes_vehicle_id_idx ON public.vehicle_notes USING btree (vehicle_id, created_at);

-- El autor y el sello: se pone en la base, no en el cliente, para que nadie escriba una nota a nombre
-- de otro llamando a la API directo. Sin sesión (service_role) no se pisa nada.
CREATE FUNCTION public.stamp_vehicle_note() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
  end if;
  new.deleted_at := null;
  new.deleted_by := null;
  return new;
end;
$$;

ALTER FUNCTION public.stamp_vehicle_note() OWNER TO postgres;

COMMENT ON FUNCTION public.stamp_vehicle_note() IS 'BEFORE INSERT de vehicle_notes: created_by y updated_by salen de auth.uid() (el cliente no elige autor) y una nota nace sin borrar. SECURITY INVOKER; sin sesión (service_role) no pisa el autor. Dentro de change_vehicle_state (DEFINER) auth.uid() sigue siendo quien movió el vehículo.';

REVOKE ALL ON FUNCTION public.stamp_vehicle_note() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stamp_vehicle_note() FROM anon;
GRANT ALL ON FUNCTION public.stamp_vehicle_note() TO service_role;

CREATE FUNCTION public.enforce_vehicle_note_author() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if auth.uid() is not null
     and (new.body is distinct from old.body
          or new.deleted_at is distinct from old.deleted_at
          or new.vehicle_id is distinct from old.vehicle_id
          or new.history_id is distinct from old.history_id) then
    if old.created_by is distinct from auth.uid() then
      raise exception 'Una nota sólo la modifica o la borra quien la escribió.'
        using errcode = '42501';
    end if;
    if old.deleted_at is not null then
      raise exception 'La nota ya está borrada y no se modifica.'
        using errcode = '23514';
    end if;
    if new.vehicle_id is distinct from old.vehicle_id
       or new.history_id is distinct from old.history_id then
      raise exception 'Una nota no cambia de vehículo ni de cambio de fase.'
        using errcode = '42501';
    end if;
    if new.body is distinct from old.body then
      new.updated_by := auth.uid();
    end if;
    if old.deleted_at is null and new.deleted_at is not null then
      new.deleted_at := now();
      new.deleted_by := auth.uid();
      new.updated_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION public.enforce_vehicle_note_author() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_note_author() IS 'BEFORE UPDATE de vehicle_notes: el cuerpo, el borrado, el vehículo y el cambio de fase de una nota sólo los toca quien la escribió (42501 si no), una nota ya borrada no se modifica (23514) y el sello de quién editó o borró sale de auth.uid(). SECURITY INVOKER: usa la identidad de quien llama. No mira created_by, para no frenar el ON DELETE SET NULL de un perfil borrado. Sin sesión (service_role) no se aplica. Mismo molde que enforce_part_item_note_author.';

REVOKE ALL ON FUNCTION public.enforce_vehicle_note_author() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_vehicle_note_author() FROM anon;
GRANT ALL ON FUNCTION public.enforce_vehicle_note_author() TO service_role;

CREATE TRIGGER trg_vehicle_notes_stamp BEFORE INSERT ON public.vehicle_notes FOR EACH ROW EXECUTE FUNCTION public.stamp_vehicle_note();
CREATE TRIGGER trg_vehicle_notes_author BEFORE UPDATE ON public.vehicle_notes FOR EACH ROW EXECUTE FUNCTION public.enforce_vehicle_note_author();
CREATE TRIGGER trg_vehicle_notes_upd BEFORE UPDATE ON public.vehicle_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.vehicle_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_notes: leer" ON public.vehicle_notes FOR SELECT TO authenticated
  USING ((( SELECT public.has_permission('logistics.read.all'::text) AS has_permission) OR public.can_access_vehicle_logistics(vehicle_id)));

-- Alta: quien ve la logística del vehículo, y el vehículo tiene que estar vivo (la RESTRICTIVE de abajo
-- sólo esconde lecturas: un INSERT sin RETURNING no la consulta).
CREATE POLICY "vehicle_notes: insertar" ON public.vehicle_notes FOR INSERT TO authenticated
  WITH CHECK ((public.can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM public.vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))));

CREATE POLICY "vehicle_notes: editar" ON public.vehicle_notes FOR UPDATE TO authenticated
  USING ((public.can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM public.vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))))
  WITH CHECK ((public.can_access_vehicle_logistics(vehicle_id) AND (EXISTS ( SELECT 1
   FROM public.vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL))))));

-- Papelera (docs/papelera-vehiculos.md §2.2): la RESTRICTIVE de padre, igual a la de vehicle_documents.
CREATE POLICY "vehicle_notes: vehículo fuera de la papelera" ON public.vehicle_notes AS RESTRICTIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM public.vehicles v
  WHERE ((v.id = vehicle_notes.vehicle_id) AND (v.deleted_at IS NULL)))));

REVOKE ALL ON TABLE public.vehicle_notes FROM PUBLIC;
REVOKE ALL ON TABLE public.vehicle_notes FROM anon;
REVOKE ALL ON TABLE public.vehicle_notes FROM authenticated;
GRANT ALL ON TABLE public.vehicle_notes TO service_role;
GRANT SELECT ON TABLE public.vehicle_notes TO authenticated;
-- Sin DELETE (borrar es suave) y sin GRANT de created_by/updated_by/deleted_*/history_id: los ponen
-- los triggers y change_vehicle_state, no el cliente.
GRANT INSERT(vehicle_id, body) ON TABLE public.vehicle_notes TO authenticated;
GRANT UPDATE(body, deleted_at) ON TABLE public.vehicle_notes TO authenticated;

-- ── vehicle_note_documents ──────────────────────────────────────────────────────────────────
CREATE TABLE public.vehicle_note_documents (
    note_id uuid NOT NULL,
    document_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicle_note_documents_pkey PRIMARY KEY (note_id, document_id),
    CONSTRAINT vehicle_note_documents_document_id_key UNIQUE (document_id),
    CONSTRAINT vehicle_note_documents_note_id_fkey FOREIGN KEY (note_id) REFERENCES public.vehicle_notes(id) ON DELETE CASCADE,
    CONSTRAINT vehicle_note_documents_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.vehicle_documents(id) ON DELETE CASCADE,
    CONSTRAINT vehicle_note_documents_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.vehicle_note_documents OWNER TO postgres;

COMMENT ON TABLE public.vehicle_note_documents IS 'Qué documentos del vehículo lleva una nota (docs/DECISIONES.md, 2026-10-08). El documento es un vehicle_documents normal —con su tipo, en el bucket vehicle-files bajo {vehículo}/, nacido «uploaded» (por revisar)— y este vínculo sólo dice a qué nota pertenece; un documento está en a lo sumo una nota. Borrar la nota (suave) NO borra el documento ni este vínculo: el documento sigue en la ficha. Un documento borrado (delete_vehicle_document) deja de verse por la RLS de vehicle_documents. Alta: sólo el autor de la nota, con logistics.document.write y viendo la logística del vehículo; el documento tiene que ser del MISMO vehículo (trg_vehicle_note_documents_same_vehicle). Sin UPDATE ni DELETE. Lectura: la de la nota (hereda su RLS, papelera incluida). Se borra solo con el vehículo (CASCADE).';

CREATE FUNCTION public.enforce_vehicle_note_document_same_vehicle() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
begin
  if not exists (
    select 1
      from public.vehicle_notes n
      join public.vehicle_documents d on d.vehicle_id = n.vehicle_id
     where n.id = new.note_id
       and n.deleted_at is null
       and d.id = new.document_id
       and d.deleted_at is null
  ) then
    raise exception 'El documento tiene que ser del mismo vehículo que la nota, y ninguno de los dos puede estar borrado.'
      using errcode = '23514';
  end if;
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

ALTER FUNCTION public.enforce_vehicle_note_document_same_vehicle() OWNER TO postgres;

COMMENT ON FUNCTION public.enforce_vehicle_note_document_same_vehicle() IS 'BEFORE INSERT de vehicle_note_documents: la nota y el documento son del mismo vehículo y ninguno está borrado (23514), y created_by sale de auth.uid(). SECURITY INVOKER: la comprobación corre con la RLS de quien llama, así que un documento que no puede ver tampoco lo puede adjuntar.';

REVOKE ALL ON FUNCTION public.enforce_vehicle_note_document_same_vehicle() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_vehicle_note_document_same_vehicle() FROM anon;
GRANT ALL ON FUNCTION public.enforce_vehicle_note_document_same_vehicle() TO service_role;

CREATE TRIGGER trg_vehicle_note_documents_same_vehicle BEFORE INSERT ON public.vehicle_note_documents FOR EACH ROW EXECUTE FUNCTION public.enforce_vehicle_note_document_same_vehicle();

ALTER TABLE public.vehicle_note_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_note_documents: leer" ON public.vehicle_note_documents FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM public.vehicle_notes n
  WHERE (n.id = vehicle_note_documents.note_id))));

CREATE POLICY "vehicle_note_documents: insertar" ON public.vehicle_note_documents FOR INSERT TO authenticated
  WITH CHECK ((( SELECT public.has_permission('logistics.document.write'::text) AS has_permission) AND (EXISTS ( SELECT 1
   FROM public.vehicle_notes n
  WHERE ((n.id = vehicle_note_documents.note_id) AND (n.created_by = ( SELECT auth.uid() AS uid)) AND (n.deleted_at IS NULL) AND public.can_access_vehicle_logistics(n.vehicle_id))))));

REVOKE ALL ON TABLE public.vehicle_note_documents FROM PUBLIC;
REVOKE ALL ON TABLE public.vehicle_note_documents FROM anon;
REVOKE ALL ON TABLE public.vehicle_note_documents FROM authenticated;
GRANT ALL ON TABLE public.vehicle_note_documents TO service_role;
GRANT SELECT ON TABLE public.vehicle_note_documents TO authenticated;
GRANT INSERT(note_id, document_id) ON TABLE public.vehicle_note_documents TO authenticated;

-- ── change_vehicle_state: la nota de la fase queda también en vehicle_notes ─────────────────
-- Se redefine desde su cuerpo vigente (E2, 20261003200000). Cambios, y sólo estos:
--   · v_history_id en el declare;
--   · el rechazo de una nota de más de 2000 caracteres, antes de escribir nada;
--   · el insert en vehicle_state_history gana `returning id into v_history_id`;
--   · el insert en vehicle_notes que sigue.
-- La firma, el gate de rol, los requisitos, el historial, la auditoría y la notificación no cambian.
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
     and not public._vehicle_field_is_set(p_vehicle_id, req.field_key);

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

COMMENT ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") IS 'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; desde R2, también quien tenga la clave logistics.state.transition.any (a quien la tiene no se le aplica la lista de la fase ni la de la transición; el grafo y los requisitos sí); si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. La clave y A7 miran los roles reales, no la perspectiva. Con las tablas puente vacías y la clave sólo en owner/admin la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7); docs/flujos-por-origen.md §6.2 (R2). E2 (docs/flujos-por-origen.md §3.2, §3.4): además evalúa las esperas bloqueantes del destino (kind = wait) a repuestos, con la cuenta SIN gate de _vehicle_parts_wait_facts(): un repuesto en curso del proyecto del vehículo que siga pendiente de llegar a la fase esperada frena con «Faltan esperas obligatorias…» (sólo números). Va antes de los tres mensajes de documentos y datos, que no cambian: sin esperas sin cumplir el mensaje es el de siempre, byte a byte. La clave logistics.state.transition.any no salta una espera. S1 (docs/DECISIONES.md, 2026-10-08): una nota con texto (hasta 2000 caracteres tras recortar; más rechaza con 23514 antes de escribir) también se guarda en vehicle_notes, vinculada a la fila nueva de vehicle_state_history (history_id), y desde ahí se edita; vehicle_state_history.note y el audit_logs no cambian. Sin nota, o en blanco, no hay fila en vehicle_notes.';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("uuid", "uuid", "text") TO "service_role";

COMMIT;
