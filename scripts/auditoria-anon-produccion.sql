-- =====================================================================
-- auditoria-anon-produccion.sql — ¿qué puede tocar `anon` en ESTA base?
-- =====================================================================
--
-- SOLO LECTURA: una única sentencia SELECT sobre el catálogo (pg_class,
-- pg_proc, pg_policies, pg_default_acl). No crea, no modifica, no llama a
-- ninguna función de la app. Pensado para que el dueño lo pegue UNA vez en el
-- editor SQL de Supabase de producción y lea el resultado de arriba abajo.
--
-- Por qué existe (docs/DECISIONES.md, 2026-10-02 — «anon cerrado»): en el
-- stack local `anon` no recibe privilegios por defecto (`anon=Dxtm`), así que
-- un `REVOKE … FROM anon` olvidado no se ve acá; en un proyecto alojado de
-- Supabase `anon` SÍ los recibe (pg_default_acl), y es la única forma de saber
-- qué quedó abierto. `test/sql-parity/anon-grants.test.ts` cierra el futuro;
-- esto mira lo ya aplicado.
--
-- Cómo leerlo. Una fila por hallazgo, ordenada por `urgencia` (0 = lo peor):
--
--   0  las 36 funciones SECURITY DEFINER de `public` que tenían el EXECUTE de
--      PUBLIC y que 20261002170000 cierra (lista fija abajo, `hotfix`), si en
--      ESTA base anon todavía puede ejecutarlas. Ordenadas: primero las que
--      MUTAN (frenadas sólo por assert_authenticated() de su cuerpo), luego los
--      helpers (cinco devuelven un dato sin barrera alguna), luego los
--      triggers. Cerradas o inexistentes salen con urgencia 8, para que se vea
--      que se miraron. CORRER ESTO ANTES de aplicar 20261002170000 si se quiere
--      saber si producción las tuvo abiertas.
--   1  tabla/vista donde anon tiene privilegio Y nada se lo frena: sin RLS,
--      o con una política PERMISSIVE abierta (TO public / sin TO / TO anon)
--      que coincide con ese privilegio.            → corregir ya.
--   2  OTRA función SECURITY DEFINER ejecutable por anon (corre con permisos del
--      dueño), vista sin security_invoker, y las cuatro funciones de
--      20261001150000 si están abiertas.           → corregir pronto.
--   3  tabla con privilegio de anon y RLS activa, pero sin política que lo deje
--      pasar: hoy lo frena la RLS, mañana una política distraída lo abre. Aquí
--      también cae el residuo `anon=Dxtm` (TRUNCATE/REFERENCES/TRIGGER) de las
--      tablas, y las vistas con security_invoker.
--   4  función SECURITY INVOKER ejecutable por anon; vista con sólo el residuo
--      Dxtm.
--   5  funciones de trigger ejecutables por anon (no se llaman directo).
--   6  políticas con TO public o sin TO (aplican a anon aunque no haya grant).
--   7  filas de pg_default_acl: la causa — lo que se concederá a toda
--      tabla/función FUTURA creada por ese rol.
--   8  informativo: las cuatro de 20261001150000 ya cerradas, o inexistentes.
--
-- `via` en las funciones: `anon` = grant explícito a anon (el que un
-- REVOKE … FROM PUBLIC no toca); `public` = EXECUTE de PUBLIC (default de
-- Postgres); `anon+public`.
--
-- Lo que SÍ es legítimo que aparezca (el sitio público lo llama como anon): las
-- vistas del esquema `web` (no son de `public`, este script no las lista).
-- Desde que el alta es sólo por invitación (2026-11-06) ninguna función de
-- `public` es legítima para anon: `get_registration_open` se borró; si todavía
-- aparece, es que producción no tiene aplicada la migración 20261106131000.
-- Cualquier otra fila con urgencia ≤ 4 es un hallazgo a explicar.
--
-- La Data API de Supabase solo expone `public` y `graphql_public` por
-- defecto; si el proyecto expone otros esquemas, cambiar `'public'` abajo.
-- =====================================================================

