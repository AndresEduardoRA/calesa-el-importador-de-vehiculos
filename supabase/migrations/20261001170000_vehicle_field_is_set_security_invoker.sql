-- =============================================================================
-- 20261001170000 — _vehicle_field_is_set(): cierra el oráculo de dato y el
-- hueco de pg_default_acl para anon
-- -----------------------------------------------------------------------------
-- Dos huecos reales en `_vehicle_field_is_set()` tal como la dejó
-- 20261001160000 (A5b) — esta migración los cierra SIN editar esa migración
-- ya aplicada.
--
-- HUECO 1 — `REVOKE ALL … FROM PUBLIC` no le quita EXECUTE a `anon`. Un
-- default-ACL (`pg_default_acl`) que ya apunta a `anon` directamente — no vía
-- `PUBLIC` — le entrega EXECUTE a toda función nueva de `public` en el momento
-- de crearse, y ese `REVOKE … FROM PUBLIC` nunca pasa por ahí (docs/PLAN.md,
-- «pg_default_acl sigue dejando EXECUTE a anon…»). El encabezado de
-- 20261001160000 decía lo contrario («Sí se revoca de anon») — no era cierto:
-- nunca había un `REVOKE … FROM "anon"` explícito en ese archivo. Se corrige
-- acá.
--
-- HUECO 2 — el que de verdad importa. A diferencia de las demás `DEFINER`
-- nuevas de A4/A5a/A5b (`set_state_requirement_blocking`,
-- `remove_state_requirement`, `change_vehicle_state`,
-- `vehicle_transport_contact_name`, `vehicle_transport_contact_options`), que
-- o llaman `assert_authenticated()` + un chequeo de alcance (`has_permission`
-- o `can_access_vehicle_logistics`), o sólo operan sobre la fila que el
-- llamante ya nombró dentro de una transacción ya autorizada,
-- `_vehicle_field_is_set(p_vehicle_id, p_field_key)` no tenía NINGUNO de los
-- dos: es `SECURITY DEFINER` (bypasea RLS), recibe un `p_vehicle_id` arbitrario
-- y no valida alcance. Con `EXECUTE` para `authenticated`, cualquier usuario
-- autenticado — incluso uno sin ningún permiso de logística — podía invocarla
-- directo por RPC para un vehículo cuya logística no puede leer (`vehicle_
-- transport: leer` exige `has_permission('logistics.read.all') OR
-- can_access_vehicle_logistics(vehicle_id)`) y aprender si, por ejemplo, ese
-- vehículo ya tiene naviera cargada. Revisadas las otras 6 funciones nuevas de
-- 20261001130000 a 20261001160000: ninguna más depende sólo de `REVOKE …
-- FROM PUBLIC` sin alguna de las dos defensas de arriba (`enforce_vehicle_
-- state_requirement_shape` es además un trigger — Postgres rechaza invocarla
-- fuera de ese contexto, así que el GRANT a `authenticated` no es una
-- superficie real; `_vehicle_state_requirement_fields()` no lee ninguna tabla,
-- sólo un catálogo fijo en código, misma sensibilidad que `vehicle_states`/
-- `document_types`, ya legibles por cualquier autenticado).
--
-- LA DECISIÓN — SECURITY INVOKER en vez de agregar un chequeo de alcance a
-- mano. Se prefirió por sobre el chequeo de alcance porque acá no hace falta
-- inventar ninguno: `vehicle_transport`/`vehicles` YA tienen el chequeo que
-- hace falta, en su propia RLS (`vehicle_transport: leer` = `has_permission(
-- 'logistics.read.all') OR can_access_vehicle_logistics(vehicle_id)`;
-- `vehicles: leer todos autenticado` = `deleted_at IS NULL`, abierta a
-- cualquier autenticado desde antes de A5b — no es un hueco nuevo). Agregar
-- `assert_authenticated()` + `can_access_vehicle_logistics()` a mano
-- hubiera sido reimplementar en plpgsql una regla que el motor ya aplica solo
-- en SQL si la función deja de bypasear RLS.
--
-- Verificado que los tres llamantes no cambian de resultado con INVOKER:
--   · `change_vehicle_state()` es `SECURITY DEFINER` (dueño `postgres`): una
--     función `SECURITY DEFINER` corre con el rol EFECTIVO de su dueño
--     durante toda su ejecución, incluidas las funciones INVOKER que llama
--     desde adentro — `postgres` bypasea RLS por ser superusuario, así que
--     nada cambia ahí.
--   · `logistics_chain_summary()`/`logistics_inbox_facts()` son `SECURITY
--     INVOKER` desde que nacieron (G4/G6) y arman su CTE `veh` con
--     `logistics_chain_scope()`, que a su vez sale de `logistics_vehicles`/
--     `logistics_vehicles_scoped` — exactamente el mismo filtro de alcance
--     (`created_by = auth.uid()` o lead propio) que `can_access_vehicle_
--     logistics()` ya cubre como superconjunto. Todo `vehicle_id` que llega
--     a `_vehicle_field_is_set()` desde estas dos funciones YA pasa la RLS de
--     `vehicle_transport` por construcción, para owner, admin y asesor —
--     comprobado contra el seed local (`supabase/seed/`) simulando los tres
--     roles (ver sesión de verificación en docs/DECISIONES.md, A5b-fix).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public._vehicle_field_is_set(
  p_vehicle_id uuid,
  p_field_key  text
) RETURNS boolean
LANGUAGE sql STABLE
SET search_path TO 'public'
AS $$
  SELECT COALESCE((
    SELECT CASE p_field_key
      WHEN 'transport.carrier'           THEN vt.carrier_company_id IS NOT NULL
      WHEN 'transport.origin_port'       THEN vt.origin_port_id IS NOT NULL
      WHEN 'transport.destination_port'  THEN vt.destination_port_id IS NOT NULL
      WHEN 'transport.container_number'  THEN NULLIF(BTRIM(vt.container_number), '') IS NOT NULL
      WHEN 'transport.booking_reference' THEN NULLIF(BTRIM(vt.booking_reference), '') IS NOT NULL
      WHEN 'transport.departed_at'       THEN vt.departed_at IS NOT NULL
      WHEN 'transport.eta'               THEN vt.eta IS NOT NULL
      WHEN 'vehicle.vin'                 THEN NULLIF(BTRIM(v.vin), '') IS NOT NULL
      WHEN 'vehicle.current_lead'        THEN v.current_lead_id IS NOT NULL
      ELSE false
    END
    FROM public.vehicles v
    LEFT JOIN public.vehicle_transport vt ON vt.vehicle_id = v.id
    WHERE v.id = p_vehicle_id
      AND v.deleted_at IS NULL
  ), false)
