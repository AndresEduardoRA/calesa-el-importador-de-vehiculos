import { describe, expect, it } from 'vitest'

import {
  flowWaitsEvaluationProbe,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * E2 de `docs/flujos-por-origen.md` (§3.2–§3.6, §9, §12): las esperas se EVALÚAN. Una espera es
 * un requisito (`kind = 'wait'`) que nombra una fase del OTRO flujo; E1 la hizo existir, E2 hace
 * que frene al entrar a una fase y que los lectores la muestren.
 *
 * Lo que este archivo fija, contra el catálogo congelado (no necesita la base), con la sonda
 * `test/sql-parity/flow-waits-evaluation-probe.ts`:
 *
 *  1. «LLEGÓ» — la tabla de casos de §3.3 corrida sobre las DOS funciones, con los mismos
 *     casos y las mismas respuestas: no pueden divergir entre flujos.
 *  2. UN REPUESTO ESPERA A SU VEHÍCULO — entra si llegó o pasó; no entra si falta ni si
 *     terminó sin llegar; entra si el proyecto es externo, de venta suelta o su vehículo está
 *     en la papelera.
 *  3. UN VEHÍCULO ESPERA A SUS REPUESTOS — los repuestos EN CURSO, con los números en el motivo;
 *     un «PERDIDO» no frena; sin proyecto, con el proyecto cerrado, sin repuestos o sólo con
 *     sobrantes la espera no aplica; dueño y admin (que traen la clave de R2) frenan igual.
 *  4. SIN ESPERAS, EL MENSAJE DE HOY QUEDA BYTE A BYTE IGUAL — los tres mensajes de documentos y
 *     datos, escritos acá como literales y no leídos de la base.
 *  5. LOS LECTORES — la cadena y la bandeja la cuentan como bloqueo; un admin sin
 *     parts.project.read ve sólo el conteo; sin acceso al vehículo, nada.
 *  6. EL ACL de cada función.
 *
 * Los cuerpos de las cuatro funciones que E2 redefine (sólo inserciones) los fija
 * `flow-waits-evaluation-bodies.test.ts`.
 */

const probe = flowWaitsEvaluationProbe()
const OK = { sqlstate: null, message: null }
const P0001 = 'P0001'

describe('E2 — «llegó»: la misma regla sobre USA y sobre Repuestos (§3.3)', () => {
  const EXPECTED: Record<
    string,
    { status: string; reachedOn: string | null; ended: boolean } | null
  > = {
    // 2026-03-10 02:00 UTC es el 9 de marzo a las 22:00 en Bolivia.
    'llegó (en la fase, con historial)': {
      status: 'arrived',
      reachedOn: '2026-03-09',
      ended: false,
    },
    // La PRIMERA entrada, no la última (se volvió a entrar el 20 de marzo).
    'llegó (la primera entrada de dos)': {
      status: 'arrived',
      reachedOn: '2026-03-09',
      ended: false,
    },
    // Llegó y después terminó en una final: llegó (el historial manda).
    'llegó y después terminó': {
      status: 'arrived',
      reachedOn: '2026-03-09',
      ended: false,
    },
    'pasó (en la fase, sin historial)': {
      status: 'passed',
      reachedOn: null,
      ended: false,
    },
    'pasó (más adelante, no final)': {
      status: 'passed',
      reachedOn: null,
      ended: false,
    },
    // Terminar en una final sin pasar por la fase NO es llegar, caiga donde caiga en el orden.
    'terminó sin llegar (final después)': {
      status: 'ended',
      reachedOn: null,
      ended: true,
    },
    'terminó sin llegar (final antes)': {
      status: 'ended',
      reachedOn: null,
      ended: true,
    },
    pendiente: { status: 'pending', reachedOn: null, ended: false },
    // «No aplica»: cero filas.
    'no existe': null,
    'la fase no existe': null,
  }

  it.each(Object.entries(EXPECTED))('%s', (label, expected) => {
    const v = probe.reached.vehicle[label]
    const p = probe.reached.part[label]
    if (expected == null) {
      expect(v).toBeNull()
      expect(p).toBeNull()
      return
    }
    for (const row of [v, p]) {
      expect(row?.status).toBe(expected.status)
      expect(row?.reachedOn).toBe(expected.reachedOn)
      expect(row?.endedIn != null).toBe(expected.ended)
    }
  })

  it('un vehículo en la papelera no se lee; un repuesto no tiene papelera propia', () => {
    expect(probe.reached.vehicle['en la papelera']).toBeNull()
    expect(probe.reached.part['en la papelera']).toBeUndefined()
  })

  it('sin vehículo (null) tampoco devuelve nada', () => {
    expect(probe.reached.vehicle['sin vehículo (null)']).toBeNull()
  })

  it('las dos funciones cubren exactamente los mismos casos (una sola tabla)', () => {
    const vehicle = Object.keys(probe.reached.vehicle).filter(
      (k) => !['en la papelera', 'sin vehículo (null)'].includes(k),
    )
    expect(vehicle.sort()).toEqual(Object.keys(probe.reached.part).sort())
    expect(vehicle.sort()).toEqual(Object.keys(EXPECTED).sort())
  })

  it('las dos son INVOKER, con search_path fijo; authenticated las ejecuta y anon no', () => {
    for (const name of ['_vehicle_reached_state', '_part_item_reached_state']) {
      expect(sqlFunction(name).securityDefiner, name).toBe(false)
      expect(sqlFunction(name).config, name).toContain('search_path=public')
      expect(probe.structure[name], name).toMatchObject({
        authenticatedExecute: true,
        anonExecute: false,
      })
    }
  })
})

describe('E2 — un repuesto espera a SU vehículo (§3.3)', () => {
  const blocked = (phase: string, ended?: string) => ({
    sqlstate: P0001,
    message:
      `Faltan esperas obligatorias para "Sonda E2 P listo": ` +
      `Vehículo en «${phase}»${
        ended != null ? ` (terminó en «${ended}» sin llegar)` : ''
      }`,
  })

  it('entra si su vehículo llegó (con historial) o pasó (en la fase o más adelante)', () => {
    for (const k of [
      'llegó (con historial)',
      'llegó y terminó',
      'pasó (en la fase)',
      'pasó (más adelante)',
    ]) {
      expect(probe.partMoves.byCase[k], k).toEqual(OK)
    }
  })

  it('no entra si el vehículo no llegó: el motivo nombra la fase esperada', () => {
    expect(probe.partMoves.byCase.pendiente).toEqual(
      blocked('Sonda E2 En patio'),
    )
  })

  it('no entra si el vehículo terminó en una fase final sin pasar por ella, y dice dónde terminó', () => {
    expect(probe.partMoves.byCase['terminó sin llegar (después)']).toEqual(
      blocked('Sonda E2 En patio', 'Sonda E2 V final después'),
    )
    expect(probe.partMoves.byCase['terminó sin llegar (antes)']).toEqual(
      blocked('Sonda E2 En patio', 'Sonda E2 V final antes'),
    )
  })

  it('entra —la espera no aplica— si el proyecto es externo, de venta suelta o su vehículo está en la papelera', () => {
    for (const k of [
      'proyecto externo',
      'venta suelta',
      'vehículo en la papelera',
    ]) {
      expect(probe.partMoves.byCase[k], k).toEqual(OK)
    }
  })

  it('un rechazo no mueve a nadie: cada repuesto sigue en su fase', () => {
    for (const phase of Object.values(probe.partMoves.itemStatesAfter)) {
      expect(phase).toBe('Sonda E2 P origen')
    }
  })

  it('el lote da un resultado por repuesto y mueve sólo a los que cumplen', () => {
    const rows = probe.partMoves.bulk.rows as {
      item: string
      ok: boolean
      error_code: string | null
      reason: string | null
    }[]
    const byItem = Object.fromEntries(rows.map((r) => [r.item, r]))
    expect(byItem['E2 repuesto pendiente']).toMatchObject({
      ok: false,
      error_code: P0001,
      reason: blocked('Sonda E2 En patio').message,
    })
    expect(byItem['E2 repuesto externo']).toMatchObject({ ok: true })
    expect(byItem['E2 repuesto llegó (con historial)']).toMatchObject({
      ok: true,
    })
    expect(probe.partMoves.bulk.statesAfter).toEqual({
      'E2 repuesto externo': 'Sonda E2 P listo',
      'E2 repuesto pendiente': 'Sonda E2 P origen',
      'E2 repuesto llegó (con historial)': 'Sonda E2 P listo',
    })
  })

  it('una espera que sólo avisa no frena; y cuando el vehículo llega, el mismo repuesto entra', () => {
    expect(probe.partMoves.nonBlocking).toEqual(OK)
    expect(probe.partMoves.afterVehicleArrives).toEqual(OK)
  })

  it('junto a un documento o un dato, el mensaje los dice a todos (la espera, al final)', () => {
    expect(probe.partMoves.combos['espera sola']).toEqual(
      blocked('Sonda E2 En patio'),
    )
    expect(probe.partMoves.combos['espera y documento']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 P listo con documento": Sonda E2 documento de repuesto. Faltan esperas obligatorias: Vehículo en «Sonda E2 En patio»',
    })
    expect(probe.partMoves.combos['espera y dato']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan datos obligatorios para "Sonda E2 P listo con dato": Proveedor. Faltan esperas obligatorias: Vehículo en «Sonda E2 En patio»',
    })
    expect(probe.partMoves.combos['espera, documento y dato']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 P listo con ambos": Sonda E2 documento de repuesto. Faltan datos obligatorios: Proveedor. Faltan esperas obligatorias: Vehículo en «Sonda E2 En patio»',
    })
  })

  it('con la espera cumplida frenan sólo el documento y el dato de siempre, con su mensaje de siempre', () => {
    expect(probe.partMoves.combos['espera cumplida y documento']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 P listo con documento": Sonda E2 documento de repuesto',
    })
    expect(probe.partMoves.combos['espera cumplida, documento y dato']).toEqual(
      {
        sqlstate: P0001,
        message:
          'Faltan documentos obligatorios para "Sonda E2 P listo con ambos": Sonda E2 documento de repuesto. Faltan datos obligatorios: Proveedor',
      },
    )
  })
})

