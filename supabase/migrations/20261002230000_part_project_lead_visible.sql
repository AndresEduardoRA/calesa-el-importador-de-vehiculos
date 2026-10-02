-- =============================================================================
-- 20261002230000 — Repuestos B4a: un proyecto sólo vincula un lead que quien
-- escribe puede ver
-- -----------------------------------------------------------------------------
-- Cierra lo que dejó B3a (docs/DECISIONES.md, «El cliente de un proyecto de
-- repuestos es un dato propio»): `part_projects.lead_id` es una FK a `leads` y la
-- política de INSERT/UPDATE de `part_projects` sólo pide `parts.project.write`.
-- Con eso, quien escribe en repuestos podía apuntar un proyecto al uuid de un
-- lead que la RLS de leads le esconde: la FK no mira la RLS. El efecto no es una
-- fuga de datos del lead (ninguna función de repuestos lo lee, lo mide la sonda),
-- pero sí deja vincular a ciegas, y distinguir «ese uuid existe» (la FK acepta)
-- de «no existe» (la FK rechaza) es un oráculo de existencia sobre leads ajenos.
--
-- QUÉ HACE. Un trigger BEFORE INSERT OR UPDATE OF lead_id que exige que el lead
-- sea VISIBLE PARA QUIEN ESCRIBE: lo consulta con la identidad del que llama, así
-- que manda la política «leads: leer» (borrado suave, rol, autoría, acceso
-- compartido) y no una copia de ella.
--
--   · SECURITY INVOKER, A PROPÓSITO. Es lo contrario de la guarda de «un proyecto
--     por vehículo» (DEFINER, para no depender de que quien escribe lea el otro
--     proyecto): acá la gracia es justamente depender de lo que quien escribe lee.
--     Una DEFINER que leyera `leads` saltearía su RLS y además la sonda de B3a
--     (`definersReadingPartsAndLeads`) la rechazaría con razón.
--   · UN MENSAJE PARA LOS DOS CASOS. «No existe» y «existe pero no lo ves» dan el
--     MISMO texto y el MISMO SQLSTATE (42501): ni el mensaje ni el código dicen
--     cuál es cierto, así que la acción no es un oráculo de existencia. (Un uuid
--     que no existe ni siquiera llega a la FK: este trigger corre antes.)
--   · SÓLO CUANDO EL VÍNCULO CAMBIA. En un UPDATE que no cambia lead_id no mira
--     nada: quien no ve el lead que otro vinculó puede igual editar el proyecto
--     (el teléfono, las notas) sin que se le rechace por un lead que ya estaba.
--   · Quitar el vínculo (lead_id NULL) siempre se puede.
--
-- Quien corre como `postgres` o `service_role` (BYPASSRLS) ve todos los leads: el
-- guardia protege la API de usuarios, no las tareas de mantenimiento.
--
-- REVERSIÓN: DROP TRIGGER trg_part_projects_lead_visible; DROP FUNCTION
-- enforce_part_project_lead_visible().
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION "public"."enforce_part_project_lead_visible"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if new.lead_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.lead_id is not distinct from old.lead_id then
    return new;
  end if;

  -- SECURITY INVOKER: esta consulta pasa por la RLS de leads de quien escribe.
  if not exists (select 1 from public.leads l where l.id = new.lead_id) then
    raise exception 'No podés vincular ese lead: no existe o no tenés acceso a él.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

ALTER FUNCTION "public"."enforce_part_project_lead_visible"() OWNER TO "postgres";

COMMENT ON FUNCTION "public"."enforce_part_project_lead_visible"() IS 'Trigger de part_projects: el lead que se vincula (lead_id) tiene que ser visible para quien escribe, por la RLS de leads. SECURITY INVOKER a propósito (una DEFINER saltearía esa RLS). «No existe» y «existe pero no lo ves» dan el mismo mensaje y el mismo SQLSTATE (42501): no confirma si el uuid existe. Sólo mira cuando lead_id cambia; quitar el vínculo siempre se puede. B4a de docs/repuestos-y-flujos.md §12.';

REVOKE ALL ON FUNCTION "public"."enforce_part_project_lead_visible"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."enforce_part_project_lead_visible"() FROM "anon";
REVOKE ALL ON FUNCTION "public"."enforce_part_project_lead_visible"() FROM "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_part_project_lead_visible"() TO "service_role";

CREATE OR REPLACE TRIGGER "trg_part_projects_lead_visible" BEFORE INSERT OR UPDATE OF "lead_id" ON "public"."part_projects"
  FOR EACH ROW EXECUTE FUNCTION "public"."enforce_part_project_lead_visible"();

COMMIT;
