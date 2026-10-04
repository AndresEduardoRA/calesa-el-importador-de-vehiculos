/**
 * Sonda de COMPORTAMIENTO de las políticas de `storage.objects` del bucket
 * `vehicle-files` con los TRES prefijos (C5 de docs/flujos-por-origen.md §2.6, §6.3,
 * §12): logística (todo lo que no es `parts/` ni `china/`), repuestos (`parts/`) y
 * China (`china/`). Corre dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`,
 * y al snapshot llegan sólo `allow`/`deny` y SQLSTATE de nombres fijos (nunca uuids ni
 * `now()`), así que `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO. Las políticas de logística están EN PRODUCCIÓN y la gente
 * sube documentos todos los días; C5 las acota otra vez (a «ni `parts/` ni `china/`»)
 * y suma las de China por prefijo. «Subir, bajar y borrar un documento de USA da
 * exactamente lo mismo que antes» no lo prueba un regex sobre una expresión: se
 * ejercita cada operación con cada actor real y se mide.
 *
 * LA MATRIZ. Siete actores (el dueño, un admin, un asesor sin claves, tres asesores
 * con un rol ADITIVO temporal —sólo `logistics.document.write`, sólo
 * `parts.document.write`, sólo `china.document.write`— y `anon`) ×
 * once nombres de objeto (el de un vehículo de USA con su forma real, cuatro que se
 * parecen a un prefijo sin serlo, uno nulo, los dos prefijos y dos que mezclan los dos)
 * × operaciones (leer, subir, modificar, borrar, y mover un objeto hacia cada prefijo
 * o fuera de él). El objeto de las operaciones que lo necesitan se siembra como
 * `postgres` dentro de la subtransacción que se aborta.
 *
 * ES UNA SONDA QUE PUEDE CORRER ANTES DE LA MIGRACIÓN. Si la clave
 * `china.document.write` todavía no existe, el actor de China se omite: así se
 * midió el «hoy» de logística sobre las políticas de B6 (antes de C5), y los valores que
 * el test fija son los de esa medición (ver docs/DECISIONES.md, C5). Lo mismo con
 * `parts.document.write`.
 */

export type ChinaStorageVerdict = 'allow' | 'deny'

export type ChinaStorageOp =
  | 'select'
  | 'insert'
  | 'update'
  | 'delete'
  | 'move-to-parts'
  | 'move-to-china'
  | 'move-out'

export interface ChinaStorageCell {
  verdict: ChinaStorageVerdict
  /** SQLSTATE si la operación falló; `null` si terminó (también cuando no tocó filas). */
  sqlstate: string | null
}

/** actor → nombre de objeto → operación → resultado. */
export type ChinaStorageMatrix = Record<
  string,
  Record<string, Partial<Record<ChinaStorageOp, ChinaStorageCell>>>
>

export interface ChinaStoragePolicyRow {
  cmd: string
  permissive: boolean
  roles: string[]
  using: string | null
  withCheck: string | null
}

export interface ChinaStorageProbeSnapshot {
  matrix: ChinaStorageMatrix
  /** Las políticas de `vehicle-files`, por nombre, tal como las deparsea Postgres. */
  policies: Record<string, ChinaStoragePolicyRow>
}