describe('E2 — un vehículo espera a SUS repuestos (§3.4)', () => {
  const blocked = (counts: string) => ({
    sqlstate: P0001,
    message: `Faltan esperas obligatorias para "Sonda E2 V entregado": Repuestos en «Sonda E2 Instalado» (${counts})`,
  })

  it('no entra mientras un repuesto en curso no llegó: el motivo trae sólo números', () => {
    expect(probe.vehicleMoves.byCase['llegó, pasó, pendiente']).toEqual(
      blocked('llegaron 2 de 3'),
    )
  })

  it('un «PERDIDO» se muestra y no frena: «llegaron 1 de 3; 1 terminó sin llegar», y entra si no queda ninguno pendiente', () => {
    expect(probe.vehicleMoves.byCase['llegó, pendiente, perdido']).toEqual(
      blocked('llegaron 1 de 3; 1 terminó sin llegar'),
    )
    expect(probe.vehicleMoves.byCase['llegó y perdido']).toEqual(OK)
  })

  it('entra —la espera no aplica— sin proyecto, con el proyecto cerrado, sin repuestos o sólo con sobrantes', () => {
    for (const k of [
      'sin proyecto',
      'proyecto cerrado',
      'proyecto sin repuestos',
      'sólo sobrantes',
    ]) {
      expect(probe.vehicleMoves.byCase[k], k).toEqual(OK)
    }
  })

  it('entra cuando todos los repuestos llegaron (con historial o porque ya pasaron)', () => {
    expect(probe.vehicleMoves.byCase['todos llegaron']).toEqual(OK)
    expect(probe.vehicleMoves.afterPartsArrive).toEqual(OK)
  })

  it('un rechazo no escribe nada: el vehículo sigue en su fase y no deja historial', () => {
    expect(probe.vehicleMoves.stateAfterBlocked).toBe('Sonda E2 V origen')
    expect(probe.vehicleMoves.historyRowsAfterBlocked).toBe(0)
  })

  it('dueño y admin traen la clave de R2 y frenan igual: la clave no salta una espera', () => {
    expect(probe.vehicleMoves.owner).toEqual(blocked('llegaron 2 de 3'))
    expect(probe.vehicleMoves.admin).toEqual(blocked('llegaron 2 de 3'))
  })

  it('el gate de rol sigue mandando primero (un asesor no llega a ver la espera)', () => {
    expect(probe.vehicleMoves.advisorRoleGate).toEqual({
      sqlstate: P0001,
      message: 'Tu rol no tiene permiso para esta transición',
    })
  })

  it('una espera que sólo avisa no frena', () => {
    expect(probe.vehicleMoves.nonBlocking).toEqual(OK)
  })

  it('junto a documentos y datos, el mensaje los dice a todos (la espera, al final)', () => {
    const w = 'Repuestos en «Sonda E2 Instalado» (llegaron 2 de 3)'
    expect(probe.vehicleMoves.combos['espera y documento']).toEqual({
      sqlstate: P0001,
      message: `Faltan documentos obligatorios para "Sonda E2 V entregado con documento": Sonda E2 documento. Faltan esperas obligatorias: ${w}`,
    })
    expect(probe.vehicleMoves.combos['espera y dato']).toEqual({
      sqlstate: P0001,
      message: `Faltan datos obligatorios para "Sonda E2 V entregado con dato": VIN. Faltan esperas obligatorias: ${w}`,
    })
    expect(probe.vehicleMoves.combos['espera, documento y dato']).toEqual({
      sqlstate: P0001,
      message: `Faltan documentos obligatorios para "Sonda E2 V entregado con ambos": Sonda E2 documento. Faltan datos obligatorios: VIN. Faltan esperas obligatorias: ${w}`,
    })
  })

  it('con la espera cumplida frenan sólo el documento y el dato de siempre, con su mensaje de siempre', () => {
    expect(probe.vehicleMoves.combos['espera cumplida y documento']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 V entregado con documento": Sonda E2 documento',
    })
    expect(
      probe.vehicleMoves.combos['espera cumplida, documento y dato'],
    ).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 V entregado con ambos": Sonda E2 documento. Faltan datos obligatorios: VIN',
    })
  })
})

