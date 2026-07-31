-- =============================================================================
-- 20260731090001 — Fachada de permisos de logística
-- -----------------------------------------------------------------------------
-- Qué hace:
--   · Crea public.has_permission(p_key text): único lugar donde vive el mapeo
--     "clave de permiso -> expresión de rol". Las políticas RLS nuevas del
--     módulo de logística la invocan en vez de comparar get_my_role() a mano.
--   · Crea public.can_access_vehicle_logistics(p_vehicle_id uuid): alcance de
--     FILA para lectura (equivalente a can_access_lead() pero para vehículos).
--
-- Qué asume:
--   · public.get_my_role() y public.can_access_lead() ya existen (remote_schema).
--   · El rol sigue siendo el enum public.user_role (owner/admin/advisor). La
--     migración a roles dinámicos es una fase posterior y no se toca aquí.
--
-- No modifica ninguna política RLS existente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. has_permission(): mapeo clave -> rol
-- -----------------------------------------------------------------------------
-- Solo se declaran las claves que la función realmente implementa. Las que el
-- diseño listaba para lectura (logistics.document.read, logistics.expense.read,
-- logistics.shipment.read) y para transición (logistics.state.transition) NO
-- existen aquí a propósito: caerían en el ELSE false y darían un deny silencioso
-- incluso para owner. Ver el COMMENT ON FUNCTION de abajo.
CREATE OR REPLACE FUNCTION "public"."has_permission"("p_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE
    AS $$
  select case p_key
    when 'logistics.document.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.expense.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.shipment.write'     then public.get_my_role() in ('admin','owner')
    when 'logistics.state_config.write' then public.get_my_role() = 'owner'
    when 'logistics.catalog.write'      then public.get_my_role() in ('admin','owner')
    when 'logistics.margin.read'        then public.get_my_role() in ('admin','owner')
    else false
  end;
$$;


ALTER FUNCTION "public"."has_permission"("p_key" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."has_permission"("p_key" "text") IS
'Fachada de permisos por clave (modulo.recurso.accion). Resuelve contra el enum user_role vía get_my_role(). Cubre SOLO gates de ESCRITURA sin contexto de fila y la lectura de márgenes.

Deliberadamente NO cubre:
  · Lectura de logística por vehículo (documentos, gastos, embarques): se gobierna por fila con public.can_access_vehicle_logistics(vehicle_id).
  · Cambio de estado del vehículo: se gobierna con vehicle_states.allowed_roles / vehicle_state_transitions.allowed_roles dentro de public.change_vehicle_state().

Cualquier clave no listada devuelve false. Al agregar una clave nueva hay que agregarla al CASE, no asumir que existe.

Rendimiento: STABLE no memoiza la llamada; en políticas RLS debe invocarse envuelta en subquery escalar —USING ((SELECT public.has_permission(''...'')))— para forzar un InitPlan de evaluación única por sentencia en vez de una llamada por fila.';


-- -----------------------------------------------------------------------------
-- 2. can_access_vehicle_logistics(): alcance de fila para lectura
-- -----------------------------------------------------------------------------
-- Tres caminos de acceso para un advisor:
--   a) lead vinculado activo en vehicle_leads
--   b) vehicles.current_lead_id
--   c) vehicles.created_by = auth.uid()  <- el asesor que registró el vehículo
--      todavía no vinculado a un lead (link_vehicle_to_lead() es admin/owner,
--      así que sin este camino vería la ficha logística vacía).
CREATE OR REPLACE FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  select
    public.get_my_role() in ('admin','owner')
    or exists (
      select 1 from public.vehicle_leads vl
      where vl.vehicle_id = p_vehicle_id
        and vl.is_active
        and public.can_access_lead(vl.lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.current_lead_id is not null
        and public.can_access_lead(v.current_lead_id)
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.created_by = auth.uid()
    );
$$;


ALTER FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") IS
'¿El usuario actual puede VER la logística de este vehículo? admin/owner siempre; advisor si el vehículo está vinculado a un lead suyo (vehicle_leads activo o vehicles.current_lead_id) o si él mismo lo registró (vehicles.created_by). SECURITY DEFINER porque cruza vehicle_leads/vehicles, que tienen RLS propia.';


GRANT ALL ON FUNCTION "public"."has_permission"("p_key" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."has_permission"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_permission"("p_key" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_vehicle_logistics"("p_vehicle_id" "uuid") TO "service_role";
