-- =============================================================================
-- 20261002260000 — Repuestos B4b: borrar un repuesto y la autoría de las notas
-- -----------------------------------------------------------------------------
-- B4b de docs/repuestos-y-flujos.md (§6.2, §6.3, §12): el detalle de un proyecto
-- (/repuestos/proyectos/[id]) y el drawer de un repuesto. Dos cosas de base que
-- esa pantalla necesita y que B3a dejó afuera a propósito:
--
--   1. delete_part_item — la única puerta para borrar un repuesto.
--   2. trg_part_item_notes_author — una nota la borra (o la edita) quien la
--      escribió.
--
-- 1. BORRAR UN REPUESTO — SÓLO SI NO TIENE HISTORIAL. Se decidió entre dos
-- caminos (docs/DECISIONES.md, B4b): borrado SUAVE (una columna deleted_at, y
-- con ella tocar todo lector de part_items —la hoja, los conteos por fase, el
-- borrado de fases, el filtro de cada query— para que lo esconda) o borrado de
-- VERDAD pero sólo de lo que no dejó rastro. Se eligió el segundo: la pantalla
-- agrega una fila nueva al final con un Enter, y equivocarse tiene que poder
-- deshacerse sin dejar un fantasma que todos los lectores filtren para siempre.
-- «Historial» es cualquier fila de part_item_state_history o de part_item_notes
-- (también las notas ya borradas: una nota borrada es un hecho que alguien
-- escribió y retiró). Un repuesto que ya recorrió el flujo o tiene bitácora NO
-- se borra: se mueve a una fase final (PERDIDO, ENTREGADO…) para sacarlo del
-- camino. Las FK de hijos futuros (documentos, B6) se traducen a un mensaje
-- legible igual que en delete_part_project. Sin política ni GRANT de DELETE en
-- part_items: esta función es la única puerta. FOR UPDATE antes de contar, así
-- que serializa con change_part_item_state (que también bloquea la fila): un
-- movimiento que entra mientras tanto no se cuela entre el conteo y el delete.
--
-- 2. LA AUTORÍA DE LAS NOTAS. «Borrarla suavemente si sos el autor»
-- (§6.3, B4b). La política de UPDATE de part_item_notes sólo pide
-- parts.project.write (lo que le sirve a cualquier escritor para agregar), así
-- que sin esto cualquiera con esa clave borraría —o reescribiría— la nota de
-- otra persona llamando a la API. El trigger rechaza (42501) cambiar body,
-- happened_on o deleted_at si quien escribe no es el autor. NO mira
-- created_by: el ON DELETE SET NULL de un perfil borrado actualiza esa columna
-- con la identidad de quien lo borra, y bloquearlo impediría borrar perfiles.
-- Sin sesión (service_role, migraciones) no se aplica.
--
-- NO LEE LA PAPELERA: ninguna tabla de vehículos ni de cotizaciones. El texto
-- de contexto va en esta cabecera, no en un cuerpo (trash-readers).
--
-- REVERSIÓN: DROP FUNCTION delete_part_item(uuid); DROP TRIGGER
-- trg_part_item_notes_author + DROP FUNCTION enforce_part_item_note_author().
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. delete_part_item
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."delete_part_item"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old      record;
  v_moves    integer;
  v_notes    integer;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.project.write') then
    raise exception 'No tenés permiso para editar repuestos.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de contar (serializa con change_part_item_state).
  select * into v_old from public.part_items where id = p_id for update;
  if not found then
    raise exception 'El repuesto % no existe: puede que ya lo hayan borrado.', p_id
      using errcode = '23503';
  end if;

  select count(*) into v_moves
    from public.part_item_state_history where item_id = p_id;
  -- Todas las notas, también las borradas: retirar una nota es un hecho.
  select count(*) into v_notes
    from public.part_item_notes where item_id = p_id;

  if v_moves > 0 or v_notes > 0 then
    raise exception 'No se puede borrar el repuesto «%»: ya tiene historial (% movimiento(s) de fase, % nota(s)). Movelo a una fase final para sacarlo del camino.',
      v_old.description, v_moves, v_notes using errcode = '23514';
  end if;

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('part_item_deleted', auth.uid(), 'part_items', p_id,
     jsonb_build_object(
       'description', v_old.description,
       'project_id', v_old.project_id,
       'current_state_id', v_old.current_state_id,
       'quantity', v_old.quantity,
       'price', v_old.price,
       'created_by', v_old.created_by));

  begin
    delete from public.part_items where id = p_id;
  exception when foreign_key_violation then
    -- Documentos, compras o cotizaciones (B6, B7, B10): las FK de esos hijos lo
    -- frenan sin que esta función los conozca.
    raise exception 'No se puede borrar el repuesto «%»: todavía tiene datos que dependen de él.',
      v_old.description using errcode = '23514';
  end;
end;
$$;

ALTER FUNCTION "public"."delete_part_item"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_item"("p_id" "uuid") IS 'Borra de verdad un repuesto y audita part_item_deleted (target_table part_items). Sólo si no dejó rastro: con alguna fila en part_item_state_history o en part_item_notes (también las notas borradas) rechaza con 23514 y un mensaje legible; un repuesto con historial se mueve a una fase final, no se borra. Atrapa también el 23503 de los hijos futuros (documentos, compras, cotizaciones). Es la única puerta: part_items no tiene política ni GRANT de DELETE. FOR UPDATE antes de contar: serializa con change_part_item_state. Gate: parts.project.write. docs/repuestos-y-flujos.md §6.2, §6.3.';

REVOKE ALL ON FUNCTION "public"."delete_part_item"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."delete_part_item"("uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."delete_part_item"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_part_item"("uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. Una nota la modifica quien la escribió
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION "public"."enforce_part_item_note_author"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if auth.uid() is not null
     and old.created_by is distinct from auth.uid()
     and (new.body is distinct from old.body
          or new.happened_on is distinct from old.happened_on
          or new.deleted_at is distinct from old.deleted_at) then
    raise exception 'Una nota sólo la modifica o la borra quien la escribió.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_item_note_author"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_item_note_author"() IS 'Una nota de un repuesto (body, happened_on, deleted_at) sólo la cambia quien la escribió (42501 si no). SECURITY INVOKER: usa la identidad de quien llama. No mira created_by, para no frenar el ON DELETE SET NULL de un perfil borrado. Sin sesión (service_role) no se aplica. docs/repuestos-y-flujos.md §6.3.';

REVOKE ALL ON FUNCTION "public"."enforce_part_item_note_author"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_item_note_author"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_item_note_author"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_item_note_author"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_part_item_notes_author" BEFORE UPDATE ON "public"."part_item_notes"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_item_note_author"();

COMMIT;