describe('E2 — SIN esperas, el mensaje de hoy queda byte a byte igual', () => {
  // Escritos como LITERALES: si la base cambiara una sola palabra, esto lo vería aunque la
  // sonda se regenerara con el mensaje nuevo.
  it('USA: documentos, datos, o ambos', () => {
    expect(probe.noWaits.vehicle.documento).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 V plana con documento": Sonda E2 documento',
    })
    expect(probe.noWaits.vehicle.dato).toEqual({
      sqlstate: P0001,
      message:
        'Faltan datos obligatorios para "Sonda E2 V plana con dato": VIN',
    })
    expect(probe.noWaits.vehicle['documento y dato']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 V plana con ambos": Sonda E2 documento. Faltan datos obligatorios: VIN',
    })
  })

  it('Repuestos: documentos, datos, o ambos', () => {
    expect(probe.noWaits.part.documento).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 P plana con documento": Sonda E2 documento de repuesto',
    })
    expect(probe.noWaits.part.dato).toEqual({
      sqlstate: P0001,
      message:
        'Faltan datos obligatorios para "Sonda E2 P plana con dato": Proveedor',
    })
    expect(probe.noWaits.part['documento y dato']).toEqual({
      sqlstate: P0001,
      message:
        'Faltan documentos obligatorios para "Sonda E2 P plana con ambos": Sonda E2 documento de repuesto. Faltan datos obligatorios: Proveedor',
    })
  })
})

