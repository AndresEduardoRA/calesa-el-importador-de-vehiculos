/**
 * Sonda de COMPORTAMIENTO de la clave de origen de los vehículos USA
 * (`vehicles.source_key`, migración 20261030150000). Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`; al snapshot llegan los
 * resultados, nunca uuids ni marcas de tiempo.
 *
 * QUÉ FIJA
 *
 *   · LA FUNCIÓN. `public.vehicle_source_key` contesta cada caso de
 *     `source-key.cases.ts`; `source-key.sql-parity.test.ts` exige que
 *     `sourceKeyFromUrl` (TS) conteste lo mismo. Sin base viva, es lo único que
 *     impide que las dos regex diverjan.
 *   · EL TRIGGER. La clave se calcula al insertar, se recalcula al cambiar
 *     `source_url` (a otra URL, a una que no es de un listado, a NULL) y una clave
 *     escrita a mano se pisa.
 *   · EL ÍNDICE. Es parcial y NO único (ver la cabecera de la migración) y el
 *     lookup del panel —`source_key = $1 AND deleted_at IS NULL`— lo puede usar:
 *     con el Seq Scan apagado el plan nombra el índice, o sea que el predicado
 *     parcial queda implicado por la consulta. Se mide con 300 vehículos vivos
 *     sembrados y `ANALYZE`: sobre dos filas sin estadísticas el planificador
 *     empata los índices parciales de la tabla (desde 20261030160000 existe
 *     `idx_vehicles_live_id`, también sobre vivos) y elige cualquiera; con
 *     estadísticas reales la igualdad sobre `source_key` gana por selectividad,
 *     que es lo que la medición a 50.000 filas confirma (scripts/medicion-lookup-origen.sql).
 *   · LOS PERMISOS. La API lee la columna y no la escribe; `anon` no la ve ni
 *     ejecuta la función.
 */
import { SOURCE_KEY_CASES } from '../../src/features/vehiculos/lib/source-key.cases'

export interface SourceKeyProbeSnapshot {
  /** Lo que `public.vehicle_source_key` contestó a cada caso, en el orden de la tabla. */
  results: Array<{ input: string | null; key: string | null }>
  trigger: {
    onInsert: string | null
    onUpdateToCopart: string | null
    onUpdateToOtherAuction: string | null
    onClearUrl: string | null
    explicitKeyOverwritten: string | null
    insertWithoutUrl: string | null
  }
  index: {
    definition: string
    unique: boolean
    lookupUsesIndex: boolean
  }
  acl: {
    anonExecute: boolean
    authenticatedExecute: boolean
    authenticatedSelect: boolean
    authenticatedInsert: boolean
    authenticatedUpdate: boolean
    anonSelect: boolean
  }
}

function literal(value: string | null): string {
  return value === null ? 'null' : `'${value.replaceAll("'", "''")}'`
}

export function sourceKeyProbeSql(): string {
  const rows = SOURCE_KEY_CASES.map(
    (c, i) => `(${i + 1}, ${literal(c.input)})`,
  ).join(',\n  ')
  return `
begin;

create temp table _sk_casos (ord int, input text) on commit drop;
insert into _sk_casos values
  ${rows};

create temp table _sk_out (payload jsonb) on commit drop;

do $probe$
declare
  v_owner uuid := (select id from public.profiles where role = 'owner' order by created_at limit 1);
  v_id    uuid;
  v_plan  json;
  v_t     jsonb := '{}'::jsonb;
begin
  insert into public.vehicles (lot, name, created_by, source_url)
  values ('ZZ-SK-1', 'ZZ sonda clave de origen', v_owner,
          'http://iaai.com/vehicledetail/45862440~US?rd=1')
  returning id into v_id;
  v_t := v_t || jsonb_build_object('onInsert',
    (select source_key from public.vehicles where id = v_id));

  update public.vehicles set source_url = 'https://www.copart.com/lot/12345678/clean-title'
   where id = v_id;
  v_t := v_t || jsonb_build_object('onUpdateToCopart',
    (select source_key from public.vehicles where id = v_id));

  update public.vehicles set source_url = 'https://www.manheim.com/lot/12345678'
   where id = v_id;
  v_t := v_t || jsonb_build_object('onUpdateToOtherAuction',
    (select source_key from public.vehicles where id = v_id));

  update public.vehicles set source_url = null where id = v_id;
  v_t := v_t || jsonb_build_object('onClearUrl',
    (select source_key from public.vehicles where id = v_id));

  update public.vehicles
     set source_url = 'copart.com/lot/87654321', source_key = 'iaai:1'
   where id = v_id;
  v_t := v_t || jsonb_build_object('explicitKeyOverwritten',
    (select source_key from public.vehicles where id = v_id));

  insert into public.vehicles (lot, name, created_by)
  values ('ZZ-SK-2', 'ZZ sonda clave sin URL', v_owner)
  returning id into v_id;
  v_t := v_t || jsonb_build_object('insertWithoutUrl',
    (select source_key from public.vehicles where id = v_id));

  -- Estadísticas reales para el plan: 300 vivos con clave de Copart (ver la cabecera).
  insert into public.vehicles (lot, name, created_by, source_url)
  select 'ZZ-SK-' || g, 'ZZ sonda plan ' || g, v_owner, 'https://www.copart.com/lot/' || (70000000 + g)
    from generate_series(100, 399) g;
  analyze public.vehicles;

  set local enable_seqscan = off;
  execute 'explain (format json) select id from public.vehicles '
       || 'where source_key = ''iaai:45862440'' and deleted_at is null '
       || 'order by created_at, id limit 20' into v_plan;

  insert into _sk_out values (jsonb_build_object(
    'trigger', v_t,
    'lookupUsesIndex', v_plan::text like '%idx_vehicles_source_key%'));
end
$probe$;

select jsonb_build_object(
  'results', (
    select jsonb_agg(jsonb_build_object(
             'input', input, 'key', public.vehicle_source_key(input)) order by ord)
      from _sk_casos),
  'trigger', (select payload -> 'trigger' from _sk_out),
  'index', jsonb_build_object(
    'definition', pg_get_indexdef('public.idx_vehicles_source_key'::regclass),
    'unique', (select indisunique from pg_index
                where indexrelid = 'public.idx_vehicles_source_key'::regclass),
    'lookupUsesIndex', (select (payload ->> 'lookupUsesIndex')::boolean from _sk_out)),
  'acl', jsonb_build_object(
    'anonExecute', has_function_privilege('anon', 'public.vehicle_source_key(text)', 'execute'),
    'authenticatedExecute', has_function_privilege('authenticated', 'public.vehicle_source_key(text)', 'execute'),
    'authenticatedSelect', has_column_privilege('authenticated', 'public.vehicles', 'source_key', 'select'),
    'authenticatedInsert', has_column_privilege('authenticated', 'public.vehicles', 'source_key', 'insert'),
    'authenticatedUpdate', has_column_privilege('authenticated', 'public.vehicles', 'source_key', 'update'),
    'anonSelect', has_column_privilege('anon', 'public.vehicles', 'source_key', 'select'))
)::text;

rollback;
`
}

export function parseSourceKeyProbe(raw: string): SourceKeyProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la clave de origen no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as SourceKeyProbeSnapshot
}
