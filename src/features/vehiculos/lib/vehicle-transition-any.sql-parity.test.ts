import { describe, expect, it } from 'vitest'

import {
  readMigration,
  historyFiles,
  sqlFunction,
  vehicleTransitionAnyProbe,
} from '../../../../test/sql-parity/catalog'

/**
 * R2 (docs/flujos-por-origen.md §6.2, §10.3, §12): `change_vehicle_state` es la
 * función que mueve TODOS los vehículos y ya corre en producción. R2 le suma una
 * rama —quien tiene `logistics.state.transition.any` salta la lista de la fase y
 * la de la transición— y **nada más**.
 *
 * Dos redes en una:
 *
 *  1. EL TEXTO. El cuerpo nuevo es el vigente (el de A7, 20261002110000) más
 *     INSERCIONES: cada línea vigente sobrevive entera y en orden, y las únicas
 *     líneas agregadas son las de `ADDED_BY_R2`. Si alguien toca una línea
 *     vigente, o agrega otra, falla acá y obliga a decidirlo. Es un test sobre el
 *     texto de las migraciones a propósito: el cuerpo viejo ya no está en el
 *     catálogo (lo reemplazó el nuevo), así que la única fuente de «lo que había»
 *     es el archivo que lo definió (como `vehicle-state-arrival.test.ts`).
 *  2. LA CONDUCTA (`vehicle-transition-any-probe.ts`, con la RPC real): lo que la
 *     clave salta, lo que NO salta (el grafo y los requisitos), y que dueño,
 *     admin y A7 siguen igual. Que la matriz `state_transition` no cambió la
 *     fija `vehicle-transition-roles.sql-parity.test.ts` contra su foto
 *     congelada anterior a A7, que sigue intacta.
 *
 * Lee el catálogo congelado: no necesita la base levantada.
 */

const PREVIOUS = '20261002110000_vehicle_state_role_grants.sql'
const CURRENT = '20261003180000_vehicle_state_transition_any.sql'
const HEAD = 'CREATE OR REPLACE FUNCTION "public"."change_vehicle_state"('
const KEY = 'logistics.state.transition.any'

function read(file: string): string {
  return readMigration(file)
}

function functionText(file: string): string {
  const sql = read(file)
  const start = sql.indexOf(HEAD)
  expect(
    start,
    `${file} no define change_vehicle_state`,
  ).toBeGreaterThanOrEqual(0)
  const end = sql.indexOf('\n$$;', start)
  return sql.slice(start, end)
}

const lines = (text: string) => text.split('\n').map((l) => l.trim())

/**
 * Las líneas de `after` que no están en `before` y si `before` sobrevive entera y
 * en orden. Por subsecuencia común más larga (no por emparejado voraz: una línea
 * como `end if;` aparece en lo agregado y en lo vigente).
 */
function insertions(before: string[], after: string[]) {
  const n = before.length
  const m = after.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0),
  )
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] =
        before[i] === after[j]
          ? lcs[i + 1]![j + 1]! + 1
          : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
    }
  }
  const added: string[] = []
  let i = 0
  let j = 0
  while (j < m) {
    if (i < n && before[i] === after[j]) {
      i++
      j++
    } else if (i < n && lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      i++
    } else {
      added.push(after[j]!)
      j++
    }
  }
  return { added, survives: lcs[0]![0] === n }
}

/** Lo ÚNICO que R2 agrega al cuerpo, en el orden en que aparece. */
const ADDED_BY_R2 = [
  '-- R2 (docs/flujos-por-origen.md §6.2): quien tiene logistics.state.transition.any',
  '-- mueve a cualquier fase: no se le aplica ni la lista de la fase ni la de la',
  '-- transición. El grafo (transición configurada, destino activo) y los',
  '-- requisitos de más abajo SÍ valen igual. has_permission() resuelve los roles',
  '-- REALES de auth.uid(), como el `exists` de A7: la perspectiva no llega acá.',
  '-- Las líneas de adentro no se re-indentan: este cuerpo sólo recibe',
  '-- inserciones (vehicle-transition-any.sql-parity.test.ts).',
  "if not public.has_permission('logistics.state.transition.any') then",
  'end if;',
]