describe('E2 — los lectores de la cadena y de la bandeja', () => {
  it('la cadena cuenta la espera como bloqueo (w3 y w4), no si sólo avisa, y deja de contarla cuando llegan los repuestos', () => {
    expect(probe.readers.chainBlocked).toEqual({
      withWait: 2,
      nonBlocking: 0,
      afterArrive: 1,
    })
  })

  it('la bandeja marca bloqueado y trae el motivo con los números, junto a lo demás que falte', () => {
    const inbox = probe.readers.inbox
    expect(inbox['E2 w3']).toEqual({
      isBlocked: true,
      missing: ['Repuestos en «Sonda E2 Instalado» (llegaron 2 de 3)'],
    })
    expect(inbox['E2 w4']).toEqual({
      isBlocked: true,
      missing: [
        'Repuestos en «Sonda E2 Instalado» (llegaron 1 de 3; 1 terminó sin llegar)',
      ],
    })
    for (const k of ['E2 w0', 'E2 w1', 'E2 w2', 'E2 w5', 'E2 w6', 'E2 w7']) {
      expect(inbox[k], k).toEqual({ isBlocked: false, missing: [] })
    }
  })

  it('un admin SIN parts.project.read no lee ningún repuesto y la cadena igual cuenta la espera', () => {
    expect(probe.readers.chainBlockedAdminWithoutPartsRead).toEqual({
      adminReadsItems: 0,
      blocked: 2,
    })
  })

  it('vehicle_waits le da a ese admin los mismos números que al dueño, y sólo números', () => {
    const { owner, adminWithoutPartsRead } = probe.readers.vehicleWaits
    expect(adminWithoutPartsRead).toEqual(owner)
    const rows = owner as Record<string, unknown>[]
    // Sólo estas columnas: ninguna descripción, precio ni proveedor de ningún repuesto.
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual([
        'arrived',
        'ended',
        'is_blocking',
        'label',
        'pending',
        'phase',
        'total',
        'vehicle',
        'wait_state_name',
      ])
    }
    const byVehicle = Object.fromEntries(rows.map((r) => [r.vehicle, r]))
    // Sin fila = la espera no aplica (w0, w1, w2, w6).
    expect(Object.keys(byVehicle).sort()).toEqual([
      'E2 w3',
      'E2 w4',
      'E2 w5',
      'E2 w7',
    ])
    expect(byVehicle['E2 w3']).toMatchObject({
      total: 3,
      arrived: 2,
      ended: 0,
      pending: 1,
      label: 'Repuestos en «Sonda E2 Instalado» (llegaron 2 de 3)',
    })
  })

  it('sin acceso al vehículo (un asesor ajeno) ninguna fila; y la cuenta sin gate no es ejecutable', () => {
    const { gate } = probe.readers.vehicleWaits as unknown as {
      gate: {
        advisorWithoutAccess: number
        countAsOwner: unknown
        countAsAdvisorWithoutAccess: unknown
        factsAuthenticatedExecute: boolean
      }
    }
    expect(gate.advisorWithoutAccess).toBe(0)
    expect(gate.countAsAdvisorWithoutAccess).toEqual([])
    expect(gate.countAsOwner).toEqual([
      { applies: true, total: 3, arrived: 2, ended: 0, pending: 1 },
    ])
    expect(gate.factsAuthenticatedExecute).toBe(false)
  })

  it('la bandera de bloqueo se ve, y los bordes del arreglo (nulo, vacío, un subconjunto)', () => {
    const v = probe.readers.vehicleWaits
    expect(v.nonBlockingFlag).toEqual([
      { vehicle: 'E2 w3', is_blocking: false },
    ])
    expect(v.emptyArray).toBe(0)
    expect(v.nullArray).toBe(0)
    expect(v.subset).toEqual(['E2 w3', 'E2 w7'])
  })

  it('part_project_waits: el estado de «llegó» de cada proyecto, igual para el dueño y para quien sólo lee repuestos; sin la clave, nada', () => {
    const p = probe.readers.partProjectWaits
    expect(p.advisorWithPartsRead).toEqual(p.owner)
    expect(p.advisorWithoutKey).toBe(0)
    expect(p.nullArray).toBe(0)
    expect(p.subset).toEqual(['Sonda E2 proyecto pendiente'])
    const byProject = Object.fromEntries(
      (p.owner as { project: string; status: string }[]).map((r) => [
        r.project,
        r.status,
      ]),
    )
    // Sin fila = no aplica: el externo, la venta suelta y el vehículo en la papelera.
    expect(byProject).toEqual({
      'Sonda E2 proyecto llegó (con historial)': 'arrived',
      'Sonda E2 proyecto llegó y terminó': 'arrived',
      'Sonda E2 proyecto pasó (en la fase)': 'passed',
      'Sonda E2 proyecto pasó (más adelante)': 'passed',
      'Sonda E2 proyecto pendiente': 'pending',
      'Sonda E2 proyecto terminó sin llegar (antes)': 'ended',
      'Sonda E2 proyecto terminó sin llegar (después)': 'ended',
    })
  })
})

