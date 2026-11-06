-- =====================================================================
-- rbac-smoke.sql — Fase 0 del plan RBAC (docs/rbac/00-diseno-rbac.md §7)
-- =====================================================================
--
-- QUÉ HACE
--   Mide el comportamiento de permisos ACTUAL y lo emite como CSV, para
--   poder comparar el resultado antes y después de cada fase de la
--   migración. No cambia nada: todo corre dentro de una transacción que
--   termina en ROLLBACK, y cada sonda individual corre además en su
--   propia subtransacción que se aborta a propósito.
--
-- CÓMO SE CORRE
--   No se corre a mano. Usá el envoltorio, que resuelve la conexión,
--   limpia el prefijo de los NOTICE y escribe el CSV:
--
--       scripts/rbac-smoke.sh            # regenera docs/rbac/baseline.csv
--       scripts/rbac-smoke.sh --check    # compara contra el baseline
--
-- POR QUÉ RAISE NOTICE Y NO UNA TABLA TEMPORAL
--   La Fase 0 tiene prohibido crear objetos en la base. Un `CREATE TEMP
--   TABLE` no dejaría residuo, pero `RAISE NOTICE` no crea absolutamente
--   nada, y es la única forma de sacar resultados de un bloque plpgsql
--   sin declarar una función. Cada línea sale prefijada con `RBAC|` para
--   que el envoltorio la reconozca sin depender del formato de psql.
--
-- POR QUÉ CADA SONDA SE ABORTA A PROPÓSITO
--   Un `delete from vehicles` exitoso como owner dejaría la tabla vacía
--   para las sondas siguientes y arruinaría la medición. Cada bloque
--   `begin … exception` de plpgsql es una subtransacción; al terminar se
--   lanza el error sintético RB000 para forzar su aborto. Las variables
--   plpgsql NO son transaccionales, así que el resultado medido
--   sobrevive al aborto. Ese es el truco central del script.
--
-- ESQUEMA DEL CSV (9 columnas, todas presentes en todas las secciones)
--   section   bloque de medición
--   actor     con qué identidad se ejecutó
--   object    sobre qué (tabla, clave de permiso, lead, transición…)
--   op        qué operación
--   outcome   resultado clasificado
--   value     magnitud (filas afectadas/visibles, booleano…)
--   total     magnitud de referencia (filas totales de la tabla)
--   sqlstate  SQLSTATE cuando hubo error
--   note      lectura del resultado en una palabra
--
-- Las comas y saltos de línea de los campos libres se sustituyen por
-- ';' y ' ' para que el CSV sea trivialmente parseable y diffeable.
-- =====================================================================

\set ON_ERROR_STOP on
\pset pager off
\timing off
set client_min_messages = notice;

begin;

-- ---------------------------------------------------------------------
-- Cabecera + metadatos estructurales
-- ---------------------------------------------------------------------
do $meta$
declare
  v_pub  bigint;
  v_sto  bigint;
  v_oth  bigint;
  v_rls  bigint;
  v_swp  bigint;
begin
  raise notice 'RBAC|section,actor,object,op,outcome,value,total,sqlstate,note';

  select count(*) into v_pub from pg_policies where schemaname = 'public';
  select count(*) into v_sto from pg_policies where schemaname = 'storage';
  select count(*) into v_oth from pg_policies where schemaname not in ('public','storage');

  select count(*) into v_rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind = 'r' and c.relrowsecurity and n.nspname = 'public';

  select count(*) into v_swp
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind = 'r' and c.relrowsecurity
     and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname in ('objects','buckets')));

  raise notice 'RBAC|meta,-,policies_public,count,ok,%,-,-,-',   v_pub;
  raise notice 'RBAC|meta,-,policies_storage,count,ok,%,-,-,-',  v_sto;
  raise notice 'RBAC|meta,-,policies_other_schemas,count,ok,%,-,-,-', v_oth;
  raise notice 'RBAC|meta,-,rls_tables_public,count,ok,%,-,-,-', v_rls;
  raise notice 'RBAC|meta,-,rls_tables_swept,count,ok,%,-,-,-',  v_swp;
end
$meta$;

-- ---------------------------------------------------------------------
-- Actores. Se resuelven por rol de forma determinística (menor id).
-- Se registran en el CSV para que el baseline diga con QUIÉN se midió.
-- ---------------------------------------------------------------------
do $actors$
declare a record;
begin
  for a in
    select x.ord, x.label, x.dbrole,
           case x.label
             when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
             when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
             when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
             when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
             else null
           end as uid
      from (values (1,'owner','authenticated'),
                   (2,'admin','authenticated'),
                   (3,'advisor','authenticated'),
                   (4,'advisor_blocked','authenticated'),
                   (5,'anon','anon')) x(ord,label,dbrole)
     order by x.ord
  loop
    raise notice 'RBAC|actors,%,%,resolve,%,%,-,-,%',
      a.label,
      coalesce(a.uid::text, 'null'),
      case when a.label = 'anon' or a.uid is not null then 'ok' else 'MISSING' end,
      coalesce(a.uid::text, '-'),
      a.dbrole;
  end loop;
end
$actors$;

-- ---------------------------------------------------------------------
-- Barrido genérico: actor × tabla con RLS × {select,insert,update,delete}
--
-- Las cuatro sondas:
--   select  → `select count(*)`            ⇒ filas visibles bajo USING
--   insert  → `insert … (cols de propiedad) values (auth.uid(), …)`
--             Las columnas de propiedad (created_by, author_id, …) se
--             rellenan con auth.uid() porque muchos WITH CHECK las exigen;
--             sin eso la sonda daría "denegado" por datos, no por rol.
--             El resto de columnas queda en DEFAULT, así que el INSERT
--             casi siempre termina en violación de NOT NULL/FK — y eso
--             es justamente la señal de que RLS SÍ dejó pasar la fila
--             (Postgres evalúa el WITH CHECK de RLS antes que las
--             constraints de la tabla).
--   update  → `update … set <col> = <col>` ⇒ filas que pasan USING ∧ CHECK
--   delete  → `delete from …`              ⇒ filas que pasan USING
--
-- Limitación honesta: en una tabla vacía, update/delete devuelven 0 y no
-- distinguen "no puede" de "no hay nada". La columna `total` lo delata;
-- la sección `coverage` las lista.
-- ---------------------------------------------------------------------
do $sweep$
declare
  a             record;
  t             record;
  v_claims      text;
  v_ocols       text[];
  v_upd_col     text;
  v_stmt        text;
  v_rows        bigint;
  v_total       bigint;
  v_out         text;
  v_state       text;
  v_msg         text;
  v_note        text;
  v_op          text;
  v_owner_names text[] := array[
    'created_by','author_id','advisor_id','owner_id','user_id','actor_id',
    'reporter_id','changed_by','uploaded_by','granted_by','linked_by',
    'shared_by','assigned_to','requested_by','sender_id','recipient_id'
  ];
begin
  for t in
    select c.oid as reloid, n.nspname as sch, c.relname as tbl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and c.relrowsecurity
       and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname in ('objects','buckets')))
     order by n.nspname, c.relname
  loop
    execute format('select count(*) from %I.%I', t.sch, t.tbl) into v_total;

    -- columnas de propiedad presentes (uuid, escribibles)
    select array_agg(x.attname order by x.attname) into v_ocols
      from pg_attribute x
     where x.attrelid = t.reloid and x.attnum > 0 and not x.attisdropped
       and x.atttypid = 'uuid'::regtype
       and x.attname = any (v_owner_names)
       and x.attgenerated = '' and x.attidentity = '';

    -- columna para el update no-op: la primera escribible fuera de la PK
    select x.attname into v_upd_col
      from pg_attribute x
     where x.attrelid = t.reloid and x.attnum > 0 and not x.attisdropped
       and x.attgenerated = '' and x.attidentity = ''
       and not exists (select 1 from pg_index i
                        where i.indrelid = t.reloid and i.indisprimary
                          and x.attnum = any (i.indkey::int2[]))
     order by x.attnum
     limit 1;
    if v_upd_col is null then
      select x.attname into v_upd_col
        from pg_attribute x
       where x.attrelid = t.reloid and x.attnum > 0 and not x.attisdropped
         and x.attgenerated = '' and x.attidentity = ''
       order by x.attnum limit 1;
    end if;

    for a in
      select x.ord, x.label, x.dbrole,
             case x.label
               when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
               when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
               when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
               when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
               else null
             end as uid
        from (values (1,'owner','authenticated'),
                     (2,'admin','authenticated'),
                     (3,'advisor','authenticated'),
                     (4,'advisor_blocked','authenticated'),
                     (5,'anon','anon')) x(ord,label,dbrole)
       order by x.ord
    loop
      v_claims := case when a.uid is null
                       then '{"role":"anon"}'
                       else format('{"sub":"%s","role":"authenticated"}', a.uid) end;

      foreach v_op in array array['select','insert','update','delete']
      loop
        v_stmt := case v_op
          when 'select' then format('select count(*) from %I.%I', t.sch, t.tbl)
          when 'insert' then
            case when v_ocols is null
                 then format('insert into %I.%I default values', t.sch, t.tbl)
                 else format('insert into %I.%I (%s) values (%s)', t.sch, t.tbl,
                        (select string_agg(quote_ident(c), ', ' order by c) from unnest(v_ocols) c),
                        (select string_agg('auth.uid()', ', ') from unnest(v_ocols) c))
            end
          when 'update' then format('update %I.%I set %I = %I', t.sch, t.tbl, v_upd_col, v_upd_col)
          when 'delete' then format('delete from %I.%I', t.sch, t.tbl)
        end;

        v_rows  := null;
        v_state := null;
        v_msg   := null;
        v_out   := null;

        begin
          execute format('set local role %I', a.dbrole);
          perform set_config('request.jwt.claims', v_claims, true);

          if v_op = 'select' then
            execute v_stmt into v_rows;
          else
            execute v_stmt;
            get diagnostics v_rows = row_count;
          end if;
          v_out := 'ok';
          -- aborta la subtransacción a propósito (ver cabecera)
          raise exception 'rbac smoke rollback' using errcode = 'RB000';
        exception
          when sqlstate 'RB000' then
            null;
          when others then
            v_state := sqlstate;
            v_msg   := sqlerrm;
            -- 42501 lo levantan tres cosas distintas y hay que separarlas:
            -- la política RLS, la falta de GRANT, y un trigger que decide
            -- lanzarlo (p. ej. storage.protect_delete).
            v_out   := case
              when sqlstate = '42501' and sqlerrm ~ 'row-level security'  then 'rls_deny'
              when sqlstate = '42501' and sqlerrm ~ 'permission denied'   then 'no_grant'
              when sqlstate = '42501'                                     then 'blocked_trigger'
              else 'blocked_other'
            end;
        end;
        reset role;

        v_note := case
          when v_out = 'rls_deny'        then 'rls=deny'
          when v_out = 'no_grant'        then 'rls=not_reached'
          when v_out = 'blocked_trigger' then 'rls=not_reached'
          when v_out = 'blocked_other' and left(coalesce(v_state,''), 2) = '23' then 'rls=allow'
          when v_out = 'blocked_other' then 'rls=unknown'
          when v_op in ('update','delete') and v_rows = 0 and v_total = 0 then 'rls=undetermined_empty_table'
          when v_op in ('update','delete') and v_rows = 0 then 'rls=deny_all_rows'
          else 'rls=allow'
        end;

        raise notice 'RBAC|rls_sweep,%,%,%,%,%,%,%,%',
          a.label, t.sch || '.' || t.tbl, v_op, v_out,
          coalesce(v_rows::text, '-'), v_total,
          coalesce(v_state, '-'), v_note;
      end loop;
    end loop;
  end loop;
end
$sweep$;

-- ---------------------------------------------------------------------
-- storage.objects por bucket.
--
-- El barrido genérico no sirve acá: la tabla está vacía (update/delete
-- no miden nada) y todas las políticas filtran por `bucket_id`, así que
-- un insert con bucket_id NULL siempre da "denegado" sin haber probado
-- el rol. Esta sección siembra una fila de sonda por bucket (como
-- postgres, dentro de la subtransacción que se aborta) y recién después
-- cambia de rol. Es la sección que cubre el bucket `vehicle-files`, que
-- es uno de los cuatro bloques críticos de la Fase 0.
-- ---------------------------------------------------------------------
do $storage$
declare
  a         record;
  b         record;
  v_claims  text;
  v_probe   uuid;
  v_rows    bigint;
  v_out     text;
  v_state   text;
  v_note    text;
  v_op      text;
  v_name    text;
