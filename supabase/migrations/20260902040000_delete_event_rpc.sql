-- ═══════════════════════════════════════════════════════════════════════════
-- Borrado suave de events roto para authenticated: ninguna policy de UPDATE
-- lo salva — la misma trampa que ya documentan 20260828070000 y
-- docs/PLAN.md para `events` como una de las siete tablas pendientes.
--
-- deleteEvent() hace un `.update({ deleted_at: now() })` directo. Falla
-- siempre con "new row violates row-level security policy" (42501) —
-- verificado contra la base local, no solo inferido: para un UPDATE,
-- Postgres combina con AND la policy de SELECT de la tabla con la de UPDATE
-- (doc oficial de CREATE POLICY, sección de combinación de policies), y la
-- de SELECT ("events: leer") exige `deleted_at IS NULL`. Eso se sigue
-- aplicando a la fila NUEVA aunque "events: editar" ya tenga su propio
-- WITH CHECK (implícito, igual a su USING) sin `deleted_at`.
--
-- Misma solución que delete_vehicle_document()/delete_vehicle_expense(): una
-- función SECURITY DEFINER que repite el chequeo que hoy vive en la policy
-- de UPDATE ("events: editar" — creador, o admin/owner) y escribe sin pasar
-- por RLS. No se toca ninguna policy de SELECT: lo borrado sigue invisible
-- en toda lectura normal.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION "public"."delete_event"("p_event_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not exists (
    select 1 from public.events e
     where e.id = p_event_id
       and e.deleted_at is null
       and (e.created_by = auth.uid() or public.get_my_role() = any (array['admin','owner']::public.user_role[]))
  ) then
    raise exception 'Evento no encontrado o sin permiso para eliminarlo';
  end if;

  update public.events
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_event_id and deleted_at is null;
end;
$$;

ALTER FUNCTION "public"."delete_event"("p_event_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_event"("p_event_id" "uuid") IS
'Borrado suave de un evento de agenda. DEFINER porque la policy de SELECT de events ("events: leer") exige deleted_at IS NULL y Postgres la aplica también a la fila nueva de un UPDATE authenticated (se combina con AND contra la policy de UPDATE, incluso con su propio WITH CHECK): un UPDATE authenticated que setee deleted_at siempre viola RLS. Repite el mismo chequeo que "events: editar" (creador, o admin/owner); no se afloja nada.';

GRANT ALL ON FUNCTION "public"."delete_event"("p_event_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_event"("p_event_id" "uuid") TO "service_role";
