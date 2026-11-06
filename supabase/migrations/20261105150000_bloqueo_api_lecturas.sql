-- Un usuario BLOQUEADO (`profiles.is_blocked`) tampoco LEE por RPC lo que la RLS ya le cierra, y bloquear cierra sus sesiones
-- (docs/DECISIONES.md, 2026-11-05, «las sesiones y el cierre de las lecturas DEFINER»). Hermana de
-- `20261105140000_bloqueo_api.sql`: aquélla puso los candados en las tablas y las diez RPC que ESCRIBÍAN; ésta cierra lo que la
-- revisión independiente de d1396694 encontró abierto.
--
-- El problema (medido con un asesor y un admin bloqueados, dentro de BEGIN … ROLLBACK):
--   - B1. `get_lead_phone()` y `get_lead_phones()` (DEFINER, ejecutables por `authenticated`) devolvían el teléfono COMPLETO y los
--     auxiliares de cualquier lead donde el bloqueado siguiera en `lead_advisors`, con `leads` y `leads_safe` ya en cero filas.
--     Un asesor dado de baja se llevaba los contactos de sus clientes.
--   - I1. Otras once DEFINER de lectura que no miran el bloqueo: `get_vehicle_margin` (un admin bloqueado conserva el permiso
--     `logistics.margin.read`: precio de venta, costo y margen), `get_vehicle_estimate` (ni siquiera mira a quién llama),
--     `vehicle_reservation_summary`, `vehicle_waits`, `vehicle_wait_status`, `china_unit_waits`, `china_unit_wait_status`,
--     `_vehicle_customs_fact`, `_vehicle_parts_wait`, `_vehicle_bodywork_fact` y `storage_object_refcount`.
--   - I2. `set_user_blocked(id, true)` sólo marcaba `profiles.is_blocked`: el refresh token seguía vivo y el bloqueado sacaba JWT
--     nuevos para siempre, así que todo lo que la API le dejara abierto quedaba abierto sin límite de tiempo.
--
-- Qué hace (todo en un solo BEGIN … COMMIT, `CREATE OR REPLACE`, idempotente):
--   1. Las trece funciones de lectura, con EL MISMO cuerpo, firma, DEFINER, `search_path` y volatilidad, más una guarda que NO
--      levanta nada y devuelve lo que devolvería «no hay»: NULL, `false` o cero filas. No levantan porque una política o una vista
--      tiene que negar filas, no reventar la consulta (`leads_safe` llama a `get_lead_phone` por fila).
--      · Las plpgsql (`get_lead_phone(s)`, `get_vehicle_margin`, `storage_object_refcount`) la llevan como PRIMERA sentencia:
--        `IF auth.uid() IS NOT NULL AND public.caller_is_blocked() THEN RETURN NULL; END IF;`.
--      · Las SQL la llevan en el WHERE (o, `vehicle_reservation_summary`, en un CASE: un agregado sin filas devuelve una fila de
--        ceros, y eso es un dato): `AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)`. La forma es
--        la de los candados (docs/DECISIONES.md): `(SELECT f())::integer <> 1` es una vez por sentencia y no desploma el estimado
--        del planner, que es lo que rompía `verify:chain-scale`.
--      · `auth.uid() IS NULL` pasa: `caller_is_blocked()` cuenta como bloqueado a quien no tiene fila en `profiles`, y SIN
--        sesión (`auth.uid()` NULL) hay llamadores legítimos: `supabase/functions/trash-storage-gc` recuenta con `service_role`
--        y `_trash_purge_one` corre bajo pg_cron. Una guarda que los frenara dejaría la papelera sin purgar objetos.
--   2. NINGUNA sale del alcance de `authenticated` con REVOKE EXECUTE: se comprobó en el catálogo quién las usa. `_vehicle_customs_fact`,
--      `_vehicle_parts_wait` y `_vehicle_bodywork_fact` las llaman funciones INVOKER (`logistics_chain_summary`,
--      `logistics_inbox_facts`, `vehicle_customs_facts`, `_vehicle_field_is_set`), que corren con el privilegio de quien consulta;
--      las otras diez las llama la aplicación con la sesión del usuario (o, `storage_object_refcount`, el servicio). Y
--      `vehicle_reservation_summary` no la llama hoy nadie (ni la aplicación, ni una política, vista o función; `pg_depend` sin
--      dependientes), pero quitarle el EXECUTE cambiaría lo que un activo recibe: lleva la guarda como las demás.
--   3. `set_user_blocked(…, true)` borra `auth.sessions` del usuario (`auth.refresh_tokens` cae por `ON DELETE CASCADE`). Decisión
--      del dueño: no hay ban en Auth, así que al volver a entrar el bloqueado ve `/bloqueado`, y desbloquearlo no toca sesiones. El
--      JWT que ya tenga vale hasta su vencimiento (`jwt_expiry`, 3600 s) con la API cerrada por los candados.
--      **El BLOQUEO NUNCA depende del cierre de sesiones.** En el stack local `postgres` (dueño de la función, DEFINER) tiene DELETE
--      sobre `auth.sessions` y BYPASSRLS, pero en Supabase alojado no está comprobado: si faltara el permiso, una función que
--      abortara dejaría sin poder bloquear a nadie. Por eso la marca de `profiles.is_blocked` se aplica SIEMPRE y el borrado va en
--      su propio bloque con EXCEPTION (`WHEN OTHERS`: `insufficient_privilege` o cualquier otro error del esquema `auth`): si falla,
--      el usuario queda bloqueado igual, la función avisa con un WARNING y **devuelve `false`** («no se cerraron las sesiones»); si
--      anduvo, o si desbloquea, devuelve `true`. La fila de `audit_logs` anota `sessions_closed`. Cambia el tipo de retorno de `void`
--      a `boolean`, y `CREATE OR REPLACE` no puede cambiarlo: `DROP FUNCTION IF EXISTS` + `CREATE FUNCTION` (mismo ACL por los
--      privilegios por defecto de `postgres` en `public`: `authenticated` y `service_role`, no `anon`). Del lado del servidor,
--      `setUserBlocked` (`equipo-actions.ts`) lee ese `false` y lo muestra al dueño en la pantalla de Equipo: GoTrue no tiene un
--      endpoint admin que cierre las sesiones de un usuario por id sin banearlo (docs/DECISIONES.md, 2026-11-05).
--
-- Qué NO cambia: los candados, los activos y `anon` (la sonda lo mide celda por celda contra `bloqueo-api.pre.json`), el catálogo de
-- venta, `get_my_role()`, y los oráculos booleanos sobre un id y las funciones de rol, que quedan como pendientes en docs/PLAN.md.
--
-- Rollback: el mismo `CREATE OR REPLACE` sin la guarda (las catorce funciones están enteras en esta migración, y `set_user_blocked` vuelve a `void` con un `DROP FUNCTION` previo; sin la línea o el
-- `AND` de la guarda queda el cuerpo de antes, que es el de `20261007120000_esquema.sql` salvo `set_user_blocked`, que es el de su
-- última definición). Para un usuario activo la guarda es transparente: se puede dejar.


