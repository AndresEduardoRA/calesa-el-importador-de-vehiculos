-- =============================================================================
-- 20261001140000 — RPC de contactos para la tarjeta «Transporte» (A4)
-- -----------------------------------------------------------------------------
-- A4 (docs/repuestos-y-flujos.md §12) agrega la tarjeta «Transporte» en
-- `/logistica/vehiculo/[id]` y `/vehiculos/usa/[id]` — esta última alcanzable
-- por un asesor. El hueco que dejó A2 (`contact-category-purpose.ts`,
-- `contact-options.ts`): `getContactOptionsByPurpose()` lee
-- `contact_categories`/`contact_companies`/`contact_company_categories`
-- directo con el cliente de servidor, y las tres tienen RLS reservada a
-- admin/owner (`"contact_categories: admin/owner"`, `"contact_companies: leer"`,
-- `"ccc: acceso"` vía `can_access_contact_company()`). Un asesor —o un rol
-- aditivo con `logistics.transport.write` que no sea admin/owner— no puede
-- leer esas tablas directo, aunque pueda ver o editar el transporte del
-- vehículo. Mismo motivo exacto que llevó a `parts_contact_options`/
-- `parts_contact_names` en el diseño de repuestos (§3.4): dos RPC
-- `SECURITY DEFINER` acotadas, ninguna expone teléfono/email/notas (sólo
-- `id, name`).
--
-- `vehicle_transport_contact_name(p_vehicle_id)` — lectura. Resuelve el
-- nombre de la naviera YA referenciada por el `vehicle_transport` de un
-- vehículo, para quien puede leer su logística (mismo gate que la policy
-- "vehicle_transport: leer": `logistics.read.all` o
-- `can_access_vehicle_logistics`). Sigue mostrando el nombre aunque la
-- empresa haya pasado a privada después (§3.4: "los ítems que ya la
-- referencian siguen mostrando su nombre"). Sin acceso, devuelve vacío — no
-- un error — igual que haría la RLS de la tabla.
--
-- `vehicle_transport_contact_options(p_purpose)` — las opciones del selector
-- al editar, sólo para quien tiene `logistics.transport.write`. Replica en
-- SQL la MISMA regla pura que ya tiene `resolveContactOptionsByPurpose()`
-- (`contact-category-purpose.ts`, con test): categoría ACTIVA con ese
-- propósito → sus empresas compartidas vinculadas; si no hay ninguna → todas
-- las compartidas, con `hasMarkedCategory: false` para que la UI muestre el
-- aviso de §3.3 («Marcá qué categoría son las navieras en Contactos»). Devuelve
-- `jsonb` con esa forma exacta (`{options, hasMarkedCategory}`) para que el
-- cliente TS reutilice el tipo `ContactOptionsByPurpose` sin transformarlo.
--
-- Los puertos NO tienen este problema: "ports: leer autenticado" ya es
-- `USING (true)` para cualquier autenticado (verificado contra el catálogo),
-- así que la tarjeta lee `ports` directo, sin RPC.
-- =============================================================================

BEGIN;

SET search_path = '';

CREATE OR REPLACE FUNCTION "public"."vehicle_transport_contact_name"("p_vehicle_id" "uuid")
RETURNS TABLE("id" "uuid", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not (
    public.has_permission('logistics.read.all')
    or public.can_access_vehicle_logistics(p_vehicle_id)
  ) then
    return;
  end if;

  return query
    select c.id, c.name
      from public.vehicle_transport vt
      join public.vehicles v on v.id = vt.vehicle_id
      join public.contact_companies c on c.id = vt.carrier_company_id
     where vt.vehicle_id = p_vehicle_id
       and v.deleted_at is null;
end;
$$;

ALTER FUNCTION "public"."vehicle_transport_contact_name"("uuid") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_transport_contact_name"("uuid") IS 'Nombre de la naviera ya referenciada por vehicle_transport.carrier_company_id, para quien puede leer la logística del vehículo (logistics.read.all o can_access_vehicle_logistics) — contact_companies es de RLS admin/owner y un asesor no la lee directo. Sigue mostrando el nombre de una empresa que después pasó a privada. Sin acceso o sin fila, devuelve vacío, no un error — igual que la RLS de vehicle_transport. Filtra vehicles.deleted_at explícito: corre SECURITY DEFINER, así que la RESTRICTIVE de la papelera de vehicle_transport no se aplica sola acá.';

REVOKE ALL ON FUNCTION "public"."vehicle_transport_contact_name"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_transport_contact_name"("uuid") FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_transport_contact_name"("uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_transport_contact_name"("uuid") TO "service_role";

CREATE OR REPLACE FUNCTION "public"."vehicle_transport_contact_options"("p_purpose" "text")
RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_category_id uuid;
  v_options jsonb;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.transport.write') then
    raise exception 'No tenés permiso para editar el transporte del vehículo.'
      using errcode = '42501';
  end if;

  select cc.id into v_category_id
    from public.contact_categories cc
   where cc.is_active and cc.purpose_key = p_purpose
   limit 1;

  if v_category_id is null then
    select coalesce(
             jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name),
             '[]'::jsonb
           )
      into v_options
      from public.contact_companies c
     where c.visibility = 'shared';

    return jsonb_build_object('options', v_options, 'hasMarkedCategory', false);
  end if;

  select coalesce(
           jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name),
           '[]'::jsonb
         )
    into v_options
    from public.contact_companies c
    join public.contact_company_categories ccc on ccc.company_id = c.id
   where c.visibility = 'shared'
     and ccc.category_id = v_category_id;

  return jsonb_build_object('options', v_options, 'hasMarkedCategory', true);
end;
$$;

ALTER FUNCTION "public"."vehicle_transport_contact_options"("text") OWNER TO "postgres";

COMMENT ON FUNCTION "public"."vehicle_transport_contact_options"("text") IS 'Opciones del selector de empresa por propósito (naviera, hoy) para editar vehicle_transport, sólo con logistics.transport.write. Mismo predicado que resolveContactOptionsByPurpose() (contact-category-purpose.ts): categoría ACTIVA con ese purpose_key -> sus compartidas vinculadas; sin ninguna -> todas las compartidas, hasMarkedCategory=false para el aviso de UI. Devuelve jsonb con esa forma para que el cliente reuse ContactOptionsByPurpose sin transformar.';

REVOKE ALL ON FUNCTION "public"."vehicle_transport_contact_options"("text") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."vehicle_transport_contact_options"("text") FROM "anon";
GRANT ALL ON FUNCTION "public"."vehicle_transport_contact_options"("text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."vehicle_transport_contact_options"("text") TO "service_role";

COMMIT;