with
  cfg as (select 'public'::name as sch),

  -- Tablas, vistas y vistas materializadas del esquema, con lo que anon puede.
  rel as (
    select
      c.oid,
      c.relname,
      c.relkind,
      c.relrowsecurity as rls,
      coalesce(
        (select bool_or(o ~* 'security_invoker=(true|on)')
           from unnest(c.reloptions) o),
        false
      ) as invoker,
      array_remove(array[
        case when has_table_privilege('anon', c.oid, 'SELECT')     then 'SELECT'     end,
        case when has_table_privilege('anon', c.oid, 'INSERT')     then 'INSERT'     end,
        case when has_table_privilege('anon', c.oid, 'UPDATE')     then 'UPDATE'     end,
        case when has_table_privilege('anon', c.oid, 'DELETE')     then 'DELETE'     end,
        case when has_table_privilege('anon', c.oid, 'TRUNCATE')   then 'TRUNCATE'   end,
        case when has_table_privilege('anon', c.oid, 'REFERENCES') then 'REFERENCES' end,
        case when has_table_privilege('anon', c.oid, 'TRIGGER')    then 'TRIGGER'    end
      ], null) as privs,
      has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
        as col_priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join cfg on n.nspname = cfg.sch
    where c.relkind in ('r', 'p', 'v', 'm', 'f')
  ),

  -- Políticas PERMISSIVE que alcanzan a anon (TO omitido = {public}).
  open_pol as (
    select
      p.tablename,
      array_agg(
        p.policyname || ' [' || p.cmd || ']' order by p.policyname
      ) as policies,
      array_agg(p.cmd) as cmds
    from pg_policies p
    join cfg on p.schemaname = cfg.sch
    where p.permissive = 'PERMISSIVE'
      and p.roles && array['public', 'anon']::name[]
    group by p.tablename
  ),

  rel_risk as (
    select
      r.*,
      op.policies,
      -- ¿alguna política abierta coincide con un privilegio que anon tiene?
      coalesce((
        select bool_or(
          cmd = 'ALL'
          or (cmd = 'SELECT' and 'SELECT' = any (r.privs))
          or (cmd = 'INSERT' and 'INSERT' = any (r.privs))
          or (cmd = 'UPDATE' and 'UPDATE' = any (r.privs))
          or (cmd = 'DELETE' and 'DELETE' = any (r.privs))
        )
        from unnest(op.cmds) as cmd
      ), false) as pol_match
    from rel r
    left join open_pol op on op.tablename = r.relname
    where cardinality(r.privs) > 0 or r.col_priv
  ),

  -- Funciones/procedimientos que anon puede ejecutar (por grant propio o PUBLIC).
  fn as (
    select
      p.oid,
      p.proname,
      p.prokind,
      p.prosecdef,
      (p.prorettype = 'pg_catalog.trigger'::regtype
        or p.prorettype = 'pg_catalog.event_trigger'::regtype) as is_trigger,
      p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as sig,
      case
        when p.proacl is null then 'public'
        else (
          case when exists (
                 select 1 from aclexplode(p.proacl) a
                  where a.grantee = (select oid from pg_roles where rolname = 'anon')
                    and a.privilege_type = 'EXECUTE'
               ) then 'anon' else '' end
          || case when exists (
                 select 1 from aclexplode(p.proacl) a
                  where a.grantee = 0 and a.privilege_type = 'EXECUTE'
               ) then ' + public' else '' end
        )
      end as via
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join cfg on n.nspname = cfg.sch
    where p.prokind in ('f', 'p')
      and has_function_privilege('anon', p.oid, 'EXECUTE')
      -- Las funciones de extensiones (unaccent, pg_trgm…) no son de la app.
      and not exists (
        select 1 from pg_depend d
         where d.objid = p.oid
           and d.classid = 'pg_proc'::regclass
           and d.deptype = 'e'
      )
  ),

  -- Las cuatro de 20261001150000 que sólo hicieron REVOKE … FROM PUBLIC. Se
  -- listan SIEMPRE, abiertas o no, para responder «¿las tuvo abiertas
  -- producción?» (la corrección es 20261002160000_anon_revoke_static_closure).
  pedidas(nombre) as (
    values
      ('set_state_requirement_blocking'),
      ('remove_state_requirement'),
      ('logistics_chain_summary'),
      ('logistics_document_coverage')
  ),
  pedidas_estado as (
    select
      pe.nombre,
      p.oid,
      p.proacl,
      pg_get_function_identity_arguments(p.oid) as args,
      p.prosecdef
    from pedidas pe
    left join pg_proc p
      on p.proname = pe.nombre
     and p.pronamespace = (select oid from pg_namespace where nspname = (select sch from cfg))
  ),

  -- Las 36 de 20261002170000 (hotfix «anon cerrado», 2.ª parte). Por nombre:
  -- en `public` ninguna tiene sobrecarga. kind: 1 = muta (sólo la frena el
  -- assert_authenticated() del cuerpo), 2 = helper booleano (los marcados * no
  -- tienen barrera y devuelven un dato a anon), 3 = función de trigger.
  hotfix(nombre, kind, nota) as (
    values
      ('delete_event', 1, 'borra (soft) un evento'),
      ('delete_task', 1, 'borra (soft) una tarea y su ficha de chat'),
      ('delete_chat_message', 1, 'borra (soft) un mensaje'),
      ('delete_vehicle_document', 1, 'borra (soft) un documento de vehículo'),
      ('delete_vehicle_expense', 1, 'borra (soft) un gasto de vehículo'),
      ('reassign_task', 1, 'reasigna una tarea'),
      ('create_document_type', 1, 'crea un tipo de documento'),
      ('rename_document_type', 1, 'renombra un tipo de documento'),
      ('set_document_type_active', 1, 'activa/desactiva un tipo de documento'),
      ('swap_document_type_sort_order', 1, 'reordena tipos de documento'),
      ('create_vehicle_state', 1, 'crea una fase del flujo de vehículos'),
      ('add_vehicle_state_transition', 1, 'agrega una transición del flujo'),
      ('remove_vehicle_state_transition', 1, 'borra una transición del flujo'),
      ('update_visited_ttl', 1, 'cambia app_settings.visited_ttl_hours'),
      ('can_see_quote_directly', 2, '* ¿existe esta cotización (fuera de la papelera)?'),
      ('can_see_vehicle_directly', 2, '* ¿existe este vehículo (fuera de la papelera)?'),
      ('can_see_event_directly', 2, '* ¿es público este evento?'),
      ('is_standalone_task', 2, '* ¿nació esta tarea en el chat?'),
      ('reply_target_in_conversation', 2, '* ¿pertenece este mensaje a esta conversación?'),
      ('can_access_event', 2, 'devuelve false (compara con auth.uid() NULL)'),
      ('can_access_task', 2, 'devuelve false (compara con auth.uid() NULL)'),
      ('can_see_lead_directly', 2, 'devuelve NULL (can_access_lead con auth.uid() NULL)'),
      ('can_see_task_directly', 2, 'devuelve false (compara con auth.uid() NULL)'),
      ('is_chat_conversation_creator', 2, 'devuelve false (compara con auth.uid() NULL)'),
      ('is_chat_member', 2, 'devuelve false (compara con auth.uid() NULL)'),
      ('chat_touch_ficha_messages', 3, 'trigger: no se llama directo (0A000)'),
      ('enforce_final_quote_edit', 3, 'trigger'),
      ('lead_origins_guard', 3, 'trigger'),
      ('log_quote_revision', 3, 'trigger'),
      ('rbac_assert_role_coherence', 3, 'trigger'),
      ('rbac_roles_guard', 3, 'trigger'),
      ('rbac_sync_profile_role', 3, 'trigger'),
      ('rbac_sync_user_primary_role', 3, 'trigger'),
      ('rbac_user_roles_guard', 3, 'trigger'),
      ('web_advisor_queue_sync', 3, 'trigger'),
      ('web_contact_confirm_on_follow_up', 3, 'trigger')
  ),
  hotfix_estado as (
    select
      h.nombre, h.kind, h.nota,
      p.oid,
      p.proacl,
      p.prosecdef,
      pg_get_function_identity_arguments(p.oid) as args
    from hotfix h
    left join pg_proc p
      on p.proname = h.nombre
     and p.pronamespace = (select oid from pg_namespace where nspname = (select sch from cfg))
  ),

  hallazgos as (

    -- 0/8 · las 36 del hotfix 20261002170000, abiertas o cerradas, existan o no
    select
      case when he.oid is not null and has_function_privilege('anon', he.oid, 'EXECUTE') then 0 else 8 end as urgencia,
      'HOTFIX 20261002170000 · ' || case he.kind when 1 then '1/3 muta' when 2 then '2/3 helper' else '3/3 trigger' end as seccion,
      he.nombre || coalesce('(' || he.args || ')', '') as objeto,
      case
        when he.oid is null then 'no existe en esta base'
        when has_function_privilege('anon', he.oid, 'EXECUTE')
          then 'ABIERTA a anon · ' || he.nota
               || case when he.prosecdef then '' else ' · (NO es SECURITY DEFINER aquí)' end
               || ' · proacl = ' || coalesce(he.proacl::text, 'NULL (default: PUBLIC)')
        else 'cerrada: anon no puede ejecutarla · proacl = ' || coalesce(he.proacl::text, 'NULL')
      end as detalle
    from hotfix_estado he

    union all
    -- 1 · tabla con privilegio de anon y nada que lo frene
    select
      1 as urgencia,
      'TABLA ABIERTA' as seccion,
      r.relname::text as objeto,
      'anon tiene ' || array_to_string(r.privs, ', ')
        || case r.relkind when 'r' then ' (tabla)' when 'p' then ' (particionada)'
                          when 'f' then ' (foránea)' else ' (vista)' end
        || case when not r.rls and r.relkind in ('r', 'p')
                then ' · SIN RLS: lo permitido por el grant pasa entero'
                else ' · política abierta que coincide: '
                     || array_to_string(r.policies, '; ') end as detalle
    from rel_risk r
    where r.relkind in ('r', 'p', 'f')
      and r.privs && array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
      and (not r.rls or r.pol_match)

    union all
    -- 2 · vista de public que anon lee (la vista corre con permisos del dueño
    --     salvo security_invoker, y la RLS de las tablas de abajo no la frena)
    select
      case when not (r.privs && array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) then 4
           when r.invoker then 3 else 2 end,
      'VISTA',
      r.relname::text,
      'anon tiene ' || array_to_string(r.privs, ', ')
        || case when r.invoker
                then ' · security_invoker: la RLS de las tablas base aplica'
                else ' · SIN security_invoker: corre con permisos del dueño y esquiva la RLS de las tablas base' end
    from rel_risk r
    where r.relkind in ('v', 'm') and cardinality(r.privs) > 0

    union all
    -- 3 · privilegio con RLS activa y ninguna política abierta que coincida
    select
      3,
      'GRANT SIN POLÍTICA',
      r.relname::text,
      'anon tiene ' || array_to_string(r.privs, ', ')
        || case when r.rls
                then ' · RLS activa y ninguna política PERMISSIVE abierta coincide: hoy lo frena la RLS, no el grant'
                else ' · sin RLS, pero ningún privilegio de lectura/escritura (sólo TRUNCATE/REFERENCES/TRIGGER, el residuo de anon=Dxtm)' end
    from rel_risk r
    where r.relkind in ('r', 'p', 'f')
      and cardinality(r.privs) > 0
      and not (
        r.privs && array['SELECT', 'INSERT', 'UPDATE', 'DELETE']
        and (not r.rls or r.pol_match)
      )

    union all
    -- 3 · privilegio sólo a nivel de columna
    select
      3,
      'GRANT DE COLUMNA',
      r.relname::text,
      'anon tiene privilegio en alguna columna (sin privilegio de tabla entera) · revisar con \dp+ o information_schema.column_privileges'
    from rel_risk r
    where r.col_priv and cardinality(r.privs) = 0

    union all
    -- 2/4/5 · funciones ejecutables por anon
    select
      case when f.is_trigger then 5 when f.prosecdef then 2 else 4 end,
      case when f.is_trigger then 'FUNCIÓN TRIGGER'
           when f.prosecdef  then 'FUNCIÓN DEFINER' else 'FUNCIÓN INVOKER' end,
      f.sig,
      'anon puede ejecutar · via ' || ltrim(f.via, ' +')
        || case when f.prosecdef then ' · SECURITY DEFINER (corre como su dueño)' else '' end
        || case when f.proname in (select nombre from pedidas)
                then ' · ★ una de las cuatro de 20261001150000' else '' end
    from fn f
    where f.proname not in (select nombre from hotfix)

    union all
    -- 2/8 · las cuatro pedidas, abiertas o cerradas, existan o no
    select
      case when pe.oid is null then 8
           when has_function_privilege('anon', pe.oid, 'EXECUTE') then 2
           else 8 end,
      'PEDIDA 20261001150000',
      pe.nombre || coalesce('(' || pe.args || ')', ''),
      case
        when pe.oid is null then 'no existe en esta base'
        when has_function_privilege('anon', pe.oid, 'EXECUTE')
          then 'ABIERTA: anon puede ejecutarla · proacl = ' || coalesce(pe.proacl::text, 'NULL (default: PUBLIC)')
        else 'cerrada: anon no puede ejecutarla · proacl = ' || coalesce(pe.proacl::text, 'NULL')
      end
    from pedidas_estado pe

    union all
    -- 6 · políticas que aplican a anon (TO public, o TO omitido que es lo mismo)
    select
      6,
      'POLÍTICA ' || case when p.permissive = 'PERMISSIVE' then 'PERMISSIVE' else 'RESTRICTIVE' end,
      p.tablename || ' · ' || p.policyname,
      p.cmd || ' · roles ' || p.roles::text
        || case when p.permissive = 'RESTRICTIVE'
                then ' · RESTRICTIVE: sólo resta filas, no concede'
                else ' · PERMISSIVE: concede a anon si anon tiene el privilegio' end
    from pg_policies p
    join cfg on p.schemaname = cfg.sch
    where p.roles && array['public', 'anon']::name[]

    union all
    -- 7 · ALTER DEFAULT PRIVILEGES: lo que se concede a objetos futuros
    select
      7,
      'DEFAULT ACL',
      'rol ' || pg_get_userbyid(d.defaclrole)
        || coalesce(' · esquema ' || nullif(d.defaclnamespace::regnamespace::text, '-'), ' · global')
        || ' · ' || case d.defaclobjtype
             when 'r' then 'tablas' when 'S' then 'secuencias'
             when 'f' then 'funciones' when 'T' then 'tipos'
             when 'n' then 'esquemas' else d.defaclobjtype::text end,
      d.defaclacl::text
        || case when d.defaclacl::text ~ '(^|[{,])anon=' then ' · INCLUYE a anon' else '' end
    from pg_default_acl d
  )

select urgencia, seccion, objeto, detalle
from hallazgos
order by urgencia, seccion, objeto;
