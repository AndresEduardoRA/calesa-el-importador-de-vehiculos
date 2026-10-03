/**
 * Sonda de COMPORTAMIENTO de las políticas de `storage.objects` del bucket
 * `vehicle-files` (B6 de docs/repuestos-y-flujos.md §5.1, §6.4, §12). Corre
 * dentro de un `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`, y al snapshot
 * llegan sólo `allow`/`deny` y SQLSTATE de nombres fijos (nunca uuids ni `now()`),
 * así que `snapshot-freshness` la puede regenerar y comparar byte a byte.
 *
 * POR QUÉ COMPORTAMIENTO. Las políticas de logística están EN PRODUCCIÓN y la
 * gente sube documentos todos los días; B6 las acota a «no `parts/`» y suma las
 * de repuestos por prefijo. «Cada operación que logística puede hacer hoy fuera
 * de `parts/` sigue pudiéndose, con los mismos roles» no lo prueba un regex sobre
 * una expresión: se ejercita cada operación con cada actor real y se mide.
 *
 * LA MATRIZ. Siete actores (el dueño, un admin, un asesor sin claves y tres
 * asesores con un rol ADITIVO temporal: sólo `logistics.document.write`, sólo
 * `parts.document.write`, ambas; más `anon`) × siete nombres de objeto (cuatro
 * «fuera de `parts/`» que se parecen al prefijo sin serlo, uno nulo y el de
 * repuestos) × seis operaciones (leer, subir, modificar, borrar, y mover un
 * objeto a `parts/` o sacarlo de ahí). El objeto de las operaciones que lo
 * necesitan se siembra como `postgres` dentro de la subtransacción que se aborta.
 *
 * ES UNA SONDA QUE PUEDE CORRER ANTES DE LA MIGRACIÓN. Si la clave
 * `parts.document.write` todavía no existe, los actores de repuestos se omiten:
 * así se midió el «hoy» de logística sobre las políticas viejas, y los valores
 * que el test fija son los de esa medición (ver docs/DECISIONES.md, B6).
 */

export type StorageVerdict = 'allow' | 'deny'

export type StorageOp =
  'select' | 'insert' | 'update' | 'delete' | 'move-in' | 'move-out'

export interface StorageCell {
  verdict: StorageVerdict
  /** SQLSTATE si la operación falló; `null` si terminó (también cuando no tocó filas). */
  sqlstate: string | null
}

/** actor → nombre de objeto → operación → resultado. */
export type StorageMatrix = Record<
  string,
  Record<string, Partial<Record<StorageOp, StorageCell>>>
>

export interface StoragePolicyRow {
  cmd: string
  permissive: boolean
  roles: string[]
  using: string | null
  withCheck: string | null
}

export interface PartStorageProbeSnapshot {
  matrix: StorageMatrix
  /** Las políticas de `vehicle-files`, por nombre, tal como las deparsea Postgres. */
  policies: Record<string, StoragePolicyRow>
}

