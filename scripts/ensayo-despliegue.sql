-- =====================================================================
-- ensayo-despliegue.sql — ¿quedó bien la tanda aplicada sobre el volcado?
-- =====================================================================
--
-- SOLO LECTURA: corre dentro de `begin read only` (cualquier escritura falla) y
-- termina con `rollback`. Sólo consulta el catálogo y tablas de la app; no llama
-- a ninguna función de la app.
--
-- Qué es. El paso final del ensayo de docs/despliegue-repuestos.md §2A: se baja un
-- volcado de producción, se restaura en una base local aparte, se aplican encima
-- las 40 migraciones y se corre ESTE archivo contra esa base. No es para
-- producción: varias comprobaciones suponen que nadie cargó nada después de la
-- migración (por eso en producción real, con gente trabajando, no tienen sentido).
--
--   docker exec -i supabase_db_ip-ensayo psql -U postgres -d postgres \
--     -v ON_ERROR_STOP=1 < scripts/ensayo-despliegue.sql
--
-- Cómo leerlo. Una línea por comprobación, en el canal de avisos de psql:
--
--   ENSAYO|OK|<clave>|<detalle>      se cumple
--   ENSAYO|AVISO|<clave>|<detalle>   informativo; se mira, no frena
--   ENSAYO|FALLA|<clave>|<detalle>   no se cumple: NO se despliega hasta entenderlo
--
-- y al final «N OK · M AVISO · K FALLA». Con K > 0 el script termina con un error
-- (psql sale con código 3 si se corrió con -v ON_ERROR_STOP=1).
--
-- Qué comprueba:
--   E01 las migraciones: las 40 nuevas registradas, en orden, y ninguna otra después.
--   E02 el guardián de roles (rbac_guard_permission_admin_role_permissions)
--       HABILITADO ('O'), y ningún otro trigger de `public` deshabilitado.
--   E03–E07 las consultas de las cabeceras de las migraciones, en su versión
--       «después»: A5a (kind/document_type_id), A5b (allowed_mime_types vacío),
--       B6 (objetos parts/ en vehicle-files), B7 y B8 (precios y sobrantes en part_items).
--   E08 A3: filas de vehicle_transport frente a embarques activos (cantidad,
--       contenido de las columnas copiadas, y roles que recibieron la clave).
--   E09 A7a: cuántos pares (transición × rol) cambian de visibilidad (informativo).
--   E10 anon: ninguna función SECURITY DEFINER de `public` ejecutable por anon fuera
--       de la lista permitida (get_registration_open), y ninguna tabla o vista de
--       `public` donde anon tenga privilegio y nada se lo frene.
--   E11 las tablas de `public` sin RLS (informativo).
--
-- La lista permitida de anon es la de scripts/leak-guardrails-smoke.sql (F10): el
-- sitio público vive en el esquema `web`, no en `public`.
-- =====================================================================
begin read only;

do $ensayo$
declare
  -- Lo que esta tanda deja en la base. Si el repositorio sigue creciendo, se
  -- actualiza junto con docs/despliegue-repuestos.md.
  v_primera   constant text    := '20261001100000';
  v_ultima    constant text    := '20261003110000';
  v_nuevas    constant integer := 40;
  v_anon_ok   constant text[]  := array['get_registration_open'];

  v_ok        integer := 0;
  v_aviso     integer := 0;
  v_falla     integer := 0;
  v_n         integer;
  v_m         integer;
  v_txt       text;