BEGIN;

-- get_lead_phone: bloqueado → NULL
CREATE OR REPLACE FUNCTION public.get_lead_phone(p_lead_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_phone text;
BEGIN
  IF auth.uid() IS NOT NULL AND public.caller_is_blocked() THEN
    RETURN NULL;
  END IF;
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;

  SELECT primary_phone INTO v_phone
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Solo ve el número completo quien tiene acceso activo en lead_advisors
  IF EXISTS (
    SELECT 1 FROM public.lead_advisors
    WHERE lead_id    = p_lead_id
      AND advisor_id = auth.uid()
      AND revoked_at IS NULL
  ) THEN
    RETURN v_phone;
  END IF;

  -- Todos los demás (incluyendo admin y owner) reciben número enmascarado
  RETURN public.mask_phone(v_phone);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_lead_phone(uuid) FROM anon;

-- get_lead_phones: bloqueado → NULL
CREATE OR REPLACE FUNCTION public.get_lead_phones(p_lead_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_full    boolean;
  v_primary text;
  v_aux     jsonb;
BEGIN
  IF auth.uid() IS NOT NULL AND public.caller_is_blocked() THEN
    RETURN NULL;
  END IF;
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;

  SELECT primary_phone INTO v_primary
  FROM public.leads
  WHERE id = p_lead_id AND deleted_at IS NULL;

  IF NOT FOUND THEN RETURN NULL; END IF;

  -- Acceso completo SOLO si está en lead_advisors activo
  v_full := EXISTS (
    SELECT 1 FROM public.lead_advisors
    WHERE lead_id    = p_lead_id
      AND advisor_id = auth.uid()
      AND revoked_at IS NULL
  );

  SELECT jsonb_agg(jsonb_build_object(
    'id',    id,
    'phone', CASE WHEN v_full THEN phone ELSE public.mask_phone(phone) END,
    'label', label
  )) INTO v_aux
  FROM public.lead_phones
  WHERE lead_id = p_lead_id;

  RETURN jsonb_build_object(
    'primary',     CASE WHEN v_full THEN v_primary ELSE public.mask_phone(v_primary) END,
    'full_access', v_full,
    'aux',         COALESCE(v_aux, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_lead_phones(uuid) FROM anon;

-- get_vehicle_margin: bloqueado → NULL
CREATE OR REPLACE FUNCTION public.get_vehicle_margin(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_result jsonb;
begin
  IF auth.uid() IS NOT NULL AND public.caller_is_blocked() THEN
    RETURN NULL;
  END IF;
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
$function$;

REVOKE ALL ON FUNCTION public.get_vehicle_margin(uuid) FROM anon;

-- storage_object_refcount: bloqueado → NULL (sin uid, como hoy: el GC de Storage la llama con service_role)
CREATE OR REPLACE FUNCTION public.storage_object_refcount(p_bucket text, p_path text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_n integer;
begin
  IF auth.uid() IS NOT NULL AND public.caller_is_blocked() THEN
    RETURN NULL;
  END IF;
  if p_path is null or p_path = '' then
    raise exception 'storage_object_refcount: hace falta un path.';
  end if;

  case p_bucket
    when 'catalog' then
      select count(*) into v_n from public.catalog_vehicle_images
       where public.storage_path_from_public_url('catalog', url) = p_path;
    when 'office' then
      select count(*) into v_n from public.office_vehicle_images
       where public.storage_path_from_public_url('office', url) = p_path;
    when 'dealer' then
      select count(*) into v_n from public.dealer_vehicle_images
       where public.storage_path_from_public_url('dealer', url) = p_path;
    when 'catalog-files' then
      select count(*) into v_n from public.catalog_vehicle_files
       where storage_path = p_path;
    when 'vehicle-files' then
      select (select count(*) from public.vehicle_documents where storage_path = p_path)
           + (select count(*) from public.vehicle_expenses  where receipt_storage_path = p_path)
           + (select count(*) from public.part_item_documents where storage_path = p_path)
           + (select count(*) from public.china_unit_documents where storage_path = p_path)
        into v_n;
    when 'quote-files' then
      select (select count(*) from public.quote_attachments where storage_path = p_path)
           + (select count(*) from public.quote_invoices   where storage_path = p_path)
        into v_n;
    else
      raise exception 'storage_object_refcount: el bucket % no está en el mapa de referencias (docs/papelera-vehiculos.md §4.2). Decidí quién lo referencia antes de barrerlo.', p_bucket;
  end case;

  return v_n;
end;
$function$;

REVOKE ALL ON FUNCTION public.storage_object_refcount(text, text) FROM anon;

-- get_vehicle_estimate: bloqueado → NULL
CREATE OR REPLACE FUNCTION public.get_vehicle_estimate(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'quote_id',       q.id,
    'kind',           q.kind,
    'total_usd',      q.computed_total_usd,
    'total_usd_blue', q.computed_total_usd_blue,
    'total_bob',      q.computed_total_bob,
    'total_unified',  q.computed_total_unified,
    'created_at',     q.created_at
  )
  from public.quotes q
  where q.vehicle_id = p_vehicle_id and q.status = 'active'
    and q.deleted_at is null
    and (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
  order by q.created_at desc
  limit 1;
$function$;

REVOKE ALL ON FUNCTION public.get_vehicle_estimate(uuid) FROM anon;

-- vehicle_reservation_summary: bloqueado → NULL
CREATE OR REPLACE FUNCTION public.vehicle_reservation_summary(p_vehicle_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1) then (
    select jsonb_build_object(
      'pending',       count(*) filter (where r.status = 'pending'),
      'has_confirmed', coalesce(bool_or(r.status = 'confirmed'), false),
      'total',         count(*)
    )
    from public.vehicle_reservations r
    where r.vehicle_id = p_vehicle_id
      and exists (select 1 from public.vehicles v
                   where v.id = r.vehicle_id and v.deleted_at is null)
  ) end;
$function$;

REVOKE ALL ON FUNCTION public.vehicle_reservation_summary(uuid) FROM anon;

-- vehicle_waits: bloqueado → cero filas
CREATE OR REPLACE FUNCTION public.vehicle_waits(p_vehicle_ids uuid[])
 RETURNS TABLE(vehicle_id uuid, requirement_id uuid, state_id uuid, wait_state_id uuid, wait_state_name text, is_blocking boolean, total integer, arrived integer, ended integer, pending integer, label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
     AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
   -- El orden de las esperas de una misma fase es el de la base (el de `string_agg … order by
   -- ps.name` de change_vehicle_state): los lectores de TypeScript lo conservan, no lo reordenan.
   ORDER BY v.id, r.state_id, ps.name, r.id
$function$;

REVOKE ALL ON FUNCTION public.vehicle_waits(uuid[]) FROM anon;

-- vehicle_wait_status: bloqueado → cero filas
CREATE OR REPLACE FUNCTION public.vehicle_wait_status(p_vehicle_ids uuid[])
 RETURNS TABLE(vehicle_id uuid, requirement_id uuid, state_id uuid, state_name text, wait_state_id uuid, wait_state_name text, is_blocking boolean, reached text, applies boolean, reason text, total integer, arrived integer, ended integer, pending integer, label text, closed_at timestamp with time zone, closed_by_name text, stock_count integer, event_at timestamp with time zone, event_by_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT v.id,
         r.id,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         COALESCE(rs.status, 'pending'),
         f.applies,
         CASE WHEN f.applies THEN NULL
              WHEN pj.id IS NULL THEN 'no_project'
              WHEN pj.closed_at IS NOT NULL THEN 'closed'
              WHEN pj.items_stock > 0 THEN 'all_stock'
              ELSE 'no_parts' END,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         CASE WHEN f.applies THEN public._parts_wait_label(ps.name, f.total, f.arrived, f.ended) END,
         pj.closed_at,
         cb.full_name,
         COALESCE(pj.items_stock, 0)::integer,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN pj.last_stock_at END,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN sb.full_name END
    FROM public.vehicles v
    JOIN public.vehicle_states cs ON cs.id = v.current_state_id AND NOT cs.is_final
    JOIN public.vehicle_state_requirements r ON r.kind = 'wait'
    JOIN public.vehicle_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._vehicle_parts_wait_facts(v.id, r.wait_part_state_id) f
    LEFT JOIN LATERAL public._vehicle_reached_state(v.id, r.state_id) rs ON true
    LEFT JOIN LATERAL (
      SELECT p.id,
             p.closed_at,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NULL) AS items_live,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS items_stock,
             (SELECT max(i.surplus_at) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS last_stock_at
        FROM public.part_projects p
       WHERE p.vehicle_id = v.id
    ) pj ON true
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.audit_logs a
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE a.action = 'flow_wait_lifted'
         AND a.target_table = 'vehicles'
         AND a.target_id = v.id
         AND a.new_data ->> 'cause' = 'project_closed'
         AND a.new_data ->> 'project_id' = pj.id::text
         AND (a.new_data ->> 'closed_at')::timestamptz = pj.closed_at
       ORDER BY a.id DESC
       LIMIT 1
    ) cb ON pj.closed_at IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.part_items i
        JOIN public.audit_logs a
          ON a.action = 'part_item_surplus_marked' AND a.target_table = 'part_items' AND a.target_id = i.id
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE i.project_id = pj.id AND i.surplus_at IS NOT NULL
       ORDER BY i.surplus_at DESC, a.id DESC
       LIMIT 1
    ) sb ON pj.items_live = 0 AND pj.items_stock > 0
   WHERE v.id = ANY (COALESCE(p_vehicle_ids, ARRAY[]::uuid[]))
     AND v.deleted_at IS NULL
     AND public.can_access_vehicle_logistics(v.id)
     AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
     AND (COALESCE(rs.status, 'pending') = 'pending'
          OR (r.is_blocking AND f.applies AND f.pending > 0))
   ORDER BY v.id, s.sort_order, ps.name, r.id
$function$;

REVOKE ALL ON FUNCTION public.vehicle_wait_status(uuid[]) FROM anon;

-- china_unit_waits: bloqueado → cero filas
CREATE OR REPLACE FUNCTION public.china_unit_waits(p_unit_ids uuid[])
 RETURNS TABLE(unit_id uuid, requirement_id uuid, state_id uuid, wait_state_id uuid, wait_state_name text, is_blocking boolean, total integer, arrived integer, ended integer, pending integer, label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT u.id,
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
    FROM public.china_units u
    JOIN public.china_unit_state_requirements r ON r.kind = 'wait'
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._china_unit_parts_wait_facts(u.id, r.wait_part_state_id) f
   WHERE u.id = ANY (COALESCE(p_unit_ids, ARRAY[]::uuid[]))
     AND f.applies
     AND public.has_permission('china.unit.read')
     AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
   -- El orden de las esperas de una misma fase es el de la base (el de `string_agg … order by
   -- ps.name` de change_china_unit_state): los lectores de TypeScript lo conservan.
   ORDER BY u.id, r.state_id, ps.name, r.id
$function$;

REVOKE ALL ON FUNCTION public.china_unit_waits(uuid[]) FROM anon;

-- china_unit_wait_status: bloqueado → cero filas
CREATE OR REPLACE FUNCTION public.china_unit_wait_status(p_unit_ids uuid[])
 RETURNS TABLE(unit_id uuid, requirement_id uuid, state_id uuid, state_name text, wait_state_id uuid, wait_state_name text, is_blocking boolean, reached text, applies boolean, reason text, total integer, arrived integer, ended integer, pending integer, label text, closed_at timestamp with time zone, closed_by_name text, stock_count integer, event_at timestamp with time zone, event_by_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT u.id,
         r.id,
         r.state_id,
         s.name,
         r.wait_part_state_id,
         ps.name,
         r.is_blocking,
         COALESCE(rs.status, 'pending'),
         f.applies,
         CASE WHEN f.applies THEN NULL
              WHEN pj.id IS NULL THEN 'no_project'
              WHEN pj.closed_at IS NOT NULL THEN 'closed'
              WHEN pj.items_stock > 0 THEN 'all_stock'
              ELSE 'no_parts' END,
         f.total,
         f.arrived,
         f.ended,
         f.pending,
         CASE WHEN f.applies THEN public._parts_wait_label(ps.name, f.total, f.arrived, f.ended) END,
         pj.closed_at,
         cb.full_name,
         COALESCE(pj.items_stock, 0)::integer,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN pj.last_stock_at END,
         CASE WHEN pj.items_live = 0 AND pj.items_stock > 0 THEN sb.full_name END
    FROM public.china_units u
    JOIN public.china_unit_states cs ON cs.id = u.current_state_id AND NOT cs.is_final
    JOIN public.china_unit_state_requirements r ON r.kind = 'wait'
    JOIN public.china_unit_states s ON s.id = r.state_id AND s.is_active
    JOIN public.part_states ps ON ps.id = r.wait_part_state_id
   CROSS JOIN LATERAL public._china_unit_parts_wait_facts(u.id, r.wait_part_state_id) f
    LEFT JOIN LATERAL public._china_unit_reached_state(u.id, r.state_id) rs ON true
    LEFT JOIN LATERAL (
      SELECT p.id,
             p.closed_at,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NULL) AS items_live,
             (SELECT count(*) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS items_stock,
             (SELECT max(i.surplus_at) FROM public.part_items i WHERE i.project_id = p.id AND i.surplus_at IS NOT NULL) AS last_stock_at
        FROM public.part_projects p
       WHERE p.china_unit_id = u.id
    ) pj ON true
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.audit_logs a
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE a.action = 'flow_wait_lifted'
         AND a.target_table = 'china_units'
         AND a.target_id = u.id
         AND a.new_data ->> 'cause' = 'project_closed'
         AND a.new_data ->> 'project_id' = pj.id::text
         AND (a.new_data ->> 'closed_at')::timestamptz = pj.closed_at
       ORDER BY a.id DESC
       LIMIT 1
    ) cb ON pj.closed_at IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT pr.full_name
        FROM public.part_items i
        JOIN public.audit_logs a
          ON a.action = 'part_item_surplus_marked' AND a.target_table = 'part_items' AND a.target_id = i.id
        LEFT JOIN public.profiles pr ON pr.id = a.actor_id
       WHERE i.project_id = pj.id AND i.surplus_at IS NOT NULL
       ORDER BY i.surplus_at DESC, a.id DESC
       LIMIT 1
    ) sb ON pj.items_live = 0 AND pj.items_stock > 0
   WHERE u.id = ANY (COALESCE(p_unit_ids, ARRAY[]::uuid[]))
     AND public.has_permission('china.unit.read')
     AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
     AND (COALESCE(rs.status, 'pending') = 'pending'
          OR (r.is_blocking AND f.applies AND f.pending > 0))
   ORDER BY u.id, s.sort_order, ps.name, r.id
$function$;

REVOKE ALL ON FUNCTION public.china_unit_wait_status(uuid[]) FROM anon;

-- _vehicle_customs_fact: bloqueado → false
CREATE OR REPLACE FUNCTION public._vehicle_customs_fact(p_vehicle_id uuid, p_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.can_access_vehicle_logistics(p_vehicle_id)
         and (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
         and public._vehicle_customs_truth(p_vehicle_id, p_key)
$function$;

REVOKE ALL ON FUNCTION public._vehicle_customs_fact(uuid, text) FROM anon;

-- _vehicle_bodywork_fact: bloqueado → false
CREATE OR REPLACE FUNCTION public._vehicle_bodywork_fact(p_vehicle_id uuid, p_field_key text, p_threshold numeric DEFAULT NULL::numeric)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.can_access_vehicle_logistics(p_vehicle_id)
         and (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
         -- Un vehículo en la papelera no cumple nada (la DEFINER no confía en que la RLS lo esconda).
         and exists (select 1 from public.vehicles v where v.id = p_vehicle_id and v.deleted_at is null)
         and coalesce(case p_field_key
           when 'bodywork.budget' then (
             select b.budget_amount is not null
               from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id)
           when 'bodywork.shop' then (
             select b.shop_company_id is not null
               from public.vehicle_bodywork b where b.vehicle_id = p_vehicle_id)
           when 'bodywork.threshold_paid' then (
             select case
                      when t.budget_amount is null or p_threshold is null then false
                      when t.budget_amount = 0 then true
                      -- Un umbral que ningún requisito tiene: sólo a quien lee los montos (sin oráculo del %).
                      when not (exists (select 1 from public.vehicle_state_requirements r
                                         where r.kind = 'field'
                                           and r.field_key = 'bodywork.threshold_paid'
                                           and r.threshold_pct = p_threshold)
                                or public._vehicle_bodywork_amounts_visible(p_vehicle_id)) then false
                      else t.paid_amount * 100 >= t.budget_amount * p_threshold
                    end
               from public._vehicle_bodywork_truth(p_vehicle_id) t)
         end, false)
$function$;

REVOKE ALL ON FUNCTION public._vehicle_bodywork_fact(uuid, text, numeric) FROM anon;

-- _vehicle_parts_wait: bloqueado → cero filas
CREATE OR REPLACE FUNCTION public._vehicle_parts_wait(p_vehicle_id uuid, p_part_state_id uuid)
 RETURNS TABLE(applies boolean, total integer, arrived integer, ended integer, pending integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT f.applies, f.total, f.arrived, f.ended, f.pending
    FROM public._vehicle_parts_wait_facts(p_vehicle_id, p_part_state_id) f
   WHERE public.can_access_vehicle_logistics(p_vehicle_id)
     AND (auth.uid() IS NULL OR (SELECT public.caller_is_blocked())::integer <> 1)
$function$;

REVOKE ALL ON FUNCTION public._vehicle_parts_wait(uuid, uuid) FROM anon;

-- set_user_blocked: bloquear cierra las sesiones, y el bloqueo no depende de que el cierre ande (devuelve false si no pudo)
DROP FUNCTION IF EXISTS public.set_user_blocked(uuid, boolean, text);

CREATE FUNCTION public.set_user_blocked(p_user_id uuid, p_blocked boolean, p_reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$declare
  v_caller_role user_role := public.get_my_role();
  v_target_role user_role;
  v_sessions_closed boolean := true;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();
  select role into v_target_role from public.profiles where id = p_user_id;
  if not found then raise exception 'Usuario no encontrado'; end if;
  if p_user_id = auth.uid() then raise exception 'No puedes bloquearte a ti mismo'; end if;
  if v_caller_role = 'admin' and v_target_role = 'owner' then
    raise exception 'Un admin no puede bloquear al dueño';
  end if;
  if v_caller_role not in ('admin', 'owner') then raise exception 'Sin permisos'; end if;

  update public.profiles
  set is_blocked     = p_blocked,
      blocked_at     = case when p_blocked then now() else null end,
      blocked_by     = case when p_blocked then auth.uid() else null end,
      blocked_reason = case when p_blocked then p_reason else null end
  where id = p_user_id;

  -- Bloquear cierra las sesiones: sin esto el refresh token seguía vivo y el bloqueado sacaba JWT nuevos para siempre.
  -- `auth.refresh_tokens` cae por `ON DELETE CASCADE`. Desbloquear no toca sesiones. Puede volver a entrar (no hay ban en
  -- Auth) y ve `/bloqueado`. El JWT que ya tenga vale hasta su vencimiento (`jwt_expiry`), con la API cerrada por los candados.
  -- El bloqueo de arriba NO depende de esto: el borrado va en su propio bloque, y si falla (falta de permiso de `postgres` sobre
  -- `auth.sessions` en el alojado u otro error del esquema `auth`) se deshace sólo el borrado, el usuario queda bloqueado y la
  -- función devuelve false.
  if p_blocked then
    begin
      delete from auth.sessions where user_id = p_user_id;
    exception when others then
      v_sessions_closed := false;
      raise warning 'set_user_blocked: bloqueado %, pero no se cerraron sus sesiones: % (%)', p_user_id, sqlerrm, sqlstate;
    end;
  end if;

  insert into public.audit_logs (action, actor_id, target_table, target_id, new_data)
  values (
    (case when p_blocked then 'user_blocked' else 'user_unblocked' end)::log_action,
    auth.uid(), 'profiles', p_user_id,
    jsonb_build_object('reason', p_reason, 'blocked', p_blocked)
      || case when p_blocked then jsonb_build_object('sessions_closed', v_sessions_closed) else '{}'::jsonb end
  );

  return v_sessions_closed;
end;$function$;

-- Una función NUEVA (no un REPLACE) nace con EXECUTE para PUBLIC —los privilegios por defecto de `postgres` suman
-- `authenticated` y `service_role` ENCIMA del de PUBLIC— y `anon` hereda de PUBLIC: `REVOKE … FROM anon` solo no alcanza. Sin esta
-- línea `anon` ejecutaría `set_user_blocked` (medido por el invariante «DEFINER ejecutable por anon» de la sonda del bloqueo).
REVOKE ALL ON FUNCTION public.set_user_blocked(uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_user_blocked(uuid, boolean, text) FROM anon;

COMMIT;