export function partStorageProbeSql(): string {
  return `
begin;

create temp table _sonda_b6s_cells (
  actor text, kind text, op text, verdict text, sqlstate text
) on commit drop;

do $sonda$
declare
  v_tag       constant text := substr(md5(clock_timestamp()::text || random()::text), 1, 10);
  v_owner     uuid;
  v_admin     uuid;
  v_advisors  uuid[];
  v_has_parts boolean;
  v_r_log     uuid;
  v_r_parts   uuid;
  v_r_both    uuid;
  a           record;
  k           record;
  v_op        text;
  v_claims    text;
  v_seed      uuid;
  v_rows      bigint;
  v_state     text;
  v_target    text;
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
    raise exception 'La sonda de storage de B6 necesita un owner, un admin y cuatro asesores activos en el seed.';
  end if;

  select exists (select 1 from public.permissions where key = 'parts.document.write') into v_has_parts;

  -- Roles ADITIVOS temporales sobre asesores: el asesor 1 queda sin claves.
  insert into public.roles (key, name, is_system, sort_order)
  values ('sonda_b6s_log_' || v_tag, 'Sonda B6 logística', false, 900) returning id into v_r_log;
  insert into public.role_permissions (role_id, permission_key) values (v_r_log, 'logistics.document.write');
  insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[2], v_r_log, false);

  if v_has_parts then
    insert into public.roles (key, name, is_system, sort_order)
    values ('sonda_b6s_parts_' || v_tag, 'Sonda B6 repuestos', false, 901) returning id into v_r_parts;
    insert into public.role_permissions (role_id, permission_key) values (v_r_parts, 'parts.document.write');
    insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[3], v_r_parts, false);

    insert into public.roles (key, name, is_system, sort_order)
    values ('sonda_b6s_both_' || v_tag, 'Sonda B6 ambas', false, 902) returning id into v_r_both;
    insert into public.role_permissions (role_id, permission_key) values (v_r_both, 'logistics.document.write');
    insert into public.role_permissions (role_id, permission_key) values (v_r_both, 'parts.document.write');
    insert into public.user_roles (user_id, role_id, is_primary) values (v_advisors[4], v_r_both, false);
  end if;

  for a in
    select x.label, x.dbrole, x.uid
      from (values
        ('1 owner',         'authenticated', v_owner),
        ('2 admin',         'authenticated', v_admin),
        ('3 sin claves',    'authenticated', v_advisors[1]),
        ('4 sólo logística','authenticated', v_advisors[2]),
        ('5 sólo repuestos','authenticated', case when v_has_parts then v_advisors[3] end),
        ('6 ambas',         'authenticated', case when v_has_parts then v_advisors[4] end),
        ('7 anon',          'anon',          null::uuid)
      ) x(label, dbrole, uid)
     where x.dbrole = 'anon' or x.uid is not null
     order by x.label
  loop
    v_claims := case when a.uid is null
                     then '{"role":"anon"}'
                     else format('{"sub":"%s","role":"authenticated"}', a.uid) end;

    for k in
      select * from (values
        ('veh',        'sonda-b6-veh/1700000000000-doc.pdf'),
        ('anidado',    'sonda-b6-veh/dir/otro/doc.pdf'),
        ('parts-guion','parts-sonda/doc.pdf'),
        ('partsx',     'partsx.pdf'),
        ('Parts',      'Parts/sonda/doc.pdf'),
        ('nulo',       null),
        ('parts',      'parts/sonda-proyecto/sonda-item/doc.pdf')
      ) y(kind, name)
    loop
      foreach v_op in array array['select','insert','update','delete','move-in','move-out']
      loop
        -- «mover a / desde parts/» sólo tiene sentido con un nombre de un lado.
        if (v_op = 'move-in'  and k.kind not in ('veh','anidado','partsx')) then continue; end if;
        if (v_op = 'move-out' and k.kind <> 'parts') then continue; end if;
        -- Un nombre nulo sólo se prueba al subir: nada lo busca por nombre.
        if (k.kind = 'nulo' and v_op <> 'insert') then continue; end if;

        v_rows := null; v_state := null; v_verdict := 'deny';
        begin
          v_seed := null;
          if v_op in ('select','update','delete','move-in','move-out') then
            insert into storage.objects (bucket_id, name, owner_id)
            values ('vehicle-files', k.name, 'sonda-b6')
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
              values ('vehicle-files', k.name, 'sonda-b6');
              get diagnostics v_rows = row_count;
            when 'update' then
              update storage.objects set metadata = metadata where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'delete' then
              delete from storage.objects where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'move-in' then
              update storage.objects set name = 'parts/sonda-proyecto/sonda-item/movido.pdf' where id = v_seed;
              get diagnostics v_rows = row_count;
            when 'move-out' then
              update storage.objects set name = 'sonda-b6-veh/movido.pdf' where id = v_seed;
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

        insert into _sonda_b6s_cells (actor, kind, op, verdict, sqlstate)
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
              from _sonda_b6s_cells group by actor, kind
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

export function parsePartStorageProbe(raw: string): PartStorageProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de storage de B6 no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as PartStorageProbeSnapshot
}