begin
  -- ───────────────────────── E01 · las migraciones ─────────────────────────
  select count(*) into v_n
    from supabase_migrations.schema_migrations
   where version >= v_primera and version <= v_ultima;
  select max(version) into v_txt from supabase_migrations.schema_migrations;
  select count(*) into v_m from supabase_migrations.schema_migrations where version > v_ultima;
  if v_n = v_nuevas and v_txt = v_ultima and v_m = 0 then
    raise notice 'ENSAYO|OK|E01|las % migraciones nuevas están registradas (% … %) y no hay ninguna posterior', v_n, v_primera, v_ultima;
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E01|registradas % de % entre % y %; la última es %; posteriores: %', v_n, v_nuevas, v_primera, v_ultima, v_txt, v_m;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E02 · el guardián de roles ─────────────────────────
  select string_agg(tgenabled::text, ',') into v_txt
    from pg_trigger
   where tgrelid = 'public.role_permissions'::regclass
     and tgname = 'rbac_guard_permission_admin_role_permissions';
  if v_txt = 'O' then
    raise notice 'ENSAYO|OK|E02|el guardián rbac_guard_permission_admin_role_permissions está habilitado (tgenabled = O)';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E02|el guardián de roles no está habilitado: tgenabled = %', coalesce(v_txt, '(no existe)');
    v_falla := v_falla + 1;
  end if;

  select string_agg(format('%s.%s (%s)', c.relname, t.tgname, t.tgenabled), ', ' order by c.relname, t.tgname) into v_txt
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
   where c.relnamespace = 'public'::regnamespace
     and not t.tgisinternal
     and t.tgenabled <> 'O';
  if v_txt is null then
    raise notice 'ENSAYO|OK|E02|ningún trigger de public está deshabilitado o en modo réplica';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E02|triggers de public que no están habilitados: %', v_txt;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E03 · A5a (cabecera de 20261001150000) ─────────────────────────
  -- Antes: document_type_id nulo tenía que dar 0. Después: todas las filas de siempre son
  -- kind = 'document' con su tipo de documento, y se cumple (kind = 'document') = (document_type_id is not null).
  select count(*) into v_n
    from public.vehicle_state_requirements
   where (kind = 'document') is distinct from (document_type_id is not null);
  select count(*) into v_m from public.vehicle_state_requirements where kind <> 'document';
  if v_n = 0 and v_m = 0 then
    raise notice 'ENSAYO|OK|E03|A5a: todos los requisitos son kind = document con su document_type_id, y ninguno viola el CHECK nuevo';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E03|A5a: % filas violan (kind = document) = (document_type_id no nulo); % filas no son kind = document', v_n, v_m;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E04 · A5b (cabecera de 20261001160000) ─────────────────────────
  select count(*) into v_n from public.vehicle_state_requirements where allowed_mime_types = '{}';
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E04|A5b: ningún requisito tiene allowed_mime_types vacío';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E04|A5b: % requisitos con allowed_mime_types = {}', v_n;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E05 · B6 (cabecera de 20261002290000) ─────────────────────────
  select count(*) into v_n
    from storage.objects
   where bucket_id = 'vehicle-files' and starts_with(name, 'parts/');
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E05|B6: 0 objetos de vehicle-files con prefijo parts/';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E05|B6: % objetos de vehicle-files con prefijo parts/ (la tanda le quita ese prefijo a logística)', v_n;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E06 · B7 (cabecera de 20261002300000) ─────────────────────────
  select count(*) into v_n from public.part_items where price is not null;
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E06|B7: 0 part_items con precio ya cargado';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E06|B7: % part_items con precio ya cargado (la tabla nace vacía: alguien escribió en ella)', v_n;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E07 · B8 (cabecera de 20261002320000) ─────────────────────────
  select count(*) into v_n
    from public.part_items
   where surplus_at is not null and btrim(coalesce(surplus_note, '')) = '';
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E07|B8: 0 part_items sobrantes sin nota';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E07|B8: % part_items sobrantes sin nota', v_n;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E08 · A3: vehicle_transport frente a embarques activos ─────────────────────────
  -- El mismo conjunto que el backfill de 20261001130000: un embarque activo por vehículo
  -- (el más reciente), y la medición 2.2 de la guía.
  select count(*) into v_n from public.vehicle_transport;
  select count(distinct sv.vehicle_id) into v_m
    from public.shipment_vehicles sv
    join public.shipments s on s.id = sv.shipment_id
   where sv.removed_at is null;
  if v_n = v_m then
    raise notice 'ENSAYO|OK|E08|A3: vehicle_transport tiene % filas = % vehículos con un embarque activo', v_n, v_m;
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E08|A3: vehicle_transport tiene % filas y hay % vehículos con embarque activo', v_n, v_m;
    v_falla := v_falla + 1;
  end if;

  select count(*) into v_n
    from (select sv.vehicle_id from public.shipment_vehicles sv
           where sv.removed_at is null group by 1 having count(*) > 1) d;
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E08|A3: ningún vehículo tiene más de un embarque activo';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E08|A3: % vehículos con más de un embarque activo (el backfill se quedó con el más reciente)', v_n;
    v_falla := v_falla + 1;
  end if;

  -- Contenido: lo copiado es lo que dice el embarque activo más reciente de cada vehículo.
  select count(*) into v_n
    from public.vehicle_transport vt
    join lateral (
      select s.*
        from public.shipment_vehicles sv
        join public.shipments s on s.id = sv.shipment_id
       where sv.vehicle_id = vt.vehicle_id and sv.removed_at is null
       order by sv.added_at desc
       limit 1
    ) s on true
   where (vt.carrier_company_id, vt.origin_port_id, vt.destination_port_id, vt.booking_reference)
           is distinct from (s.carrier_company_id, s.origin_port_id, s.destination_port_id, s.reference);
  if v_n = 0 then
    raise notice 'ENSAYO|OK|E08|A3: naviera, puertos y reserva de vehicle_transport coinciden con el embarque activo de cada vehículo';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E08|A3: % filas de vehicle_transport difieren de su embarque activo', v_n;
    v_falla := v_falla + 1;
  end if;

  -- Roles: todos los que tenían logistics.shipment.write recibieron logistics.transport.write.
  select string_agg(r.name, ', ' order by r.name) into v_txt
    from public.role_permissions rp
    join public.roles r on r.id = rp.role_id
   where rp.permission_key = 'logistics.shipment.write'
     and not exists (
       select 1 from public.role_permissions x
        where x.role_id = rp.role_id and x.permission_key = 'logistics.transport.write');
  if v_txt is null then
    raise notice 'ENSAYO|OK|E08|A3: todo rol con logistics.shipment.write recibió logistics.transport.write';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E08|A3: roles con logistics.shipment.write y sin logistics.transport.write: %', v_txt;
    v_falla := v_falla + 1;
  end if;

  -- ───────────────────────── E09 · A7a: pares (transición × rol) que cambian de visibilidad ─────────────────────────
  with sistema(rol) as (
    select unnest(array['owner', 'admin', 'advisor']::user_role[])
  ),
  aristas as (
    select ts.is_active, ts.allowed_roles as lista_fase,
           coalesce(t.allowed_roles, ts.allowed_roles) as lista_efectiva
      from public.vehicle_state_transitions t
      join public.vehicle_states ts on ts.id = t.to_state_id
    union all
    select s.is_active, s.allowed_roles, s.allowed_roles
      from public.vehicle_states s
     where s.is_initial
  )
  select count(*) into v_n
    from aristas a
   cross join sistema r
   cross join lateral (
     select a.is_active and (cardinality(a.lista_fase) = 0 or r.rol = any(a.lista_fase)) as ui_vieja,
            a.is_active and (r.rol in ('owner', 'admin') or r.rol = any(a.lista_efectiva)) as ui_nueva
   ) x
   where x.ui_vieja <> x.ui_nueva;
  raise notice 'ENSAYO|AVISO|E09|A7a: % pares (transición × rol) cambian de visibilidad en «Cambiar estado»; compará con la consulta 2.5 de la guía (tiene que dar el mismo número en producción)', v_n;
  v_aviso := v_aviso + 1;

  -- ───────────────────────── E10 · anon ─────────────────────────
  select string_agg(p.oid::regprocedure::text, ', ' order by p.proname) into v_txt
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.prosecdef
     and p.proname <> all (v_anon_ok)
     and has_function_privilege('anon', p.oid, 'EXECUTE')
     and not exists (
       select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if v_txt is null then
    raise notice 'ENSAYO|OK|E10|anon no ejecuta ninguna función SECURITY DEFINER de public fuera de la lista permitida (%)', array_to_string(v_anon_ok, ', ');
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E10|anon ejecuta SECURITY DEFINER de public: %', v_txt;
    v_falla := v_falla + 1;
  end if;

  select count(*) into v_n
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname = any (v_anon_ok)
     and has_function_privilege('anon', p.oid, 'EXECUTE');
  if v_n = cardinality(v_anon_ok) then
    raise notice 'ENSAYO|OK|E10|la lista permitida sigue ejecutable por anon (el login la llama)';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E10|anon perdió EXECUTE de una función de la lista permitida (% de %)', v_n, cardinality(v_anon_ok);
    v_falla := v_falla + 1;
  end if;

  -- Tablas y vistas de public donde anon tiene algún privilegio de datos y NADA se lo frena:
  -- sin RLS, vista sin security_invoker, o una política PERMISSIVE abierta (TO public / anon)
  -- cuyo comando coincide con un privilegio de anon. (El `anon=Dxtm` residual y los privilegios
  -- de un proyecto alojado frenados por RLS no cuentan: salen como aviso.)
  with rel as (
    select c.oid, c.relname, c.relkind, c.relrowsecurity as rls,
           coalesce((select bool_or(o ~* 'security_invoker=(true|on)') from unnest(c.reloptions) o), false) as invoker,
           array_remove(array[
             case when has_table_privilege('anon', c.oid, 'SELECT') then 'SELECT' end,
             case when has_table_privilege('anon', c.oid, 'INSERT') then 'INSERT' end,
             case when has_table_privilege('anon', c.oid, 'UPDATE') then 'UPDATE' end,
             case when has_table_privilege('anon', c.oid, 'DELETE') then 'DELETE' end
           ], null) as privs
      from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
  ),
  abiertas as (
    select p.tablename, array_agg(p.cmd) as cmds
      from pg_policies p
     where p.schemaname = 'public' and p.permissive = 'PERMISSIVE'
       and p.roles && array['public', 'anon']::name[]
     group by p.tablename
  ),
  riesgo as (
    select r.relname, r.relkind, r.privs, r.rls, r.invoker,
           case
             when r.relkind in ('v', 'm') and not r.invoker then 'vista sin security_invoker'
             when r.relkind not in ('v', 'm') and not r.rls then 'sin RLS'
             when coalesce((select bool_or(cmd = 'ALL' or cmd = any (r.privs)) from unnest(a.cmds) cmd), false)
               then 'política abierta a anon/public'
           end as motivo
      from rel r
      left join abiertas a on a.tablename = r.relname
     where cardinality(r.privs) > 0
  )
  select (select string_agg(format('%s (%s: %s)', relname, motivo, array_to_string(privs, '/')), ', ' order by relname)
            from riesgo where motivo is not null),
         (select count(*) from riesgo where motivo is null)
    into v_txt, v_n;
  if v_txt is null then
    raise notice 'ENSAYO|OK|E10|ninguna tabla ni vista de public deja pasar a anon (sin RLS, sin security_invoker, o con política abierta)';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|FALLA|E10|anon alcanza objetos de public sin freno: %', v_txt;
    v_falla := v_falla + 1;
  end if;
  if v_n > 0 then
    raise notice 'ENSAYO|AVISO|E10|% objetos de public con privilegios de anon frenados por RLS o por security_invoker (el default de un proyecto alojado de Supabase; los cierra scripts/auditoria-anon-produccion.sql, filas de urgencia 3)', v_n;
    v_aviso := v_aviso + 1;
  end if;

  -- ───────────────────────── E11 · tablas sin RLS ─────────────────────────
  select string_agg(c.relname, ', ' order by c.relname) into v_txt
    from pg_class c
   where c.relnamespace = 'public'::regnamespace
     and c.relkind in ('r', 'p')
     and not c.relrowsecurity;
  if v_txt is null then
    raise notice 'ENSAYO|OK|E11|todas las tablas de public tienen RLS';
    v_ok := v_ok + 1;
  else
    raise notice 'ENSAYO|AVISO|E11|tablas de public sin RLS: %', v_txt;
    v_aviso := v_aviso + 1;
  end if;

  -- ───────────────────────── resumen ─────────────────────────
  raise notice 'ENSAYO|RESUMEN|%  OK · %  AVISO · %  FALLA', v_ok, v_aviso, v_falla;
  if v_falla > 0 then
    raise exception 'ensayo-despliegue: % comprobación(es) en FALLA — no se despliega hasta entenderlas', v_falla
      using errcode = 'P0001';
  end if;
end
$ensayo$;

rollback;
