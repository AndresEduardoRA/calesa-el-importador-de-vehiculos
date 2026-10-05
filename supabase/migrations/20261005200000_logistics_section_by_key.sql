-- =============================================================================
-- 20261005200000 — H11 de la auditoría de coherencia: la sección Logística se abre por CLAVE
-- -----------------------------------------------------------------------------
-- docs/auditoria-coherencia.md, H11; docs/DECISIONES.md, 2026-10-05, «La sección Logística se abre
-- por clave». Revierte la decisión abierta #7 de docs/flujos-por-origen.md §14 («no se abre»).
--
-- Hasta acá `(logistica)` entraba por ROL (dueño y admin): los lectores de la sección, las RPC y
-- las políticas podían confiar en que sólo llegaban quienes ven todo. Desde ahora entra quien
-- tenga `logistics.section.read`, con el alcance que dan sus claves (propios, o todos con
-- `logistics.read.all`). Esta migración es la parte de la BASE de esa apertura:
--
--   1. La clave nueva `logistics.section.read` («Entrar a la sección Logística»), para dueño y
--      admin. El asesor, ninguna: sin claves de logística sigue sin ver la sección.
--   2. Se RETIRA `logistics.shipment.write`. Desde el paso de Embarques (20261005140000) no la
--      nombra ninguna política ni función: `shipments` y `shipment_vehicles` están congeladas. Se
--      borran primero sus concesiones (también las de roles adicionales: no controlaban nada) y
--      después la fila del catálogo (la FK es ON DELETE RESTRICT).
--   3. `logistics_chain_scope` (INVOKER): el alcance «todos» lo decide la clave `read.all`, no el
--      booleano `p_scoped` que manda el cliente (sin identidad —el servidor, un cron— vale el
--      booleano, como antes: no hay a quién recortar). Lo heredan la cadena, la bandeja, las tareas
--      de documentos y la cobertura de Medición, que pasan todas por acá.
--   4. Tres DEFINER que confiaban en que la clave sólo la tenían dueño y admin suman el alcance
--      por vehículo (`can_access_vehicle_logistics`): `get_vehicle_margin`,
--      `delete_vehicle_document` y `delete_vehicle_expense`. Sin alcance contestan lo mismo que si
--      la fila no existiera («Sin permisos» / «… no encontrado»): no son una sonda.
--   5. Las escrituras de `vehicle_transport`, `vehicle_expenses`, `vehicle_documents` y
--      `customs_declaration_vehicles` exigen, además de su clave, ver el vehículo: hasta acá el
--      `INSERT` aceptaba cualquier `vehicle_id`. Las políticas se ALTERAN (no se reemplazan): el
--      nombre y el `TO` quedan.
--   6. Editar o borrar una DUI exige ver TODOS sus vehículos vivos (o `read.all`), como ya exige
--      `set_vehicle_shipment_transport` para el transporte de un grupo: el número, el plazo y el
--      despachante son de la DUI, y cambiarlos cambia vehículos que quien edita no ve. El chequeo
--      vive en un DEFINER (`customs_declaration_in_full_scope`) porque, leído desde la política,
--      `customs_declaration_vehicles` ya viene recortada por su propia RLS y el `not exists` daría
--      siempre verdadero.
--   7. Contactos: `contact_companies` se lee por ROL (dueño y admin). Para que un rol adicional con
--      la clave de escribir no vea los formularios vacíos, dos DEFINER de sólo id y nombre:
--      `logistics_contact_options()` (el catálogo compartido, con `customs.write` o
--      `expense.write`) y `logistics_contact_names(ids)` (el nombre de un despachante, un
--      proveedor o una naviera que figura en algo que quien llama ve). La política de
--      `contact_companies` no se toca: el directorio sigue siendo de dueño y admin.
--   8. `notify_customs_tax_due`: los destinatarios pasan de «dueño y admin por rol» a quien tiene
--      `logistics.customs.write` y `logistics.section.read` y VE esa DUI (`read.all`, o alguno de
--      sus vehículos vivos a su alcance: el mismo criterio que la política de lectura de la DUI).
--      La sección es parte de la regla porque el aviso enlaza a /logistica/declaraciones/[id]: sin
--      ella el enlace no abre. Para resolver «a su alcance» de OTRO usuario (el cron corre sin
--      identidad) se agrega `_user_can_access_vehicle_logistics(usuario, vehículo)`, interna; su
--      paridad con `can_access_vehicle_logistics` bajo la identidad de cada usuario la mide la
--      sección F43 de `pnpm verify:leaks`.
--
-- NO TOCA: `change_vehicle_state` (la rama de `logistics.state.transition.any` no mira el alcance:
-- H20, anotado y sin arreglar), `state_transition`, la lectura del bucket `vehicle-files`, el portal
-- (H19) ni la política de lectura de `contact_companies`.
--
-- DATOS: concesiones de dos claves (una entra, una sale). La seed no cambia.
-- REVERSIÓN: volver a insertar `logistics.shipment.write` y sus concesiones (20260907130000);
-- borrar `logistics.section.read`; volver a aplicar los cuerpos de 20261005190000
-- (`logistics_chain_scope`, `notify_customs_tax_due`), 20260918120000 (`get_vehicle_margin`) y
-- 20260918130000 (`delete_vehicle_document`, `delete_vehicle_expense`), y las políticas de
-- 20260907123007; borrar las cinco funciones nuevas.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. La clave que abre la sección
-- -----------------------------------------------------------------------------
INSERT INTO "public"."permissions" ("key", "module", "resource", "action", "name", "description", "enforced_at", "sort_order")
VALUES (
  'logistics.section.read', 'logistics', 'section', 'read',
  'Entrar a la sección Logística',
  'Abrir /logistica: Bandeja del día, La cadena, ¿Dónde está?, Embarques, Declaraciones y Archivos, en modo lectura y dentro del alcance (sólo los vehículos propios; los de todos con "Ver la logística de todos los vehículos", que además abre Medición). Las acciones de cada pantalla las habilitan sus claves de escritura (transporte, declaraciones, documentos, gastos, mover). Sin esta clave, las de escritura sólo sirven desde la ficha del vehículo.',
  'ui:(logistica) layout y menú, fn:notify_customs_tax_due',
  5
)
ON CONFLICT ("key") DO NOTHING;

