-- =============================================================================
-- 20261002280000 — Repuestos B5 (corrección): un vehículo que TERMINÓ sin pasar
-- por la fase de llegada no llegó
-- -----------------------------------------------------------------------------
-- QUÉ ESTABA MAL (20261002270000). part_projects_vehicle_status() leía «pasó, sin
-- fecha registrada» (status = 'passed') cuando el vehículo estaba en una fase con
-- sort_order mayor que la marcada como llegada y no tenía ninguna entrada del
-- historial a ella. «Más adelante por sort_order» incluye a las fases finales que
-- NO son una entrega: «Subasta perdida» (35) y «Cancelado» (999). Un vehículo que
-- terminó ahí sin haber pisado nunca la fase de llegada NO llegó, pero se leía
-- «pasó», y como el evaluador de project.vehicle_arrived cumple con 'arrived' o
-- 'passed', los repuestos de un vehículo que nunca llegó AVANZABAN.
--
-- LA REGLA NUEVA. Un status más, 'ended' («no llegó, terminó en X»), antes de
-- mirar el orden:
--   · hay entrada del historial a la fase marcada ............... 'arrived'
--     (aunque hoy esté en Cancelado: llegó, y después se canceló)
--   · está EN la fase marcada (sin historial) ................... 'passed'
--   · está en una fase FINAL y nunca pisó la marcada ............ 'ended'
--     (no importa dónde caiga la final en el orden: Subasta perdida puede quedar
--      antes o después; que termine ahí sin llegar es independiente del orden)
--   · está más adelante por sort_order en una fase NO final ..... 'passed'
--   · si no .................................................... 'pending'
-- El requisito project.vehicle_arrived sigue siendo «arrived o passed»: 'ended'
-- no lo cumple, así que el evaluador (_part_item_field_is_set) NO cambia — su
-- lista es una lista de lo que sí cumple, y la fila nueva no está en ella.
--
-- COSTO ASUMIDO. «Terminó en una fase final» no distingue una final que NO es
-- entrega (Subasta perdida, Cancelado) de una que sí lo es (Entregado): el
-- esquema de vehicle_states no tiene esa marca. Un vehículo ENTREGADO que llegó
-- allí saltándose la fase de llegada (una transición lo permite, o se cargó
-- directo en Entregado) también se lee «no llegó». Falla hacia el lado seguro
-- —no deja avanzar repuestos— y se ve, con el nombre de la fase, en la hoja y en
-- la tarjeta. Si hiciera falta distinguir, es otra marca en vehicle_states.
--
-- CAMBIA LA FORMA DE LA FUNCIÓN. Para decir «terminó en X» hay una columna de
-- salida nueva (ended_in). CREATE OR REPLACE no puede cambiar las columnas de
-- una función que devuelve TABLE: se hace DROP + CREATE. Nada depende de ella en
-- pg_depend (el evaluador es LANGUAGE sql con cuerpo de texto: la resuelve por
-- nombre al ejecutar), pero el DROP se lleva las ACL; por eso el REVOKE ESTÁTICO
-- a anon con firma completa va en este mismo archivo (CLAUDE.md, «anon siempre
-- cerrado») y los GRANT de antes se repiten tal cual.
--
-- DATOS: ninguno. REVERSIÓN: DROP de la función y CREATE con el cuerpo de
-- 20261002270000.
-- =============================================================================

BEGIN;

DROP FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]);

CREATE FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "status" "text",
  "basis" "text",
  "arrived_on" "date",
  "eta" "date",
  "phase_name" "text",
  "ended_in" "text"
)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  WITH mark AS (
    SELECT s.id, s.name, s.sort_order
      FROM public.vehicle_states s
     WHERE s.counts_as_parts_arrival
  ),
  base AS (
    SELECT p.id AS project_id,
           p.vehicle_arrived_on,
           v.id AS vehicle_id,
           v.current_state_id
      FROM public.part_projects p
      LEFT JOIN public.vehicles v
             ON v.id = p.vehicle_id AND v.deleted_at IS NULL
     WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
  ),
  calc AS (
    SELECT b.project_id,
           b.vehicle_id,
           b.vehicle_arrived_on,
           m.name AS phase_name,
           h.first_at,
           cs.name AS current_name,
           CASE
             WHEN b.vehicle_id IS NULL THEN
               CASE WHEN b.vehicle_arrived_on IS NOT NULL THEN 'arrived' ELSE 'pending' END
             WHEN m.id IS NULL THEN 'unconfigured'
             WHEN h.first_at IS NOT NULL THEN 'arrived'
             WHEN b.current_state_id = m.id THEN 'passed'
             -- Terminó en una fase final sin haber pisado la de llegada: no llegó.
             -- Va ANTES del orden, que sólo decide el «pasó» de las no finales.
             WHEN COALESCE(cs.is_final, false) THEN 'ended'
             WHEN cs.sort_order > m.sort_order THEN 'passed'
             ELSE 'pending'
           END AS status
      FROM base b
      LEFT JOIN mark m ON true
      LEFT JOIN public.vehicle_states cs ON cs.id = b.current_state_id
      LEFT JOIN LATERAL (
        SELECT min(hh.changed_at) AS first_at
          FROM public.vehicle_state_history hh
         WHERE hh.vehicle_id = b.vehicle_id AND hh.to_state_id = m.id
      ) h ON true
  )
  SELECT c.project_id,
         c.status,
         CASE WHEN c.vehicle_id IS NULL THEN 'manual' ELSE 'history' END,
         CASE
           WHEN c.vehicle_id IS NULL THEN c.vehicle_arrived_on
           ELSE (c.first_at AT TIME ZONE 'America/La_Paz')::date
         END,
         t.eta,
         c.phase_name,
         CASE WHEN c.status = 'ended' THEN c.current_name END
    FROM calc c
    LEFT JOIN public.vehicle_transport t ON t.vehicle_id = c.vehicle_id
$$;

ALTER FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) IS 'La llegada del vehículo de cada proyecto de repuestos (§8 de docs/repuestos-y-flujos.md), acotada a los ids que se le pasan. status: arrived (hay fecha), passed (el vehículo está en la fase marcada, o más adelante en una fase NO final, sin haberla pisado: llegó sin fecha registrada), ended (terminó en una fase FINAL sin haber pisado nunca la de llegada: no llegó; ended_in trae el nombre de esa fase), pending, unconfigured (ninguna fase marcada). Vehículo vinculado y legible (no en la papelera): la fecha es la PRIMERA entrada de vehicle_state_history a la fase con counts_as_parts_arrival, en el día de Bolivia, nunca «esa o una posterior». Externo, purgado o ilegible: la fecha manual part_projects.vehicle_arrived_on. eta = vehicle_transport.eta de un vehículo legible. El requisito project.vehicle_arrived se cumple con arrived o passed, nunca con ended. SECURITY INVOKER: sólo devuelve lo que la RLS de quien llama deja ver; el filtro de la papelera está escrito en el cuerpo para que dé lo mismo cuando la llama el evaluador de change_part_item_state (que corre como postgres).';

REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "service_role";

COMMIT;