describe('change_vehicle_state en R2: una rama nueva y nada más', () => {
  const before = lines(functionText(PREVIOUS))
  const after = lines(functionText(CURRENT))
  const diff = insertions(before, after)

  it('el cuerpo de partida es el vigente: nada entre A7 y R2 redefine la función', () => {
    const definers = historyFiles().filter((f) => read(f).includes(HEAD))
    const at = definers.indexOf(CURRENT)
    expect(at).toBeGreaterThan(0)
    expect(definers[at - 1]).toBe(PREVIOUS)
    // E2 (docs/flujos-por-origen.md §3.2) la redefine después, desde ESTE cuerpo y con sólo
    // inserciones: flow-waits-evaluation-bodies.test.ts lo fija línea por línea. Y S1 (el bloc de
    // notas, docs/DECISIONES.md 2026-10-08) la redefine desde el de E2: vehicle-notes.sql-parity.test.ts
    // fija qué le agrega. Y el umbral por requisito (paso 3a de chapería) desde el de S1, con una línea:
    // umbral-por-requisito.sql-parity.test.ts. Y el documento vencido (paso 4) desde el del 3a, con una
    // línea: documentos-vencidos.sql-parity.test.ts. Ninguna otra.
    expect(definers.slice(at + 1)).toEqual([
      '20261003200000_flow_waits_evaluation.sql',
      '20261008100000_vehicle_notes.sql',
      '20261008130000_umbral_por_requisito.sql',
      '20261008150000_documentos_vencidos.sql',
    ])
  })

  it('no se quitó ni se cambió NINGUNA línea del cuerpo vigente (firma, auth, grafo, gate de A7, requisitos, historial, auditoría, notificación)', () => {
    expect(diff.survives).toBe(true)
    expect(after.length).toBe(before.length + ADDED_BY_R2.length)
  })

  it('lo agregado es exactamente la rama de la clave: un `if not has_permission` y su `end if`, con su comentario', () => {
    // Como conjunto ordenado: `end if;` está en lo agregado y en lo vigente, y
    // el emparejado puede elegir cualquiera de las dos sin cambiar lo agregado.
    expect([...diff.added].sort()).toEqual([...ADDED_BY_R2].sort())
  })

  it('la rama va DENTRO del `if` de dueño y admin y envuelve exactamente el chequeo de listas', () => {
    const body = after.join('\n')
    const gate = body.indexOf("if v_caller_role not in ('owner', 'admin') then")
    const open = body.indexOf(
      "if not public.has_permission('logistics.state.transition.any') then",
    )
    const lists = body.indexOf(
      'if not (v_caller_role = any(v_allowed_roles)) then',
    )
    const reject = body.indexOf(
      "raise exception 'Tu rol no tiene permiso para esta transición';",
    )
    const requirements = body.indexOf('with doc_reqs as (')
    expect(gate).toBeGreaterThanOrEqual(0)
    expect(open).toBeGreaterThan(gate)
    expect(lists).toBeGreaterThan(open)
    expect(reject).toBeGreaterThan(lists)
    // Y todo lo que sigue —los requisitos— queda FUERA de la rama: se evalúan
    // para quien tiene la clave igual que para cualquiera.
    expect(requirements).toBeGreaterThan(reject)
    const between = body.slice(reject, requirements)
    expect(between.match(/\bend if;/g)?.length).toBe(4)
    expect(body.match(/public\.has_permission\(/g)).toHaveLength(1)
  })

  it('misma firma, mismos SQLSTATE (no agrega ningún errcode) y repite su REVOKE estático a anon', () => {
    const text = functionText(CURRENT)
    expect(text).toContain(
      '"p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"',
    )
    expect(text).not.toContain('errcode')
    expect(text).toContain('SECURITY DEFINER')
    expect(text).toContain('SET "search_path" TO \'public\'')
    const sql = read(CURRENT)
    const sig =
      '"public"."change_vehicle_state"("p_vehicle_id" "uuid", "p_to_state_id" "uuid", "p_note" "text")'
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC;`)
    expect(sql).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM "anon";`)
    expect(sql).toContain(`GRANT ALL ON FUNCTION ${sig} TO "authenticated";`)
  })

  it('el catálogo (la base de verdad) trae el cuerpo de la última migración que la define (la del vencido, sobre la del umbral, sobre S1, sobre E2, que es sólo inserciones sobre ésta)', () => {
    const sql = read('20261008150000_documentos_vencidos.sql')
    const start = sql.indexOf(HEAD)
    const bodyStart = sql.indexOf('AS $$', start) + 'AS $$'.length
    const bodyEnd = sql.indexOf('\n$$;', start)
    expect(sqlFunction('change_vehicle_state').src.trim()).toBe(
      sql.slice(bodyStart, bodyEnd).trim(),
    )
  })
})

