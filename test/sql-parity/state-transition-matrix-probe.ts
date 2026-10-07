/**
 * Sonda de COMPORTAMIENTO de `change_vehicle_state()`: la matriz
 * (transición × actor) que mide la sección `state_transition` de
 * `scripts/rbac-smoke.sql` (ASSERT 4), pero con el **mensaje completo** y el
 * SQLSTATE de cada rechazo, no sólo su categoría.
 *
 * POR QUÉ EXISTE. A7 de docs/repuestos-y-flujos.md (§4.2, §12) le agrega a
 * `change_vehicle_state()` una rama aditiva (roles no-sistema concedidos por
 * fase o por transición) y exige que, con las tablas puente vacías —que es
 * como quedan en producción, sin backfill—, la matriz sea IDÉNTICA a la de
 * antes, mensajes y SQLSTATE incluidos. `rbac-smoke --check` lo mide, pero es
 * un script que alguien tiene que acordarse de correr, y su CSV guarda la
 * categoría (`role_denied`, `allowed_missing_docs`…) que sale de un `LIKE` sobre
 * el prefijo del mensaje: un cambio de redacción después del prefijo no lo ve.
 * Esta sonda guarda el `sqlerrm` entero, y
 * `src/features/vehiculos/lib/vehicle-transition-roles.sql-parity.test.ts` lo
 * compara contra la foto congelada ANTES de A7
 * (`state-transition-matrix.pre-a7.json`).
 *
 * MISMO RECORRIDO QUE ASSERT 4, a propósito: el vehículo sonda es el primero
 * por id, cada actor es el primer perfil de su rol por id (más un asesor
 * bloqueado), y se recorren todas las transiciones y luego los estados
 * iniciales activos. Si las dos redes miden lo mismo, una diferencia entre
 * ellas es un bug de una de las dos, no una diferencia de muestra.
 *
 * DETERMINISTA: corre dentro de un `BEGIN … ROLLBACK`, y al snapshot llegan
 * nombres de fase y mensajes, nunca uuids.
 */

import { demoPhaseGraphSql } from './demo-phase-graph'

/** Lo que devolvió `change_vehicle_state()` para un (actor, arista). */
export interface StateTransitionOutcome {
  /** `null` = se completó (la sonda la aborta después con RB000). */
  sqlstate: string | null
  /** `sqlerrm` tal cual; `null` cuando se completó. */
  message: string | null
}

export interface StateTransitionMatrixProbeSnapshot {
  /**
   * Por `actor|origen -> destino` (u `actor|(inicial) -> destino`), el
   * resultado. Las claves salen de los NOMBRES de fase, con la misma
   * sustitución `,` → `;` que el CSV de rbac-smoke.
   */
  matrix: Record<string, StateTransitionOutcome>
  /**
   * Filas de las dos tablas puente de A7 en la base que se sondeó. `null` si
   * las tablas no existían (la foto pre-A7). La preservación sólo vale con las
   * dos en 0: es la configuración de producción, que no tiene backfill.
   */
  bridgeRows: { states: number; transitions: number } | null
}

/**
 * El script entero. Se corre con `psql -v ON_ERROR_STOP=1 -qAt`: la única
 * línea de salida es el JSON. Cualquier error aborta la transacción.
 */
