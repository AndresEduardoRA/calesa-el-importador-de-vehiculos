-- =============================================================================
-- 20261003200000 — E2: la base evalúa las esperas y los lectores las muestran
-- -----------------------------------------------------------------------------
-- docs/flujos-por-origen.md §3.2–§3.6, §9, §10.3, §12 (E2). E1 (20261003190000) hizo
-- que una ESPERA exista (`kind = 'wait'`: una fase que nombra una fase del OTRO flujo)
-- sin que nadie la evalúe. Este paso la evalúa:
--
--   · «este vehículo no entra a "Entregado" mientras a sus repuestos les falte llegar a
--     "Instalado"» (vehicle_state_requirements.wait_part_state_id), y
--   · «este repuesto no entra a "Listo" hasta que su vehículo llegue a "En patio"»
--     (part_state_requirements.wait_vehicle_state_id).
--
-- QUÉ ENTRA
--   1. LA REGLA COMÚN DE «LLEGÓ» (§3.3), una vez por tipo de entidad:
--      _vehicle_reached_state() y _part_item_reached_state(). Son la regla de B5
--      sacada de la fase marcada y aplicada a una fase Q cualquiera. `arrived` (hay una
--      entrada del historial A Q: la fecha es la primera, en el día de Bolivia) y
--      `passed` (está EN Q, o más adelante en una fase no final) cumplen; `ended`
--      (terminó en una fase final sin pasar por Q) y `pending`, no.
--   2. part_projects_vehicle_status() REESCRITA SOBRE ELLA (mismas columnas, mismos
--      estados, mismas fechas: el «golden de B5» —la sonda part-vehicle-arrival— no
--      cambia). No es de producción (B5 no está desplegado), así que se reescribe
--      entera y no sólo con inserciones.
--   3. LA CUENTA DE REPUESTOS DE UN VEHÍCULO (§3.4): los repuestos EN CURSO
--      (`surplus_at IS NULL`) del proyecto vinculado y no cerrado; un «PERDIDO» (terminó
--      sin llegar) no frena. _vehicle_parts_wait_facts() hace la cuenta SIN gate (la
--      llama change_vehicle_state, que tiene que frenar aunque quien mueve no lea
--      repuestos) y _vehicle_parts_wait() la expone CON el gate de quien mira
--      (can_access_vehicle_logistics), para los lectores SECURITY INVOKER de la cadena.
--   4. LOS LECTORES CON NÚMEROS, NUNCA DESCRIPCIONES: vehicle_waits() (por vehículo,
--      DEFINER, con el gate) y part_project_waits() (por proyecto, INVOKER: un lector de
--      repuestos ya lee vehículos, §3.6).
--   5. PREVIEW: preview_vehicle_state_changes(), la respuesta ANTES de confirmar para quien
--      no puede leer lo que frena (ver la sección 8): el mismo cálculo que la base, porque
--      ES change_vehicle_state ejecutado en modo sólo lectura.
--   6. LA RAMA DE ESPERA, SÓLO INSERCIONES (§10.3), en lo que ya existe:
--      change_vehicle_state() (en producción), change_part_item_state() (la de
--      change_part_items_state, que la llama por ítem), logistics_chain_summary() y
--      logistics_inbox_facts() (en producción): la espera cuenta como bloqueo, con el
--      mismo orden de validación. flow-waits-evaluation-bodies.test.ts fija línea por
--      línea que nada vigente cambió.
--
-- QUÉ NO CAMBIA
--   · SIN ESPERAS, EL MENSAJE DE HOY QUEDA BYTE A BYTE IGUAL. Los tres `raise exception`
--     de documentos/datos son los de siempre y siguen en su sitio; la rama nueva va
--     ANTES de ellos y sólo se dispara con una espera sin cumplir. Con las tablas de
--     requisitos sin ninguna fila `wait` (así nacen en producción) la conducta de
--     change_vehicle_state, la cadena y la bandeja es idéntica, y la sección
--     `state_transition` de rbac-smoke también.
--   · Una espera que «sólo avisa» (`is_blocking = false`) no frena a nadie: se muestra,
--     no se evalúa al mover. Igual que un documento o un dato no bloqueante.
--   · El rol, el grafo y los requisitos de documento y de dato valen igual, con sus
--     mensajes y SQLSTATE; la clave logistics.state.transition.any (R2) tampoco salta
--     una espera.
--   · Nada se mueve en cascada: una espera frena, avanzar sigue siendo de una persona
--     (§3.8).
--
-- DECISIONES (docs/DECISIONES.md, E2)
--   · part_projects_vehicle_status() NO suma la columna `flow` (§3.5): sin China no hay
--     qué poner, y sumarla obliga a DROP + CREATE. La suma C6.
--   · El motivo de un rechazo nombra la fase esperada y SÓLO NÚMEROS del lado de los
--     repuestos: `Repuestos en «Instalado» (llegaron 2 de 3; 1 terminó sin llegar)`. Del
--     lado del vehículo, `Vehículo en «En patio»`, y si terminó sin llegar, dónde terminó.
--     El texto lo arma una sola función por sentido (_parts_wait_label y
--     _vehicle_wait_label) y lo usan la base y los lectores: no hay copia en TypeScript.
--   · «No aplica» (se cumple sin mirar nada) es literal §3.3: un repuesto no espera si
--     su proyecto es externo, es una venta suelta o su vehículo no se puede leer
--     (papelera o purgado); un vehículo no espera si no tiene proyecto, el proyecto está
--     cerrado o no tiene repuestos en curso. Un repuesto marcado como sobrante sigue
--     esperando a su proyecto, igual que `project.vehicle_arrived`, que tampoco lo mira.
--   · El gate de los lectores de la cadena es el de quien mira un vehículo
--     (can_access_vehicle_logistics: logistics.read.all, un lead suyo o haberlo registrado).
--     Sin él, ninguna fila: quien no ve el vehículo no ve sus esperas. Quien MUEVE
--     (change_vehicle_state) evalúa sin gate.
--
-- ACL (CLAUDE.md, «anon siempre cerrado»): cada función nueva lleva su REVOKE estático y
-- con firma completa, y cada CREATE OR REPLACE repite el suyo. Las que sólo llaman otras
-- funciones DEFINER (_vehicle_parts_wait_facts) no tienen EXECUTE para authenticated; las
-- que llaman lectores INVOKER (_vehicle_reached_state, _part_item_reached_state,
-- _project_vehicle_wait, _vehicle_parts_wait, las dos de texto) sí lo tienen, y ninguna es
-- un oráculo: las dos de texto son funciones puras de sus argumentos, las tres INVOKER ven
-- lo que la RLS de quien llama deja ver, y _vehicle_parts_wait reafirma el gate adentro.
--
-- DATOS: ninguno. Sin backfill, sin UUIDs literales. Las funciones nuevas no tocan
-- ninguna fila.
--
-- REVERSIÓN: volver a aplicar los cuerpos vigentes antes de E2 (change_vehicle_state:
-- 20261003180000; change_part_item_state: 20261002290000; logistics_chain_summary y
-- logistics_inbox_facts: 20261001160000; part_projects_vehicle_status: 20261002280000) y
-- DROP de las funciones nuevas.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. «Llegó»: la regla común, una vez por tipo de entidad (§3.3)
-- -----------------------------------------------------------------------------
-- La tabla de casos es la de B5 (20261002280000), el mismo orden:
--   hay entrada del historial A la fase Q ............ 'arrived' (aunque hoy esté en una final)
--   está EN Q (sin historial) ......................... 'passed'
--   está en una fase FINAL y nunca pisó Q ............. 'ended'  (no importa el orden)
--   está más adelante por sort_order en una NO final .. 'passed'
--   si no ............................................. 'pending'
-- La fecha (`reached_on`, sólo con 'arrived') es la PRIMERA entrada a ESA fase exacta, en
-- el día de Bolivia, nunca «esa o una posterior». `ended_in` trae el nombre de la fase
-- final donde terminó, sólo con 'ended'.
--
-- Cero filas = «no aplica»: la entidad no existe, no se puede leer (el vehículo está en
-- la papelera: el filtro va escrito en el cuerpo, porque el evaluador de las RPC de
-- cambio de fase corre como postgres y la RLS no lo recortaría) o la fase Q no existe.
--
-- SECURITY INVOKER: ven sólo lo que la RLS de quien llama deja ver, como
-- _vehicle_field_is_set desde A5b-fix. Por eso pueden tener EXECUTE para authenticated
-- (las llaman lectores INVOKER) sin ser un oráculo.