describe('E2 — preview_vehicle_state_changes: lo que la base dice ANTES de mover', () => {
  const cases = Object.entries(probe.preview.cases)

  it.each(cases)(
    '%s: el preview dice EXACTAMENTE lo que dice la base al intentar',
    (_label, c) => {
      expect(c.preview).toBe(c.real.message)
    },
  )

  it('cubre los rechazos de requisitos (con y sin esperas), de transición, de rol, de fase y de vehículo inexistente, y un movimiento que pasa', () => {
    const keys = Object.keys(probe.preview.cases)
    for (const k of [
      'espera',
      'espera y documento',
      'espera y dato',
      'espera, documento y dato',
      'espera cumplida y documento',
      'sin esperas: documento',
      'sin esperas: dato',
      'sin esperas: documento y dato',
      'con la espera cumplida (no aplica): habría pasado',
      'sin transición',
      'la fase no existe',
      'el vehículo no existe',
      'admin (con la clave de R2)',
      'asesor sin el rol',
    ]) {
      expect(keys, k).toContain(k)
    }
  })

  it('un movimiento que pasa devuelve NULL (y la base lo habría dejado pasar)', () => {
    const c =
      probe.preview.cases['con la espera cumplida (no aplica): habría pasado']!
    expect(c.preview).toBeNull()
    expect(c.real).toEqual(OK)
  })

  it('CANARIO: todo destino bloqueado devuelve SU mensaje, no «pasa» (si change_vehicle_state escribiera o bloqueara una fila antes de validar, esto se pone rojo)', () => {
    for (const [label, c] of cases) {
      if (c.real.sqlstate != null) {
        expect(c.preview, label).not.toBeNull()
        expect(c.preview, label).toBe(c.real.message)
      }
    }
    expect(probe.preview.cases['espera']!.preview).toBe(
      'Faltan esperas obligatorias para "Sonda E2 V entregado": Repuestos en «Sonda E2 Instalado» (llegaron 2 de 3)',
    )
  })

  it('el gate de rol manda: quien no puede moverlo recibe el mensaje del gate y NADA de lo que frena', () => {
    const msg = probe.preview.cases['asesor sin el rol']!.preview
    expect(msg).toBe('Tu rol no tiene permiso para esta transición')
    expect(msg).not.toMatch(/Faltan|esperas|Repuestos/)
  })

  it('varias fases en una llamada: un mensaje por fase, en el orden pedido', () => {
    expect(probe.preview.batch.map((b) => b.toName)).toEqual([
      'Sonda E2 V entregado',
      'Sonda E2 V entregado con documento',
      'Sonda E2 V plana con documento',
      'Sonda E2 En patio',
    ])
    expect(probe.preview.batch.map((b) => b.message)).toEqual([
      probe.preview.cases['espera']!.preview,
      probe.preview.cases['espera y documento']!.preview,
      probe.preview.cases['sin esperas: documento']!.preview,
      'Transición no permitida entre esos estados',
    ])
    expect(probe.preview.nullArray).toBe(0)
  })

  it('no escribe NADA: ni auditoría ni historial, el vehículo sigue en su fase, y la transacción volvió a su modo', () => {
    expect(probe.preview.noWrites).toEqual({
      auditRows: 0,
      historyRows: 0,
      vehicleState: 'Sonda E2 V origen',
      transactionReadOnly: 'off',
      writeAfterwards: true,
    })
  })

  it('es INVOKER, con search_path fijo; authenticated la ejecuta y anon no', () => {
    expect(probe.preview.structure).toEqual({
      anonExecute: false,
      authenticatedExecute: true,
      invoker: true,
    })
    expect(sqlFunction('preview_vehicle_state_changes').config).toContain(
      'search_path=public',
    )
  })

  it('NO copia el cálculo: llama a change_vehicle_state con la transacción en sólo lectura y no nombra ninguna tabla de requisitos', () => {
    const { src } = sqlFunction('preview_vehicle_state_changes')
    expect(src).toContain(
      'public.change_vehicle_state(p_vehicle_id, v_to, null)',
    )
    expect(src).toContain("set_config('transaction_read_only', 'on', true)")
    expect(src).toContain('read_only_sql_transaction')
    for (const table of [
      'vehicle_documents',
      'vehicle_state_requirements',
      'vehicle_state_transitions',
      'part_items',
      'part_projects',
      'document_types',
    ]) {
      expect(src, table).not.toContain(table)
    }
  })
})