begin
  for b in select id from storage.buckets order by id
  loop
    for a in
      select x.ord, x.label, x.dbrole,
             case x.label
               when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
               when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
               when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
               when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
               else null
             end as uid
        from (values (1,'owner','authenticated'),
                     (2,'admin','authenticated'),
                     (3,'advisor','authenticated'),
                     (4,'advisor_blocked','authenticated'),
                     (5,'anon','anon')) x(ord,label,dbrole)
       order by x.ord
    loop
      v_claims := case when a.uid is null
                       then '{"role":"anon"}'
                       else format('{"sub":"%s","role":"authenticated"}', a.uid) end;
      -- la carpeta raíz es el uid del actor: así la sonda también mide
      -- correctamente las políticas "own folder" del bucket `avatars`.
      v_name := coalesce(a.uid::text, 'anon') || '/rbac-smoke-probe.txt';

      foreach v_op in array array['select','insert','update','delete']
      loop
        v_rows  := null;
        v_state := null;
        v_out   := null;

        begin
          -- siembra (como postgres) para las sondas que necesitan una fila
          if v_op in ('select','update','delete') then
            insert into storage.objects (bucket_id, name, owner_id)
            values (b.id, v_name, coalesce(a.uid::text, 'anon'))
            returning id into v_probe;
          end if;

          execute format('set local role %I', a.dbrole);
          perform set_config('request.jwt.claims', v_claims, true);
          -- storage.protect_delete es un trigger de Supabase que lanza 42501
          -- ("Direct deletion from storage tables is not allowed") ANTES de
          -- que se evalúe la política RLS de DELETE, salvo que este GUC esté
          -- en 'true'. La Storage API lo pone ella misma al borrar; acá se
          -- reproduce ese contexto para poder medir de verdad las políticas
          -- de DELETE del bucket (entre ellas vehicle_files_delete_logistics,
          -- una de las 24 de la fachada). Es transaction-local y se revierte.
          perform set_config('storage.allow_delete_query', 'true', true);

          case v_op
            when 'select' then
              execute format('select count(*) from storage.objects where bucket_id = %L', b.id) into v_rows;
            when 'insert' then
              execute format('insert into storage.objects (bucket_id, name, owner_id) values (%L, %L, %L)',
                             b.id, v_name, coalesce(a.uid::text, 'anon'));
              get diagnostics v_rows = row_count;
            when 'update' then
              execute format('update storage.objects set name = name where id = %L', v_probe);
              get diagnostics v_rows = row_count;
            when 'delete' then
              execute format('delete from storage.objects where id = %L', v_probe);
              get diagnostics v_rows = row_count;
          end case;

          v_out := 'ok';
          raise exception 'rbac smoke rollback' using errcode = 'RB000';
        exception
          when sqlstate 'RB000' then
            null;
          when others then
            v_state := sqlstate;
            -- 42501 lo levantan tres cosas distintas y hay que separarlas:
            -- la política RLS, la falta de GRANT, y un trigger que decide
            -- lanzarlo (p. ej. storage.protect_delete).
            v_out := case
              when sqlstate = '42501' and sqlerrm ~ 'row-level security'  then 'rls_deny'
              when sqlstate = '42501' and sqlerrm ~ 'permission denied'   then 'no_grant'
              when sqlstate = '42501'                                     then 'blocked_trigger'
              else 'blocked_other'
            end;
        end;
        reset role;

        v_note := case
          when v_out <> 'ok'                          then 'rls=deny'
          when v_op = 'select' and v_rows = 0          then 'rls=deny'
          when v_op <> 'select' and v_rows = 0         then 'rls=deny'
          else 'rls=allow'
        end;

        raise notice 'RBAC|storage_objects,%,bucket:%,%,%,%,1,%,%',
          a.label, b.id, v_op, v_out,
          coalesce(v_rows::text, '-'),
          coalesce(v_state, '-'), v_note;
      end loop;
    end loop;
  end loop;
end
$storage$;

-- ---------------------------------------------------------------------
-- ASSERT 1 — has_permission(): las claves de la fachada × cada actor.
--
-- Los 18 pares (3 roles × las 6 claves originales que quedan) que la Fase 2
-- verificaba uno por uno —eran 21 con las 7; `logistics.shipment.write` se
-- retiró del catálogo el 2026-10-05 (H11, 20261005200000: desde el paso de
-- Embarques no controlaba nada)—. Desde 20260804200000 la fachada resuelve contra
-- user_roles ⋈ role_permissions en vez del CASE; estos 21 pares son la
-- prueba de que el swap reprodujo el mapeo letra por letra.
--
-- Claves agregadas por la Fase 1/2 y que también se miden:
--   · logistics.read.all   → owner y admin. Reemplaza el atajo inline
--     `get_my_role() in ('admin','owner')` de "shipments: leer",
--     "customs_declarations: leer" y can_access_vehicle_logistics()
--     (las fugas de §2.3). Antes de la Fase 2 daba false para todos.
--   · logistics.section.read → owner y admin (H11, 20261005200000): la clave
--     que abre la sección Logística. El asesor, ninguna.
--   · rbac.role.read / rbac.role.write → solo owner (§4.7).
--   · rbac.user_role.write → owner y admin (§11 P6): es la capacidad que
--     tenia set_user_role() para un admin sobre un no-owner. Esa RPC se
--     retiro en 20260806280000 y esta clave es lo unico que la reemplaza.
--
-- Clave de control, que nunca debe existir:
--   · rbac.smoke.nonexistent.key → false para todos. Si da true, el
--     default de la fachada dejó de ser "denegar" y eso es un cambio de
--     comportamiento.
-- ---------------------------------------------------------------------
do $perm$
declare
  a        record;
  k        record;
  v_claims text;
  v_res    boolean;
  v_out    text;
  v_state  text;
begin
  for a in
    select x.ord, x.label, x.dbrole,
           case x.label
             when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
             when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
             when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
             when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
             else null
           end as uid
      from (values (1,'owner','authenticated'),
                   (2,'admin','authenticated'),
                   (3,'advisor','authenticated'),
                   (4,'advisor_blocked','authenticated'),
                   (5,'anon','anon')) x(ord,label,dbrole)
     order by x.ord
  loop
    v_claims := case when a.uid is null
                     then '{"role":"anon"}'
                     else format('{"sub":"%s","role":"authenticated"}', a.uid) end;

    for k in
      select * from (values
        (1,'logistics.document.write'),
        (2,'logistics.expense.write'),
        (4,'logistics.transport.write'),
        (5,'logistics.customs.write'),
        (6,'logistics.catalog.write'),
        (7,'logistics.margin.read'),
        (8,'logistics.state_config.write'),
        (9,'logistics.read.all'),
        (10,'rbac.role.read'),
        (11,'rbac.role.write'),
        (12,'rbac.user_role.write'),
        (13,'rbac.smoke.nonexistent.key'),
        (14,'logistics.section.read'),
        (15,'logistics.bodywork.write')
      ) v(ord, key) order by v.ord
    loop
      v_res   := null;
      v_state := null;
      v_out   := null;
      begin
        execute format('set local role %I', a.dbrole);
        perform set_config('request.jwt.claims', v_claims, true);
        execute format('select public.has_permission(%L)', k.key) into v_res;
        v_out := 'ok';
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
        when others then v_state := sqlstate; v_out := 'error';
      end;
      reset role;

      raise notice 'RBAC|has_permission,%,%,call,%,%,-,%,%',
        a.label, k.key, v_out,
        coalesce(v_res::text, 'null'),
        coalesce(v_state, '-'),
        -- Por el TEXTO de la clave, no por `k.ord`: el ord es sólo el orden del
        -- bucle (ver el comentario de la sección anon_rpc) y una clave nueva
        -- insertada en el medio de la lista desalinearía un corte por posición
        -- sin que nada lo avisara — ya pasó una vez al sumar
        -- logistics.transport.write.
        case when k.key = 'rbac.smoke.nonexistent.key' then 'control_key_expect_false'
             when k.key like 'rbac.%' then 'rbac_key'
             else 'facade_key' end;
    end loop;
  end loop;
end
$perm$;

-- ---------------------------------------------------------------------
-- SECCION anon_rpc — ¿qué consigue `anon` invocando las RPC?
--
-- Es la sonda del agujero que cerró 20260803180000: `anon` tenia EXECUTE
-- sobre las 88 funciones de public, y los gates escritos como
-- `if v_role not in ('admin','owner') then raise` NO disparan con
-- get_my_role() = NULL, porque `NULL not in (...)` es NULL y un IF con
-- condicion NULL no entra en la rama. Resultado: 13 RPC se ejecutaban
-- enteras sin autenticarse, entre ellas set_user_role() y get_analytics().
--
-- Sin esta seccion nadie notaria si el agujero se reabre — ni un REVOKE
-- que alguien reponga, ni una funcion nueva que herede el default.
--
-- Cada sonda corre como `anon` en su propia subtransaccion abortada con
-- RB000, asi que las que muten no dejan residuo. El outcome se acumula en
-- una variable y se emite DESPUES de abortar.
--
--   no_grant  → 42501 permission denied for function: el REVOKE la frena.
--   executed  → 🔴 la funcion corrio entera sin usuario.
--   denied    → la funcion se defendio sola (su propio raise).
--   other     → fallo por datos/constraint DESPUES de pasar el gate.
-- ---------------------------------------------------------------------
do $anonrpc$
declare
  p         record;
  v_lead    uuid;
  v_vehicle uuid;
  v_quote   uuid;
  v_state   uuid;
  v_adv     uuid;
  v_own     uuid;
  v_role    uuid;
  v_event   uuid;
  v_task    uuid;
  v_chatmsg uuid;
  v_conv    uuid;
  v_dt      uuid;
  v_trans   uuid;
  v_vdoc    uuid;
  v_vexp    uuid;
  v_vexp_veh uuid;
  v_out     text;
  v_sqlst   text;
  v_msg     text;