describe('la clave logistics.state.transition.any: sembrada sólo en dueño y admin', () => {
  const sql = read(CURRENT)

  it('la siembra nombra roles por key —sólo owner y admin— y nunca un uuid', () => {
    const grants = sql.slice(
      sql.indexOf('INSERT INTO "public"."role_permissions"'),
    )
    const values = grants.slice(0, grants.indexOf(') AS "m"'))
    expect(
      [...values.matchAll(/\('(\w+)', '([\w.]+)'\)/g)].map((m) => [m[1], m[2]]),
    ).toEqual([
      ['owner', KEY],
      ['admin', KEY],
    ])
    expect(sql).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/,
    )
  })

  it('es idempotente y apaga el guardián de role_permissions sólo alrededor del INSERT', () => {
    expect(sql.match(/ON CONFLICT \("key"\) DO NOTHING/g)).toHaveLength(1)
    expect(
      sql.match(/ON CONFLICT \("role_id", "permission_key"\) DO NOTHING/g),
    ).toHaveLength(1)
    const off = sql.indexOf(
      'DISABLE TRIGGER "rbac_guard_permission_admin_role_permissions"',
    )
    const insert = sql.indexOf('INSERT INTO "public"."role_permissions"')
    const on = sql.indexOf(
      'ENABLE TRIGGER "rbac_guard_permission_admin_role_permissions"',
    )
    expect(off).toBeLessThan(insert)
    expect(insert).toBeLessThan(on)
  })
})

describe('la conducta de la clave, con la RPC real', () => {
  const probe = vehicleTransitionAnyProbe()
  const DENIED = {
    sqlstate: 'P0001',
    message: 'Tu rol no tiene permiso para esta transición',
  }
  const OK = { sqlstate: null, message: null }

  it('la traen dueño y admin, y nadie más; su punto de enforcement es la función', () => {
    expect(probe.keyHolders).toEqual(['admin', 'owner'])
    expect(probe.catalogRow).toEqual({
      module: 'logistics',
      enforcedAt: 'fn:change_vehicle_state',
    })
  })

  it('un rol aditivo sin la clave sigue rechazado: la fase y la transición son sólo dueño y admin', () => {
    expect(probe.withoutKeyRestricted).toEqual(DENIED)
    expect(probe.withoutKeyOwnList).toEqual(DENIED)
  })

  it('con la clave mueve a una fase restringida y a una cuya transición trae lista propia', () => {
    expect(probe.withKeyRestricted).toEqual(OK)
    expect(probe.withKeyOwnList).toEqual(OK)
  })

  it('mover con la clave deja historial y auditoría, como cualquier movimiento', () => {
    expect(probe.withKeyWroteHistory).toEqual({ history: 1, audit: 1 })
  })

  it('el grafo vale igual: sin transición configurada y con el destino inactivo se rechaza, con el mensaje de siempre', () => {
    expect(probe.withKeyNoTransition).toEqual({
      sqlstate: 'P0001',
      message: 'Transición no permitida entre esos estados',
    })
    expect(probe.withKeyInactiveDest).toEqual({
      sqlstate: 'P0001',
      message:
        'El estado "Sonda R2 inactiva" está inactivo y ya no puede usarse como destino',
    })
  })

  it('los requisitos bloqueantes frenan igual: un dato y un documento que faltan', () => {
    expect(probe.withKeyMissingData).toEqual({
      sqlstate: 'P0001',
      message: 'Faltan datos obligatorios para "Sonda R2 con dato": Naviera',
    })
    expect(probe.withKeyMissingDocument).toEqual({
      sqlstate: 'P0001',
      message:
        'Faltan documentos obligatorios para "Sonda R2 con documento": Sonda R2 documento',
    })
  })

  it('dueño y admin siguen exentos por rol, también si se les quita la clave', () => {
    expect(probe.ownerStillMoves).toEqual(OK)
    expect(probe.adminStillMoves).toEqual(OK)
    expect(probe.ownerAdminWithoutKey).toEqual({ owner: OK, admin: OK })
  })

  it('quitar la clave del rol devuelve el rechazo: la misma transición pasaba antes', () => {
    expect(probe.withKeyBeforeRemoval).toEqual(OK)
    expect(probe.keyRemoved).toEqual(DENIED)
  })

  it('A7 sigue igual: una concesión por fase mueve sin la clave', () => {
    expect(probe.a7GrantStillMoves).toEqual(OK)
  })
})