export function stateTransitionMatrixProbeSql(): string {
  return `
begin;

create temp table _sonda_matriz (payload jsonb) on commit drop;

-- La foto congelada se tomó sobre el grafo del demo, que el seed ya no trae.
${demoPhaseGraphSql()}

do $sonda$
declare
  a         record;
  tr        record;
  v_claims  text;
  v_vehicle uuid;
  v_owner   uuid;
  v_state   text;
  v_msg     text;
  v_matrix  jsonb := '{}'::jsonb;
  v_bridges jsonb := 'null'::jsonb;
  v_n_st    bigint;
  v_n_tr    bigint;
begin
  -- El seed no trae vehículos (sólo configuración): la sonda fabrica el suyo. Corre en
  -- BEGIN … ROLLBACK, así que no deja nada.
  select p.id into v_owner from public.profiles p
   where p.role = 'owner' and p.is_active and not p.is_blocked order by p.id limit 1;
  insert into public.vehicles (lot, name, brand, model, created_by, updated_by, current_state_id)
  select 'SONDAMATRIZ', 'SondaMatriz', 'Sonda', 'Matriz', v_owner, v_owner, s.id
    from public.vehicle_states s where s.is_initial and s.is_active order by s.sort_order limit 1
  returning id into v_vehicle;
  if v_vehicle is null then
    raise exception 'La sonda de la matriz de transiciones necesita un owner activo y una fase inicial en el seed.';
  end if;
  -- La foto congelada se tomó con un vehículo que ya tenía aprobado el «Título de propiedad»
  -- (la transición a «En patio/warehouse USA» lo exige): el vehículo fabricado también.
  insert into public.vehicle_documents (vehicle_id, document_type_id, status)
  select v_vehicle, dt.id, 'approved' from public.document_types dt where dt.name = 'Título de propiedad';

  -- Las tablas puente existen desde A7. Antes (la foto congelada) no: se
  -- cuentan por SQL dinámico para que la misma sonda corra en los dos lados.
  if to_regclass('public.vehicle_state_allowed_roles') is not null then
    execute 'select count(*) from public.vehicle_state_allowed_roles' into v_n_st;
    execute 'select count(*) from public.vehicle_state_transition_allowed_roles' into v_n_tr;
    v_bridges := jsonb_build_object('states', v_n_st, 'transitions', v_n_tr);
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
             replace(fs.name, ',', ';') || ' -> ' || replace(ts.name, ',', ';') as edge
        from public.vehicle_state_transitions t
        join public.vehicle_states fs on fs.id = t.from_state_id
        join public.vehicle_states ts on ts.id = t.to_state_id
      union all
      select null, s.id, '(inicial) -> ' || replace(s.name, ',', ';')
        from public.vehicle_states s
       where s.is_initial and s.is_active
    loop
      v_state := null;
      v_msg   := null;
      begin
        update public.vehicles set current_state_id = tr.from_state_id where id = v_vehicle;

        set local role authenticated;
        perform set_config('request.jwt.claims', v_claims, true);
        perform public.change_vehicle_state(v_vehicle, tr.to_state_id, 'sonda de la matriz');
        raise exception 'sonda rollback' using errcode = 'RB000';
      exception
        when sqlstate 'RB000' then null;
        when others then
          v_state := sqlstate;
          v_msg   := sqlerrm;
      end;
      reset role;

      v_matrix := v_matrix || jsonb_build_object(
        a.label || '|' || tr.edge,
        jsonb_build_object('sqlstate', v_state, 'message', v_msg));
    end loop;
  end loop;

  insert into _sonda_matriz (payload)
  values (jsonb_build_object('matrix', v_matrix, 'bridgeRows', v_bridges));
end
$sonda$;

select payload::text from _sonda_matriz;

rollback;
`
}

/** Ordena las claves de la matriz: la salida tiene que ser byte-determinista. */
function sortedMatrix(
  matrix: Record<string, StateTransitionOutcome>,
): Record<string, StateTransitionOutcome> {
  const out: Record<string, StateTransitionOutcome> = {}
  for (const key of Object.keys(matrix).sort()) {
    out[key] = matrix[key] as StateTransitionOutcome
  }
  return out
}

export function parseStateTransitionMatrixProbe(
  raw: string,
): StateTransitionMatrixProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la matriz de transiciones no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  const parsed = JSON.parse(line) as {
    matrix: Record<string, StateTransitionOutcome>
    bridgeRows: { states: number; transitions: number } | null
  }
  return {
    matrix: sortedMatrix(parsed.matrix),
    bridgeRows: parsed.bridgeRows,
  }
}
