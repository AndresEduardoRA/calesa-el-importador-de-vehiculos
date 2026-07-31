-- =============================================================================
-- 20260731090005 — Requisitos documentales por estado + jubilación de estados
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · public.vehicle_state_requirements — qué documentos exige un estado para
--     poder entrar en él (is_blocking = true bloquea la transición).
--   · Agrega public.vehicle_states.is_active (único catálogo del proyecto que
--     no la tenía). Sin ella no hay forma de jubilar un estado sin borrarlo, y
--     borrarlo es imposible: vehicle_state_history lo referencia sin ON DELETE
--     y vehicles.auction_auto_state_id es ON DELETE RESTRICT.
--   · Reescribe public.change_vehicle_state() agregando DOS validaciones:
--       a) el estado destino debe estar activo;
--       b) los requisitos documentales bloqueantes del destino deben estar
--          cubiertos por un vehicle_documents con status = 'approved'.
--
-- Qué asume:
--   · 20260731090002 (document_types) y 20260731090003 (vehicle_documents)
--     aplicadas.
--   · change_vehicle_state() tiene la forma del dump remote_schema.sql. Esta
--     migración la reemplaza completa (CREATE OR REPLACE) conservando el resto
--     del cuerpo intacto: historial, audit_logs y notificación no cambian.
--
-- is_active NO restringe la lectura de vehicle_states: un estado inactivo que
-- todavía es el estado actual de algún vehículo debe seguir mostrándose para no
-- romper fichas ni timelines históricos. El filtro es solo como DESTINO.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. vehicle_states.is_active
-- -----------------------------------------------------------------------------
ALTER TABLE "public"."vehicle_states"
  ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;


COMMENT ON COLUMN "public"."vehicle_states"."is_active" IS 'false = estado jubilado: no puede elegirse como destino de una transición (ni en change_vehicle_state() ni en la UI), pero sigue siendo legible y sigue siendo válido como estado actual de vehículos históricos.';


-- -----------------------------------------------------------------------------
-- 2. vehicle_state_requirements
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "public"."vehicle_state_requirements" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "state_id" "uuid" NOT NULL REFERENCES "public"."vehicle_states"("id") ON DELETE CASCADE,
    "document_type_id" "uuid" NOT NULL REFERENCES "public"."document_types"("id") ON DELETE CASCADE,
    "is_blocking" boolean DEFAULT true NOT NULL,
    "notes" "text",
    "created_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "vehicle_state_requirements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "vehicle_state_requirements_state_doc_key" UNIQUE ("state_id", "document_type_id")
);


ALTER TABLE "public"."vehicle_state_requirements" OWNER TO "postgres";


COMMENT ON TABLE "public"."vehicle_state_requirements" IS 'Documentos que exige un estado para poder entrar en él. is_blocking = true: change_vehicle_state() rechaza la transición si falta el documento approved. is_blocking = false: informativo, solo alimenta el checklist de la UI, nunca bloquea.';


CREATE INDEX IF NOT EXISTS "idx_vehicle_state_requirements_state" ON "public"."vehicle_state_requirements" USING "btree" ("state_id");


ALTER TABLE "public"."vehicle_state_requirements" ENABLE ROW LEVEL SECURITY;


-- Lectura abierta: forma parte de la configuración visible, igual que
-- vehicle_states / vehicle_state_transitions.
DROP POLICY IF EXISTS "vehicle_state_requirements: leer" ON "public"."vehicle_state_requirements";
CREATE POLICY "vehicle_state_requirements: leer" ON "public"."vehicle_state_requirements" FOR SELECT TO "authenticated" USING (true);


-- Escritura solo owner, misma restricción que la máquina de estados que extiende.
DROP POLICY IF EXISTS "vehicle_state_requirements: gestionar" ON "public"."vehicle_state_requirements";
CREATE POLICY "vehicle_state_requirements: gestionar" ON "public"."vehicle_state_requirements" TO "authenticated"
  USING ((SELECT "public"."has_permission"('logistics.state_config.write')))
  WITH CHECK ((SELECT "public"."has_permission"('logistics.state_config.write')));


GRANT ALL ON TABLE "public"."vehicle_state_requirements" TO "anon";
GRANT ALL ON TABLE "public"."vehicle_state_requirements" TO "authenticated";
GRANT ALL ON TABLE "public"."vehicle_state_requirements" TO "service_role";


-- -----------------------------------------------------------------------------
-- 3. change_vehicle_state(): estado destino activo + requisitos documentales
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
declare
  v_vehicle       public.vehicles;
  v_dest          public.vehicle_states;
  v_transition    public.vehicle_state_transitions;
  v_allowed_roles user_role[];
  v_caller_role   user_role := public.get_my_role();
  v_missing       text;
begin
  select * into v_vehicle
    from public.vehicles where id = p_vehicle_id and deleted_at is null;
  if not found then raise exception 'Vehículo no encontrado'; end if;

  select * into v_dest from public.vehicle_states where id = p_to_state_id;
  if not found then raise exception 'Estado destino no encontrado'; end if;

  -- NUEVO: un estado jubilado no puede volver a usarse como destino.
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
  else
    if not v_dest.is_initial then
      raise exception 'Este estado no puede ser el estado inicial del vehículo';
    end if;
    v_allowed_roles := v_dest.allowed_roles;
  end if;

  -- Owner y admin siempre pueden; advisor debe estar en allowed_roles
  if v_caller_role not in ('owner', 'admin') then
    if not (v_caller_role = any(v_allowed_roles)) then
      raise exception 'Tu rol no tiene permiso para esta transición';
    end if;
  end if;

  -- NUEVO: requisitos documentales bloqueantes del estado destino.
  -- Va después de validar transición y rol a propósito: no se malgasta el
  -- chequeo en una transición que de todos modos iba a fallar. Si el estado no
  -- tiene requisitos, el agregado sobre cero filas da NULL y no dispara nada
  -- (por eso los 15 estados sembrados hoy siguen funcionando igual).
  select string_agg(dt.name, ', ' order by dt.name)
    into v_missing
    from public.vehicle_state_requirements req
    join public.document_types dt on dt.id = req.document_type_id
   where req.state_id = p_to_state_id
     and req.is_blocking
     and not exists (
       select 1 from public.vehicle_documents vd
        where vd.vehicle_id = p_vehicle_id
          and vd.document_type_id = req.document_type_id
          and vd.status = 'approved'
     );
  if v_missing is not null then
    raise exception 'Faltan documentos obligatorios para "%": %', v_dest.name, v_missing;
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
'Cambia el estado de un vehículo validando, en orden: vehículo vivo, estado destino existente, estado destino activo (is_active), transición permitida, rol del caller (vehicle_state_transitions.allowed_roles con fallback a vehicle_states.allowed_roles; owner y admin siempre pueden) y requisitos documentales bloqueantes de vehicle_state_requirements. Escribe vehicle_state_history + audit_logs y notifica.';