-- Con el trigger del guardián deshabilitado alrededor, mismo patrón que B1, B6, C1 y C2: estas
-- sentencias sólo AGREGAN `logistics.section.read` y QUITAN `logistics.shipment.write`, ninguna toca
-- una rbac.* ni una clave protegida. Hace falta igual: en un `db reset` las migraciones corren antes
-- que la seed, sin ninguna persona, y el guardián (diferido) rechazaría el COMMIT de cualquier
-- cambio en role_permissions.
ALTER TABLE "public"."role_permissions" DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

INSERT INTO "public"."role_permissions" ("role_id", "permission_key")
SELECT "r"."id", 'logistics.section.read'
  FROM "public"."roles" "r"
 WHERE "r"."key" IN ('owner', 'admin')
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Se retira logistics.shipment.write
-- -----------------------------------------------------------------------------
DELETE FROM "public"."role_permissions" WHERE "permission_key" = 'logistics.shipment.write';

ALTER TABLE "public"."role_permissions" ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions";

DELETE FROM "public"."permissions" WHERE "key" = 'logistics.shipment.write';

UPDATE "public"."permissions"
   SET "enforced_at" = 'rls:shipments(select), rls:shipment_vehicles(select), rls:customs_declarations(select, update, delete), rls:customs_declaration_vehicles(select), rls:vehicle_documents(select), rls:vehicle_expenses(select), fn:can_access_vehicle_logistics, fn:logistics_chain_scope, ui:Medición'
 WHERE "key" = 'logistics.read.all';

