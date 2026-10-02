-- =============================================================================
-- 20261002150000 — Repuestos B2b: delete_part_state cascadea como delete_vehicle_state
-- -----------------------------------------------------------------------------
-- Ajuste de base que el diálogo de borrar una fase de /configuracion/flujos
-- necesita (B2b de docs/repuestos-y-flujos.md). Revierte la decisión 1 de B2a
-- (docs/DECISIONES.md): ahí delete_part_state rechazaba con 23514 una fase con
-- transiciones o requisitos; el diálogo tendría que haber dicho «quitalos
-- primero», y quien arma las doce fases del Excel se quedaría quitando
-- transiciones una por una antes de poder borrar una fase equivocada. En
-- vehículos el diálogo cuenta lo que se va y borra; repuestos hace lo mismo.
--
-- QUÉ CAMBIA
--   1. Las tres FK que RESTRICT-eaban hacia part_states pasan a CASCADE, igual
--      que las de vehículos (vehicle_state_transitions y
--      vehicle_state_requirements): part_state_transitions (from y to) y
--      part_state_requirements.state_id. part_state_allowed_roles.state_id ya
--      era CASCADE. Con esto un DELETE directo por la API (la RLS lo permite con
--      flows.parts.write) también se comporta igual que en vehículos.
--      part_state_requirements.document_type_id sigue RESTRICT: un tipo de
--      documento en uso se frena solo (B1), sin tocar nada.
--   2. delete_part_state deja de contar y rechazar: cuenta lo que se va en
--      cascada (transiciones, requisitos, concesiones de rol) y lo deja en la
--      fila de auditoría ANTES del delete —transitions_removed,
--      requirements_removed, más extra_roles por nombre— porque después de esta
--      transacción ya no hay ninguna fila que lo cuente. Mismos nombres de clave
--      que delete_vehicle_state.
--
-- QUÉ NO CAMBIA
--   · La firma, el gate (flows.parts.write), el FOR UPDATE previo, el 23503 de
--     «no existe» y el 23514 de la fase inicial.
--   · «SIGUE RECHAZANDO SI HAY ÍTEMS EN LA FASE»: hoy no puede haberlos —part_items
--     nace en B3—, así que no hay nada que rechazar y nada que escribir. Cuando B3
--     cree part_items (y su historial), delete_part_state suma ahí «ítems en la
--     fase» y «ítems con esta fase en su historial» ANTES del chequeo de la
--     inicial, como delete_vehicle_state, y las FK de esas tablas hacia part_states
--     nacen RESTRICT (un ítem nunca se va en cascada con su fase). Está anotado
--     en el README de repuestos y en DECISIONES.
--   · Ninguna fila de negocio: ni INSERT ni UPDATE de datos.
--
-- REVERSIÓN: las tres FK vuelven a ON DELETE RESTRICT y delete_part_state a su
-- cuerpo de 20261002140000.
-- =============================================================================

BEGIN;

-- ── FK: de RESTRICT a CASCADE ────────────────────────────────────────────────
ALTER TABLE "public"."part_state_transitions"
    DROP CONSTRAINT "part_state_transitions_from_state_id_fkey",
    DROP CONSTRAINT "part_state_transitions_to_state_id_fkey";

ALTER TABLE "public"."part_state_transitions"
    ADD CONSTRAINT "part_state_transitions_from_state_id_fkey" FOREIGN KEY ("from_state_id") REFERENCES "public"."part_states"("id") ON DELETE CASCADE,
    ADD CONSTRAINT "part_state_transitions_to_state_id_fkey" FOREIGN KEY ("to_state_id") REFERENCES "public"."part_states"("id") ON DELETE CASCADE;

ALTER TABLE "public"."part_state_requirements"
    DROP CONSTRAINT "part_state_requirements_state_id_fkey";

ALTER TABLE "public"."part_state_requirements"
    ADD CONSTRAINT "part_state_requirements_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."part_states"("id") ON DELETE CASCADE;

COMMENT ON TABLE "public"."part_state_transitions" IS 'Transiciones permitidas entre fases del flujo de repuestos. Sin lista de roles propia (§4.3): la regla de quién mueve vive en la fase (part_state_allowed_roles). FK CASCADE hacia las fases, como vehicle_state_transitions: delete_part_state las cuenta, las deja en la auditoría y se las lleva.';

COMMENT ON TABLE "public"."part_state_requirements" IS 'Qué pide una fase del flujo de repuestos para ENTRAR: un documento aprobado (kind = document, con cantidad y formatos) o un dato cargado (kind = field, catálogo en _part_state_requirement_fields()). Misma forma que vehicle_state_requirements. FK CASCADE hacia la fase (se van con ella, como en vehículos) y RESTRICT hacia part_document_types: borrar un tipo en uso cuenta y avisa. La validación del dato y de los formatos la hace el trigger trg_part_state_requirements_shape_guard (la política de escritura deja escribir directo).';

-- ── delete_part_state ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION "public"."delete_part_state"(
  "p_id" "uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_old                record;
  v_transition_count   integer;
  v_requirement_count  integer;
  v_extra_roles        jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('flows.parts.write') then
    raise exception 'No tenés permiso para configurar el flujo de repuestos.'
      using errcode = '42501';
  end if;

  -- Candado de fila ANTES de leer nada: dos borrados simultáneos de la misma
  -- fase se serializan en vez de que el segundo borre 0 filas en silencio.
  select * into v_old from public.part_states where id = p_id for update;
  if not found then
    raise exception 'La fase % no existe: puede que ya la hayan borrado.', p_id
      using errcode = '23503';
  end if;

  if v_old.is_initial then
    raise exception 'No se puede borrar «%»: es la fase inicial, todo repuesto nuevo entra por acá.',
      v_old.name using errcode = '23514';
  end if;

  select count(*) into v_transition_count
    from public.part_state_transitions
   where from_state_id = p_id or to_state_id = p_id;

  select count(*) into v_requirement_count
    from public.part_state_requirements
   where state_id = p_id;

  select coalesce(jsonb_agg(r.name order by r.name), '[]'::jsonb)
    into v_extra_roles
    from public.part_state_allowed_roles g
    join public.roles r on r.id = g.role_id
   where g.state_id = p_id;

  -- La auditoría va ANTES del delete: después la fila ya no se puede leer, y los
  -- conteos de lo que se va en cascada tampoco (mismo orden y mismas claves que
  -- delete_vehicle_state). Los roles concedidos quedan por nombre.
  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data)
  values
    ('state_deleted', auth.uid(), 'part_states', p_id,
     jsonb_build_object(
       'name', v_old.name,
       'color', v_old.color,
       'is_initial', v_old.is_initial,
       'is_final', v_old.is_final,
       'sort_order', v_old.sort_order,
       'transitions_removed', v_transition_count,
       'requirements_removed', v_requirement_count,
       'extra_roles', v_extra_roles));

  delete from public.part_states where id = p_id;
end;
$$;

ALTER FUNCTION "public"."delete_part_state"("p_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."delete_part_state"("p_id" "uuid") IS 'Borra de verdad una part_states y audita state_deleted (target_table part_states). Rechaza sólo si es la fase inicial (23514). Transiciones, requisitos y concesiones de rol se van en CASCADE (las FK lo hacen, como en delete_vehicle_state); sus conteos (transitions_removed, requirements_removed) y los roles por nombre (extra_roles) quedan en el jsonb de auditoría porque después del delete ya no se pueden releer. Cuando nazca part_items (B3) suma «ítems en la fase» e historial antes del chequeo de la inicial. FOR UPDATE antes de chequear nada. Gate: flows.parts.write.';

COMMIT;