$$;

ALTER FUNCTION public._vehicle_field_is_set(uuid, text) OWNER TO postgres;

COMMENT ON FUNCTION public._vehicle_field_is_set(uuid, text) IS
  'Evalúa si un dato de vehicle_transport/vehicles está cargado (no nulo; si es texto, no en blanco), para un requisito kind = ''field''. Catálogo de claves válidas en _vehicle_state_requirement_fields(). SECURITY INVOKER desde 20261001170000 (antes DEFINER sin chequeo de alcance: cualquier authenticated podía consultar el dato de un vehículo cuya logística no podía leer). Como INVOKER, la RLS de vehicle_transport (has_permission(''logistics.read.all'') OR can_access_vehicle_logistics()) y de vehicles (deleted_at IS NULL) deciden solas qué ve cada llamante — change_vehicle_state() sigue viendo todo por ser DEFINER (corre como postgres); logistics_chain_summary()/logistics_inbox_facts() ya acotaban su conjunto de vehicle_id con el mismo alcance antes de llegar acá, así que no pierden filas. Un FK con ON DELETE SET NULL (p. ej. la naviera de vehicle_transport borrada) deja el dato sin cargar automáticamente, sin lógica aparte. docs/repuestos-y-flujos.md §2.2, §2.3; docs/DECISIONES.md (A5b-fix).';

REVOKE ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) FROM anon;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO authenticated;
GRANT ALL ON FUNCTION public._vehicle_field_is_set(uuid, text) TO service_role;

COMMIT;