-- -----------------------------------------------------------------------------
-- 3. logistics_chain_scope: «todos» lo da la clave
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.logistics_chain_scope(p_scoped boolean DEFAULT true, p_q text DEFAULT NULL::text, p_min_days integer DEFAULT NULL::integer, p_shipment_id text DEFAULT NULL::text, p_declaration_id text DEFAULT NULL::text, p_aforo text[] DEFAULT NULL::text[], p_pending_docs_only boolean DEFAULT NULL::boolean, p_state_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS TABLE(vehicle_id uuid, vehicle_state_id uuid)
 LANGUAGE sql
 STABLE
AS $$
  with params as (
    select
      -- Espeja EXACTAMENTE lo que hace la lista en TypeScript
      -- (`escapeLikePattern(normalizeSearch(q))`, logistics-vehicles-list.ts):
      -- sin acentos, minúsculas, comodines de LIKE escapados. Tres caracteres
      -- acá y cuatro en TypeScript, y no es una inconsistencia — el cuarto es
      -- el asterisco, que no es comodín de LIKE sino un alias de la sintaxis
      -- de filtros de PostgREST, así que solo aplica al camino
      -- `.or()`/`.ilike()`. Mismo razonamiento que el COMMENT de
      -- search_pattern(). NO lleva btrim (search_pattern() sí): la lista
      -- tampoco lo hace, y este agregado tiene que dar el mismo conjunto que
      -- las filas que acompaña.
      case
        when coalesce(p_q, '') = '' then null
        else replace(replace(replace(
               public.f_unaccent(lower(p_q)),
             '\', '\\'), '%', '\%'), '_', '\_')
      end as q,
      -- Paso que abre Logística por clave (20261005200000): el alcance «todos» lo da la CLAVE
      -- `logistics.read.all`, no el booleano que manda el cliente. Se calcula UNA vez acá y no
      -- por fila. Sin la clave, `p_scoped = false` recorta igual: el booleano sólo puede pedir
      -- MENOS de lo que la clave da, nunca más. Sin identidad (`postgres`, `service_role`: el
      -- servidor, una sonda, un cron) no hay a quién recortar y la RLS de abajo tampoco aplica:
      -- vale el booleano, como antes. `anon` no ejecuta esta función.
      (auth.uid() is null or public.has_permission('logistics.read.all')) as read_all
  ),
  chain as (
    -- `is_logistics_phase ∧ ¬is_final`: las 12 fases del tablero MÁS las 3
    -- jubiladas (005 En tránsito, 006 En aduana, 007 Liberado de aduana), que
    -- §E.1 manda mostrar en el grupo «Fuera de la cadena» en vez de esconder —
    -- si no, un vehículo jubilado no aparece en ninguna parte de la pantalla y
    -- el total del encabezado deja de cerrar. `is_active` es lo que separa
    -- unas de otras, exactamente como isBoardPhaseState()
    -- (lib/board-phases.ts).
    select vs.id, vs.sort_order, vs.is_active
      from public.vehicle_states vs
     where vs.is_logistics_phase and not vs.is_final
  )
  select lv.id, lv.current_state_id
    from public.logistics_vehicles lv, params p
   where lv.deleted_at is null
     and lv.current_state_id in (select c.id from chain c)
     -- `p_state_ids` acota el universo a las fases elegidas en el filtro
     -- (`?fase=`). NULL = toda la cadena, que es lo que pide la cinta de La
     -- cadena: §E.2 manda mostrar siempre las 12 fases con su cero, y filtrar
     -- por fase no cambia cuántos vehículos hay en cada una. La tarjeta de
     -- Medición sí lo pasa, porque su denominador es el filtro activo.
     and (p_state_ids is null or lv.current_state_id = any(p_state_ids))
     -- El ámbito del asesor como PREDICADO, reusando la vista que YA lo
     -- define: una sola definición de «quién ve qué», no una segunda copia.
     -- Y como BOOLEANO, nunca como uuid — mismo argumento que
     -- search_leads_scoped: un uuid ajeno convertiría esto en una sonda.
     -- `default true` a propósito: olvidar el parámetro recorta de más, nunca
     -- de menos (bug visible, no fuga).
     and ((not coalesce(p_scoped, true) and p.read_all)
          or exists (select 1 from public.logistics_vehicles_scoped s
                      where s.id = lv.id))
     and (p.q is null
          or lv.name ilike '%' || p.q || '%' escape '\'
          or lv.lot  ilike '%' || p.q || '%' escape '\'
          or lv.vin  ilike '%' || p.q || '%' escape '\')
     and (p_min_days is null
          or lv.state_entered_at <= now() - make_interval(days => p_min_days))
     -- 'none' es el centinela EMBARQUE_NONE/DECLARACION_NONE/AFORO_NONE de
     -- lib/logistics-filters.ts ("sin embarque" / "sin declaración" / "sin
     -- aforo"), no un uuid.
     --
     -- ⚠ `p_shipment_id` ya NO es un id de `shipments`: desde 20261005190000 es la
     -- REFERENCIA de embarque (`vehicle_transport.booking_reference`, la clave del
     -- grupo de /logistica/embarques), sin distinguir mayúsculas ni espacios. Se
     -- conservó el nombre porque renombrarlo cambia la firma, y la firma es la que
     -- llaman la RPC de La cadena, la de cobertura y las dos de arriba. Ya no se
     -- castea a uuid: un uuid viejo simplemente no es la referencia de nadie (la
     -- página lo traduce antes de llegar acá, o lo descarta).
     and (p_shipment_id is null
          or (p_shipment_id =  'none' and lv.shipment_reference is null)
          or (p_shipment_id <> 'none'
              and lower(lv.shipment_reference) = lower(btrim(p_shipment_id))))
     and (p_declaration_id is null
          or (p_declaration_id =  'none' and lv.active_declaration_id is null)
          or (p_declaration_id <> 'none' and lv.active_declaration_id = p_declaration_id::uuid))
     and (p_aforo is null or cardinality(p_aforo) = 0
          or lv.active_declaration_aforo = any(p_aforo)
          or ('none' = any(p_aforo) and lv.active_declaration_aforo is null))
     and (p_pending_docs_only is null
          or (    p_pending_docs_only and lv.pending_docs_count >  0)
          or (not p_pending_docs_only and lv.pending_docs_count =  0));
$$;

ALTER FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_chain_scope(boolean, text, integer, text, text, text[], boolean, uuid[]) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. Tres DEFINER suman el alcance por vehículo
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_vehicle_margin(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare
  v_result jsonb;
begin
  if not public.has_permission('logistics.margin.read') then
    raise exception 'Sin permisos';
  end if;

  -- Paso que abre Logística por clave (20261005200000): la clave ya no la tienen sólo dueño y
  -- admin (que ven todo por `read.all`), así que el margen es el de un vehículo a tu alcance. Sin
  -- alcance, la misma respuesta que sin la clave.
  if not public.can_access_vehicle_logistics(p_vehicle_id) then
    raise exception 'Sin permisos';
  end if;

  select jsonb_build_object(
    'vehicle_id',        p_vehicle_id,
    'quote_id',          q.id,
    'quoted_total_usd',  q.computed_total_usd,
    'sale_id',           s.id,
    'sale_price_usd',    s.sale_price_usd,
    'real_cost_usd',     coalesce(e.total_usd, 0),
    'real_external_usd', coalesce(e.external_usd, 0),
    'real_internal_usd', coalesce(e.internal_usd, 0),
    'cost_variance_usd', case when q.computed_total_usd is null then null
                              else q.computed_total_usd - coalesce(e.total_usd, 0) end,
    'margin_usd',        case when s.sale_price_usd is null then null
                              else s.sale_price_usd - coalesce(e.total_usd, 0) end
  )
    into v_result
    from (select 1) base
    -- Última cotización activa del vehículo: mismo criterio que get_vehicle_estimate()
    -- (fuera de la papelera, docs/papelera-vehiculos.md §1.2).
    left join lateral (
      select q2.id, q2.computed_total_usd
        from public.quotes q2
       where q2.vehicle_id = p_vehicle_id and q2.status = 'active'
         and q2.deleted_at is null
       order by q2.created_at desc
       limit 1
    ) q on true
    -- Venta activa del vehículo (soft delete respetado).
    left join lateral (
      select s2.id, s2.sale_price_usd
        from public.sales s2
       where s2.vehicle_id = p_vehicle_id and s2.deleted_at is null
       order by s2.sale_date desc, s2.created_at desc
       limit 1
    ) s on true
    -- Gastos reales: amount_usd ya viene convertido con el TC snapshot de cada fila.
    left join lateral (
      select
        sum(amount_usd)                                      as total_usd,
        sum(amount_usd) filter (where kind = 'external')     as external_usd,
        sum(amount_usd) filter (where kind = 'internal')     as internal_usd
        from public.vehicle_expenses
       where vehicle_id = p_vehicle_id and deleted_at is null
    ) e on true;

  return v_result;
end;
$$;

REVOKE ALL ON FUNCTION public.get_vehicle_margin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_vehicle_margin(uuid) FROM anon;
GRANT ALL ON FUNCTION public.get_vehicle_margin(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_vehicle_margin(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_vehicle_document(p_document_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.document.write') then
    raise exception 'Sin permiso para eliminar este documento';
  end if;

  -- 20261005200000: el documento tiene que ser de un vehículo a tu alcance. Fuera de él, la misma
  -- respuesta que si no existiera (y antes que el aviso de la papelera, que sí la delataría).
  if not exists (select 1 from public.vehicle_documents d
                  where d.id = p_document_id
                    and public.can_access_vehicle_logistics(d.vehicle_id)) then
    raise exception 'Documento no encontrado';
  end if;

  if exists (select 1 from public.vehicle_documents d
               join public.vehicles v on v.id = d.vehicle_id
              where d.id = p_document_id and v.deleted_at is not null) then
    raise exception 'El vehículo de este documento ya no existe o está en la papelera.';
  end if;

  update public.vehicle_documents
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_document_id and deleted_at is null;

  if not found then
    raise exception 'Documento no encontrado';
  end if;
end;
$$;

REVOKE ALL ON FUNCTION public.delete_vehicle_document(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_vehicle_document(uuid) FROM anon;
GRANT ALL ON FUNCTION public.delete_vehicle_document(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_vehicle_document(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_vehicle_expense(p_vehicle_id uuid, p_expense_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if not public.has_permission('logistics.expense.write') then
    raise exception 'Sin permiso para eliminar este gasto';
  end if;

  -- 20261005200000: el gasto tiene que ser de un vehículo a tu alcance (misma respuesta que si no
  -- existiera, y antes que el aviso de la papelera).
  if not public.can_access_vehicle_logistics(p_vehicle_id) then
    raise exception 'Gasto no encontrado';
  end if;

  if exists (select 1 from public.vehicles v
              where v.id = p_vehicle_id and v.deleted_at is not null) then
    raise exception 'El vehículo de este gasto ya no existe o está en la papelera.';
  end if;

  update public.vehicle_expenses
     set deleted_at = now(), updated_by = auth.uid()
   where id = p_expense_id and vehicle_id = p_vehicle_id and deleted_at is null;

  if not found then
    raise exception 'Gasto no encontrado';
  end if;
end;
$$;

REVOKE ALL ON FUNCTION public.delete_vehicle_expense(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_vehicle_expense(uuid, uuid) FROM anon;
GRANT ALL ON FUNCTION public.delete_vehicle_expense(uuid, uuid) TO authenticated;
GRANT ALL ON FUNCTION public.delete_vehicle_expense(uuid, uuid) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. Escribir pide ver el vehículo
-- -----------------------------------------------------------------------------
-- La clave sigue en un initplan (`(select has_permission(...))`, una vez por sentencia); el alcance
-- es por fila. En `USING` también, aunque la política de lectura ya recorta el UPDATE/DELETE de
-- PostgREST: así la regla se lee entera en un solo lugar.
ALTER POLICY "vehicle_transport: insertar" ON "public"."vehicle_transport"
  WITH CHECK ((( SELECT public.has_permission('logistics.transport.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_transport: editar" ON "public"."vehicle_transport"
  USING ((( SELECT public.has_permission('logistics.transport.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT public.has_permission('logistics.transport.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_transport: eliminar" ON "public"."vehicle_transport"
  USING ((( SELECT public.has_permission('logistics.transport.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));

ALTER POLICY "vehicle_expenses: insertar" ON "public"."vehicle_expenses"
  WITH CHECK ((( SELECT public.has_permission('logistics.expense.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_expenses: editar" ON "public"."vehicle_expenses"
  USING ((( SELECT public.has_permission('logistics.expense.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT public.has_permission('logistics.expense.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_expenses: eliminar" ON "public"."vehicle_expenses"
  USING ((( SELECT public.has_permission('logistics.expense.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));

ALTER POLICY "vehicle_documents: insertar" ON "public"."vehicle_documents"
  WITH CHECK ((( SELECT public.has_permission('logistics.document.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_documents: editar" ON "public"."vehicle_documents"
  USING ((( SELECT public.has_permission('logistics.document.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT public.has_permission('logistics.document.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "vehicle_documents: eliminar" ON "public"."vehicle_documents"
  USING ((( SELECT public.has_permission('logistics.document.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));

ALTER POLICY "customs_declaration_vehicles: insertar" ON "public"."customs_declaration_vehicles"
  WITH CHECK ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "customs_declaration_vehicles: editar" ON "public"."customs_declaration_vehicles"
  USING ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)))
  WITH CHECK ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));
ALTER POLICY "customs_declaration_vehicles: eliminar" ON "public"."customs_declaration_vehicles"
  USING ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.can_access_vehicle_logistics(vehicle_id)));

-- -----------------------------------------------------------------------------
-- 6. Editar o borrar una DUI pide ver todos sus vehículos
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customs_declaration_in_full_scope(p_declaration_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  -- DEFINER a propósito: leída como el llamante, `customs_declaration_vehicles` ya viene recortada
  -- por su RLS y un vehículo fuera del alcance sería invisible justo acá. Opera sobre la DUI que el
  -- llamante nombra por id y devuelve un booleano (la regla de DEFINER del repo). Los vehículos de
  -- la papelera no cuentan (no son de nadie hasta que vuelven).
  select public.has_permission('logistics.read.all')
      or not exists (
           select 1
             from public.customs_declaration_vehicles cdv
             join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
            where cdv.declaration_id = p_declaration_id
              and cdv.removed_at is null
              and not public.can_access_vehicle_logistics(cdv.vehicle_id)
         );
$$;

ALTER FUNCTION public.customs_declaration_in_full_scope(uuid) OWNER TO postgres;
COMMENT ON FUNCTION public.customs_declaration_in_full_scope(uuid) IS
'¿Quien llama ve TODOS los vehiculos vivos de esta DUI? (read.all, o can_access_vehicle_logistics de cada uno). Lo piden las politicas de editar y borrar de customs_declarations desde 20261005200000: el numero, el plazo y el despachante son de la DUI y cambiarlos cambia vehiculos que quien edita quiza no ve. Mismo criterio que set_vehicle_shipment_transport para el transporte de un grupo. DEFINER porque leida como el llamante la tabla puente ya viene recortada.';

REVOKE ALL ON FUNCTION public.customs_declaration_in_full_scope(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customs_declaration_in_full_scope(uuid) FROM anon;
GRANT ALL ON FUNCTION public.customs_declaration_in_full_scope(uuid) TO authenticated;
GRANT ALL ON FUNCTION public.customs_declaration_in_full_scope(uuid) TO service_role;

ALTER POLICY "customs_declarations: editar" ON "public"."customs_declarations"
  USING ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.customs_declaration_in_full_scope(id)))
  WITH CHECK ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.customs_declaration_in_full_scope(id)));
ALTER POLICY "customs_declarations: eliminar" ON "public"."customs_declarations"
  USING ((( SELECT public.has_permission('logistics.customs.write'::text)) AND public.customs_declaration_in_full_scope(id)));

-- -----------------------------------------------------------------------------
-- 7. Contactos para quien escribe sin ser dueño ni admin
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.logistics_contact_options()
 RETURNS TABLE(id uuid, name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  -- Las dos claves cuyos formularios eligen una empresa: el despachante de una DUI y el proveedor
  -- de un gasto (y el prorrateo de flete, que es un gasto). El transporte tiene la suya, por
  -- categoría (vehicle_transport_contact_options).
  if not (public.has_permission('logistics.customs.write')
          or public.has_permission('logistics.expense.write')) then
    raise exception 'No tenés permiso para elegir una empresa de contactos.'
      using errcode = '42501';
  end if;

  -- Sólo las compartidas: las privadas son de quien las cargó (la política de contact_companies).
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.visibility = 'shared'
     order by c.name;
end;
$$;

ALTER FUNCTION public.logistics_contact_options() OWNER TO postgres;
COMMENT ON FUNCTION public.logistics_contact_options() IS
'Id y nombre de las empresas de contactos compartidas, para los formularios de logistica (despachante de una DUI, proveedor de un gasto) de quien tiene logistics.customs.write o logistics.expense.write. contact_companies se lee por ROL (dueño y admin) y un rol adicional con la clave veia el formulario vacio (20261005200000). No devuelve telefono, correo ni nada mas del directorio.';

REVOKE ALL ON FUNCTION public.logistics_contact_options() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_contact_options() FROM anon;
GRANT ALL ON FUNCTION public.logistics_contact_options() TO authenticated;
GRANT ALL ON FUNCTION public.logistics_contact_options() TO service_role;

CREATE OR REPLACE FUNCTION public.logistics_contact_names(p_ids uuid[])
 RETURNS TABLE(id uuid, name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  if cardinality(p_ids) > 500 then
    raise exception 'Demasiados contactos en una sola consulta (máximo 500).'
      using errcode = '22023';
  end if;

  -- Sólo el nombre de una empresa que figura en algo que quien llama YA ve: el despachante de una
  -- DUI a su alcance, el proveedor de un gasto de un vehículo a su alcance, la naviera del
  -- transporte de un vehículo a su alcance. Un id que no figura en nada de eso no devuelve fila
  -- (no hay sonda del directorio).
  return query
    select c.id, c.name
      from public.contact_companies c
     where c.id = any(p_ids)
       and (
         exists (
           select 1
             from public.customs_declarations cd
            where cd.broker_company_id = c.id
              and (public.has_permission('logistics.read.all')
                   or exists (
                        select 1
                          from public.customs_declaration_vehicles cdv
                          join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
                         where cdv.declaration_id = cd.id
                           and cdv.removed_at is null
                           and public.can_access_vehicle_logistics(cdv.vehicle_id)))
         )
         or exists (
           select 1
             from public.vehicle_expenses e
             join public.vehicles v on v.id = e.vehicle_id and v.deleted_at is null
            where e.contact_company_id = c.id
              and e.deleted_at is null
              and public.can_access_vehicle_logistics(e.vehicle_id)
         )
         or exists (
           select 1
             from public.vehicle_transport vt
             join public.vehicles v on v.id = vt.vehicle_id and v.deleted_at is null
            where vt.carrier_company_id = c.id
              and public.can_access_vehicle_logistics(vt.vehicle_id)
         )
       );
end;
$$;

ALTER FUNCTION public.logistics_contact_names(uuid[]) OWNER TO postgres;
COMMENT ON FUNCTION public.logistics_contact_names(uuid[]) IS
'Nombre de las empresas de contactos (de los ids pedidos) que figuran como despachante de una DUI, proveedor de un gasto o naviera de un transporte que quien llama ve (read.all o can_access_vehicle_logistics). Hermana de vehicle_transport_contact_name para las pantallas de la seccion Logistica abierta por clave (20261005200000): contact_companies se lee por ROL. Un id que no figura en nada visible no devuelve fila. Maximo 500 ids.';

REVOKE ALL ON FUNCTION public.logistics_contact_names(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.logistics_contact_names(uuid[]) FROM anon;
GRANT ALL ON FUNCTION public.logistics_contact_names(uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.logistics_contact_names(uuid[]) TO service_role;

-- -----------------------------------------------------------------------------
-- 8. El aviso de tributos, por clave y alcance
-- -----------------------------------------------------------------------------
-- Dos funciones internas para preguntar por OTRO usuario (el cron corre sin identidad). Espejan
-- has_permission/my_permissions y can_access_vehicle_logistics/can_access_lead con el usuario como
-- argumento. Su paridad con las de verdad, bajo la identidad de cada usuario del seed y de un rol
-- adicional, la mide F43 de `pnpm verify:leaks`. Sin EXECUTE para nadie de la aplicación: con un
-- uuid ajeno serían una sonda de permisos y de alcance.
CREATE OR REPLACE FUNCTION public._user_has_permission(p_user_id uuid, p_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  select exists (
    select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
     where ur.user_id = p_user_id
       and rp.permission_key = p_key
  );
$$;

ALTER FUNCTION public._user_has_permission(uuid, text) OWNER TO postgres;
COMMENT ON FUNCTION public._user_has_permission(uuid, text) IS
'has_permission(p_key) para OTRO usuario: el mismo join de my_permissions() con el usuario como argumento. Interna (sin EXECUTE para authenticated ni anon): la usa notify_customs_tax_due, que corre por cron sin identidad. Paridad medida en F43 de verify:leaks. 20261005200000.';

REVOKE ALL ON FUNCTION public._user_has_permission(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._user_has_permission(uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public._user_has_permission(uuid, text) FROM authenticated;
GRANT ALL ON FUNCTION public._user_has_permission(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public._user_can_access_vehicle_logistics(p_user_id uuid, p_vehicle_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  -- Espejo de can_access_vehicle_logistics() con can_access_lead() adentro, para p_user_id en vez
  -- de auth.uid(). Si una de las dos cambia, ésta también (F43 lo nota).
  with lead_access as (
    select (select pr.role from public.profiles pr where pr.id = p_user_id) in ('admin', 'owner') as by_role
  )
  select
    public._user_has_permission(p_user_id, 'logistics.read.all')
    or exists (
      select 1 from public.vehicle_leads vl, lead_access la
      where vl.vehicle_id = p_vehicle_id
        and vl.is_active
        and (la.by_role
             or exists (select 1 from public.lead_advisors a
                         where a.lead_id = vl.lead_id
                           and a.advisor_id = p_user_id
                           and a.revoked_at is null))
    )
    or exists (
      select 1 from public.vehicles v, lead_access la
      where v.id = p_vehicle_id
        and v.current_lead_id is not null
        and (la.by_role
             or exists (select 1 from public.lead_advisors a
                         where a.lead_id = v.current_lead_id
                           and a.advisor_id = p_user_id
                           and a.revoked_at is null))
    )
    or exists (
      select 1 from public.vehicles v
      where v.id = p_vehicle_id
        and v.created_by = p_user_id
    );
$$;

ALTER FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) OWNER TO postgres;
COMMENT ON FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) IS
'can_access_vehicle_logistics(p_vehicle_id) para OTRO usuario (con can_access_lead adentro). Interna (sin EXECUTE para authenticated ni anon): la usa notify_customs_tax_due, que corre por cron sin identidad. Paridad medida en F43 de verify:leaks. 20261005200000.';

REVOKE ALL ON FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) FROM anon;
REVOKE ALL ON FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) FROM authenticated;
GRANT ALL ON FUNCTION public._user_can_access_vehicle_logistics(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.notify_customs_tax_due()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_warn_days int;
  v_decl      record;
  v_profile   record;
  v_days      int;
  v_title     text;
  v_body      text;
begin
  select logistics_tax_due_warn_days into v_warn_days
    from public.app_settings where id = 1;
  v_warn_days := coalesce(v_warn_days, 2);

  -- Papelera (§2.2): un vehículo en la papelera no cuenta en la DUI, y una DUI
  -- que sólo ampara vehículos de la papelera no se notifica. Una DUI ya pagada
  -- tampoco (ver el último predicado del where).
  for v_decl in
    select d.id,
           d.dui_number,
           d.tax_due_date,
           (select count(*) from public.customs_declaration_vehicles cdv
              join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
             where cdv.declaration_id = d.id and cdv.removed_at is null) as vehicle_count
      from public.customs_declarations d
     where d.tax_due_date is not null
       and d.tax_due_date <= current_date + v_warn_days
       and d.tax_due_date >= current_date - 30      -- cola de vencidos, ver cabecera
       and exists (
         select 1 from public.customs_declaration_vehicles cdv
           join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
          where cdv.declaration_id = d.id and cdv.removed_at is null
       )
       -- «Pagada» NO se escribe acá: es el veredicto de logistics_customs_tax_status(),
       -- la única definición del proyecto (la misma que lee la tabla de declaraciones,
       -- el badge de la sidebar y la clave «Tributos pagados» de la fase). Hasta
       -- 20261005190000 este aviso no miraba el pago y habría insistido por una DUI ya
       -- pagada. El coalesce no es cosmético: si la función no devolviera fila, la DUI
       -- sigue avisando; una DUI nunca se da por pagada por ausencia de dato.
       and coalesce(
             (select s.status
                from public.logistics_customs_tax_status(array[d.id]) s
               limit 1),
             'sin-pago') <> 'pagado'
  loop
    v_days := v_decl.tax_due_date - current_date;

    if v_days < 0 then
      v_title := 'Plazo de tributos VENCIDO';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' venció su plazo de pago de tributos hace ' || abs(v_days) ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    elsif v_days = 0 then
      v_title := 'Los tributos vencen hoy';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence hoy su plazo de pago de tributos. Ampara ' ||
                 v_decl.vehicle_count || ' vehículo(s).';
    else
      v_title := 'Tributos por vencer';
      v_body  := 'La declaración ' || coalesce(v_decl.dui_number, 'sin número de DUI') ||
                 ' vence su plazo de pago de tributos en ' || v_days ||
                 ' día(s). Ampara ' || v_decl.vehicle_count || ' vehículo(s).';
    end if;

    -- Ventana de 24 h: sobre un plazo legal de 3 días hábiles, un recordatorio
    -- diario es exactamente la cadencia útil — más seguido es acoso, menos
    -- seguido se pierde el plazo.
    -- Destinatarios (20261005200000): ya no «dueño y admin por rol», sino quien puede trabajar
    -- esa DUI: la clave de declaraciones, la de la sección (el aviso enlaza a
    -- /logistica/declaraciones/[id] y sin ella no abre) y la DUI a su alcance —`read.all`, o
    -- alguno de sus vehículos vivos—, el mismo criterio que la política de lectura de la DUI.
    -- Activos y no bloqueados, como siempre. Dueño y admin tienen las tres por su rol: en el
    -- seed los destinatarios son los mismos que antes.
    for v_profile in
      select p.id
        from public.profiles p
       where p.is_active and not p.is_blocked
         and public._user_has_permission(p.id, 'logistics.customs.write')
         and public._user_has_permission(p.id, 'logistics.section.read')
         and (public._user_has_permission(p.id, 'logistics.read.all')
              or exists (
                   select 1
                     from public.customs_declaration_vehicles cdv
                     join public.vehicles v on v.id = cdv.vehicle_id and v.deleted_at is null
                    where cdv.declaration_id = v_decl.id
                      and cdv.removed_at is null
                      and public._user_can_access_vehicle_logistics(p.id, cdv.vehicle_id)))
    loop
      if not exists (
        select 1 from public.notifications
        where recipient_id = v_profile.id
          and type         = 'customs_tax_due'
          and ref_id       = v_decl.id
          and created_at   > now() - interval '24 hours'
      ) then
        insert into public.notifications
          (recipient_id, type, title, body, ref_table, ref_id)
        values (
          v_profile.id, 'customs_tax_due', v_title, v_body,
          'customs_declarations', v_decl.id
        );
      end if;
    end loop;
  end loop;
end;
$function$;


ALTER FUNCTION "public"."notify_customs_tax_due"() OWNER TO "postgres";
COMMENT ON FUNCTION "public"."notify_customs_tax_due"() IS 'Trabajo de pg_cron (logistics-customs-tax-due, diario, username=postgres). Fan-out sobre toda la base. Avisa del plazo de pago de tributos de una DUI (customs_tax_due, ref_table customs_declarations): la que vence dentro de logistics_tax_due_warn_days o venció hace menos de 30 dias, con algun vehiculo vivo, y que logistics_customs_tax_status() NO da por «pagado» (la unica definicion de «pagada»). Destinatarios (desde 20261005200000): activos y no bloqueados con logistics.customs.write y logistics.section.read que ven la DUI (logistics.read.all, o alguno de sus vehiculos vivos a su alcance) — ya no dueño y admin por rol. Sin EXECUTE para authenticated desde 20260806290000. NO concederle EXECUTE a un rol de aplicacion.';

REVOKE ALL ON FUNCTION "public"."notify_customs_tax_due"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."notify_customs_tax_due"() FROM "anon";
GRANT ALL ON FUNCTION "public"."notify_customs_tax_due"() TO "service_role";

COMMIT;