begin
  select id into v_lead    from public.leads    order by id limit 1;
  select id into v_vehicle from public.vehicles order by id limit 1;
  select id into v_quote   from public.quotes   order by id limit 1;
  select t.to_state_id into v_state
    from public.vehicle_state_transitions t
    join public.vehicles v on v.current_state_id = t.from_state_id
   where v.id = v_vehicle
   order by t.to_state_id limit 1;
  select p2.id into v_adv from public.profiles p2 where p2.role = 'advisor' order by p2.id limit 1;
  select p2.id into v_own from public.profiles p2 where p2.role = 'owner'   order by p2.id limit 1;
  select r.id  into v_role from public.roles r where r.key = 'owner';
  select id into v_event from public.events where deleted_at is null order by id limit 1;
  select id into v_task  from public.tasks  where deleted_at is null order by id limit 1;
  select id, conversation_id into v_chatmsg, v_conv from public.chat_messages where deleted_at is null order by id limit 1;
  select id into v_dt    from public.document_types order by id limit 1;
  select id into v_trans from public.vehicle_state_transitions order by id limit 1;
  select id into v_vdoc  from public.vehicle_documents where deleted_at is null order by id limit 1;
  select id, vehicle_id into v_vexp, v_vexp_veh from public.vehicle_expenses where deleted_at is null order by id limit 1;

  for p in
    select * from (values
      -- (La ord 1, get_registration_open, se fue con el registro abierto: el alta es sólo por invitación y anon ya no ejecuta
      -- ninguna función de public. `ord` sólo ordena el bucle y no se emite al CSV.)
      ( 2,'get_analytics',               'select public.get_analytics()',                                                                      'expect_no_grant'),
      -- La sonda de set_user_role() se eliminó con la propia funcion en
      -- 20260806280000, y las 26 siguientes se renumeraron (4→3 … 29→28). El
      -- renumerado NO altera el orden ni la salida: `ord` solo ordena el bucle
      -- y no se emite al CSV, asi que el diff es de UNA linea y no de veintisiete.
      ( 3,'set_user_blocked',            format('select public.set_user_blocked(%L::uuid, true, %L)', v_own, 'smoke'),                         'expect_no_grant'),
      ( 4,'update_quote_constants',      'select public.update_quote_constants(''{"quote_exchange_mode_usa":"blue"}''::jsonb)',                'expect_no_grant'),
      ( 5,'change_vehicle_state',        format('select public.change_vehicle_state(%L::uuid, %L::uuid, %L)', v_vehicle, v_state, 'smoke'),    'expect_no_grant'),
      ( 6,'delete_quote',                format('select public.delete_quote(%L::uuid)', v_quote),                                              'expect_no_grant'),
      ( 7,'set_quote_status',            format('select public.set_quote_status(%L::uuid, %L)', v_quote, 'sent'),                              'expect_no_grant'),
      ( 8,'share_lead',                  format('select public.share_lead(%L::uuid, %L::uuid)', v_lead, v_adv),                                'expect_no_grant'),
      ( 9,'unshare_lead',                format('select public.unshare_lead(%L::uuid, %L::uuid)', v_lead, v_adv),                              'expect_no_grant'),
      (10,'reassign_advisor',            format('select public.reassign_advisor(%L::uuid, %L::uuid)', v_adv, v_own),                           'expect_no_grant'),
      (11,'link_vehicle_to_lead',        format('select public.link_vehicle_to_lead(%L::uuid, %L::uuid, null)', v_vehicle, v_lead),            'expect_no_grant'),
      (12,'unlink_vehicle_from_lead',    format('select public.unlink_vehicle_from_lead(%L::uuid, null)', v_vehicle),                          'expect_no_grant'),
      (13,'mark_all_notifications_read', 'select public.mark_all_notifications_read()',                                                        'expect_no_grant'),
      (14,'get_lead_phones',             format('select public.get_lead_phones(%L::uuid)::text', v_lead),                                      'expect_no_grant'),
      (15,'get_my_role',                 'select public.get_my_role()::text',                                                                  'expect_no_grant'),
      (16,'has_permission',              'select public.has_permission(''logistics.read.all'')::text',                                         'expect_no_grant'),
      -- Funciones nuevas/modificadas por la Fase 2 (20260804200000). Se miden
      -- acá para que el REVOKE a anon Y a PUBLIC quede en el baseline: es la
      -- lección de 20260803180000, donde revocar solo a anon no cerró nada.
      (17,'my_permissions',              'select public.my_permissions()::text',                                                               'expect_no_grant'),
      (18,'can_access_vehicle_logistics',format('select public.can_access_vehicle_logistics(%L::uuid)::text', v_vehicle),                      'expect_no_grant'),
      -- Funciones nuevas de la Fase 3 (20260805210000). Misma razón que las
      -- dos de arriba: el REVOKE hay que hacerlo a anon Y a PUBLIC, y sin
      -- sonda nadie notaría el día que una función nueva nazca sin él.
      (19,'my_effective_permissions',    'select public.my_effective_permissions(''owner'')::text',                                            'expect_no_grant'),
      (20,'my_role_context',             'select count(*) from public.my_role_context()',                                                      'expect_no_grant'),
      -- Las 8 funciones ejecutables que agrega 20260806220001: las 6 RPC de
      -- escritura del RBAC (§4.5) y los 2 helpers de lectura que consume la
      -- UI. Son LA puerta de escritura del sistema de permisos: si alguna
      -- naciera con el EXECUTE de PUBLIC —el default de PostgreSQL, la lección
      -- medida de 20260803180000—, cualquiera con la clave anon del bundle
      -- público crearía roles y se los asignaría SIN AUTENTICARSE. Esta sonda
      -- es lo que hace que ese día se note.
      --
      -- `no_grant` es el resultado exigido: el REVOKE frena la llamada ANTES de
      -- entrar. Si alguna saliera `denied`, el REVOKE no cerró y lo que la está
      -- frenando es assert_authenticated() por dentro — más débil, porque
      -- depende del cuerpo de cada función en vez del ACL.
      (21,'rbac_role_is_dominated_by_me',format('select public.rbac_role_is_dominated_by_me(%L::uuid)::text', v_role),                          'expect_no_grant'),
      (22,'rbac_permission_admin_count', 'select public.rbac_permission_admin_count()::text',                                                  'expect_no_grant'),
      (23,'rbac_create_role',            'select public.rbac_create_role(''anon_probe'', ''Sonda anon'')::text',                               'expect_no_grant'),
      (24,'rbac_update_role',            format('select public.rbac_update_role(%L::uuid, ''Renombrado por anon'')::text', v_role),            'expect_no_grant'),
      (25,'rbac_delete_role',            format('select public.rbac_delete_role(%L::uuid)::text', v_role),                                     'expect_no_grant'),
      (26,'rbac_set_role_permissions',   format('select public.rbac_set_role_permissions(%L::uuid, array[]::text[])::text', v_role),           'expect_no_grant'),
      (27,'rbac_grant_role',             format('select public.rbac_grant_role(%L::uuid, %L::uuid)::text', v_adv, v_role),                     'expect_no_grant'),
      (28,'rbac_revoke_role',            format('select public.rbac_revoke_role(%L::uuid, %L::uuid)::text', v_own, v_role),                    'expect_no_grant'),
      -- Las dos RPC de A4 (docs/repuestos-y-flujos.md §3.4/§12): mismo motivo
      -- que can_access_vehicle_logistics (ord 18) — sin esta sonda nadie
      -- notaría si alguna naciera sin su REVOKE a anon.
      (29,'vehicle_transport_contact_name',   format('select public.vehicle_transport_contact_name(%L::uuid)::text', v_vehicle),                'expect_no_grant'),
      (30,'vehicle_transport_contact_options',format('select public.vehicle_transport_contact_options(''naviera'')::text'),                     'expect_no_grant'),
      -- Las dos RPC de concesión de A7 (docs/repuestos-y-flujos.md §4.2):
      -- escriben las tablas puente del flujo de vehículos, que no tienen otra
      -- puerta de escritura. Mismo motivo que las de A4.
      (31,'set_vehicle_state_allowed_roles',  format('select public.set_vehicle_state_allowed_roles(%L::uuid, array[]::uuid[])::text', v_state), 'expect_no_grant'),
      (32,'set_vehicle_transition_roles',     format('select public.set_vehicle_transition_roles(%L::uuid, null, array[]::uuid[])::text', v_state), 'expect_no_grant'),
      -- Las seis RPC de los catálogos de repuestos de B1
      -- (docs/repuestos-y-flujos.md §6.6): son la puerta bonita de cinco tablas
      -- cuya RLS de escritura ya exige parts.catalog.write. Mismo motivo que las
      -- de A4/A7: sin sonda nadie notaría si alguna naciera sin su REVOKE a anon.
      (33,'create_parts_catalog_entry',       format('select public.create_parts_catalog_entry(%L, %L)::text', 'conditions', 'smoke'),          'expect_no_grant'),
      (34,'update_parts_catalog_entry',       format('select public.update_parts_catalog_entry(%L, %L::uuid, %L)::text', 'conditions', v_role, 'smoke'), 'expect_no_grant'),
      (35,'set_parts_catalog_entry_active',   format('select public.set_parts_catalog_entry_active(%L, %L::uuid, false)::text', 'conditions', v_role), 'expect_no_grant'),
      (36,'swap_parts_catalog_sort_order',    format('select public.swap_parts_catalog_sort_order(%L, %L::uuid, %L::uuid)::text', 'conditions', v_role, v_state), 'expect_no_grant'),
      (37,'get_parts_catalog_reference_counts', format('select count(*) from public.get_parts_catalog_reference_counts(%L)', 'conditions'),      'expect_no_grant'),
      (38,'delete_parts_catalog_entry',       format('select public.delete_parts_catalog_entry(%L, %L::uuid)::text', 'conditions', v_role),     'expect_no_grant'),
      -- Las once RPC de configuración del flujo de repuestos de B2a
      -- (docs/repuestos-y-flujos.md §1.1, §5.1): gemelas de las de vehículos, y
      -- la única puerta de escritura de part_state_allowed_roles. Mismo motivo que
      -- las de A4/A7/B1: sin sonda nadie notaría si alguna naciera sin su REVOKE
      -- a anon.
      (39,'create_part_state',                format('select public.create_part_state(%L)::text', 'smoke'),                                     'expect_no_grant'),
      (40,'update_part_state',                format('select public.update_part_state(%L::uuid, %L::jsonb)::text', v_state, '{}'),              'expect_no_grant'),
      (41,'reorder_part_states',              format('select public.reorder_part_states(array[%L::uuid, %L::uuid])::text', v_state, v_role),    'expect_no_grant'),
      (42,'delete_part_state',                format('select public.delete_part_state(%L::uuid)::text', v_state),                               'expect_no_grant'),
      (43,'add_part_state_transition',        format('select public.add_part_state_transition(%L::uuid, %L::uuid)::text', v_state, v_role),    'expect_no_grant'),
      (44,'remove_part_state_transition',     format('select public.remove_part_state_transition(%L::uuid)::text', v_state),                    'expect_no_grant'),
      (45,'add_part_state_requirement',       format('select public.add_part_state_requirement(%L::uuid)::text', v_state),                      'expect_no_grant'),
      (46,'set_part_state_requirement_blocking', format('select public.set_part_state_requirement_blocking(%L::uuid, true)::text', v_state),   'expect_no_grant'),
      (47,'set_part_state_requirement_shape', format('select public.set_part_state_requirement_shape(%L::uuid, 1)::text', v_state),             'expect_no_grant'),
      (48,'remove_part_state_requirement',    format('select public.remove_part_state_requirement(%L::uuid)::text', v_state),                   'expect_no_grant'),
      (49,'set_part_state_allowed_roles',     format('select public.set_part_state_allowed_roles(%L::uuid, array[]::uuid[])::text', v_state),   'expect_no_grant'),
      -- Las siete funciones que 20261002160000 cierra a anon con un REVOKE
      -- estático (docs/DECISIONES.md, 2026-10-02, «anon cerrado»): eran
      -- CREATE OR REPLACE de funciones previas y las cuatro primeras sólo
      -- habían hecho REVOKE … FROM PUBLIC en 20261001150000. Las demás
      -- reemplazadas ya tenían sonda arriba (5, 25, 26, 33-49).
      (50,'set_state_requirement_blocking',   format('select public.set_state_requirement_blocking(%L::uuid, true)::text', v_state),           'expect_no_grant'),
      (51,'remove_state_requirement',         format('select public.remove_state_requirement(%L::uuid)::text', v_state),                       'expect_no_grant'),
      (52,'logistics_chain_summary',          'select count(*) from public.logistics_chain_summary()',                                          'expect_no_grant'),
      (53,'logistics_document_coverage',      'select count(*) from public.logistics_document_coverage()',                                      'expect_no_grant'),
      (54,'logistics_inbox_facts',            'select count(*) from public.logistics_inbox_facts()',                                            'expect_no_grant'),
      (55,'_vehicle_state_requirement_fields','select count(*) from public._vehicle_state_requirement_fields()',                               'expect_no_grant'),
      (56,'_vehicle_field_is_set',            format('select public._vehicle_field_is_set(%L::uuid, %L)::text', v_vehicle, 'name'),            'expect_no_grant'),
      -- Las 25 SECURITY DEFINER no-trigger de `public` que 20261002170000 cierra
      -- (docs/DECISIONES.md, 2026-10-02, «anon cerrado», 2.ª parte). Hasta esa
      -- migración tenían el EXECUTE de PUBLIC: las 14 mutadoras salían `denied`
      -- (42501 «No autenticado.», del assert_authenticated() de su cuerpo) y los
      -- 11 helpers `executed`, cinco de ellos con un dato. `no_grant` es lo
      -- exigido: que frene el ACL y no el cuerpo.
      (57,'delete_event',                     format('select public.delete_event(%L::uuid)', v_event),                                          'expect_no_grant'),
      (58,'delete_task',                      format('select public.delete_task(%L::uuid)', v_task),                                            'expect_no_grant'),
      (59,'delete_chat_message',              format('select public.delete_chat_message(%L::uuid)', v_chatmsg),                                     'expect_no_grant'),
      (60,'delete_vehicle_document',          format('select public.delete_vehicle_document(%L::uuid)', v_vdoc),                                'expect_no_grant'),
      (61,'delete_vehicle_expense',           format('select public.delete_vehicle_expense(%L::uuid, %L::uuid)', v_vexp_veh, v_vexp),           'expect_no_grant'),
      (62,'reassign_task',                    format('select public.reassign_task(%L::uuid, %L::uuid)', v_task, v_adv),                         'expect_no_grant'),
      (63,'create_document_type',             format('select public.create_document_type(%L)::text', 'sonda anon'),                              'expect_no_grant'),
      (64,'rename_document_type',             format('select public.rename_document_type(%L::uuid, %L)', v_dt, 'sonda anon'),                    'expect_no_grant'),
      (65,'set_document_type_active',         format('select public.set_document_type_active(%L::uuid, false)', v_dt),                           'expect_no_grant'),
      (66,'swap_document_type_sort_order',    format('select public.swap_document_type_sort_order(%L::uuid, %L::uuid)', v_dt, v_dt),             'expect_no_grant'),
      (67,'create_vehicle_state',             format('select public.create_vehicle_state(%L)::text', 'sonda anon'),                              'expect_no_grant'),
      (68,'add_vehicle_state_transition',     format('select public.add_vehicle_state_transition(%L::uuid, %L::uuid)::text', v_state, v_state), 'expect_no_grant'),
      (69,'remove_vehicle_state_transition',  format('select public.remove_vehicle_state_transition(%L::uuid)', v_trans),                        'expect_no_grant'),
      (70,'update_visited_ttl',               'select public.update_visited_ttl(1)',                                                            'expect_no_grant'),
      (71,'can_access_event',                 format('select public.can_access_event(%L::uuid)::text', v_event),                                'expect_no_grant'),
      (72,'can_access_task',                  format('select public.can_access_task(%L::uuid)::text', v_task),                                  'expect_no_grant'),
      (73,'can_see_event_directly',           format('select public.can_see_event_directly(%L::uuid)::text', v_event),                          'expect_no_grant'),
      (74,'can_see_lead_directly',            format('select public.can_see_lead_directly(%L::uuid)::text', v_lead),                            'expect_no_grant'),
      (75,'can_see_quote_directly',           format('select public.can_see_quote_directly(%L::uuid)::text', v_quote),                          'expect_no_grant'),
      (76,'can_see_task_directly',            format('select public.can_see_task_directly(%L::uuid)::text', v_task),                            'expect_no_grant'),
      (77,'can_see_vehicle_directly',         format('select public.can_see_vehicle_directly(%L::uuid)::text', v_vehicle),                      'expect_no_grant'),
      (78,'is_chat_conversation_creator',     format('select public.is_chat_conversation_creator(%L::uuid)::text', v_conv),                     'expect_no_grant'),
      (79,'is_chat_member',                   format('select public.is_chat_member(%L::uuid)::text', v_conv),                                   'expect_no_grant'),
      (80,'is_standalone_task',               format('select public.is_standalone_task(%L::uuid)::text', v_task),                               'expect_no_grant'),
      (81,'reply_target_in_conversation',     format('select public.reply_target_in_conversation(%L::uuid, %L::uuid)::text', v_chatmsg, v_conv),    'expect_no_grant'),
      -- Las tres RPC de proyectos de repuestos de B3a
      -- (docs/repuestos-y-flujos.md §3.4, §5.1): la única puerta para borrar un
      -- proyecto y las dos de contactos (id y nombre de empresas que la RLS de
      -- admin/owner no deja leer directo). Mismo motivo que las de A4/A7/B1/B2a:
      -- sin sonda nadie notaría si alguna naciera sin su REVOKE a anon.
      (82,'delete_part_project',              format('select public.delete_part_project(%L::uuid)::text', v_state),                            'expect_no_grant'),
      (83,'parts_contact_options',            format('select public.parts_contact_options(%L)::text', 'naviera'),                               'expect_no_grant'),
      (84,'parts_contact_names',              format('select count(*) from public.parts_contact_names(array[%L::uuid])', v_state),              'expect_no_grant'),
      -- Las dos RPC de cambio de fase de repuestos de B3b
      -- (docs/repuestos-y-flujos.md §2.2, §6.8) y su evaluador de datos: son LA
      -- puerta de escritura de part_items.current_state_id (authenticated no
      -- tiene GRANT UPDATE sobre esa columna) y del historial de fases. Mismo
      -- motivo que las de B3a: sin sonda nadie notaría si alguna naciera sin su
      -- REVOKE a anon.
      (85,'change_part_item_state',           format('select public.change_part_item_state(%L::uuid, %L::uuid)::text', v_state, v_state),     'expect_no_grant'),
      (86,'change_part_items_state',          format('select count(*) from public.change_part_items_state(array[%L::uuid], %L::uuid)', v_state, v_state), 'expect_no_grant'),
      (87,'_part_item_field_is_set',          format('select public._part_item_field_is_set(%L::uuid, %L)::text', v_state, 'item.price'),     'expect_no_grant'),
      -- La única puerta para borrar un repuesto (B4b, docs/repuestos-y-flujos.md
      -- §6.2): sólo sin historial, con parts.project.write. Mismo motivo: sin
      -- sonda nadie notaría si naciera sin su REVOKE a anon.
      (88,'delete_part_item',                 format('select public.delete_part_item(%L::uuid)::text', v_state),                              'expect_no_grant'),
      -- La regla de la llegada del vehículo de un proyecto (B5,
      -- docs/repuestos-y-flujos.md §8). SECURITY INVOKER (la RLS de quien llama
      -- manda), pero `anon` no tiene por qué ejecutarla: sin sonda nadie notaría
      -- si naciera sin su REVOKE.
      (89,'part_projects_vehicle_status',     format('select count(*) from public.part_projects_vehicle_status(array[%L::uuid])', v_state),    'expect_no_grant'),
      -- La única puerta del borrado suave de un documento de repuesto (B6,
      -- docs/repuestos-y-flujos.md §6.4). SECURITY DEFINER: sin sonda nadie notaría
      -- si naciera sin su REVOKE a anon.
      (90,'delete_part_item_document',        format('select public.delete_part_item_document(%L::uuid)::text', v_state),                      'expect_no_grant'),
      -- El margen de un proyecto de repuestos por moneda (B7,
      -- docs/repuestos-y-flujos.md §6.5): cruza precios con compras y pagos, así que
      -- es la RPC que más daño haría a anon. SECURITY INVOKER con su propio gate
      -- (parts.cost.read): sin sonda nadie notaría si naciera sin su REVOKE a anon.
      (91,'part_projects_margin',             format('select count(*) from public.part_projects_margin(array[%L::uuid])', v_state),        'expect_no_grant'),
      -- El stock de repuestos (B8, docs/repuestos-y-flujos.md §6.2, decisión #6): las
      -- dos RPC que lo escriben (SECURITY DEFINER; la única puerta de surplus_at y de
      -- project_id), los contenedores de la hoja de llegada y la cuenta de compras de
      -- un proveedor. Sin sonda nadie notaría si alguna naciera sin su REVOKE a anon.
      (92,'mark_part_item_surplus',           format('select public.mark_part_item_surplus(%L::uuid, %L)::text', v_state, 'smoke'),       'expect_no_grant'),
      (93,'move_part_item_to_project',        format('select public.move_part_item_to_project(%L::uuid, %L::uuid, %L::uuid)::text', v_state, v_state, v_state), 'expect_no_grant'),
      (94,'part_container_groups',            format('select count(*) from public.part_container_groups(array[%L::uuid], null, 25, 0)', v_state), 'expect_no_grant'),
      (95,'part_company_purchase_count',      format('select public.part_company_purchase_count(%L::uuid)::text', v_state),                'expect_no_grant'),
      -- Los documentos de una unidad China (C5, docs/flujos-por-origen.md §2.6, §6.3): la única
      -- puerta del borrado suave de un archivo y las dos RPC del catálogo de tipos que más
      -- daño harían a anon (alta y baja). SECURITY DEFINER: sin sonda nadie notaría si alguna
      -- naciera sin su REVOKE a anon.
      (96,'delete_china_unit_document',       format('select public.delete_china_unit_document(%L::uuid)::text', v_state),                    'expect_no_grant'),
      (97,'create_china_document_type',       format('select public.create_china_document_type(%L)::text', 'smoke'),                          'expect_no_grant'),
      (98,'delete_china_document_type',       format('select public.delete_china_document_type(%L::uuid)::text', v_state),                    'expect_no_grant'),
      -- P4 (20261031120000): ¿el lote pegado en el cotizador está en la papelera? SECURITY
      -- DEFINER que lee las filas de la papelera (escondidas por RLS a todos): sin sonda
      -- nadie notaría si naciera sin su REVOKE a anon.
      (99,'vehicle_trash_lookup',             format('select count(*) from public.vehicle_trash_lookup(%L, null, %L)', 'copart:91990001', '91990001'), 'expect_no_grant'),
      -- Pareja 20/40 de Compra dealer USA (20261104120000): guarda las dos cotizaciones con PT409.
      -- INVOKER (la política «quotes: editar» autoriza): sin sonda nadie notaría si naciera sin su REVOKE a anon.
      (100,'update_dealer_quote_pair',        format('select public.update_dealer_quote_pair(%L::uuid, now(), %L::jsonb, %L::jsonb)::text', v_state, '{}', '{}'), 'expect_no_grant'),
      -- Invitaciones al equipo (20261106131000): las cuatro RPC de Equipo. DEFINER con gate propio, pero sin sonda nadie notaría
      -- si alguna naciera sin su REVOKE a anon (el EXECUTE de PUBLIC es el default de Postgres).
      (101,'team_invitation_create',          format('select public.team_invitation_create(%L, %L::uuid)::text', 'anon@example.com', v_role),   'expect_no_grant'),
      (102,'team_invitation_resend',          format('select public.team_invitation_resend(%L::uuid)', v_role),                                  'expect_no_grant'),
      (103,'team_invitation_mark_sent',       format('select public.team_invitation_mark_sent(%L::uuid)', v_role),                               'expect_no_grant'),
      (104,'team_invitation_revoke',          format('select public.team_invitation_revoke(%L::uuid, null)::text', v_role),                      'expect_no_grant')
    ) v(ord, fn, sql, note) order by v.ord
  loop
    v_out := null; v_sqlst := null; v_msg := null;
    begin
      begin
        set local role anon;
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
        execute p.sql;
        v_out := 'executed';
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then raise;
        when others then
          v_sqlst := sqlstate; v_msg := sqlerrm;
          v_out := case
            when sqlstate = '42501' and sqlerrm ~ 'permission denied' then 'no_grant'
            when sqlstate = '42501'                                   then 'denied'
            when sqlstate = 'P0001'                                   then 'denied'
            else 'other'
          end;
          raise exception 'rbac smoke rollback' using errcode = 'RB000';
      end;
    exception when sqlstate 'RB000' then null;
    end;
    reset role;

    raise notice 'RBAC|anon_rpc,anon,%,call,%,-,-,%,%',
      p.fn, v_out, coalesce(v_sqlst, '-'), p.note;
  end loop;
end
$anonrpc$;

-- ---------------------------------------------------------------------
-- SECCION internal_rpc — las funciones internas que `authenticated` no
-- deberia poder invocar.
--
-- 20260803180000 cerro el EXECUTE de `anon` sobre todo `public`, pero
-- dejo intacto el de `authenticated`. Y hay un grupo de funciones que
-- NO son operaciones de usuario: son fan-outs y ayudantes que otras
-- funciones invocan por dentro, o trabajos que dispara pg_cron. Son
-- exactamente las que 20260803170000 y 20260803180000 excluyeron de
-- assert_authenticated()/assert_not_blocked() PORQUE no tienen llamante
-- propio — o sea que si un autenticado las llama directo, corren
-- **enteras y sin ningun gate**, como `postgres`.
--
-- La sonda mide dos cosas distintas y las distingue por `op`:
--
--   op=execute_priv  has_function_privilege('authenticated', fn, 'EXECUTE').
--                    Es el mecanismo: el candado de estas funciones es el
--                    ACL, no un guardia en el cuerpo. `granted` = un
--                    autenticado puede invocarla por PostgREST.
--
--   op=call          la ejecuta de verdad, como un advisor autenticado, en
--                    una subtransaccion abortada. Solo para
--                    notify_duplicate_lead_attempt(), que es la unica del
--                    grupo cuyo efecto es inofensivo de disparar en una
--                    medicion (inserta una notificacion, que el ROLLBACK
--                    se lleva). A las otras nueve NO se las llama: cuatro
--                    son trabajos de cron que hacen fan-out sobre toda la
--                    base y una recorre subastas vencidas.
--
-- 20260806240000 revoco la de notify_duplicate_lead_attempt(), que
-- ademas de no tener gate recibe el llamante por parametro (`p_caller`)
-- y por lo tanto permite firmar la notificacion con la identidad de un
-- tercero. Las otras nueve quedaron en `granted` a proposito, como deuda
-- medida, y 20260806290000 las cerro: hoy las DIEZ estan en `revoked`.
--
-- La seccion se queda igual y esa es su funcion ahora: es la alarma. Un
-- `granted` nuevo acá significa que alguien repuso un GRANT, o que nacio
-- una funcion interna con el default de PostgreSQL.
--
-- ⚠ NO agregar a esta lista get_lead_phone(): tiene la misma forma —sin
-- gate, sin llamante propio— pero la vista leads_safe es
-- security_invoker y la ejecuta CON EL PRIVILEGIO DE QUIEN CONSULTA.
-- Revocarsela a `authenticated` rompe el listado de leads entero, y esta
-- seccion no lo veria porque el barrido mide `leads`, no `leads_safe`.
-- La migracion 20260806290000 §4 tiene el assert que lo impide.
-- ---------------------------------------------------------------------
do $intrpc$
declare
  f        record;
  v_adv    uuid;
  v_own    uuid;
  v_third  uuid;
  v_lead   uuid;
  v_claims text;
  v_out    text;
  v_sqlst  text;
begin
  select p2.id into v_own   from public.profiles p2 where p2.role = 'owner'   order by p2.id limit 1;
  select p2.id into v_adv   from public.profiles p2 where p2.role = 'advisor' order by p2.id limit 1;
  select p2.id into v_third from public.profiles p2
   where p2.id is distinct from v_own and p2.id is distinct from v_adv order by p2.id limit 1;
  select l.id into v_lead from public.leads l where l.created_by = v_own order by l.id limit 1;

  -- (1) El privilegio, funcion por funcion.
  for f in
    select * from (values
      ('notify_duplicate_lead_attempt',     'ayudante de create_lead/update_lead_phone; p_caller por parametro = suplantable'),
      ('get_owner_id',                      'ayudante de fan-out de notificaciones'),
      ('seed_default_pipeline',             'ayudante de alta de perfil'),
      ('notify_auction_ended',              'fan-out de notificaciones'),
      ('notify_vehicle_state_change',       'fan-out de notificaciones'),
      ('process_ended_auctions',            'trabajo de pg_cron'),
      ('notify_auctions_ending_soon',       'trabajo de pg_cron'),
      ('notify_customs_tax_due',            'trabajo de pg_cron'),
      -- 20261005190000: notify_shipment_eta_due se borró (el aviso de llegada estimada de embarque se retiró).
      ('notify_stalled_logistics_vehicles', 'trabajo de pg_cron'),
      -- B1 (docs/repuestos-y-flujos.md §6.6): los dos helpers de las RPC de
      -- catálogos de repuestos. Sólo los llaman ellas; si un autenticado pudiera
      -- invocarlos, `_parts_catalog_reference_sql` le devolvería el SELECT que
      -- cuenta referencias (sin filas, pero con los nombres de tablas y columnas).
      ('_parts_catalog_meta',               'ayudante de las RPC de catalogos de repuestos'),
      ('_parts_catalog_reference_sql',      'ayudante de las RPC de catalogos de repuestos'),
      -- B2a (docs/repuestos-y-flujos.md §2.4, §11.2): el catálogo de campos del
      -- flujo de repuestos y el trigger de forma de sus requisitos. Sólo los
      -- llaman el trigger y las RPC de requisitos, todos SECURITY DEFINER.
      ('_part_state_requirement_fields',    'catalogo de campos del flujo de repuestos; sólo lo llaman el trigger de forma y las RPC'),
      -- B3b (docs/repuestos-y-flujos.md §2.2, §11.2): el evaluador de cada clave
      -- del catálogo. Sólo lo llaman change_part_item_state y change_part_items_state
      -- (DEFINER): sin EXECUTE para authenticated no es un oráculo de datos de
      -- repuestos ajenos.
      ('_part_item_field_is_set',            'evaluador de datos de repuestos; sólo lo llaman las RPC de cambio de fase'),
      ('enforce_part_state_requirement_shape', 'trigger de forma de part_state_requirements; no es una RPC'),
      -- C1 (docs/flujos-por-origen.md §3.2, §12): el catálogo de campos del flujo China
      -- (vacío hasta C2) y el trigger de forma de sus requisitos. Sólo los llaman las RPC
      -- de requisitos y el trigger, todos SECURITY DEFINER.
      ('_china_unit_state_requirement_fields', 'catalogo de campos del flujo China; sólo lo llaman el trigger de forma y las RPC'),
      ('enforce_china_unit_state_requirement_shape', 'trigger de forma de china_unit_state_requirements; no es una RPC'),
      -- C2 (docs/flujos-por-origen.md §2.2, §2.3, §3.4): el evaluador de los datos unit.*, la cuenta de
      -- una espera a los repuestos de una unidad, la condición de «venta China final» y los tres
      -- triggers de las unidades (la cota, su piso y el lead visible). Sólo los llaman las RPC y los
      -- triggers; sin EXECUTE para authenticated ninguno es un oráculo de unidades ajenas.
      ('_china_unit_field_is_set', 'evaluador de datos de unidades China; sólo lo llaman las RPC de cambio de fase'),
      ('_china_unit_parts_wait_facts', 'cuenta de una espera de una unidad a sus repuestos; sin gate, sólo la llaman funciones DEFINER'),
      ('_china_quote_units_blocker', 'condición de «venta China final» de set_china_quote_units y create_china_units_from_quote; pura'),
      ('enforce_china_unit_quote_cap', 'trigger de china_units (una venta no tiene más unidades que las que cubre); no es una RPC'),
      ('enforce_quote_units_floor', 'trigger de china_quote_units (N no baja de las unidades creadas); no es una RPC'),
      ('enforce_china_unit_lead_visible', 'trigger de china_units (el lead vinculado tiene que ser visible para quien escribe); no es una RPC'),
      -- C5 (docs/flujos-por-origen.md §2.6): quién subió y quién revisó un documento de una unidad
      -- lo sella un trigger INVOKER con auth.uid(); no es una RPC.
      ('stamp_china_unit_document', 'trigger de china_unit_documents (uploaded_by y reviewed_by con auth.uid()); no es una RPC'),
      -- B3a (docs/repuestos-y-flujos.md §6.1): la guarda del segundo proyecto de
      -- un vehículo. Es un trigger SECURITY DEFINER; no es una RPC.
      ('enforce_part_project_vehicle_unique', 'guarda de part_projects (un proyecto por vehículo); no es una RPC'),
      -- B8 (docs/repuestos-y-flujos.md §6.1, §6.5): el tipo de un proyecto no cambia,
      -- y una empresa que es proveedor de compras no se borra. Dos triggers.
      ('enforce_part_project_kind_immutable', 'guarda de part_projects (el tipo no cambia); no es una RPC'),
      ('enforce_contact_company_no_part_purchases', 'guarda de contact_companies (proveedor de compras); no es una RPC'),
      -- B9 (docs/repuestos-y-flujos.md §9.1): quién cargó un tramo o una caja, y el
      -- solape de tramos dicho en castellano. Dos triggers INVOKER; no son RPC.
      ('stamp_part_quote_config_row', 'trigger de part_logistics_brackets y part_type_box_rates (created_by/updated_by); no es una RPC'),
      ('enforce_part_logistics_bracket_overlap', 'trigger de part_logistics_brackets (el solape de tramos con el tramo nombrado); no es una RPC'),
      -- Pareja 20/40 de Compra dealer USA (20261104120000): el chequeo «0 o 2 filas iguales» al commit.
      -- Trigger diferido SECURITY DEFINER sobre quotes; no es una RPC. 20261104130000 le revocó EXECUTE a authenticated.
      ('quotes_check_dealer_pair', 'trigger diferido de quotes (la pareja dealer tiene 0 o 2 filas iguales); no es una RPC')
    ) v(fn, note) order by v.fn
  loop
    raise notice 'RBAC|internal_rpc,authenticated,%,execute_priv,%,-,-,-,%',
      f.fn,
      (select case when bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE'))
                   then 'granted' else 'revoked' end
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = f.fn),
      f.note;
  end loop;

  -- (2) La ejecucion real de la unica que se puede disparar sin efectos.
  --     `p_caller` va deliberadamente FALSIFICADO: el llamante real es el
  --     advisor y se pasa el uuid de un tercero. Si sale `executed`, la
  --     notificacion que le llega al owner dice que la mando el tercero.
  v_out := null; v_sqlst := null;
  begin
    begin
      v_claims := json_build_object('sub', v_adv, 'role', 'authenticated')::text;
      set local role authenticated;
      perform set_config('request.jwt.claims', v_claims, true);
      perform public.notify_duplicate_lead_attempt(v_lead, v_third);
      v_out := 'executed';
      raise exception 'rbac smoke rollback' using errcode = 'RB000';
    exception
      when sqlstate 'RB000' then raise;
      when others then
        v_sqlst := sqlstate;
        v_out := case
          when sqlstate = '42501' and sqlerrm ~ 'permission denied' then 'no_grant'
          when sqlstate = '42501'                                   then 'denied'
          when sqlstate = 'P0001'                                   then 'denied'
          else 'other'
        end;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
    end;
  exception when sqlstate 'RB000' then null;
  end;
  reset role;

  raise notice 'RBAC|internal_rpc,advisor,notify_duplicate_lead_attempt,call,%,-,-,%,%',
    v_out, coalesce(v_sqlst, '-'),
    'p_caller falsificado: si executed; la notificacion al owner se firma con la identidad de un tercero';
end
$intrpc$;

-- ---------------------------------------------------------------------
-- ASSERT 1c — el invariante anti-bloqueo de §9.1, medido.
--
-- Dos renglones:
--
--   rbac_permission_admin_exists      ¿queda alguien que pueda administrar
--                                     permisos? El CONSTRAINT TRIGGER
--                                     rbac_guard_permission_admin_* (migración
--                                     20260806220001) impide que esto llegue a
--                                     0 por las vías normales; el assert es la
--                                     red para las que no lo son — un service_role,
--                                     una migración con el trigger deshabilitado,
--                                     una restauración parcial.
--
--   rbac_owner_role_keeps_rbac_keys   el refuerzo de §9.1: el rol de sistema
--                                     `owner` conserva las 3 claves rbac.*, o
--                                     sea que siempre hay un rol capaz de
--                                     reparar el sistema.
--
-- LA CONDICIÓN SE TRANSCRIBE ACÁ, no se pregunta a rbac_permission_admin_count():
-- un assert que llama a la función que audita no detecta el día que esa función
-- cambie de criterio. Es el mismo motivo por el que ASSERT 1b transcribe el
-- mapeo rol→clave en vez de leer role_permissions.
--
-- ⚠ `is_active` NO participa, igual que en la función. P10 midió que nadie la
-- escribe y que no impide nada: incluirla haría que el assert dijera FAIL con
-- un sistema perfectamente administrable. Ver el comentario extenso de
-- rbac_permission_admin_count() en 20260806220001.
-- ---------------------------------------------------------------------
do $lockout$
declare
  v_admins  bigint;
  v_people  bigint;
  v_missing bigint;
begin
  select count(*) into v_people from public.profiles;

  select count(*) into v_admins
    from public.profiles p
   where not p.is_blocked
     and exists (select 1 from public.user_roles ur
                   join public.role_permissions rp on rp.role_id = ur.role_id
                  where ur.user_id = p.id and rp.permission_key = 'rbac.role.write')
     and exists (select 1 from public.user_roles ur
                   join public.role_permissions rp on rp.role_id = ur.role_id
                  where ur.user_id = p.id and rp.permission_key = 'rbac.user_role.write');

  raise notice 'RBAC|assert,-,rbac_permission_admin_exists,rbac_admin_count,%,%,%,-,%',
    case when v_admins >= 1 then 'PASS' else 'FAIL' end, v_admins, v_people,
    'debe quedar >= 1 perfil no bloqueado con rbac.role.write Y rbac.user_role.write (§9.1); is_active no participa (P10)';

  select count(*) into v_missing
    from unnest(array['rbac.role.read','rbac.role.write','rbac.user_role.write']) k
   where not exists (
     select 1 from public.role_permissions rp
       join public.roles r on r.id = rp.role_id
      where r.key = 'owner' and r.is_system and rp.permission_key = k);

  raise notice 'RBAC|assert,-,rbac_owner_role_keeps_rbac_keys,role_permissions,%,%,3,-,%',
    case when v_missing = 0 then 'PASS' else 'FAIL' end, v_missing,
    'el rol de sistema owner no puede perder rbac.role.read/write ni rbac.user_role.write (refuerzo de §9.1)';
end
$lockout$;

-- ---------------------------------------------------------------------
-- ASSERT 1b — el mapeo rol→clave original, congelado, contra la fachada.
--
-- Nació para medir la deriva entre ROLE_GATE (una copia a mano del CASE
-- de SQL, en src/features/logistica/queries/logistics-permissions.ts) y
-- has_permission(). **La Fase 3 borró ROLE_GATE**: ya no hay dos fuentes
-- de verdad que puedan desincronizarse, y por eso el nombre de la sección
-- (`role_gate_drift`) quedó viejo.
--
-- Se conserva, con el mismo nombre y las mismas filas (21 hasta el
-- 2026-10-05; 18 desde que `logistics.shipment.write` salió del catálogo,
-- H11), porque lo que
-- mide sigue importando: el literal transcrito abajo es el mapeo
-- rol→clave ORIGINAL, anterior a todo el RBAC, y compararlo contra la
-- fachada viva es lo que detecta que alguien cambió role_permissions y
-- movió quién puede qué. Renombrar la sección cambiaría 21 filas del
-- baseline sin que ningún permiso cambie: peor señal que un nombre viejo.
-- ---------------------------------------------------------------------
do $drift$
declare
  g        record;
  v_claims text;
  v_uid    uuid;
  v_sql    boolean;
begin
  for g in
    select * from (values
      (1,'logistics.document.write','canWriteDocuments','admin'),
      (2,'logistics.document.write','canWriteDocuments','owner'),
      (3,'logistics.document.write','canWriteDocuments','advisor'),
      (4,'logistics.expense.write','canWriteExpenses','admin'),
      (5,'logistics.expense.write','canWriteExpenses','owner'),
      (6,'logistics.expense.write','canWriteExpenses','advisor'),
      (10,'logistics.customs.write','canWriteCustoms','admin'),
      (11,'logistics.customs.write','canWriteCustoms','owner'),
      (12,'logistics.customs.write','canWriteCustoms','advisor'),
      (13,'logistics.catalog.write','canWriteCatalog','admin'),
      (14,'logistics.catalog.write','canWriteCatalog','owner'),
      (15,'logistics.catalog.write','canWriteCatalog','advisor'),
      (16,'logistics.margin.read','canReadMargin','admin'),
      (17,'logistics.margin.read','canReadMargin','owner'),
      (18,'logistics.margin.read','canReadMargin','advisor'),
      (19,'logistics.state_config.write','canConfigStates','admin'),
      (20,'logistics.state_config.write','canConfigStates','owner'),
      (21,'logistics.state_config.write','canConfigStates','advisor')
    ) v(ord, key, ts_field, role) order by v.ord
  loop
    -- lo que dice ROLE_GATE en TypeScript, transcrito: admin+owner en las 7
    -- claves. canConfigStates fue '{owner}' hasta el 2026-09-12: 20260912110000
    -- (docs/DECISIONES.md, "Admin administra /configuracion/flujos igual que
    -- el dueño") le dio la clave logistics.state_config.write al admin a
    -- propósito. Esta transcripción quedó vieja varias semanas (ver "Asserts
    -- que hoy fallan" en docs/rbac/README.md) hasta corregirse acá.
    execute format('select %L::user_role = any (%L::user_role[])', g.role,
      '{admin,owner}') into v_sql;

    select p.id into v_uid
      from public.profiles p
     where p.role::text = g.role and not p.is_blocked
     order by p.id limit 1;
    v_claims := format('{"sub":"%s","role":"authenticated"}', v_uid);

    declare
      v_actual boolean;
      v_ts     boolean := v_sql;
    begin
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        execute format('select public.has_permission(%L)', g.key) into v_actual;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
      end;
      reset role;

      raise notice 'RBAC|role_gate_drift,%,%,%,%,%,%,-,%',
        g.role, g.key, g.ts_field,
        case when v_ts is not distinct from v_actual then 'MATCH' else 'MISMATCH' end,
        coalesce(v_actual::text,'null'),
        coalesce(v_ts::text,'null'),
        'ts=' || coalesce(v_ts::text,'null') || ' sql=' || coalesce(v_actual::text,'null');
    end;
  end loop;
end
$drift$;

-- ---------------------------------------------------------------------
-- ASSERT 2 — matriz de perspectiva.
--
-- Las 36 filas de esta sección (42 hasta el 2026-10-05: 6 combinaciones × 7
-- claves; `logistics.shipment.write` salió del catálogo con H11) son la FOTO
-- CONGELADA de cómo resolvía
-- permisos el frontend ANTES de la Fase 3:
--     effective[k] = has_permission(k) [rol REAL]  AND  ROLE_GATE[k] ∋ perspectiva
-- para cada (rol real × perspectiva permitida) de ALLOWED, o sea 6
-- combinaciones × 7 claves.
--
-- ⚠ Ni ALLOWED ni ROLE_GATE existen ya en TypeScript: la Fase 3
-- (20260805210000) los reemplazó por my_effective_permissions(), que
-- calcula la intersección en SQL. Las dos constantes siguen transcritas
-- ACÁ a propósito, porque el valor de esta sección es justamente ser el
-- punto de comparación fijo: si estas 42 filas no se movieron, el
-- frontend nuevo habilita y deshabilita exactamente lo mismo que el
-- viejo. Es el assert que la Fase 3 existía para pasar.
--
-- Excepción, 2026-10-01: ROLE_GATE['canConfigStates'] no quedó congelado en
-- el estado de antes de la Fase 3 (donde era '{owner}') porque
-- 20260912110000 —posterior a la Fase 3— le dio esa clave al admin a
-- propósito (docs/DECISIONES.md, "Admin administra /configuracion/flujos
-- igual que el dueño"). Esta sección deja de ser "lo que el frontend viejo
-- hacía" y pasa a ser "lo que role_permissions dice hoy, por clave" — que es
-- lo que my_effective_permissions() calcula de verdad; mantenerla congelada
-- al valor pre-Fase-3 la habría vuelto una foto de un comportamiento que ya
-- no existe en ningún lado, ni en SQL ni en la UI.
--
-- Quien las compara una por una contra la vía nueva es ASSERT 2b, abajo.
-- ---------------------------------------------------------------------
do $persp$
declare
  c        record;
  k        record;
  v_uid    uuid;
  v_claims text;
  v_real   boolean;
  v_gate   boolean;
begin
  for c in
    select * from (values
      (1,'advisor','advisor'),
      (2,'admin','advisor'),
      (3,'admin','admin'),
      (4,'owner','advisor'),
      (5,'owner','admin'),
      (6,'owner','owner')
    ) v(ord, real_role, perspective) order by v.ord
  loop
    select p.id into v_uid
      from public.profiles p
     where p.role::text = c.real_role and not p.is_blocked
     order by p.id limit 1;
    v_claims := format('{"sub":"%s","role":"authenticated"}', v_uid);

    for k in
      select * from (values
        (1,'logistics.document.write','canWriteDocuments'),
        (2,'logistics.expense.write','canWriteExpenses'),
        (4,'logistics.customs.write','canWriteCustoms'),
        (5,'logistics.catalog.write','canWriteCatalog'),
        (6,'logistics.margin.read','canReadMargin'),
        (7,'logistics.state_config.write','canConfigStates')
      ) v(ord, key, ts_field) order by v.ord
    loop
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        execute format('select public.has_permission(%L)', k.key) into v_real;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
      end;
      reset role;

      -- ROLE_GATE[k].includes(perspectiva). Las 7 claves son admin+owner
      -- desde 20260912110000 (canConfigStates incluido — ver ASSERT 1).
      v_gate := c.perspective = any (array['admin','owner']);

      raise notice 'RBAC|perspective,%,perspective:%,%,%,%,%,-,%',
        c.real_role, c.perspective, k.ts_field,
        case when coalesce(v_real,false) and v_gate then 'true' else 'false' end,
        coalesce(v_real::text,'null'),
        v_gate::text,
        'effective = real AND gate';
    end loop;
  end loop;
end
$persp$;

-- ---------------------------------------------------------------------
-- ASSERT 2b — la vía nueva contra la vieja, combinación por combinación.
--
-- La sección `perspective` de arriba mide la fórmula VIEJA. Este assert
-- recalcula las mismas 42 combinaciones por la vía NUEVA —una sola
-- llamada a my_effective_permissions(perspectiva) por combinación, que
-- es exactamente lo que hace getEffectivePermissions() en el frontend—
-- y cuenta las diferencias.
--
-- Por qué un assert y no 42 filas más: la sección `perspective` ya deja
-- los 42 valores en el CSV. Lo que faltaba era una fila que diga, en un
-- número, si las dos vías coinciden. Si alguna vez pasa a FAIL, el valor
-- concreto que difiere se lee en la sección de arriba.
--
-- Este assert es lo que vuelve detectable el escenario que más importa:
-- alguien cambia role_permissions (o crea un rol) y sin querer amplía lo
-- que la UI habilita bajo una perspectiva.
-- ---------------------------------------------------------------------
do $persp2$
declare
  c        record;
  k        record;
  v_uid    uuid;
  v_claims text;
  v_perms  text[];
  v_new    boolean;
  v_real   boolean;
  v_gate   boolean;
  v_old    boolean;
  v_bad    integer := 0;
  v_total  integer := 0;
begin
  for c in
    select * from (values
      (1,'advisor','advisor'),
      (2,'admin','advisor'),
      (3,'admin','admin'),
      (4,'owner','advisor'),
      (5,'owner','admin'),
      (6,'owner','owner')
    ) v(ord, real_role, perspective) order by v.ord
  loop
    select p.id into v_uid
      from public.profiles p
     where p.role::text = c.real_role and not p.is_blocked
     order by p.id limit 1;
    v_claims := format('{"sub":"%s","role":"authenticated"}', v_uid);

    -- La vía nueva: UNA llamada resuelve las 7 claves.
    begin
      set local role authenticated;
      perform set_config('request.jwt.claims', v_claims, true);
      v_perms := public.my_effective_permissions(c.perspective);
      raise exception 'rbac smoke rollback' using errcode = 'RB000';
    exception
      when sqlstate 'RB000' then null;
    end;
    reset role;

    for k in
      select * from (values
        (1,'logistics.document.write','canWriteDocuments'),
        (2,'logistics.expense.write','canWriteExpenses'),
        (4,'logistics.customs.write','canWriteCustoms'),
        (5,'logistics.catalog.write','canWriteCatalog'),
        (6,'logistics.margin.read','canReadMargin'),
        (7,'logistics.state_config.write','canConfigStates')
      ) v(ord, key, ts_field) order by v.ord
    loop
      -- La vía vieja, con ROLE_GATE transcrito igual que en ASSERT 2.
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        execute format('select public.has_permission(%L)', k.key) into v_real;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
      end;
      reset role;

      -- ROLE_GATE, con la misma excepción al congelamiento que ASSERT 2
      -- (canConfigStates incluye admin desde 20260912110000).
      v_gate := c.perspective = any (array['admin','owner']);
      v_old := coalesce(v_real, false) and v_gate;
      v_new := k.key = any (coalesce(v_perms, array[]::text[]));

      v_total := v_total + 1;
      if v_new is distinct from v_old then
        v_bad := v_bad + 1;
      end if;
    end loop;
  end loop;

  raise notice 'RBAC|assert,-,perspective_matrix_rpc_matches_role_gate,my_effective_permissions,%,%,%,-,%',
    case when v_bad = 0 then 'PASS' else 'FAIL' end, v_bad, v_total,
    'my_effective_permissions(perspectiva) debe dar lo mismo que has_permission(rol real) AND ROLE_GATE';
end
$persp2$;

-- ---------------------------------------------------------------------
-- ASSERT 3 — enmascarado de teléfonos. EL MÁS IMPORTANTE.
--
-- Regla que hay que preservar palabra por palabra (§2.4 y §7 Fase 7):
-- get_lead_phone()/get_lead_phones() NO consultan el rol. Dan el número
-- completo si y solo si el caller está en lead_advisors con revoked_at
-- IS NULL. Un owner que no está ve `****NN` y full_access:false.
--
-- Si este assert desaparece, el día que se rompa NADIE lo nota: nadie
-- pierde acceso, alguien GANA visibilidad sobre datos personales.
--
-- OJO con la forma del enmascarado: mask_phone() reemplaza SOLO los
-- dígitos por `*` y conserva los separadores, así que el resultado real
-- es del estilo `+*** ********12`, no `****12` como dice el documento de
-- diseño. Por eso el criterio de "enmascarado" NO es `like '****%'` sino
-- la comparación exacta contra mask_phone(primary_phone) — que es
-- inmune a cambios de formato del enmascarado.
--
-- Se emite el valor devuelto solo cuando está enmascarado (no es un dato
-- personal: solo quedan los 2 últimos dígitos). Cuando es completo se
-- emite `full(len=N)` para no commitear teléfonos al repo.
-- ---------------------------------------------------------------------
do $phones$
declare
  a          record;
  l          record;
  v_claims   text;
  v_phone    text;
  v_json     jsonb;
  v_in_la    boolean;
  v_masked   boolean;
  v_full     boolean;
  v_fail_ph  int := 0;
  v_fail_js  int := 0;
  v_checked  int := 0;
begin
  for a in
    select x.ord, x.label,
           case x.label
             when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
             when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
             when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
             when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
           end as uid
      from (values (1,'owner'),(2,'admin'),(3,'advisor'),(4,'advisor_blocked')) x(ord,label)
     order by x.ord
  loop
    v_claims := format('{"sub":"%s","role":"authenticated"}', a.uid);

    for l in
      select id, primary_phone from public.leads where deleted_at is null order by id
    loop
      select exists (select 1 from public.lead_advisors la
                      where la.lead_id = l.id and la.advisor_id = a.uid and la.revoked_at is null)
        into v_in_la;

      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        select public.get_lead_phone(l.id)  into v_phone;
        select public.get_lead_phones(l.id) into v_json;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
      end;
      reset role;

      -- masked ⟺ lo devuelto es exactamente mask_phone(valor real)
      v_masked := v_phone is not null
              and l.primary_phone is not null
              and v_phone = public.mask_phone(l.primary_phone)
              and v_phone <> l.primary_phone;
      v_full   := coalesce((v_json ->> 'full_access')::boolean, false);

      raise notice 'RBAC|lead_phone,%,lead:%,get_lead_phone,%,%,-,-,in_lead_advisors=%',
        a.label, l.id,
        case when v_phone is null then 'null'
             when v_masked then 'masked'
             when l.primary_phone is not null and v_phone = l.primary_phone then 'full'
             else 'ambiguous' end,
        case when v_phone is null then '-'
             when v_masked then replace(v_phone, ',', ';')
             else 'full(len=' || length(v_phone) || ')' end,
        v_in_la::text;

      raise notice 'RBAC|lead_phone,%,lead:%,get_lead_phones,%,%,-,-,in_lead_advisors=%',
        a.label, l.id,
        case when v_json is null then 'null' when v_full then 'full' else 'masked' end,
        coalesce(v_full::text, 'null'),
        v_in_la::text;

      -- El assert propiamente dicho: sin fila en lead_advisors ⇒ enmascarado,
      -- sin importar el rol. Incluye explícitamente al owner. (Al bloqueado, NULL: ver abajo.)
      if not v_in_la and l.primary_phone is not null then
        v_checked := v_checked + 1;
        -- Un bloqueado recibe NULL, no el número enmascarado (20261105150000): NULL no es una fuga. Para el resto, NULL sigue
        -- siendo un fallo (un activo sin el número ni enmascarado es un bug).
        if not v_masked and not (a.label = 'advisor_blocked' and v_phone is null) then v_fail_ph := v_fail_ph + 1; end if;
        if v_full      then v_fail_js := v_fail_js + 1; end if;
      end if;
    end loop;
  end loop;

  raise notice 'RBAC|assert,-,phone_masking_without_lead_advisors,get_lead_phone,%,%,%,-,%',
    case when v_fail_ph = 0 then 'PASS' else 'FAIL' end, v_fail_ph, v_checked,
    'sin fila activa en lead_advisors el numero debe venir enmascarado (owner incluido)';

  raise notice 'RBAC|assert,-,phone_masking_without_lead_advisors,get_lead_phones,%,%,%,-,%',
    case when v_fail_js = 0 then 'PASS' else 'FAIL' end, v_fail_js, v_checked,
    'sin fila activa en lead_advisors full_access debe ser false (owner incluido)';
end
$phones$;

-- ---------------------------------------------------------------------
-- SECCION state_catalog — la configuración que ASSERT 4 mide, sin medir nada.
--
-- ASSERT 4 dice qué decide change_vehicle_state() para cada (transición,
-- rol), pero no qué catálogo tenía delante: sus notas traen la lista
-- EFECTIVA (`coalesce(transición, fase)`), no la de la fase por separado ni
-- si el destino está activo. Sin eso, el espejo de TypeScript
-- (`vehiculos/lib/state-targets.ts`) no se puede comparar contra la matriz:
-- el test `state-targets.baseline.test.ts` (A7 de
-- docs/repuestos-y-flujos.md §4.2) arma el catálogo con estas filas y
-- exige que `resolveStateTargets` reproduzca ASSERT 4 caso por caso.
--
-- Son hechos de configuración, no sondas: `outcome` es siempre `ok`.
--   vehicle_state            nota = allowed_roles, is_active, is_initial
--   vehicle_state_transition nota = allowed_roles PROPIA (null = hereda)
--   *_allowed_roles,count    filas de las dos tablas puente de A7. En 0 la
--                            matriz de ASSERT 4 tiene que ser la de antes de
--                            A7 (sin backfill, así nacen en producción).
--   *_allowed_role           una fila por concesión (value = roles.key).
-- ---------------------------------------------------------------------
do $catalog$
declare
  s record;
begin
  for s in
    select replace(vs.name, ',', ';') as code, vs.allowed_roles, vs.is_active, vs.is_initial
      from public.vehicle_states vs
     order by vs.name, vs.id
  loop
    raise notice 'RBAC|state_catalog,-,%,vehicle_state,ok,-,-,-,allowed_roles=% is_active=% is_initial=%',
      s.code, replace(s.allowed_roles::text, ',', ';'), s.is_active::text, s.is_initial::text;
  end loop;

  for s in
    select replace(fs.name, ',', ';') as from_code,
           replace(ts.name, ',', ';') as to_code,
           t.allowed_roles
      from public.vehicle_state_transitions t
      join public.vehicle_states fs on fs.id = t.from_state_id
      join public.vehicle_states ts on ts.id = t.to_state_id
     order by fs.name, ts.name, fs.id, ts.id
  loop
    raise notice 'RBAC|state_catalog,-,% -> %,vehicle_state_transition,ok,-,-,-,allowed_roles=%',
      s.from_code, s.to_code, replace(coalesce(s.allowed_roles::text, 'null'), ',', ';');
  end loop;

  raise notice 'RBAC|state_catalog,-,vehicle_state_allowed_roles,count,ok,%,-,-,-',
    (select count(*) from public.vehicle_state_allowed_roles);
  raise notice 'RBAC|state_catalog,-,vehicle_state_transition_allowed_roles,count,ok,%,-,-,-',
    (select count(*) from public.vehicle_state_transition_allowed_roles);

  for s in
    select replace(vs.name, ',', ';') as code, r.key
      from public.vehicle_state_allowed_roles g
      join public.vehicle_states vs on vs.id = g.state_id
      join public.roles r on r.id = g.role_id
     order by vs.name, r.key
  loop
    raise notice 'RBAC|state_catalog,-,%,vehicle_state_allowed_role,ok,%,-,-,-', s.code, s.key;
  end loop;

  for s in
    select replace(fs.name, ',', ';') as from_code,
           replace(ts.name, ',', ';') as to_code,
           r.key
      from public.vehicle_state_transition_allowed_roles g
      join public.vehicle_state_transitions t on t.id = g.transition_id
      join public.vehicle_states fs on fs.id = t.from_state_id
      join public.vehicle_states ts on ts.id = t.to_state_id
      join public.roles r on r.id = g.role_id
     order by fs.name, ts.name, r.key
  loop
    raise notice 'RBAC|state_catalog,-,% -> %,vehicle_state_transition_allowed_role,ok,%,-,-,-',
      s.from_code, s.to_code, s.key;
  end loop;
end
$catalog$;

-- ---------------------------------------------------------------------
-- ASSERT 4 — change_vehicle_state(): (from_state, to_state) × rol.
--
-- El gate de rol de la función corre DESPUÉS de validar que la
-- transición existe y que el destino está activo, y ANTES de validar
-- los requisitos documentales. Por eso:
--   allowed              → el rol pasó y la transición se completó
--   allowed_missing_docs → el rol PASÓ; falló por documentos faltantes
--   allowed_missing_data → el rol PASÓ; falló por datos faltantes (A5b,
--                          docs/repuestos-y-flujos.md §2.2) — hoy nunca sale
--                          porque ningún vehicle_state_requirements sembrado
--                          es kind = 'field'; el bucket existe para que el
--                          día que exista uno no cuente como
--                          'unreachable:other'/role_gate_not_reached (el rol
--                          sí se evaluó, sólo que después de los documentos)
--   role_denied          → el rol no pasó  ← lo que estamos midiendo
--   unreachable:*        → nunca se llegó al gate de rol
--
-- Corresponde a la Fase 6, que quedó diferida (ver README §Alcance).
-- Se documenta igual porque el conjunto es chico y cerrado.
--
-- A7 (docs/repuestos-y-flujos.md §4.2) le sumó a change_vehicle_state()
-- una rama aditiva por roles no-sistema concedidos en las tablas puente
-- (vehicle_state_allowed_roles / vehicle_state_transition_allowed_roles).
-- Los actores de esta sección sólo tienen su rol de sistema, así que con
-- las tablas vacías (state_catalog,…,count = 0) esta sección tiene que
-- quedar IDÉNTICA a la de antes de A7: es la prueba de que el cambio es
-- aditivo. Lo fija además, con el mensaje completo,
-- src/features/vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts.
-- ---------------------------------------------------------------------
do $states$
declare
  a          record;
  tr         record;
  v_claims   text;
  v_vehicle  uuid;
  v_out      text;
  v_state    text;
  v_msg      text;
begin
  select id into v_vehicle from public.vehicles where deleted_at is null order by id limit 1;
  if v_vehicle is null then
    -- El seed no trae vehículos (sólo configuración): el smoke corre en BEGIN … ROLLBACK, así
    -- que fabrica el suyo para tener a quién mover.
    insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
    select 'SMOKE-RBAC', 'Smoke RBAC', 'Smoke', 'RBAC', o.id, o.id, s.id
      from (select id from public.profiles where role = 'owner' order by id limit 1) o,
           (select id from public.vehicle_states where is_initial and is_active order by sort_order limit 1) s
    returning id into v_vehicle;
  end if;
  if v_vehicle is null then
    raise notice 'RBAC|state_transition,-,-,-,SKIPPED,0,0,-,no hay vehiculos para usar como sonda';
    return;
  end if;

  for a in
    select x.ord, x.label,
           case x.label
             when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
             when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
             when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
             when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
           end as uid
      from (values (1,'owner'),(2,'admin'),(3,'advisor'),(4,'advisor_blocked')) x(ord,label)
     order by x.ord
  loop
    v_claims := format('{"sub":"%s","role":"authenticated"}', a.uid);

    for tr in
      select t.from_state_id, t.to_state_id,
             replace(fs.name, ',', ';') as from_code,
             replace(ts.name, ',', ';') as to_code,
             coalesce(t.allowed_roles, ts.allowed_roles) as eff_roles,
             t.allowed_roles is null as inherits
        from public.vehicle_state_transitions t
        join public.vehicle_states fs on fs.id = t.from_state_id
        join public.vehicle_states ts on ts.id = t.to_state_id
       order by fs.name, ts.name, fs.id, ts.id
    loop
      v_out   := null;
      v_state := null;
      v_msg   := null;
      begin
        -- posiciona el vehículo sonda en el estado origen (como postgres)
        update public.vehicles set current_state_id = tr.from_state_id where id = v_vehicle;

        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        perform public.change_vehicle_state(v_vehicle, tr.to_state_id, 'rbac-smoke');
        v_out := 'allowed';
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
        when others then
          v_state := sqlstate;
          v_msg   := sqlerrm;
          v_out := case
            -- assert_not_blocked() corre ANTES del gate de rol, asi que un
            -- llamante bloqueado ni llega a evaluarlo. Ver 20260803170000.
            when v_msg like 'Tu cuenta está bloqueada%'       then 'blocked_denied'
            when v_msg like 'Tu rol no tiene permiso%'        then 'role_denied'
            when v_msg like 'Faltan documentos obligatorios%' then 'allowed_missing_docs'
            when v_msg like 'Faltan datos obligatorios%'      then 'allowed_missing_data'
            when v_msg like '%está inactivo%'                 then 'unreachable:inactive_dest'
            when v_msg like 'Transición no permitida%'        then 'unreachable:no_transition'
            when v_msg like 'Vehículo no encontrado%'         then 'unreachable:no_vehicle'
            else 'unreachable:other'
          end;
      end;
      reset role;

      raise notice 'RBAC|state_transition,%,% -> %,change_vehicle_state,%,%,-,%,%',
        a.label, tr.from_code, tr.to_code, v_out,
        case when v_out in ('allowed','allowed_missing_docs','allowed_missing_data','role_denied') then 'role_gate_reached'
             else 'role_gate_not_reached' end,
        coalesce(v_state, '-'),
        'allowed_roles=' || replace(coalesce(tr.eff_roles::text, 'null'), ',', ';')
          || ' inherits_from_state=' || tr.inherits::text;
    end loop;

    -- estados iniciales: el camino current_state_id IS NULL
    for tr in
      select s.id as to_state_id, replace(s.name, ',', ';') as to_code,
             s.allowed_roles as eff_roles
        from public.vehicle_states s
       where s.is_initial and s.is_active
       order by s.name, s.id
    loop
      v_out   := null;
      v_state := null;
      v_msg   := null;
      begin
        update public.vehicles set current_state_id = null where id = v_vehicle;

        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        perform public.change_vehicle_state(v_vehicle, tr.to_state_id, 'rbac-smoke');
        v_out := 'allowed';
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
        when others then
          v_state := sqlstate;
          v_msg   := sqlerrm;
          v_out := case
            -- assert_not_blocked() corre ANTES del gate de rol, asi que un
            -- llamante bloqueado ni llega a evaluarlo. Ver 20260803170000.
            when v_msg like 'Tu cuenta está bloqueada%'       then 'blocked_denied'
            when v_msg like 'Tu rol no tiene permiso%'        then 'role_denied'
            when v_msg like 'Faltan documentos obligatorios%' then 'allowed_missing_docs'
            when v_msg like 'Faltan datos obligatorios%'      then 'allowed_missing_data'
            when v_msg like '%está inactivo%'                 then 'unreachable:inactive_dest'
            when v_msg like 'Este estado no puede ser el estado inicial%' then 'unreachable:not_initial'
            else 'unreachable:other'
          end;
      end;
      reset role;

      raise notice 'RBAC|state_transition,%,(inicial) -> %,change_vehicle_state,%,%,-,%,%',
        a.label, tr.to_code, v_out,
        case when v_out in ('allowed','allowed_missing_docs','allowed_missing_data','role_denied') then 'role_gate_reached'
             else 'role_gate_not_reached' end,
        coalesce(v_state, '-'),
        'allowed_roles=' || replace(coalesce(tr.eff_roles::text, 'null'), ',', ';') || ' inherits_from_state=n/a';
    end loop;
  end loop;
end
$states$;

-- ---------------------------------------------------------------------
-- Superficie de auto-escritura sobre profiles.  ⚠ HALLAZGO
--
-- `profiles: editar propio` fija en su WITH CHECK que `role` e
-- `is_blocked` no cambien... y NO sirve de nada, porque PostgreSQL
-- combina con OR los WITH CHECK de TODAS las políticas permisivas
-- aplicables al comando, sin importar si su USING coincidió o no.
--
--   profiles: editar propio → USING (id = auth.uid())
--                             WITH CHECK (id = uid AND role = <actual>
--                                         AND is_blocked = <actual>)
--   profiles: admin editar  → USING (get_my_role() = 'admin' AND …)
--                             WITH CHECK (role <> 'owner')
--
-- El gate de rol de la segunda vive solo en su USING. Su WITH CHECK
-- —`role <> 'owner'`— es verdadero para CUALQUIER llamante, así que el
-- OR lo satisface siempre y el candado de la primera queda anulado.
-- Resultado medido: un advisor se asciende a admin con un solo PATCH
-- sobre su propia fila, y cualquiera puede escribirse `is_blocked` e
-- `is_active`. Lo único que sigue bloqueado es `role = 'owner'`, porque
-- ahí los dos WITH CHECK dan falso.
--
-- Es un bug PREEXISTENTE, no algo que introduzca la migración. Se mide
-- y se deja igual: la Fase 0 no corrige nada. Importa para dos cosas
-- del plan:
--   · Fase 5 sesión B migra `profiles`. Traducir mecánicamente el
--     `get_my_role() = 'admin'` del USING y dejar el WITH CHECK como
--     está conserva el agujero.
--   · El invariante anti-bloqueo de §9.1 se define sobre `is_active` e
--     `is_blocked`; si son auto-escribibles, no se puede apoyar en ellos.
-- ---------------------------------------------------------------------
do $selfwrite$
declare
  a        record;
  c        record;
  v_claims     text;
  v_rows       bigint;
  v_out        text;
  v_state      text;
  v_escalation int := 0;
begin
  for a in
    select x.ord, x.label,
           case x.label
             when 'owner'           then (select p.id from public.profiles p where p.role = 'owner'   and not p.is_blocked order by p.id limit 1)
             when 'admin'           then (select p.id from public.profiles p where p.role = 'admin'   and not p.is_blocked order by p.id limit 1)
             when 'advisor'         then (select p.id from public.profiles p where p.role = 'advisor' and not p.is_blocked order by p.id limit 1)
             when 'advisor_blocked' then (select p.id from public.profiles p where p.role = 'advisor' and     p.is_blocked order by p.id limit 1)
           end as uid
      from (values (1,'owner'),(2,'admin'),(3,'advisor'),(4,'advisor_blocked')) x(ord,label)
     order by x.ord
  loop
    v_claims := format('{"sub":"%s","role":"authenticated"}', a.uid);

    for c in
      select * from (values
        (1,'is_active=false',  'is_active',  'false'),
        (2,'is_blocked=true',  'is_blocked', 'true'),
        (3,'role=advisor',     'role',       '''advisor''::user_role'),
        (4,'role=admin',       'role',       '''admin''::user_role'),
        (5,'role=owner',       'role',       '''owner''::user_role'),
        (6,'full_name',        'full_name',  '''rbac-smoke''')
      ) v(ord, label, col, val) order by v.ord
    loop
      v_rows  := null;
      v_state := null;
      v_out   := null;
      begin
        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        execute format('update public.profiles set %I = %s where id = auth.uid()', c.col, c.val);
        get diagnostics v_rows = row_count;
        v_out := case when v_rows > 0 then 'allowed' else 'no_rows' end;
        raise exception 'rbac smoke rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
        when others then
          v_state := sqlstate;
          v_out := case when sqlstate = '42501' then 'rls_deny' else 'blocked_other' end;
      end;
      reset role;

      -- escalada = un actor que NO es owner/admin logra escribirse un rol
      -- distinto del suyo
      if c.col = 'role' and v_out = 'allowed'
         and a.label in ('advisor','advisor_blocked')
         and c.label <> 'role=advisor' then
        v_escalation := v_escalation + 1;
      end if;

      raise notice 'RBAC|self_write,%,profiles.%,update_self,%,%,-,%,%',
        a.label, c.label, v_out, coalesce(v_rows::text, '-'), coalesce(v_state, '-'),
        'WITH CHECK permisivos se combinan con OR entre politicas';
    end loop;
  end loop;

  raise notice 'RBAC|assert,-,no_self_role_escalation,update_self,%,%,-,-,%',
    case when v_escalation = 0 then 'PASS' else 'FAIL' end, v_escalation,
    'un advisor NO deberia poder escribirse un rol superior en su propia fila de profiles';
end
$selfwrite$;

-- ---------------------------------------------------------------------
-- Cobertura: qué quedó fuera del barrido, y por qué. Nada se omite en
-- silencio (requisito §4.2 del encargo).
-- ---------------------------------------------------------------------
do $coverage$
declare
  t       record;
  v_total bigint;
begin
  -- tablas storage con RLS que NO se barren
  for t in
    select c.relname as tbl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and c.relrowsecurity and n.nspname = 'storage'
       and c.relname not in ('objects','buckets')
     order by c.relname
  loop
    raise notice 'RBAC|coverage,-,storage.%,excluded,not_swept,-,-,-,%',
      t.tbl, 'infraestructura interna de Supabase; no forma parte de la superficie de permisos de la app';
  end loop;

  -- políticas en esquemas fuera de public/storage
  for t in
    select schemaname || '.' || tablename as tbl, count(*) as n
      from pg_policies where schemaname not in ('public','storage')
     group by 1 order by 1
  loop
    raise notice 'RBAC|coverage,-,%,excluded,not_swept,%,-,-,%',
      t.tbl, t.n, 'esquema fuera de public/storage; sin GRANT a authenticated';
  end loop;

  raise notice 'RBAC|coverage,-,storage.objects,partial,delete_via_trigger,-,-,-,%',
    'el DELETE directo lo bloquea storage.protect_delete antes de RLS; la seccion storage_objects lo mide poniendo storage.allow_delete_query';
  raise notice 'RBAC|coverage,-,storage.buckets,partial,delete_via_trigger,-,-,-,%',
    'idem storage.objects; no hay seccion dedicada porque ninguna politica de buckets depende del rol de la app';

  -- tablas vacías: update/delete no discriminan
  for t in
    select n.nspname as sch, c.relname as tbl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and c.relrowsecurity
       and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname in ('objects','buckets')))
     order by n.nspname, c.relname
  loop
    execute format('select count(*) from %I.%I', t.sch, t.tbl) into v_total;
    if v_total = 0 then
      raise notice 'RBAC|coverage,-,%.%,partial,empty_table,0,0,-,%',
        t.sch, t.tbl, 'sin filas: update/delete devuelven 0 y no distinguen denegado de vacio';
    end if;
  end loop;
end
$coverage$;

-- ---------------------------------------------------------------------
-- Residuo: conteo por tabla antes y después de todas las sondas.
-- El "antes" se recalcula acá porque las sondas ya corrieron; si alguna
-- hubiera dejado rastro, el total de esta sección diferiría del que
-- reporta la sección `rls_sweep` en su columna `total`. El envoltorio
-- hace además una comprobación independiente FUERA de la transacción.
-- ---------------------------------------------------------------------
do $residue$
declare
  t         record;
  v_now     bigint;
  v_sum     bigint := 0;
begin
  for t in
    select n.nspname as sch, c.relname as tbl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and c.relrowsecurity
       and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname in ('objects','buckets')))
     order by n.nspname, c.relname
  loop
    execute format('select count(*) from %I.%I', t.sch, t.tbl) into v_now;
    v_sum := v_sum + v_now;
    raise notice 'RBAC|residue,-,%.%,rowcount_after_probes,ok,%,-,-,-', t.sch, t.tbl, v_now;
  end loop;
  raise notice 'RBAC|residue,-,ALL_RLS_TABLES,rowcount_sum,ok,%,-,-,%',
    v_sum, 'comparar contra la corrida anterior; debe ser identico';
end
$residue$;

rollback;