export function chinaStorageProbeSql(): string {
  return `
begin;

create temp table _sonda_c5s_cells (
  actor text, kind text, op text, verdict text, sqlstate text
) on commit drop;

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner     uuid;
  v_admin     uuid;
  v_advisors  uuid[];
  v_has_parts boolean;
  v_has_china boolean;
  v_r_log     uuid;
  v_r_parts   uuid;
  v_r_china   uuid;
  a           record;
  k           record;
  v_op        text;
  v_claims    text;
  v_seed      uuid;
  v_rows      bigint;
  v_state     text;
  v_verdict   text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select array_agg(id order by email) into v_advisors from (
    select id, email from public.profiles
     where role = 'advisor' and is_active and not is_blocked order by email limit 4) x;
  if v_owner is null or v_admin is null or coalesce(cardinality(v_advisors), 0) < 4 then
    raise exception 'La sonda de storage de C5 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;

  select exists (select 1 from public.permissions where key = 'parts.document.write') into v_has_parts;
  select exists (select 1 from public.permissions where key = 'china.document.write') into v_has_china;

  -- Roles ADITIVOS temporales sobre asesores: el asesor 1 queda sin claves.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_c5s_log_' || v_tag, 'Sonda C5 logística', false, 900) returning id into v_r_log;
  insert into public.role_permissions (role_id, permission_key) values (v_r_log, 'logistics.document.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[2], v_r_log, false);

  if v_has_parts then
    insert into public.roles (key, name, is_system, sort_order)
    values ('sonda_c5s_parts_' || v_tag, 'Sonda C5 repuestos', false, 901) returning id into v_r_parts;
    insert into public.role_permissions (role_id, permission_key) values (v_r_parts, 'parts.document.write');
    insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[3], v_r_parts, false);
  end if;

  if v_has_china then
    insert into public.roles (key, name, is_system, sort_order)
    values ('sonda_c5s_china_' || v_tag, 'Sonda C5 China', false, 902) returning id into v_r_china;
    insert into public.role_permissions (role_id, permission_key) values (v_r_china, 'china.document.write');
    insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[4], v_r_china, false);
  end if;

  for a in
    select x.label, x.dbrole, x.uid
      from (values
        ('1 owner',          'authenticated', v_owner),
        ('2 admin',          'authenticated', v_admin),
        ('3 sin claves',     'authenticated', v_advisors[1]),
        ('4 sólo logística', 'authenticated', v_advisors[2]),
        ('5 sólo repuestos', 'authenticated', case when v_has_parts then v_advisors[3] end),
        ('6 sólo China',     'authenticated', case when v_has_china then v_advisors[4] end),
        ('7 anon',           'anon',          null::uuid)
      ) x(label, dbrole, uid)
     where x.dbrole = 'anon' or x.uid is not null
     order by x.label
  loop
    v_claims := case when a.uid is null
                     then '{"role":"anon"}'
                     else format('{"sub":"%s","role":"authenticated"}', a.uid) end;

    for k in
      select * from (values
        -- La forma real de un objeto de USA: \${vehicleId}/\${Date.now()}-\${archivo}.
        ('usa',          'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11/1700000000000-dui.pdf'),
        ('anidado',      'sonda-c5-veh/dir/otro/doc.pdf'),
        ('parts-guion',  'parts-sonda/doc.pdf'),
        ('partsx',       'partsx.pdf'),
        ('china-guion',  'china-sonda/doc.pdf'),
        ('chinax',       'chinax.pdf'),
        ('China',        'China/sonda/doc.pdf'),
        ('nulo',         null),
        ('parts',        'parts/sonda-proyecto/sonda-item/doc.pdf'),
        ('china',        'china/sonda-unidad/doc.pdf'),
        -- Un prefijo adentro del otro: manda el PRIMER segmento.
        ('parts-china',  'parts/china/doc.pdf'),
        ('china-parts',  'china/parts/doc.pdf')
      ) y(kind, name)
    loop
      foreach v_op in array array['select','insert','update','delete','move-to-parts','move-to-china','move-out']
      loop
        -- «Mover a / desde un prefijo» sólo tiene sentido con un nombre de un lado.
        if (v_op = 'move-to-parts' and k.kind not in ('usa','anidado','partsx','china','china-guion')) then continue; end if;
        if (v_op = 'move-to-china' and k.kind not in ('usa','anidado','chinax','parts','parts-guion')) then continue; end if;
        if (v_op = 'move-out'      and k.kind not in ('parts','china')) then continue; end if;
        -- Un nombre nulo sólo se prueba al subir: nada lo busca por nombre.
        if (k.kind = 'nulo' and v_op <> 'insert') then continue; end if;

        v_rows := null; v_state := null; v_verdict := 'deny';
        begin
          v_seed := null;
          if v_op in ('select','update','delete','move-to-parts','move-to-china','move-out') then
            insert into storage.objects (bucket_id, name, owner_id)
            values ('vehicle-files', k.name, 'sonda-c5')
            returning id into v_seed;
          end if;

          execute format('set local role %I', a.dbrole);
          perform set_config('request.jwt.claims', v_claims, true);
          -- storage.protect_delete lanza 42501 ANTES de la política salvo que este
          -- GUC esté en 'true' (la Storage API lo pone ella misma al borrar).
          perform set_config('storage.allow_delete_query', 'true', true);

          case v_op
            when 'select' then
              select count(*) into v_rows from storage.objects
               where bucket_id = 'vehicle-files' and name = k.name;
            when 'insert' then
              insert into storage.objects (bucket_id, name, owner_id)
              values ('vehicle-files', k.name, 'sonda-c5');
              get diagnostics v_rows = row_count;
            when 'update' then
              update storage.objects set metadata = metadata where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'delete' then
              delete from storage.objects where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'move-to-parts' then
              update storage.objects set name = 'parts/sonda-proyecto/sonda-item/movido.pdf' where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'move-to-china' then
              update storage.objects set name = 'china/sonda-unidad/movido.pdf' where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'move-out' then
              update storage.objects set name = 'sonda-c5-veh/movido.pdf' where id = v_seed;
              get diagnostics v_rows = row_count;
          end case;

          v_verdict := case when coalesce(v_rows, 0) > 0 then 'allow' else 'deny' end;
          raise exception 'sonda rollback' using errcode = 'RB000';
        exception
          when sqlstate 'RB000' then null;
          when others then
            v_state := sqlstate;
            v_verdict := 'deny';
        end;
        reset role;
        perform set_config('request.jwt.claims', '', true);

        insert into _sonda_c5s_cells (actor, kind, op, verdict, sqlstate)
        values (a.label, k.kind, v_op, v_verdict, v_state);
      end loop;
    end loop;
  end loop;
end
$sonda$;

select jsonb_build_object(
  'matrix', (
    select coalesce(jsonb_object_agg(actor, by_kind), '{}'::jsonb)
      from (
        select actor, jsonb_object_agg(kind, by_op) as by_kind
          from (
            select actor, kind, jsonb_object_agg(op, jsonb_build_object('verdict', verdict, 'sqlstate', sqlstate)) as by_op
              from _sonda_c5s_cells group by actor, kind
          ) k group by actor
      ) a),
  'policies', (
    select coalesce(jsonb_object_agg(policyname, jsonb_build_object(
             'cmd', cmd,
             'permissive', permissive = 'PERMISSIVE',
             'roles', to_jsonb(roles),
             'using', qual,
             'withCheck', with_check)), '{}'::jsonb)
      from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and policyname like 'vehicle\\_files\\_%')
)::text;

rollback;
`
}

export function parseChinaStorageProbe(raw: string): ChinaStorageProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de storage de C5 no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as ChinaStorageProbeSnapshot
}