describe('E2 — el ACL y la naturaleza de cada función', () => {
  const EXPECTED: Record<string, { definer: boolean; authenticated: boolean }> =
    {
      _vehicle_reached_state: { definer: false, authenticated: true },
      _part_item_reached_state: { definer: false, authenticated: true },
      _project_vehicle_wait: { definer: false, authenticated: true },
      part_project_waits: { definer: false, authenticated: true },
      // La cuenta CON gate la llaman lectores INVOKER; la de abajo, sólo funciones DEFINER.
      _vehicle_parts_wait: { definer: true, authenticated: true },
      _vehicle_parts_wait_facts: { definer: true, authenticated: false },
      vehicle_waits: { definer: true, authenticated: true },
      _parts_wait_label: { definer: false, authenticated: true },
      _vehicle_wait_label: { definer: false, authenticated: true },
      preview_vehicle_state_changes: { definer: false, authenticated: true },
    }

  it.each(Object.entries(EXPECTED))('%s', (name, e) => {
    expect(probe.structure[name]).toEqual({
      anonExecute: false,
      authenticatedExecute: e.authenticated,
      securityDefiner: e.definer,
    })
    expect(sqlFunction(name).securityDefiner).toBe(e.definer)
  })

  it('las DEFINER fijan el search_path', () => {
    for (const name of [
      '_vehicle_parts_wait',
      '_vehicle_parts_wait_facts',
      'vehicle_waits',
    ]) {
      expect(sqlFunction(name).config, name).toContain('search_path=public')
    }
  })

  it('la cuenta que usa change_vehicle_state no tiene gate, y la que usan los lectores sí', () => {
    expect(sqlFunction('_vehicle_parts_wait_facts').src).not.toMatch(
      /can_access_vehicle_logistics/,
    )
    expect(sqlFunction('_vehicle_parts_wait').src).toMatch(
      /can_access_vehicle_logistics\(p_vehicle_id\)/,
    )
    expect(sqlFunction('vehicle_waits').src).toMatch(
      /can_access_vehicle_logistics\(v\.id\)/,
    )
  })

  it('vehicle_waits filtra la papelera en el cuerpo, y la cuenta cuenta sólo repuestos EN CURSO de un proyecto abierto', () => {
    expect(sqlFunction('vehicle_waits').src).toMatch(/v\.deleted_at IS NULL/)
    const facts = sqlFunction('_vehicle_parts_wait_facts').src
    expect(facts).toMatch(/i\.surplus_at IS NULL/)
    expect(facts).toMatch(/p\.closed_at IS NULL/)
    // Un «PERDIDO» (ended) cuenta aparte y no entra en pending.
    expect(facts).toMatch(/status = 'ended'/)
    expect(facts).toMatch(/status = 'pending'/)
  })
})
