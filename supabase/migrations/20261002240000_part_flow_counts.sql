-- =============================================================================
-- 20261002240000 — Repuestos B4a: cuántos repuestos hay en cada fase
-- -----------------------------------------------------------------------------
-- La pestaña Repuestos de /configuracion/flujos muestra, por fase, cuántos
-- repuestos hay parados ahí y cuántos la tienen en su historial (lo mismo que
-- vehículos: «Cada cambio de acá afecta a los N…», y el diálogo de borrar).
--
-- POR QUÉ UNA RPC Y NO UN COUNT POR LA RLS. `part_items` se lee con
-- `parts.project.read`, pero la pestaña la abre quien tiene `flows.parts.write`,
-- que puede NO tener esa clave (un rol aditivo con sólo la clave de flujos es un
-- caso probado, e2e/repuestos-flujo.spec.ts). Contar por la RLS le mostraría
-- «0 repuestos» a alguien que mueve fases de repuestos que sí existen: un número
-- falso, no un número oculto. Esta función devuelve sólo AGREGADOS por fase
-- (ningún id de repuesto, ninguna fila, ningún dato de cliente) y los da a quien
-- tiene cualquiera de las dos claves.
--
-- Mismos conteos que `delete_part_state` usa para rechazar: repuestos parados en
-- la fase (current_state_id) y repuestos que la tienen en su historial, de
-- cualquiera de los dos lados (from/to) — cada repuesto una sola vez.
--
-- NO LEE LA PAPELERA: ninguna tabla de vehículos ni de cotizaciones.
--
-- REVERSIÓN: DROP FUNCTION part_flow_counts().
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."part_flow_counts"()
RETURNS TABLE("state_id" "uuid", "item_count" bigint, "history_count" bigint)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (public.has_permission('flows.parts.write')
          or public.has_permission('parts.project.read')) then
    raise exception 'No tenés permiso para ver el flujo de repuestos.'
      using errcode = '42501';
  end if;

  return query
    select s.id,
           (select count(*) from public.part_items i
             where i.current_state_id = s.id),
           (select count(distinct h.item_id) from public.part_item_state_history h
             where h.from_state_id = s.id or h.to_state_id = s.id)
      from public.part_states s;
end;
$$;

ALTER FUNCTION "public"."part_flow_counts"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_flow_counts"() IS 'Por cada fase de repuestos: cuántos repuestos hay parados en ella (item_count) y cuántos la tienen en su historial por cualquiera de los dos lados (history_count). Sólo agregados: ningún id de repuesto ni dato de cliente. Gate: flows.parts.write O parts.project.read (la pestaña de flujos la abre quien puede no leer repuestos, y la RLS le daría ceros falsos). B4a de docs/repuestos-y-flujos.md §12.';

REVOKE ALL ON FUNCTION "public"."part_flow_counts"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_flow_counts"() FROM "anon";
GRANT ALL ON FUNCTION "public"."part_flow_counts"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_flow_counts"() TO "service_role";

COMMIT;