CREATE FUNCTION "public"."_vehicle_reached_state"("p_vehicle_id" "uuid", "p_state_id" "uuid")
RETURNS TABLE ("status" "text", "reached_on" "date", "ended_in" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT x.status,
         x.reached_on,
         CASE WHEN x.status = 'ended' THEN x.current_name END
    FROM (
      SELECT CASE
               WHEN h.first_at IS NOT NULL THEN 'arrived'
               WHEN v.current_state_id = q.id THEN 'passed'
               -- Terminó en una fase final sin haber pisado Q: no llegó. Va ANTES del
               -- orden, que sólo decide el «pasó» de las no finales.
               WHEN COALESCE(cs.is_final, false) THEN 'ended'
               WHEN cs.sort_order > q.sort_order THEN 'passed'
               ELSE 'pending'
             END AS status,
             (h.first_at AT TIME ZONE 'America/La_Paz')::date AS reached_on,
             cs.name AS current_name
        FROM public.vehicles v
        JOIN public.vehicle_states q ON q.id = p_state_id
        LEFT JOIN public.vehicle_states cs ON cs.id = v.current_state_id
        LEFT JOIN LATERAL (
          SELECT min(hh.changed_at) AS first_at
            FROM public.vehicle_state_history hh
           WHERE hh.vehicle_id = v.id AND hh.to_state_id = q.id
        ) h ON true
       WHERE v.id = p_vehicle_id AND v.deleted_at IS NULL
    ) x
$$;

ALTER FUNCTION "public"."_vehicle_reached_state"("p_vehicle_id" "uuid", "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_vehicle_reached_state"("p_vehicle_id" "uuid", "p_state_id" "uuid") IS 'Si un vehículo LLEGÓ a la fase p_state_id de USA (docs/flujos-por-origen.md §3.3): arrived (entró alguna vez; reached_on es la primera entrada, en el día de Bolivia), passed (está en ella, o más adelante en una fase NO final), ended (terminó en una fase FINAL sin pasar por ella; ended_in es esa fase) o pending. Cumplen arrived y passed. Cero filas = no aplica: el vehículo no existe, está en la papelera o la fase no existe. Es la regla de B5 aplicada a cualquier fase: part_projects_vehicle_status la usa con la fase de llegada y las esperas de un repuesto, con la que nombren. SECURITY INVOKER: ve lo que la RLS de quien llama deja ver.';

REVOKE ALL ON FUNCTION "public"."_vehicle_reached_state"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_reached_state"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_vehicle_reached_state"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_vehicle_reached_state"("uuid", "uuid") TO "service_role";

CREATE FUNCTION "public"."_part_item_reached_state"("p_item_id" "uuid", "p_state_id" "uuid")
RETURNS TABLE ("status" "text", "reached_on" "date", "ended_in" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT x.status,
         x.reached_on,
         CASE WHEN x.status = 'ended' THEN x.current_name END
    FROM (
      SELECT CASE
               WHEN h.first_at IS NOT NULL THEN 'arrived'
               WHEN i.current_state_id = q.id THEN 'passed'
               -- Terminó en una fase final sin haber pisado Q: no llegó (un «PERDIDO»).
               WHEN COALESCE(cs.is_final, false) THEN 'ended'
               WHEN cs.sort_order > q.sort_order THEN 'passed'
               ELSE 'pending'
             END AS status,
             (h.first_at AT TIME ZONE 'America/La_Paz')::date AS reached_on,
             cs.name AS current_name
        FROM public.part_items i
        JOIN public.part_states q ON q.id = p_state_id
        LEFT JOIN public.part_states cs ON cs.id = i.current_state_id
        LEFT JOIN LATERAL (
          SELECT min(hh.changed_at) AS first_at
            FROM public.part_item_state_history hh
           WHERE hh.item_id = i.id AND hh.to_state_id = q.id
        ) h ON true
       WHERE i.id = p_item_id
    ) x
$$;

ALTER FUNCTION "public"."_part_item_reached_state"("p_item_id" "uuid", "p_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_part_item_reached_state"("p_item_id" "uuid", "p_state_id" "uuid") IS 'Si un repuesto LLEGÓ a la fase p_state_id del flujo de Repuestos (docs/flujos-por-origen.md §3.3): la misma regla y los mismos casos que _vehicle_reached_state, sobre part_items, part_states y part_item_state_history. Cero filas = el repuesto o la fase no existen. SECURITY INVOKER: la historia sólo la lee quien tiene parts.project.read; la llama _vehicle_parts_wait_facts (DEFINER), que ve todo.';

REVOKE ALL ON FUNCTION "public"."_part_item_reached_state"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_part_item_reached_state"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_part_item_reached_state"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_part_item_reached_state"("uuid", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 2. part_projects_vehicle_status(), reescrita sobre la regla común
-- -----------------------------------------------------------------------------
-- Cuerpo vigente: 20261002280000 (la corrección `ended` de B5). Cambia cómo llega a
-- `status`, `arrived_on` y `ended_in` de un vehículo vinculado y legible —ahora los pide a
-- _vehicle_reached_state() con la fase marcada como llegada— y nada más: mismas columnas
-- de salida (no se suma `flow`, ver la cabecera), mismo `base` (el vehículo en la
-- papelera deja de ser «vinculado y legible» y vuelve a la fecha manual), mismos estados,
-- misma estimada, misma fecha. La sonda part-vehicle-arrival lo mide con los mismos casos.
-- Misma firma y mismas columnas: CREATE OR REPLACE conserva las ACL y se repiten igual.

CREATE OR REPLACE FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[])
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
    SELECT s.id, s.name
      FROM public.vehicle_states s
     WHERE s.counts_as_parts_arrival
  ),
  base AS (
    SELECT p.id AS project_id,
           p.vehicle_arrived_on,
           v.id AS vehicle_id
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
           r.reached_on,
           r.ended_in,
           CASE
             WHEN b.vehicle_id IS NULL THEN
               CASE WHEN b.vehicle_arrived_on IS NOT NULL THEN 'arrived' ELSE 'pending' END
             WHEN m.id IS NULL THEN 'unconfigured'
             -- La regla común de §3.3 contra la fase de llegada.
             ELSE r.status
           END AS status
      FROM base b
      LEFT JOIN mark m ON true
      LEFT JOIN LATERAL public._vehicle_reached_state(b.vehicle_id, m.id) r ON true
  )
  SELECT c.project_id,
         c.status,
         CASE WHEN c.vehicle_id IS NULL THEN 'manual' ELSE 'history' END,
         CASE
           WHEN c.vehicle_id IS NULL THEN c.vehicle_arrived_on
           ELSE c.reached_on
         END,
         t.eta,
         c.phase_name,
         CASE WHEN c.status = 'ended' THEN c.ended_in END
    FROM calc c
    LEFT JOIN public.vehicle_transport t ON t.vehicle_id = c.vehicle_id
$$;

ALTER FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) IS 'La llegada del vehículo de cada proyecto de repuestos (§8 de docs/repuestos-y-flujos.md), acotada a los ids que se le pasan. status: arrived (hay fecha), passed (el vehículo está en la fase marcada, o más adelante en una fase NO final, sin haberla pisado: llegó sin fecha registrada), ended (terminó en una fase FINAL sin haber pisado nunca la de llegada: no llegó; ended_in trae el nombre de esa fase), pending, unconfigured (ninguna fase marcada). Vehículo vinculado y legible (no en la papelera): la regla es la de _vehicle_reached_state() (docs/flujos-por-origen.md §3.3) contra la fase con counts_as_parts_arrival, y la fecha es la PRIMERA entrada de vehicle_state_history a esa fase, en el día de Bolivia, nunca «esa o una posterior». Externo, purgado o ilegible: la fecha manual part_projects.vehicle_arrived_on. eta = vehicle_transport.eta de un vehículo legible. El requisito project.vehicle_arrived se cumple con arrived o passed, nunca con ended. SECURITY INVOKER: sólo devuelve lo que la RLS de quien llama deja ver; el filtro de la papelera está escrito en el cuerpo (y en _vehicle_reached_state) para que dé lo mismo cuando la llama el evaluador de change_part_item_state (que corre como postgres).';

REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_projects_vehicle_status"("p_project_ids" "uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 3. El texto de un motivo: una función por sentido
-- -----------------------------------------------------------------------------
-- Lo arma la base y lo muestran los lectores tal cual (la cadena, la bandeja, el
-- selector de la ficha, el motivo de un rechazo): no hay una copia en TypeScript que
-- pueda divergir. Funciones puras de sus argumentos: no leen nada, así que pueden tener
-- EXECUTE para authenticated (las llaman lectores INVOKER) sin ser un oráculo.

CREATE FUNCTION "public"."_parts_wait_label"("p_state_name" "text", "p_total" integer, "p_arrived" integer, "p_ended" integer)
RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT 'Repuestos en «' || p_state_name || '» (llegaron ' || p_arrived || ' de ' || p_total
      || CASE WHEN p_ended > 0
              THEN '; ' || p_ended
                   || CASE WHEN p_ended = 1 THEN ' terminó' ELSE ' terminaron' END
                   || ' sin llegar'
              ELSE '' END
      || ')'
$$;

ALTER FUNCTION "public"."_parts_wait_label"("p_state_name" "text", "p_total" integer, "p_arrived" integer, "p_ended" integer) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_parts_wait_label"("p_state_name" "text", "p_total" integer, "p_arrived" integer, "p_ended" integer) IS 'El motivo de una espera de un vehículo a sus repuestos (docs/flujos-por-origen.md §3.4, §3.6): «Repuestos en «Instalado» (llegaron 2 de 3)» y, si alguno terminó sin llegar, «(llegaron 1 de 3; 1 terminó sin llegar)». SÓLO NÚMEROS: nunca descripciones, precios ni proveedores. Pura: no lee nada.';

REVOKE ALL ON FUNCTION "public"."_parts_wait_label"("text", integer, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_parts_wait_label"("text", integer, integer, integer) FROM "anon";
GRANT ALL ON FUNCTION "public"."_parts_wait_label"("text", integer, integer, integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."_parts_wait_label"("text", integer, integer, integer) TO "service_role";

CREATE FUNCTION "public"."_vehicle_wait_label"("p_state_name" "text", "p_status" "text", "p_ended_in" "text")
RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT 'Vehículo en «' || p_state_name || '»'
      || CASE WHEN p_status = 'ended'
              THEN ' (terminó en «' || COALESCE(p_ended_in, '—') || '» sin llegar)'
              ELSE '' END
$$;

ALTER FUNCTION "public"."_vehicle_wait_label"("p_state_name" "text", "p_status" "text", "p_ended_in" "text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_vehicle_wait_label"("p_state_name" "text", "p_status" "text", "p_ended_in" "text") IS 'El motivo de una espera de un repuesto a su vehículo (docs/flujos-por-origen.md §3.3): «Vehículo en «En patio»» y, si el vehículo terminó en una fase final sin pasar por ella, «Vehículo en «En patio» (terminó en «Cancelado» sin llegar)». Pura: no lee nada.';

REVOKE ALL ON FUNCTION "public"."_vehicle_wait_label"("text", "text", "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_wait_label"("text", "text", "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."_vehicle_wait_label"("text", "text", "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_vehicle_wait_label"("text", "text", "text") TO "service_role";

-- -----------------------------------------------------------------------------
-- 4. Un vehículo espera a sus repuestos (§3.4)
-- -----------------------------------------------------------------------------
-- Un repuesto espera a SU vehículo (una entidad); un vehículo espera a SUS repuestos
-- (muchos). Cuentan los repuestos EN CURSO del proyecto vinculado y no cerrado:
-- `surplus_at IS NULL` (el stock ya no es de este vehículo; la misma definición que el aviso
-- de la papelera, B11). De ésos, los `ended` frente a la fase esperada no frenan: no van a
-- llegar nunca. La espera se cumple cuando NINGUNO está `pending`.
--
-- applies = false (sin proyecto, proyecto cerrado o sin repuestos en curso): la espera no
-- aplica y se cumple sin mirar nada. Siempre devuelve UNA fila (es un agregado).
--
-- _vehicle_parts_wait_facts() NO tiene gate: es el cálculo que usa change_vehicle_state(),
-- que corre como DEFINER y tiene que frenar aunque quien mueve el vehículo no lea
-- repuestos. Sólo la llaman funciones DEFINER, así que no tiene EXECUTE para authenticated.

CREATE FUNCTION "public"."_vehicle_parts_wait_facts"("p_vehicle_id" "uuid", "p_part_state_id" "uuid")
RETURNS TABLE ("applies" boolean, "total" integer, "arrived" integer, "ended" integer, "pending" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH s AS (
    SELECT r.status
      FROM public.part_projects p
      JOIN public.part_items i ON i.project_id = p.id AND i.surplus_at IS NULL
      CROSS JOIN LATERAL public._part_item_reached_state(i.id, p_part_state_id) r
     WHERE p.vehicle_id = p_vehicle_id
       AND p.closed_at IS NULL
  )
  SELECT count(*) > 0,
         count(*)::integer,
         (count(*) FILTER (WHERE s.status IN ('arrived', 'passed')))::integer,
         (count(*) FILTER (WHERE s.status = 'ended'))::integer,
         (count(*) FILTER (WHERE s.status = 'pending'))::integer
    FROM s
$$;

ALTER FUNCTION "public"."_vehicle_parts_wait_facts"("p_vehicle_id" "uuid", "p_part_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_vehicle_parts_wait_facts"("p_vehicle_id" "uuid", "p_part_state_id" "uuid") IS 'La cuenta de una espera de un vehículo a sus repuestos (docs/flujos-por-origen.md §3.4): de los repuestos EN CURSO (surplus_at IS NULL) del proyecto no cerrado de p_vehicle_id, cuántos llegaron a la fase p_part_state_id (arrived o passed), cuántos terminaron sin llegar (ended: no frenan) y cuántos siguen pendientes. applies = false si el vehículo no tiene proyecto, está cerrado o no tiene repuestos en curso: la espera no aplica. Una sola fila. SIN GATE: es el cálculo de change_vehicle_state() (DEFINER, que tiene que frenar aunque quien mueve no lea repuestos); por eso sólo la llaman funciones DEFINER y authenticated no tiene EXECUTE. Los lectores usan _vehicle_parts_wait() y vehicle_waits(), con el gate de quien mira.';

REVOKE ALL ON FUNCTION "public"."_vehicle_parts_wait_facts"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_parts_wait_facts"("uuid", "uuid") FROM "anon";
REVOKE ALL ON FUNCTION "public"."_vehicle_parts_wait_facts"("uuid", "uuid") FROM "authenticated";
GRANT ALL ON FUNCTION "public"."_vehicle_parts_wait_facts"("uuid", "uuid") TO "service_role";

-- La misma cuenta CON el gate de quien mira lo que espera (`logistics.read.all` o
-- can_access_vehicle_logistics, que ya incluye la primera): sin él, cero filas. La llaman
-- los lectores SECURITY INVOKER de la cadena (logistics_chain_summary,
-- logistics_inbox_facts), así que tiene EXECUTE para authenticated; y aun así no es un
-- oráculo de repuestos para cualquiera: devuelve sólo números y sólo de un vehículo que
-- quien llama puede ver (la lección de A5b-fix, docs/DECISIONES.md).

CREATE FUNCTION "public"."_vehicle_parts_wait"("p_vehicle_id" "uuid", "p_part_state_id" "uuid")
RETURNS TABLE ("applies" boolean, "total" integer, "arrived" integer, "ended" integer, "pending" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT f.applies, f.total, f.arrived, f.ended, f.pending
    FROM public._vehicle_parts_wait_facts(p_vehicle_id, p_part_state_id) f
   WHERE public.can_access_vehicle_logistics(p_vehicle_id)
$$;

ALTER FUNCTION "public"."_vehicle_parts_wait"("p_vehicle_id" "uuid", "p_part_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_vehicle_parts_wait"("p_vehicle_id" "uuid", "p_part_state_id" "uuid") IS '_vehicle_parts_wait_facts() con el gate de quien mira (can_access_vehicle_logistics: logistics.read.all, o un vehículo de un lead suyo o que él registró): sin el gate, cero filas. La usan los lectores SECURITY INVOKER de la cadena y de la bandeja para contar una espera como bloqueo sin leer repuestos ajenos: devuelve sólo números. docs/flujos-por-origen.md §3.4, §3.6.';

REVOKE ALL ON FUNCTION "public"."_vehicle_parts_wait"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_vehicle_parts_wait"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_vehicle_parts_wait"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_vehicle_parts_wait"("uuid", "uuid") TO "service_role";

-- -----------------------------------------------------------------------------
-- 5. Los lectores: vehicle_waits (por vehículo) y part_project_waits (por proyecto)
-- -----------------------------------------------------------------------------
-- vehicle_waits(): por cada vehículo de la lista (acotada a los ids de la página) y por
-- cada espera configurada que APLICA, la fase que la lleva, la fase esperada, si bloquea,
-- los números y el texto. Es lo que muestran «Falta …» en la cadena, el selector de fase de
-- la ficha, la bandeja, el avance en lote y el dashboard. SECURITY DEFINER, porque lee
-- repuestos ajenos a quien mira; el gate es el de _vehicle_parts_wait. Lee `vehicles` y filtra
-- `deleted_at` en el cuerpo (trash-readers.ts: `filtra`). Una espera que no aplica no
-- devuelve fila: el lector la lee como «cumplida».

CREATE FUNCTION "public"."vehicle_waits"("p_vehicle_ids" "uuid"[])
RETURNS TABLE (
  "vehicle_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "total" integer,
  "arrived" integer,
  "ended" integer,
  "pending" integer,
  "label" "text"
)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT v.id,
         r.id,
         r.state_id,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         public._parts_wait_label(ps.name, f.total, f.arrived, f.ended)
    FROM public.vehicles v
    JOIN public.vehicle_state_requirements r ON r.kind = 'wait'
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._vehicle_parts_wait_facts(v.id, r.wait_part_state_id) f
   WHERE v.id = ANY (COALESCE(p_vehicle_ids, ARRAY[]::uuid[]))
     AND v.deleted_at IS NULL
     AND f.applies
     AND public.can_access_vehicle_logistics(v.id)
   -- El orden de las esperas de una misma fase es el de la base (el de `string_agg … order by
   -- ps.name` de change_vehicle_state): los lectores de TypeScript lo conservan, no lo reordenan.
   ORDER BY v.id, r.state_id, ps.name, r.id
$$;

ALTER FUNCTION "public"."vehicle_waits"("p_vehicle_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_waits"("p_vehicle_ids" "uuid"[]) IS 'Las esperas de los vehículos que se le pasan a sus repuestos (docs/flujos-por-origen.md §3.4, §3.6): por vehículo y por requisito kind = wait que APLICA (el vehículo tiene un proyecto abierto con repuestos en curso), la fase que lleva la espera (state_id), la fase de repuestos esperada, si bloquea, los números (total de repuestos en curso, llegaron, terminaron sin llegar, pendientes) y el texto del motivo. Se cumple cuando pending = 0. SÓLO NÚMEROS: nunca descripciones, precios ni proveedores. Una espera que no aplica no devuelve fila. SECURITY DEFINER porque lee repuestos ajenos a quien mira; gate: can_access_vehicle_logistics del vehículo (logistics.read.all, o un vehículo de un lead suyo o que él registró): sin él, ninguna fila. Acotada a los ids que se le pasan (CLAUDE.md, «Acotar una query de seguimiento…»). No lee vehículos en la papelera.';

REVOKE ALL ON FUNCTION "public"."vehicle_waits"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_waits"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_waits"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_waits"("uuid"[]) TO "service_role";

-- Del lado de los repuestos: un proyecto espera a SU vehículo. Cero filas = no aplica
-- (externo, venta suelta, vehículo ilegible o en la papelera). INVOKER: un lector de
-- repuestos (parts.project.read) ya lee vehículos, su historial y sus fases (RyF §8), así
-- que no hace falta ninguna política nueva ni una función DEFINER (§3.6).

CREATE FUNCTION "public"."_project_vehicle_wait"("p_project_id" "uuid", "p_vehicle_state_id" "uuid")
RETURNS TABLE ("status" "text", "ended_in" "text")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT r.status, r.ended_in
    FROM public.part_projects p
   CROSS JOIN LATERAL public._vehicle_reached_state(p.vehicle_id, p_vehicle_state_id) r
   WHERE p.id = p_project_id
     AND p.vehicle_id IS NOT NULL
$$;

ALTER FUNCTION "public"."_project_vehicle_wait"("p_project_id" "uuid", "p_vehicle_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."_project_vehicle_wait"("p_project_id" "uuid", "p_vehicle_state_id" "uuid") IS 'Si el vehículo del proyecto p_project_id llegó a la fase p_vehicle_state_id de USA (docs/flujos-por-origen.md §3.3): status y ended_in de _vehicle_reached_state(). Cero filas = la espera NO APLICA y se cumple sin mirar nada: el proyecto no existe, es externo o de venta suelta (sin vehicle_id), o su vehículo no se puede leer (papelera o purgado). La usan change_part_item_state (DEFINER, que ve todo) y part_project_waits. SECURITY INVOKER.';

REVOKE ALL ON FUNCTION "public"."_project_vehicle_wait"("uuid", "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."_project_vehicle_wait"("uuid", "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."_project_vehicle_wait"("uuid", "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."_project_vehicle_wait"("uuid", "uuid") TO "service_role";

CREATE FUNCTION "public"."part_project_waits"("p_project_ids" "uuid"[])
RETURNS TABLE (
  "project_id" "uuid",
  "requirement_id" "uuid",
  "state_id" "uuid",
  "wait_state_id" "uuid",
  "wait_state_name" "text",
  "is_blocking" boolean,
  "status" "text",
  "ended_in" "text",
  "label" "text"
)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT p.id,
         r.id,
         r.state_id,
         r.wait_vehicle_state_id,
         vs.name,
         r.is_blocking,
         w.status,
         w.ended_in,
         public._vehicle_wait_label(vs.name, w.status, w.ended_in)
    FROM public.part_projects p
    JOIN public.part_state_requirements r ON r.kind = 'wait'
    JOIN public.vehicle_states vs ON vs.id = r.wait_vehicle_state_id
   CROSS JOIN LATERAL public._project_vehicle_wait(p.id, r.wait_vehicle_state_id) w
   WHERE p.id = ANY (COALESCE(p_project_ids, ARRAY[]::uuid[]))
$$;

ALTER FUNCTION "public"."part_project_waits"("p_project_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."part_project_waits"("p_project_ids" "uuid"[]) IS 'Las esperas de los proyectos de repuestos que se le pasan a SU vehículo (docs/flujos-por-origen.md §3.3): por proyecto y por requisito kind = wait de las fases de repuestos que APLICA (el proyecto tiene un vehículo que se puede leer), la fase de repuestos que la lleva (state_id), la fase de USA esperada, si bloquea, el estado de «llegó» (arrived, passed, ended, pending; cumplen arrived y passed) y el texto del motivo. Una espera que no aplica no devuelve fila. SECURITY INVOKER: la RLS de quien llama recorta proyectos y vehículos. Acotada a los ids que se le pasan.';

REVOKE ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."part_project_waits"("uuid"[]) TO "service_role";

-- -----------------------------------------------------------------------------
-- 6. La rama de espera en lo que ya existe: SÓLO INSERCIONES (§10.3)
-- -----------------------------------------------------------------------------
-- Cada función parte de su cuerpo vigente en `main` y recibe sólo líneas nuevas:
-- flow-waits-evaluation-bodies.test.ts fija que ninguna línea vigente cambió ni se movió, y
-- que lo agregado es exactamente la lista literal de ese archivo. Los cuerpos vigentes:
-- change_vehicle_state, 20261003180000 (R2); change_part_item_state, 20261002290000 (B6);
-- logistics_chain_summary y logistics_inbox_facts, 20261001160000 (A5b).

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
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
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
  'Mueve un vehículo a una fase, validando auth/bloqueo, destino activo, transición configurada, rol, y los requisitos bloqueantes del destino: documentos (cantidad y formato vía allowed_mime_types/min_files/max_files) y datos (kind = ''field'', vía _vehicle_field_is_set()). Gate de rol: owner/admin siempre; desde R2, también quien tenga la clave logistics.state.transition.any (a quien la tiene no se le aplica la lista de la fase ni la de la transición; el grafo y los requisitos sí); si no, el enum coalesce(transición.allowed_roles, fase.allowed_roles) o, desde A7, un rol adicional REAL (user_roles de auth.uid()) concedido en vehicle_state_transition_allowed_roles si la transición tiene lista propia, si no en vehicle_state_allowed_roles de la fase destino. La clave y A7 miran los roles reales, no la perspectiva. Con las tablas puente vacías y la clave sólo en owner/admin la matriz es idéntica a la de antes de A7, mensajes y SQLSTATE incluidos. Historial, auditoría y notificación igual que antes. docs/repuestos-y-flujos.md §2.2 (A5b), §4.2 (A7); docs/flujos-por-origen.md §6.2 (R2). E2 (docs/flujos-por-origen.md §3.2, §3.4): además evalúa las esperas bloqueantes del destino (kind = wait) a repuestos, con la cuenta SIN gate de _vehicle_parts_wait_facts(): un repuesto en curso del proyecto del vehículo que siga pendiente de llegar a la fase esperada frena con «Faltan esperas obligatorias…» (sólo números). Va antes de los tres mensajes de documentos y datos, que no cambian: sin esperas sin cumplir el mensaje es el de siempre, byte a byte. La clave logistics.state.transition.any no salta una espera.';

REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text") TO "service_role";

CREATE OR REPLACE FUNCTION "public"."change_part_item_state"(
  "p_item_id" "uuid",
  "p_to_state_id" "uuid",
  "p_note" "text" DEFAULT NULL::"text",
  "p_expected_state_id" "uuid" DEFAULT NULL::"uuid"
) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item           public.part_items;
  v_dest           public.part_states;
  v_from_name      text;
  v_note           text := nullif(btrim(coalesce(p_note, '')), '');
  v_missing_docs   text;
  v_missing_fields text;
  v_missing_waits  text;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('parts.item.advance') then
    raise exception 'No tenés permiso para mover repuestos de fase.'
      using errcode = '42501';
  end if;

  -- El candado de fila va ANTES de mirar la fase: dos movimientos del mismo ítem
  -- se serializan acá, y el segundo relee el ítem ya movido.
  select * into v_item from public.part_items where id = p_item_id for update;
  if not found then
    raise exception 'Repuesto no encontrado';
  end if;

  -- PT409 (HTTP 409): otro movimiento (u otra pestaña) ganó. NO es 40001:
  -- PostgREST reintenta toda transacción que termina en 40001 y un
  -- p_expected_state_id viejo no se resuelve solo (la petición quedaba colgada
  -- 60 s). Ver la cabecera de esta migración.
  if p_expected_state_id is not null
     and v_item.current_state_id is distinct from p_expected_state_id then
    raise exception
      'El repuesto cambió en otra pestaña o por otra persona mientras lo movías: ya no está en la fase que veías. Recargá para ver su fase actual.'
      using errcode = 'PT409';
  end if;

  select * into v_dest from public.part_states where id = p_to_state_id;
  if not found then
    raise exception 'Estado destino no encontrado';
  end if;

  if not v_dest.is_active then
    raise exception 'El estado "%" está inactivo y ya no puede usarse como destino', v_dest.name;
  end if;

  if not exists (
    select 1
      from public.part_state_transitions t
     where t.from_state_id = v_item.current_state_id
       and t.to_state_id = p_to_state_id
  ) then
    raise exception 'Transición no permitida entre esos estados';
  end if;

  -- Roles de la fase destino (§4.3). Sin filas = cualquiera con la clave; con
  -- filas = además uno de esos roles, SIN exención por dueño ni admin.
  if exists (select 1 from public.part_state_allowed_roles g where g.state_id = p_to_state_id)
     and not exists (
       select 1
         from public.part_state_allowed_roles g
         join public.user_roles ur on ur.role_id = g.role_id
        where g.state_id = p_to_state_id
          and ur.user_id = auth.uid()
     ) then
    raise exception 'Tu rol no tiene permiso para mover repuestos hasta "%"', v_dest.name
      using errcode = '42501';
  end if;

  -- Requisitos bloqueantes del destino (§2.2): sólo al ENTRAR a la fase.
  --
  -- DOCUMENTOS (B6) — la cuenta real, con las MISMAS reglas que
  -- change_vehicle_state (A5b): un requisito se cumple si la cantidad de
  -- archivos APROBADOS, VIVOS, del tipo pedido y de un formato admitido está entre
  -- min_files y max_files. Subido-sin-aprobar no cuenta; pasarse del tope también
  -- deja el requisito sin cumplir. Un archivo con mime_type NULL cuenta para
  -- CUALQUIER lista de formatos: no se lo excluye por falta de dato, sólo si su
  -- mime_type está presente Y no está en la lista.
  with doc_reqs as (
    select req.id, req.min_files, req.max_files, req.allowed_mime_types,
           dt.name as doc_name,
           count(pd.id) filter (
             where pd.status = 'approved' and pd.deleted_at is null
               and (req.allowed_mime_types is null
                    or pd.mime_type is null
                    or pd.mime_type = any(req.allowed_mime_types))
           ) as n_matching
      from public.part_state_requirements req
      join public.part_document_types dt on dt.id = req.document_type_id
      left join public.part_item_documents pd
             on pd.item_id = p_item_id
            and pd.document_type_id = req.document_type_id
     where req.state_id = p_to_state_id
       and req.is_blocking
       and req.kind = 'document'
     group by req.id, req.min_files, req.max_files, req.allowed_mime_types, dt.name
  )
  select string_agg(
           doc_name || case
             -- Misma prioridad que en vehículos cuando varias faltas aplican a la
             -- vez: tope excedido, después formato, después cantidad.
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

  -- DATOS — el catálogo pone la etiqueta; una clave que ya no está en él no
  -- bloquea (no hay etiqueta ni rama que la evalúe).
  select string_agg(cat.label, ', ' order by cat.label)
    into v_missing_fields
    from public.part_state_requirements req
    join public._part_state_requirement_fields() cat on cat.field_key = req.field_key
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'field'
     and not public._part_item_field_is_set(p_item_id, req.field_key);

  -- ESPERAS (E2, docs/flujos-por-origen.md §3.2, §3.3): el destino puede esperar a una fase
  -- de USA. Se cumple cuando el vehículo del proyecto de este repuesto LLEGÓ a ella (la
  -- regla común de _vehicle_reached_state: entró alguna vez, está en ella o más adelante
  -- en una fase no final; terminar en una final sin pasar por ella NO es llegar). No aplica
  -- —se cumple sin mirar nada— si el proyecto es externo, es una venta suelta o su
  -- vehículo ya no se puede leer (papelera o purgado). Corre como DEFINER y ve todo.
  -- Va ANTES de los tres mensajes de siempre, que no cambian.
  select string_agg(
           public._vehicle_wait_label(vs.name, w.status, w.ended_in),
           ', ' order by vs.name
         )
    into v_missing_waits
    from public.part_state_requirements req
    join public.vehicle_states vs on vs.id = req.wait_vehicle_state_id
   cross join lateral public._project_vehicle_wait(v_item.project_id, req.wait_vehicle_state_id) w
   where req.state_id = p_to_state_id
     and req.is_blocking
     and req.kind = 'wait'
     and w.status in ('pending', 'ended');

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

  select name into v_from_name from public.part_states where id = v_item.current_state_id;

  update public.part_items
     set current_state_id = p_to_state_id, updated_by = auth.uid()
   where id = p_item_id;

  insert into public.part_item_state_history
    (item_id, from_state_id, to_state_id, changed_by, note)
  values
    (p_item_id, v_item.current_state_id, p_to_state_id, auth.uid(), v_note);

  insert into public.audit_logs
    (action, actor_id, target_table, target_id, old_data, new_data)
  values (
    'part_item_state_changed', auth.uid(), 'part_items', p_item_id,
    jsonb_build_object('state_id', v_item.current_state_id, 'state_name', v_from_name),
    jsonb_build_object('state_id', p_to_state_id, 'state_name', v_dest.name,
                       'note', v_note, 'project_id', v_item.project_id)
  );
end;
$$;

ALTER FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") IS 'Mueve UN repuesto a otra fase del flujo de repuestos. Secuencia de §2.2 con los códigos de change_vehicle_state (destino inexistente, inactivo, transición inexistente y requisitos: los mismos mensajes, P0001): sesión y bloqueo; parts.item.advance (42501); el ítem FOR UPDATE; p_expected_state_id distinto de la fase actual (PT409, sin escribir nada); destino activo; transición actual → destino; roles de la fase destino SIN exención por dueño/admin (42501); requisitos bloqueantes del destino (documentos: la cuenta de archivos aprobados, vivos y de formato admitido de part_item_documents entre min_files y max_files, con las mismas reglas que change_vehicle_state — un mime_type NULL cuenta —; datos: _part_item_field_is_set). Después, en la misma transacción: UPDATE de current_state_id, part_item_state_history con la nota y auditoría part_item_state_changed. Sin notificación (§13). Es la única puerta: authenticated no tiene GRANT UPDATE sobre current_state_id ni escritura en el historial. Gate: parts.item.advance. docs/repuestos-y-flujos.md §2.2, §4.3, §6.8. E2 (docs/flujos-por-origen.md §3.2, §3.3): además evalúa las esperas bloqueantes del destino (kind = wait) a una fase de USA: el vehículo del proyecto del repuesto tiene que haber llegado a ella (_vehicle_reached_state); no aplica a un proyecto externo, de venta suelta o con el vehículo ilegible. Va antes de los tres mensajes de documentos y datos, que no cambian. change_part_items_state la llama por ítem, así que el lote la evalúa igual.';

REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."change_part_item_state"("p_item_id" "uuid", "p_to_state_id" "uuid", "p_note" "text", "p_expected_state_id" "uuid") TO "service_role";

CREATE OR REPLACE FUNCTION public.logistics_chain_summary(
  p_scoped            boolean default true,
  p_q                 text    default null,
  p_min_days          integer default null,
  p_shipment_id       text    default null,
  p_declaration_id    text    default null,
  p_aforo             text[]  default null,
  p_pending_docs_only boolean default null,
  p_state_ids         uuid[]  default null
) RETURNS TABLE (
  state_id      uuid,
  vehicle_count bigint,
  blocked_count bigint,
  expected_docs bigint,
  approved_docs bigint
)
LANGUAGE sql STABLE
AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(
             p_scoped, p_q, p_min_days, p_shipment_id,
             p_declaration_id, p_aforo, p_pending_docs_only, p_state_ids) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz: la fase de tablero alcanzable con el menor
    -- sort_order mayor al actual. Espeja lib/next-phase.ts. `to_id` NULL = fin
    -- de la cadena (o sin transición hacia adelante configurada), que NO es lo
    -- mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  reqs as (
    -- El catálogo completo, bloqueantes y no: «lo esperado» es el checklist
    -- entero, igual que computeDocumentProgress, que a propósito no filtra por
    -- is_blocking. Acotado a fases de tablero, que es lo que cubre el
    -- `stateSortOrder` que esa función recibe.
    -- document_type_id is not null (A5a, docs/repuestos-y-flujos.md §2.6):
    -- un requisito `kind = 'field'` no es un documento esperado — contarlo acá
    -- inflaría expected_docs con algo que nunca se aprueba por esta vía.
    select r.id, r.document_type_id, b.sort_order
      from public.vehicle_state_requirements r
      join board b on b.id = r.state_id
     where r.document_type_id is not null
  ),
  approved as (
    -- «Aprobado» = existe ALGÚN documento aprobado y no borrado de ese tipo.
    -- Predicado único del progreso documental (lib/document-progress.ts) y el
    -- mismo que valida change_vehicle_state(). Una re-subida encima de un
    -- aprobado no des-aprueba lo ya revisado.
    -- ⚠ Qué documentos entran acá lo decide la RLS de vehicle_documents, o sea
    -- `has_permission('logistics.read.all') OR can_access_vehicle_logistics()`,
    -- porque estas funciones son SECURITY INVOKER. Para un asesor ese conjunto
    -- NO es idéntico al de logistics_vehicles_scoped: la vista tiene la rama
    -- `created_by = auth.uid()` y can_access_vehicle_logistics() no (§E.3 del
    -- rediseño). Un vehículo que el asesor registró pero cuyo lead no le
    -- pertenece quedaría dentro de sus filas y fuera de sus documentos, y
    -- contaría 0 aprobados. Hoy es inalcanzable —el layout de (logistica) no
    -- deja entrar a ningún asesor— y unificar los dos conjuntos es una
    -- decisión de proyecto, no un parche acá; queda medido en
    -- scripts/verify-chain-scale.ts.
    select vd.vehicle_id, vd.document_type_id
      from public.vehicle_documents vd
     where vd.status = 'approved'
       and vd.deleted_at is null
       and vd.vehicle_id in (select v.vehicle_id from veh v)
     group by vd.vehicle_id, vd.document_type_id
  ),
  cover as (
    -- Un requisito de la etapa S cuenta para el vehículo V si
    -- `S.sort_order <= sort_order del estado actual de V`. Se cuenta POR FILA
    -- de requisito y no por tipo distinto: dos filas del mismo document_type
    -- en fases distintas suman dos, exactamente como el `for` de
    -- computeDocumentProgress. El `join board` deja afuera a los vehículos en
    -- estado jubilado, que dan 0/0 a propósito (la UI lo pinta «—»).
    select v.vehicle_id as cover_vehicle_id,
           count(rq.id)        as expected,
           count(a.vehicle_id) as approved
      from veh v
      join board bs on bs.id = v.vehicle_state_id
      left join reqs rq on rq.sort_order <= bs.sort_order
      left join approved a
             on a.vehicle_id = v.vehicle_id
            and a.document_type_id = rq.document_type_id
     group by v.vehicle_id
  ),
  blocked as (
    -- «Bloqueado» = no puede avanzar al destino del camino feliz porque le
    -- falta un requisito BLOQUEANTE de ESE destino. Es el mismo orden de
    -- validación que change_vehicle_state() y el mismo criterio que
    -- computeTransitionBlock(), así que el conteo del encabezado de grupo y el
    -- motivo que muestra cada fila son el mismo número. A5b: se evalúa tanto
    -- un documento (existencia, no cantidad/formato) como un dato
    -- (_vehicle_field_is_set()).
    select v.vehicle_id as blocked_vehicle_id
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id
     where np.to_id is not null
       and (
         exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.document_type_id is not null
              and not exists (
                select 1
                  from public.vehicle_documents vd
                 where vd.vehicle_id = v.vehicle_id
                   and vd.document_type_id = r.document_type_id
                   and vd.status = 'approved'
                   and vd.deleted_at is null))
         or exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.kind = 'field'
              and not public._vehicle_field_is_set(v.vehicle_id, r.field_key))
         -- E2 (docs/flujos-por-origen.md §3.2, §3.4): una espera bloqueante a repuestos sin
         -- cumplir también bloquea. La cuenta es la de _vehicle_parts_wait (con el gate de
         -- quien mira, sólo números); una espera que no aplica no devuelve fila.
         or exists (
           select 1
             from public.vehicle_state_requirements r
            where r.state_id = np.to_id
              and r.is_blocking
              and r.kind = 'wait'
              and exists (
                select 1
                  from public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w
                 where w.applies and w.pending > 0))
       )
  )
  select
    g.group_state_id                     as state_id,
    count(*)::bigint                     as vehicle_count,
    count(bl.blocked_vehicle_id)::bigint as blocked_count,
    coalesce(sum(c.expected), 0)::bigint as expected_docs,
    coalesce(sum(c.approved), 0)::bigint as approved_docs
  from (
    select v.vehicle_id,
           case when exists (select 1 from board b where b.id = v.vehicle_state_id)
                then v.vehicle_state_id
           end as group_state_id
      from veh v
  ) g
  left join cover   c  on c.cover_vehicle_id    = g.vehicle_id
  left join blocked bl on bl.blocked_vehicle_id = g.vehicle_id
  group by g.group_state_id;
$$;

ALTER FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) IS
'Agregado por fase de la pantalla «La cadena» (/logistica/cadena): por cada fase logistica, cuantos vehiculos hay, cuantos no pueden avanzar por un documento o dato bloqueante del destino siguiente, y el aprobados/esperados de documentacion. Una fila con state_id NULL agrupa los vehiculos en fase jubilada («Fuera de la cadena», §E.1). Una fase sin vehiculos NO devuelve fila: el llamante completa los ceros con el catalogo, que ya tiene.

POR QUE EXISTE: getDocumentCoverage listaba hasta 500 vehiculos y preguntaba sus documentos con .in(vehicle_id, <500 uuids>) — ~18,5 KB de URL contra un techo medido de 208 uuids (209 dan 414 Request-URI Too Large; el limite es el buffer de ~8 KiB de la linea de request de nginx dentro de Kong, no nada de PostgREST). El tope de 500 era inalcanzable y scanTruncated avisaba de un recorte que nunca ocurria. Un .rpc() viaja por POST con los argumentos en el body, asi que la request pasa a ser de tamano constante y el techo deja de estar en el camino. Ademas el conteo pasa a ser exacto a cualquier N: no hay cota que avisar.

SECURITY INVOKER, como logistics_chain_scope(), de donde saca el conjunto — ver el COMMENT de esa funcion para la regla de DEFINER de este repo y para por que el ambito es un booleano.

La agrupacion es por FASE ACTUAL del vehiculo. logistics_document_coverage() descompone los mismos vehiculos por ETAPA EXIGIDA, que es otra pregunta; los totales coinciden, las filas no.

A5a (docs/repuestos-y-flujos.md §2, §12): reqs filtra document_type_id is not null — un requisito kind = ''field'' no es un documento esperado, no infla expected_docs. A5b: blocked tambien cuenta un requisito kind = ''field'' bloqueante no satisfecho (via _vehicle_field_is_set()), ademas del de documento de siempre (existencia, no cantidad/formato — ese detalle solo lo evalua change_vehicle_state()). E2 (docs/flujos-por-origen.md §3.2, §3.4): blocked tambien cuenta una espera bloqueante a repuestos sin cumplir (un repuesto en curso del proyecto del vehiculo, pendiente de llegar a la fase esperada), con la cuenta de _vehicle_parts_wait() — gate de quien mira, solo numeros —, ademas del documento y el dato de siempre.';

REVOKE ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_summary(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.logistics_inbox_facts(
  p_scoped        boolean default true,
  p_today         date    default current_date,
  p_eta_warn_days integer default 3
) RETURNS TABLE (
  vehicle_id             uuid,
  lot                    text,
  name                   text,
  state_id               uuid,
  state_name             text,
  state_color            text,
  state_entered_at       timestamptz,
  in_chain               boolean,
  has_next               boolean,
  next_state_id          uuid,
  next_state_name        text,
  missing_blocking_docs  text[],
  is_blocked             boolean,
  customs_overdue        boolean,
  customs_declaration_id uuid,
  customs_dui_number     text,
  customs_tax_due_date   date,
  shipment_pending       boolean,
  shipment_id            uuid,
  shipment_reference     text,
  shipment_eta           timestamptz
)
LANGUAGE sql STABLE
AS $$
  with veh as (
    select s.vehicle_id, s.vehicle_state_id
      from public.logistics_chain_scope(p_scoped) s
  ),
  board as (
    select vs.id, vs.sort_order
      from public.vehicle_states vs
     where vs.is_logistics_phase and vs.is_active and not vs.is_final
  ),
  next_phase as (
    -- Destino del camino feliz. Es EL MISMO CTE que logistics_chain_summary(),
    -- que a su vez espeja lib/next-phase.ts (`nextBoardPhase`): la fase de
    -- tablero alcanzable con el menor sort_order mayor al actual, desempatada
    -- por id. G6 comparte esta resolución con G4, no la forkea.
    -- `to_id` NULL = fin de la cadena, que NO es lo mismo que estar bloqueado.
    select b.id as from_id,
           ( select t.id
               from public.vehicle_state_transitions tr
               join board t on t.id = tr.to_state_id
              where tr.from_state_id = b.id
                and t.sort_order > b.sort_order
              order by t.sort_order, t.id
              limit 1 ) as to_id
      from board b
  ),
  tax as (
    -- El estado de pago de cada declaración visible, TAL CUAL lo decide G8.
    -- SECURITY INVOKER en las dos puntas, así que la RLS de
    -- customs_declaration_vehicles y vehicle_expenses recorta sola: el asesor
    -- ve SU denominador, con la misma definición que recorta sus filas.
    select s.declaration_id, s.status
      from public.logistics_customs_tax_status() s
  ),
  missing as (
    -- Los requisitos BLOQUEANTES del destino que no tienen un documento
    -- aprobado y no borrado. `r.is_blocking` es lo que garantiza que los 5
    -- requisitos que sembró G3 —todos is_blocking = false— no puedan mandar a
    -- nadie al grupo de bloqueados: no llegan hasta acá.
    -- Mismo criterio y mismo orden de validación que change_vehicle_state() y
    -- que computeTransitionBlock(), así que el conteo del encabezado y el
    -- motivo que muestra la fila son el mismo hecho.
    select v.vehicle_id as mv_id,
           array_agg(dt.name order by dt.name) as docs
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking
      join public.document_types dt on dt.id = r.document_type_id
     where not exists (
             select 1
               from public.vehicle_documents vd
              where vd.vehicle_id = v.vehicle_id
                and vd.document_type_id = r.document_type_id
                and vd.status = 'approved'
                and vd.deleted_at is null)
     group by v.vehicle_id
  ),
  -- E2 (docs/flujos-por-origen.md §3.2, §3.4): las esperas bloqueantes del destino a
  -- repuestos, no cumplidas. La cuenta es la de _vehicle_parts_wait (gate de quien mira, sólo
  -- números) y la etiqueta la de _parts_wait_label; una espera que no aplica no devuelve fila.
  missing_waits as (
    select v.vehicle_id as mv_id,
           array_agg(public._parts_wait_label(ps.name, w.total, w.arrived, w.ended) order by ps.name) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'wait'
      join public.part_states ps on ps.id = r.wait_part_state_id
     cross join lateral public._vehicle_parts_wait(v.vehicle_id, r.wait_part_state_id) w
     where w.applies and w.pending > 0
     group by v.vehicle_id
  ),
  -- A5b: requisitos de dato bloqueantes del destino, no satisfechos. El
  -- `missing` de arriba ya deja afuera una fila `kind = 'field'` por su
  -- INNER JOIN a document_types (document_type_id NULL nunca matchea) —
  -- este CTE es el complemento que SÍ la evalúa.
  missing_fields as (
    select v.vehicle_id as mv_id,
           array_agg(cat.label order by cat.label) as labels
      from veh v
      join next_phase np on np.from_id = v.vehicle_state_id and np.to_id is not null
      join public.vehicle_state_requirements r on r.state_id = np.to_id and r.is_blocking and r.kind = 'field'
      join public._vehicle_state_requirement_fields() cat on cat.field_key = r.field_key
     where not public._vehicle_field_is_set(v.vehicle_id, r.field_key)
     group by v.vehicle_id
  )
  select
    lv.id,
    lv.lot,
    lv.name,
    lv.current_state_id,
    vs.name,
    vs.color,
    lv.state_entered_at,
    (b.id is not null)                                      as in_chain,
    (np.to_id is not null)                                  as has_next,
    np.to_id,
    nb.name,
    coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])
                                                          || coalesce(mw.labels, '{}'::text[])
                                                             as missing_blocking_docs,
    (cardinality(coalesce(m.docs, '{}'::text[]) || coalesce(mf.labels, '{}'::text[])) > 0)
    or cardinality(coalesce(mw.labels, '{}'::text[])) > 0
                                                             as is_blocked,
    -- «Vencido en aduana»: vencido o venciendo hoy, Y TODAVÍA SIN PAGAR.
    --
    -- La condición de «pagada» NO se escribe acá: sale del `case` de
    -- logistics_customs_tax_status(), que es su único lugar en el proyecto
    -- (G8). Repetir el predicado sería la segunda definición que esa función
    -- existe para evitar, y es exactamente lo que producía el bug: la Bandeja
    -- metía en «Vencido en aduana» una DUI que /logistica/declaraciones pinta
    -- «Pagado el …» y que el badge de la sidebar ya no contaba.
    --
    -- El `<= p_today` se CONSERVA y es a propósito distinto del `< p_today` de
    -- logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja
    -- incluye además las que vencen hoy —todavía se puede hacer algo—.
    --
    -- coalesce(..., 'sin-pago') no es defensa cosmética: si una declaración no
    -- llegara a la función de arriba, el vehículo tiene que seguir apareciendo.
    -- Una DUI nunca se marca pagada por ausencia de dato.
    (cd.tax_due_date is not null
     and cd.tax_due_date <= p_today
     and coalesce(t.status, 'sin-pago') <> 'pagado')        as customs_overdue,
    cd.id,
    cd.dui_number,
    cd.tax_due_date,
    -- «Embarque por cerrar»: sin arribo confirmado y con la ETA ya dentro del
    -- plazo de aviso. Es el predicado de la rama `eta` de
    -- getUpcomingDeadlines() (`.is('arrived_at', null)` + la ventana
    -- logistics_eta_warn_days de app_settings), resuelto por VEHÍCULO en vez de
    -- por embarque, y sin su ventana hacia atrás de 30 días: recortar el pasado
    -- escondería justamente los embarques que más tarde llevan.
    -- La ETA se lleva al calendario de Bolivia antes de comparar, igual que
    -- boliviaDateKey() en TypeScript.
    (sh.id is not null
     and sh.arrived_at is null
     and sh.eta is not null
     and (sh.eta at time zone 'America/La_Paz')::date <= p_today + p_eta_warn_days)
                                                            as shipment_pending,
    sh.id,
    sh.reference,
    sh.eta
  from veh v
  join public.logistics_vehicles lv on lv.id = v.vehicle_id
  join public.vehicle_states vs     on vs.id = lv.current_state_id
  left join board b                 on b.id = lv.current_state_id
  left join next_phase np           on np.from_id = lv.current_state_id
  left join public.vehicle_states nb on nb.id = np.to_id
  left join missing m                on m.mv_id = lv.id
  left join missing_fields mf        on mf.mv_id = lv.id
  left join missing_waits mw         on mw.mv_id = lv.id
  left join public.customs_declarations cd on cd.id = lv.active_declaration_id
  left join tax t                          on t.declaration_id = cd.id
  left join public.shipments sh            on sh.id = lv.active_shipment_id;
$$;

ALTER FUNCTION public.logistics_inbox_facts(boolean, date, integer) OWNER TO postgres;

COMMENT ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) IS
'Un renglon por vehiculo de la cadena con los HECHOS que la Bandeja del dia necesita, sin ninguna opinion sobre grupos: la regla de precedencia vive en lib/inbox-buckets.ts y es su unico lugar.

customs_overdue significa VENCIDO O VENCIENDO HOY Y TODAVIA SIN PAGAR. El estado de pago no se calcula aca: sale del case de logistics_customs_tax_status(), que es la unica definicion de «pagada» del proyecto (G8).

El <= p_today es deliberadamente distinto del < p_today de logistics_customs_overdue_count(): el badge cuenta vencidas, la Bandeja incluye tambien las que vencen hoy.

missing_blocking_docs trae documentos Y datos faltantes mezclados (A5b, docs/repuestos-y-flujos.md §2, §12): un requisito kind = ''field'' bloqueante no satisfecho suma su etiqueta (_vehicle_state_requirement_fields().label) a la misma lista, no a una columna aparte — hoy no existe ninguno fuera de una insercion manual, y cuando A6 permita crearlos de verdad, lib/inbox-buckets.ts decide si el label "Subir X" sigue siendo el correcto para un dato.

SECURITY INVOKER, sobre logistics_chain_scope(). Ver el COMMENT de esa funcion y el de logistics_customs_tax_status(). E2 (docs/flujos-por-origen.md §3.2, §3.4): is_blocked y missing_blocking_docs cuentan tambien una espera bloqueante a repuestos sin cumplir, con la etiqueta de _parts_wait_label() («Repuestos en «Instalado» (llegaron 2 de 3)»), despues de los documentos y los datos; la cuenta es la de _vehicle_parts_wait() (gate de quien mira, solo numeros).';

REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) FROM anon;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_inbox_facts(boolean, date, integer) TO service_role;

-- -----------------------------------------------------------------------------
-- 7. Los COMMENT de `kind` y de las dos RPC de alta ya no dicen «nadie la evalúa»
-- -----------------------------------------------------------------------------

-- Las dos RPC de alta de E1 decían «Hasta E2 nadie la evalúa».
COMMENT ON FUNCTION "public"."add_vehicle_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de USA una espera (vehicle_state_requirements, kind = wait) a una fase del flujo de Repuestos y audita state_requirement_created con nombre legible. Autenticado y no bloqueado, gate has_permission(logistics.state_config.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. Desde E2 la evalúa change_vehicle_state (frena al entrar mientras un repuesto en curso del proyecto del vehículo siga pendiente de llegar a la fase esperada) y la cuentan la cadena y la bandeja. docs/flujos-por-origen.md §3.2, §3.4.';
COMMENT ON FUNCTION "public"."add_part_state_wait"("uuid", "uuid", boolean, "text") IS 'Agrega a una fase de Repuestos una espera (part_state_requirements, kind = wait) a una fase del flujo de USA y audita state_requirement_created con nombre legible. Autenticado y no bloqueado, gate has_permission(flows.parts.write) 42501; fase propia o esperada inexistente 23503; la misma espera dos veces en la misma fase 23505. is_blocking nace false. Desde E2 la evalúa change_part_item_state (frena al entrar mientras el vehículo del proyecto no haya llegado a la fase esperada). Gemela de add_vehicle_state_wait. docs/flujos-por-origen.md §3.2, §3.3.';

COMMENT ON COLUMN "public"."vehicle_state_requirements"."kind" IS
  'document: document_type_id manda. field: field_key manda (catálogo: _vehicle_state_requirement_fields()). wait: wait_part_state_id manda — una espera a una fase del flujo de Repuestos (docs/flujos-por-origen.md §3.2); desde E2 la evalúa change_vehicle_state (frena al entrar si un repuesto en curso del proyecto del vehículo sigue pendiente de llegar a esa fase) y la cuentan la cadena y la bandeja.';
COMMENT ON COLUMN "public"."part_state_requirements"."kind" IS
  'document: document_type_id manda. field: field_key manda (catálogo: _part_state_requirement_fields()). wait: wait_vehicle_state_id manda — una espera a una fase del flujo de USA (docs/flujos-por-origen.md §3.2); desde E2 la evalúa change_part_item_state (frena al entrar si el vehículo del proyecto no llegó a esa fase).';

-- -----------------------------------------------------------------------------
-- 8. preview_vehicle_state_changes(): «qué diría la base» ANTES de confirmar
-- -----------------------------------------------------------------------------
-- El selector de fase de la ficha USA ofrecía habilitado un destino con un dato (o ahora una
-- espera) bloqueante, y la base lo rechazaba recién al confirmar. Pasaba cuando quien mira no
-- puede LEER lo que frena —un asesor con el rol adicional que mueve el vehículo, pero que no lo
-- registró ni tiene un lead suyo—: las lecturas de la pantalla pasan por la RLS de quien mira, el
-- vehículo le llega «sin acceso» y no hay nada que mostrar. Una función DEFINER que arme la lista
-- tendría que decidir ella a quién se la da, es decir, copiar el gate de rol de A7 y R2 por tercera
-- vez; y copiar los requisitos, otra.
--
-- Esta función no copia nada: LLAMA a change_vehicle_state(), con la transacción en modo SÓLO
-- LECTURA. Todas las validaciones (sesión, bloqueo, fase destino, transición, gate de rol,
-- documentos, datos, esperas) corren antes de la primera escritura, así que:
--   · si alguna falla, change_vehicle_state levanta SU mensaje, el mismo de siempre, y se lo
--     devuelve tal cual;
--   · si todas pasan, intenta el UPDATE y la base responde 25006 («read_only_sql_transaction»):
--     «habría pasado», se devuelve NULL, y no se escribió NADA (ni el vehículo, ni el historial, ni la
--     auditoría, ni la notificación: ni siquiera versiones muertas de filas, que un sub-bloque
--     revertido sí dejaría).
-- Es el mismo cálculo, con el mismo gate (quien no puede moverlo ve «Tu rol no tiene permiso…»,
-- nada de lo que frena) y los mismos mensajes, por construcción. SECURITY INVOKER: corre con la
-- sesión de quien llama y no concede nada que el movimiento mismo no diga.
--
-- LA FRAGILIDAD, DICHA: depende de que change_vehicle_state NO escriba ni tome un candado de fila
-- antes de terminar de validar (hoy no: la deuda 12 de docs/PLAN.md es justamente que no toma la
-- fila con FOR UPDATE; el día que lo haga, ese `SELECT … FOR UPDATE` daría 25006 antes de validar
-- y esta función diría «pasa» para todo). La sonda flow-waits-evaluation-probe lo mide: un destino
-- bloqueado tiene que devolver SU mensaje, y ese caso se pone rojo.
--
-- La transacción vuelve a su modo: el set_config es local al sub-bloque y la excepción lo deshace.

CREATE FUNCTION "public"."preview_vehicle_state_changes"("p_vehicle_id" "uuid", "p_to_state_ids" "uuid"[])
RETURNS TABLE ("to_state_id" "uuid", "message" "text")
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
declare
  v_to  uuid;
  v_msg text;
begin
  foreach v_to in array coalesce(p_to_state_ids, array[]::uuid[]) loop
    v_msg := null;
    begin
      perform set_config('transaction_read_only', 'on', true);
      perform public.change_vehicle_state(p_vehicle_id, v_to, null);
      -- change_vehicle_state siempre termina escribiendo, así que no se llega acá. Si algún día
      -- no escribiera, este sub-bloque se deshace igual y la respuesta es «habría pasado».
      raise exception 'preview' using errcode = 'RB000';
    exception
      when read_only_sql_transaction then
        v_msg := null;
      when sqlstate 'RB000' then
        v_msg := null;
      when others then
        v_msg := sqlerrm;
    end;
    to_state_id := v_to;
    message := v_msg;
    return next;
  end loop;
end
$$;

ALTER FUNCTION "public"."preview_vehicle_state_changes"("p_vehicle_id" "uuid", "p_to_state_ids" "uuid"[]) OWNER TO "postgres";

COMMENT ON FUNCTION "public"."preview_vehicle_state_changes"("p_vehicle_id" "uuid", "p_to_state_ids" "uuid"[]) IS 'Qué diría change_vehicle_state() si se intentara mover el vehículo a cada fase de p_to_state_ids, SIN moverlo: NULL = habría pasado; si no, el mensaje exacto del rechazo (transición, rol, documentos, datos, esperas). Ejecuta la función real con la transacción en sólo lectura —las validaciones corren antes de la primera escritura— y atrapa el 25006 del UPDATE: mismo cálculo y mismo gate que la base, sin copiarlos, y sin escribir nada. SECURITY INVOKER: con la sesión de quien llama, así que no revela nada que el movimiento mismo no diga (quien no puede moverlo recibe el mensaje del gate de rol y nada de lo que frena). Depende de que change_vehicle_state no escriba ni bloquee filas antes de validar: lo mide la sonda flow-waits-evaluation-probe. docs/flujos-por-origen.md §3.6, §12 (E2).';

REVOKE ALL ON FUNCTION "public"."preview_vehicle_state_changes"("uuid", "uuid"[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."preview_vehicle_state_changes"("uuid", "uuid"[]) FROM "anon";
GRANT ALL ON FUNCTION "public"."preview_vehicle_state_changes"("uuid", "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."preview_vehicle_state_changes"("uuid", "uuid"[]) TO "service_role";

COMMIT;
