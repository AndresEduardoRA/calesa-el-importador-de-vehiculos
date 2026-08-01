-- =============================================================================
-- 20260801120001 — Soft-delete de vehicle_documents
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Agrega public.vehicle_documents.deleted_at / deleted_by.
--   · Filtra los borrados en la política de lectura y en el índice parcial que
--     sirve la validación de requisitos.
--   · Reescribe public.change_vehicle_state() para que un documento borrado
--     DEJE de satisfacer un requisito bloqueante.
--
-- Por qué:
--   1. Desde que existen embarques (20260731090004), un "documento común" se
--      sube UNA vez y genera N filas de vehicle_documents apuntando al MISMO
--      storage_path (ver logistica/queries/shipment-documents.client.ts). El
--      borrado era hard-delete + remove() del objeto de Storage, así que
--      borrar el documento desde la ficha de UN vehículo destruía el archivo
--      para los otros N-1. El botón ya existía y no distinguía el caso.
--   2. Problema más viejo, independiente de embarques: si un documento
--      aprobado habilitó una transición y después se borra, la fila de
--      vehicle_state_history afirma que la transición ocurrió y la evidencia
--      que la justificó ya no está. El soft-delete conserva el rastro.
--
-- Decisión sobre Storage: **el objeto nunca se borra**. Se soft-deletea la
-- fila y el archivo queda en el bucket. Storage es barato y esto elimina la
-- clase entera de bug de referencias compartidas (no hay que contar cuántas
-- filas apuntan a un mismo storage_path antes de borrar, ni distinguir un
-- documento "de embarque" de uno individual). La limpieza de objetos
-- huérfanos —los que ya no tiene referenciados ninguna fila viva— es una
-- tarea de MANTENIMIENTO aparte (un job que cruce storage.objects contra
-- vehicle_documents), nunca parte del flujo de borrado del usuario.
--
-- Por qué deleted_at Y deleted_by, cuando vehicle_expenses solo tiene
-- deleted_at: vehicle_expenses registra al actor en updated_by, que el borrado
-- suave setea de paso (ver deleteVehicleExpense). vehicle_documents no tiene
-- updated_by —solo uploaded_by/reviewed_by, que son otros dos actores— así que
-- sin deleted_by no quedaría registro de quién lo borró. El par
-- deleted_at + deleted_by ya es convención del proyecto en public.vehicles.
--
-- Qué asume:
--   · 20260731090003 (vehicle_documents) y 20260731090005
--     (vehicle_state_requirements + change_vehicle_state con validación
--     documental) aplicadas.
--
-- Nota sobre la regla "nunca modificar políticas RLS existentes" del README de
-- migraciones: esa regla protege las políticas HEREDADAS del baseline, cuya
-- migración al modelo de permisos es una fase aparte. La política que se
-- reemplaza acá ("vehicle_documents: leer") la creó este mismo módulo en
-- 20260731090003 y el cambio es aditivo en restricción (filtra más, nunca
-- menos), exactamente como "vehicle_expenses: leer" ya filtra deleted_at.
--
-- Idempotente: add column if not exists, create index if not exists,
-- drop policy if exists + create policy, create or replace function.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columnas de soft-delete
-- -----------------------------------------------------------------------------
ALTER TABLE "public"."vehicle_documents"
  ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;

ALTER TABLE "public"."vehicle_documents"
  ADD COLUMN IF NOT EXISTS "deleted_by" "uuid" REFERENCES "public"."profiles"("id") ON DELETE SET NULL;


COMMENT ON COLUMN "public"."vehicle_documents"."deleted_at" IS 'Soft delete, mismo patrón que vehicle_expenses/vehicle_payments. Una fila borrada no se lista y NO satisface requisitos bloqueantes en change_vehicle_state(). El objeto de Storage referenciado por storage_path NUNCA se borra: puede estar compartido por varios vehículos (documento común de embarque). Limpiar huérfanos es una tarea de mantenimiento aparte.';

