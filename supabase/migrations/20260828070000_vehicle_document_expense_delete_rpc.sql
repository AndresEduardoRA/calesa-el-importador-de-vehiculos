-- ═══════════════════════════════════════════════════════════════════════════
-- Borrado suave de vehicle_documents/vehicle_expenses roto para authenticated:
-- ninguna policy de UPDATE lo salva.
--
-- deleteVehicleDocument() y deleteVehicleExpense() hacen hoy un
-- `.update({ deleted_at: now() })` directo. Falla siempre con
-- "new row violates row-level security policy" (42501) — verificado contra
-- la base local, no solo inferido: para un UPDATE, Postgres combina con AND
-- la policy de SELECT de la tabla con la de UPDATE (doc oficial de
-- CREATE POLICY, sección de combinación de policies), y la de SELECT de
-- ambas tablas exige `deleted_at IS NULL`. Eso se sigue aplicando a la fila
-- NUEVA aunque la policy de UPDATE ya traiga su propio WITH CHECK sin
-- `deleted_at` (que "vehicle_documents: editar" / "vehicle_expenses: editar"
-- ya tienen, y por eso agregarles un WITH CHECK no arregla nada: no es ahi
-- donde esta el bloqueo).
--
-- La unica forma real de escribir deleted_at como authenticated sobre una
-- tabla cuyo SELECT lo exige es no pasar por RLS: mismo patron que
-- delete_vehicle()/delete_quote_comment(), una funcion SECURITY DEFINER por
-- tabla que repite el chequeo de permiso que hoy vive en la policy de
-- UPDATE. No se toca ninguna policy de SELECT: lo borrado sigue invisible en
-- toda lectura normal.
--
-- Alcance deliberadamente chico: solo estas dos tablas, porque son las unicas
-- con una funcionalidad de borrado alcanzable hoy desde la UI. Otras siete
-- tablas con deleted_at (leads, follow_ups, opportunities, vehicle_follow_ups,
-- vehicle_payments, events, sales) tienen la misma trampa en su policy de
-- SELECT pero ninguna funcionalidad de borrado que la ejerza — se documentan
-- en docs/PLAN.md para cuando alguien construya un "eliminar" sobre ellas.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'Sin permiso para eliminar este documento';
  end if;

  update public.vehicle_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'Documento no encontrado';
  end if;
end;
$$;

ALTER FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") IS
'Borrado suave de un documento de vehiculo. DEFINER porque la policy de SELECT de vehicle_documents exige deleted_at IS NULL y Postgres la aplica tambien a la fila nueva de un UPDATE (se combina con AND contra la policy de UPDATE, incluso si esta ya trae su propio WITH CHECK): un UPDATE authenticated que setee deleted_at siempre viola RLS. Repite el mismo chequeo que "vehicle_documents: editar" (has_permission(logistics.document.write)); no se afloja nada. El objeto de Storage no se toca (ver 20260801120001): puede estar compartido por otras filas.';

GRANT ALL ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_document"("p_document_id" "uuid") TO "service_role";


CREATE OR REPLACE FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.expense.write') then
    raise exception 'Sin permiso para eliminar este gasto';
  end if;

  update public.vehicle_expenses
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_expense_id and vehicle_id = p_vehicle_id and deleted_at is null;

  if not found then
    raise exception 'Gasto no encontrado';
  end if;
end;
$$;

ALTER FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") IS
'Borrado suave de un gasto de vehiculo. Mismo motivo que delete_vehicle_document(): la policy de SELECT de vehicle_expenses exige deleted_at IS NULL y esa condicion se aplica tambien a la fila nueva de un UPDATE authenticated, sin importar el WITH CHECK propio de "vehicle_expenses: editar". Repite su mismo chequeo (has_permission(logistics.expense.write)).';

GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_vehicle_expense"("p_vehicle_id" "uuid", "p_expense_id" "uuid") TO "service_role";