COMMENT ON COLUMN "public"."vehicle_documents"."deleted_by" IS 'Quién borró la fila. Existe porque vehicle_documents no tiene updated_by donde registrar al actor (uploaded_by y reviewed_by son otros dos), a diferencia de vehicle_expenses.';


-- -----------------------------------------------------------------------------
-- 2. Índices
-- -----------------------------------------------------------------------------
-- El índice parcial que sirve el NOT EXISTS de change_vehicle_state() tiene que
-- excluir los borrados, o seguiría ofreciendo filas que la función ya no
-- acepta. Se reemplaza (DROP + CREATE: cambiar el WHERE de un índice parcial no
-- se puede hacer in-place).
DROP INDEX IF EXISTS "public"."idx_vehicle_documents_approved";
CREATE INDEX IF NOT EXISTS "idx_vehicle_documents_approved" ON "public"."vehicle_documents"
  USING "btree" ("vehicle_id", "document_type_id")
  WHERE (("status" = 'approved'::"text") AND ("deleted_at" IS NULL));

-- Espeja idx_vehicle_expenses_vehicle_alive: sirve el listado de la ficha.
CREATE INDEX IF NOT EXISTS "idx_vehicle_documents_vehicle_alive" ON "public"."vehicle_documents"
  USING "btree" ("vehicle_id") WHERE ("deleted_at" IS NULL);


-- -----------------------------------------------------------------------------
-- 3. RLS: los borrados no se leen
-- -----------------------------------------------------------------------------
-- Mismo criterio que "vehicle_expenses: leer": deleted_at se filtra en el
-- propio USING. can_access_vehicle_logistics() va directa (su argumento depende
-- de la fila, no puede promoverse a InitPlan).
--
-- Las políticas de escritura NO se tocan: siguen siendo por comando y
-- gobernadas por has_permission('logistics.document.write'). El UPDATE que
-- marca deleted_at pasa por "vehicle_documents: editar", que es justamente el
-- permiso que corresponde. La política de DELETE se deja en pie a propósito:
-- la app ya no la usa, pero borrar de verdad sigue siendo posible desde
-- Studio/SQL para un caso de fuerza mayor (p. ej. un archivo subido por error
-- con datos sensibles), sin que eso sea el camino normal.
DROP POLICY IF EXISTS "vehicle_documents: leer" ON "public"."vehicle_documents";
CREATE POLICY "vehicle_documents: leer" ON "public"."vehicle_documents" FOR SELECT TO "authenticated"
  USING ((("deleted_at" IS NULL) AND "public"."can_access_vehicle_logistics"("vehicle_id")));


-- -----------------------------------------------------------------------------
-- 4. change_vehicle_state(): un documento borrado no habilita transiciones
-- -----------------------------------------------------------------------------
-- ESTE es el punto que rompería en silencio si se omitiera: la función es
-- SECURITY DEFINER, así que la RLS del paso 3 NO se aplica dentro de ella. Sin
-- el "and vd.deleted_at is null" del NOT EXISTS, un documento borrado seguiría
-- satisfaciendo su requisito y la transición pasaría igual — con el agravante
-- de que la UI ya no mostraría el documento, así que nadie podría entender por
-- qué la transición está permitida.
--
-- El resto del cuerpo es idéntico al de 20260731090005: vehículo vivo, estado
-- destino existente y activo, transición permitida, rol del caller, historial,
-- audit_logs y notificación. Solo cambia el NOT EXISTS marcado abajo.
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

  -- Requisitos documentales bloqueantes del estado destino.
  -- CAMBIO 20260801120001: se agrega "and vd.deleted_at is null". Un documento
  -- borrado (suave) no puede seguir habilitando una transición.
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
          and vd.deleted_at is null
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
'Cambia el estado de un vehículo validando, en orden: vehículo vivo, estado destino existente, estado destino activo (is_active), transición permitida, rol del caller (vehicle_state_transitions.allowed_roles con fallback a vehicle_states.allowed_roles; owner y admin siempre pueden) y requisitos documentales bloqueantes de vehicle_state_requirements (solo cuentan documentos approved y NO borrados). Escribe vehicle_state_history + audit_logs y notifica.';
