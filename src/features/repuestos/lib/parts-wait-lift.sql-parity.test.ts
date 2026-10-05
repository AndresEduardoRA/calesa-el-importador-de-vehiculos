import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  MIGRATIONS_DIR,
  partsWaitLiftProbe,
  sqlFunction,
} from '../../../../test/sql-parity/catalog'

/**
 * H10 de `docs/auditoria-coherencia.md` (migración `20261005180000`): una espera que se apaga desde el
 * otro flujo. Cerrar el proyecto de repuestos de un vehículo o de una unidad en curso, o pasar a stock el
 * repuesto que le faltaba, hace que su espera «no aplique» y la destraba. Eso es diseño
 * (`docs/flujos-por-origen.md` §3.3 y §3.4) y **no cambia**; lo que cambia es que ahora queda dicho:
 *
 *   · en la bitácora de la entidad (quién, qué causa, y cuántos repuestos quedaron sin llegar),
 *   · en la confirmación de Repuestos (la vista previa calcula lo mismo, antes de actuar), y
 *   · en el panel de esperas de la ficha (por qué «no aplica», quién y cuándo; y D7).
 *
 * Este archivo fija dos cosas, sin base levantada:
 *
 *  1. **LA CONDUCTA**, medida por la sonda `test/sql-parity/parts-wait-lift-probe.ts` (que cierra el
 *     proyecto y pasa repuestos a stock con un vehículo y una unidad esperando, y busca la fila): que la
 *     fila exista y diga lo que tiene que decir, que NO se escriba cuando la acción no destraba a nadie, que
 *     la vista previa dé los mismos números que la fila, y que ninguna espera haya cambiado de veredicto.
 *  2. **LA ESTRUCTURA**: la bitácora de auditoría y no el historial de fases (que es el reloj de la fase), el
 *     filtro de «en curso» y de la papelera, los gates, y que las tres RPC de cambio de fase no se tocaron.
 */

const MIGRATION = '20261005180000_flow_waits_lifted_from_other_flow.sql'
const migrationText = fs.readFileSync(
  path.join(MIGRATIONS_DIR, MIGRATION),
  'utf8',
)
/** La migración sin sus comentarios de línea: lo que de verdad ejecuta. */
const migrationCode = migrationText
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')

const probe = partsWaitLiftProbe()
const facts = probe.facts as Record<string, unknown>
const cases = probe.cases

const FASE_USA = 'Sonda H10 Chapería finalizada'
const FASE_CHINA = 'Sonda H10 Nacionalización'
const ESPERADA = 'Sonda H10 Instalado'
const A_WRITE = (facts.actorNames as { a_write: string }).a_write

describe('H10 — la fila de la bitácora: cerrar el proyecto de una entidad que espera', () => {
  it('un vehículo USA: una fila en SU bitácora, con quién, la causa, la fase que lo frenaba y cuántos no llegaron', () => {
    expect(cases.usaClose).toEqual({ sqlstate: null, message: null })
    expect(facts.usaCloseRows).toEqual([
      {
        table: 'vehicles',
        cause: 'project_closed',
        label: 'Sonda H10 usa1 · H10-usa1',
        // Sólo la espera que BLOQUEA: la de «V avisa», que sólo avisa, no frenaba y no se registra.
        waits: [
          {
            state: FASE_USA,
            waits_for: ESPERADA,
            total: 2,
            arrived: 0,
            ended: 0,
            pending: 2,
          },
        ],
        actor: true,
        actorIs: A_WRITE,
        note: null,
        hasItem: false,
        hasClosedAt: true,
        projectOk: true,
      },
    ])
  })

  it('una unidad China: lo mismo, con target china_units', () => {
    expect(cases.chinaClose).toEqual({ sqlstate: null, message: null })
    expect(facts.chinaCloseRows).toEqual([
      {
        table: 'china_units',
        cause: 'project_closed',
        label: 'Sonda H10 cn1 (Cliente H10)',
        waits: [
          {
            state: FASE_CHINA,
            waits_for: ESPERADA,
            total: 2,
            arrived: 0,
            ended: 0,
            pending: 2,
          },
        ],
        actor: true,
        actorIs: A_WRITE,
        note: null,
        hasItem: false,
        hasClosedAt: true,
        projectOk: true,
      },
    ])
  })

  it('la fila cuelga de la entidad que se destraba y de ninguna otra', () => {
    expect(facts.usaCloseOthers).toBe(0)
  })

  it('reabrir el proyecto no escribe nada (la espera vuelve a aplicar sola)', () => {
    expect(facts.usaReopenRows).toBe(1)
  })

  it('una entidad en una fase FINAL no está en curso: cerrar su proyecto no escribe nada', () => {
    expect(facts.usaFinalClose).toEqual([])
    expect(facts.usaFinalStatus).toEqual([])
  })
})

describe('H10 — la fila de la bitácora: pasar a stock el repuesto que faltaba', () => {
  it('con dos pendientes, pasar a stock el primero NO destraba a nadie y no escribe; el último SÍ', () => {
    expect(facts.usaStockFirst).toEqual([])
    expect(facts.usaStockLast).toEqual([
      {
        table: 'vehicles',
        cause: 'parts_to_stock',
        label: 'Sonda H10 usa2 · H10-usa2',
        // Los números son los de ANTES de actuar: el primero ya se había ido a stock, así que queda 1 de 1.
        waits: [
          {
            state: FASE_USA,
            waits_for: ESPERADA,
            total: 1,
            arrived: 0,
            ended: 0,
            pending: 1,
          },
        ],
        actor: true,
        actorIs: A_WRITE,
        note: 'sobra el último',
        hasItem: true,
        hasClosedAt: false,
        projectOk: true,
      },
    ])
    expect(facts.usaStockLastItemIsTheSecond).toBe(true)
  })

  it('lo mismo en una unidad China', () => {
    expect(facts.chinaStockFirst).toEqual([])
    expect(facts.chinaStockLast).toEqual([
      {
        table: 'china_units',
        cause: 'parts_to_stock',
        label: 'Sonda H10 cn2 (Cliente H10)',
        waits: [
          {
            state: FASE_CHINA,
            waits_for: ESPERADA,
            total: 1,
            arrived: 0,
            ended: 0,
            pending: 1,
          },
        ],
        actor: true,
        actorIs: A_WRITE,
        note: 'sobra el último',
        hasItem: true,
        hasClosedAt: false,
        projectOk: true,
      },
    ])
  })

  it('pasar a stock un repuesto que YA llegó no destraba a nadie: no escribe', () => {
    expect(facts.usaStockArrived).toEqual([])
  })
})

describe('H10 — el historial de fases es el reloj de la fase: no se toca', () => {
  it('cerrar el proyecto deja las mismas entradas, la misma fecha de entrada a la fase y la misma fase', () => {
    expect(facts.usaCloseClock).toEqual({
      historyBefore: 1,
      historyAfter: 1,
      lastEntry: true,
      sameState: true,
    })
    expect(facts.chinaCloseClock).toEqual({
      historyBefore: 1,
      historyAfter: 1,
      lastEntry: true,
    })
  })

  it('la migración no escribe en vehicle_state_history ni en china_unit_state_history', () => {
    // La razón de no usar una fila «sin cambio de fase» del historial: `state_entered_at` de la cadena y
    // `days_in_state` de las alertas de demora leen el max(changed_at) de las filas que llegan a la fase actual.
    expect(migrationCode).not.toMatch(
      /(insert\s+into|update|delete\s+from)\s+"?public"?\."?(vehicle_state_history|china_unit_state_history)"?/i,
    )
  })
})

describe('H10 — ninguna espera cambia de veredicto', () => {
  it('antes de cerrar, la RPC de cambio de fase rechaza con la espera; después de cerrar pasa; al reabrir rechaza otra vez', () => {
    const wait = (state: string): string =>
      `Faltan esperas obligatorias para "${state}": Repuestos en «${ESPERADA}» (llegaron 0 de 2)`

    expect(cases.usaMoveBeforeClose).toEqual({
      sqlstate: 'P0001',
      message: wait(FASE_USA),
    })
    expect(cases.usaMoveAfterClose).toEqual({ sqlstate: null, message: null })
    expect(cases.usaMoveAfterReopen).toEqual({
      sqlstate: 'P0001',
      message: wait(FASE_USA),
    })

    expect(cases.chinaMoveBeforeClose).toEqual({
      sqlstate: 'P0001',
      message: wait(FASE_CHINA),
    })
    expect(cases.chinaMoveAfterClose).toEqual({ sqlstate: null, message: null })
  })

  it('la migración no redefine ninguna de las tres RPC de cambio de fase ni los lectores de esperas que ya existían', () => {
    for (const name of [
      'change_vehicle_state',
      'change_china_unit_state',
      'change_part_item_state',
      'vehicle_waits',
      'china_unit_waits',
      '_vehicle_parts_wait_facts',
      '_china_unit_parts_wait_facts',
      'mark_part_item_surplus',
      'trash_vehicles',
      '_trash_preview',
    ]) {
      expect(migrationCode, name).not.toMatch(
        new RegExp(
          `(create\\s+(or\\s+replace\\s+)?function|alter\\s+function|drop\\s+function)\\s+"?public"?\\."?${name}"?\\s*\\(`,
          'i',
        ),
      )
    }
  })
})

describe('H10 — la confirmación de Repuestos calcula lo mismo que la bitácora, antes de actuar', () => {
  it('cerrar el proyecto: la entidad, la fase que la frena, la esperada y los números de ahora', () => {
    const [usa] = facts.previewCloseUsa as Record<string, unknown>[]
    expect(facts.previewCloseUsa).toHaveLength(1)
    expect(usa).toMatchObject({
      entity_kind: 'vehicle',
      entity_label: 'Sonda H10 usa1 · H10-usa1',
      state_name: FASE_USA,
      wait_state_name: ESPERADA,
      total: 2,
      arrived: 0,
      pending: 2,
      label: `Repuestos en «${ESPERADA}» (llegaron 0 de 2)`,
    })
    const [china] = facts.previewCloseChina as Record<string, unknown>[]
    expect(facts.previewCloseChina).toHaveLength(1)
    expect(china).toMatchObject({
      entity_kind: 'china_unit',
      entity_label: 'Sonda H10 cn1 (Cliente H10)',
      state_name: FASE_CHINA,
      total: 2,
      pending: 2,
    })
  })

  it('los números de la vista previa son los que la bitácora guardó al actuar', () => {
    const [preview] = facts.previewCloseUsa as {
      state_name: string
      wait_state_name: string
      total: number
      arrived: number
      pending: number
    }[]
    const [row] = facts.usaCloseRows as {
      waits: Record<string, unknown>[]
    }[]
    expect(row!.waits[0]).toMatchObject({
      state: preview!.state_name,
      waits_for: preview!.wait_state_name,
      total: preview!.total,
      arrived: preview!.arrived,
      pending: preview!.pending,
    })
  })

  it('pasar a stock: sólo avisa si ESE repuesto era el único pendiente', () => {
    expect(facts.previewStockOneOfTwo).toEqual([])
    expect(facts.previewStockArrived).toEqual([])
    expect(facts.previewStockLast).toEqual([
      {
        entity_kind: 'vehicle',
        state_name: FASE_USA,
        wait_state_name: ESPERADA,
        total: 1,
        arrived: 0,
        pending: 1,
        label: `Repuestos en «${ESPERADA}» (llegaron 0 de 1)`,
      },
    ])
  })

  it('no avisa de lo que no está en curso, ni de la entidad que ya entró a la fase', () => {
    expect(facts.previewCloseFinalVehicle).toEqual([])
    expect(facts.previewCloseAlreadyInside).toEqual([])
  })

  it('lo ve quien tiene parts.project.read (basta leer); sin ella, 42501; anon no ejecuta; un repuesto ajeno, 23514', () => {
    expect(facts.previewCloseAsRead).toEqual([
      { entity_kind: 'vehicle', pending: 2 },
    ])
    expect(cases.previewAsNone).toEqual({
      sqlstate: '42501',
      message: 'No tenés permiso para ver los proyectos de repuestos.',
    })
    expect(cases.previewAsAnon?.sqlstate).toBe('42501')
    expect(cases.previewItemOfOtherProject).toEqual({
      sqlstate: '23514',
      message: 'Ese repuesto no es de ese proyecto.',
    })
  })
})

describe('H10 — el panel de la ficha dice por qué una espera «no aplica», y quién y cuándo', () => {
  it('proyecto cerrado: el motivo, la fecha y quién lo cerró', () => {
    expect(facts.usaClosedStatus).toEqual([
      {
        state_name: FASE_USA,
        wait_state_name: ESPERADA,
        is_blocking: true,
        reached: 'pending',
        applies: false,
        reason: 'closed',
        total: 0,
        pending: 0,
        has_closed_at: true,
        closed_by_name: A_WRITE,
        label: null,
      },
      {
        state_name: 'Sonda H10 V avisa',
        wait_state_name: ESPERADA,
        is_blocking: false,
        reached: 'pending',
        applies: false,
        reason: 'closed',
        total: 0,
        pending: 0,
        has_closed_at: true,
        closed_by_name: A_WRITE,
        label: null,
      },
    ])
    expect(facts.chinaClosedStatus).toEqual([
      {
        state_name: FASE_CHINA,
        wait_state_name: ESPERADA,
        is_blocking: true,
        reached: 'pending',
        applies: false,
        reason: 'closed',
        total: 0,
        pending: 0,
        has_closed_at: true,
        closed_by_name: A_WRITE,
      },
    ])
  })

  it('al reabrir la espera vuelve a aplicar, con los números y el motivo de siempre', () => {
    expect(facts.usaReopenStatus).toEqual([
      {
        state_name: FASE_USA,
        is_blocking: true,
        reached: 'pending',
        applies: true,
        reason: null,
        total: 2,
        arrived: 0,
        pending: 2,
        label: `Repuestos en «${ESPERADA}» (llegaron 0 de 2)`,
      },
      {
        state_name: 'Sonda H10 V avisa',
        is_blocking: false,
        reached: 'pending',
        applies: true,
        reason: null,
        total: 2,
        arrived: 0,
        pending: 2,
        label: `Repuestos en «${ESPERADA}» (llegaron 0 de 2)`,
      },
    ])
  })

  it('todos los repuestos a stock: el motivo, cuántos, y el último con quién', () => {
    expect(facts.usaStockStatus).toEqual([
      {
        state_name: FASE_USA,
        applies: false,
        reason: 'all_stock',
        total: 0,
        stock_count: 2,
        has_event_at: true,
        event_by_name: A_WRITE,
        closed_at: null,
      },
      {
        state_name: 'Sonda H10 V avisa',
        applies: false,
        reason: 'all_stock',
        total: 0,
        stock_count: 2,
        has_event_at: true,
        event_by_name: A_WRITE,
        closed_at: null,
      },
    ])
    expect(facts.chinaStockStatus).toEqual([
      {
        state_name: FASE_CHINA,
        applies: false,
        reason: 'all_stock',
        total: 0,
        stock_count: 2,
        event_by_name: A_WRITE,
      },
    ])
  })

  it('sin proyecto, y con un proyecto sin repuestos: cada uno con su motivo', () => {
    expect(facts.statusNoProject).toEqual([
      {
        state_name: FASE_USA,
        applies: false,
        reason: 'no_project',
        total: 0,
      },
      {
        state_name: 'Sonda H10 V avisa',
        applies: false,
        reason: 'no_project',
        total: 0,
      },
    ])
    expect(facts.statusNoParts).toEqual([
      { state_name: FASE_USA, applies: false, reason: 'no_parts', total: 0 },
      {
        state_name: 'Sonda H10 V avisa',
        applies: false,
        reason: 'no_parts',
        total: 0,
      },
    ])
    expect(facts.statusChinaNoProject).toEqual([
      { state_name: FASE_CHINA, applies: false, reason: 'no_project' },
    ])
  })

  it('abierto: la espera que bloquea y la que sólo avisa, las dos con sus números', () => {
    expect(facts.statusOpenBothKinds).toEqual([
      {
        state_name: FASE_USA,
        is_blocking: true,
        applies: true,
        total: 2,
        pending: 2,
      },
      {
        state_name: 'Sonda H10 V avisa',
        is_blocking: false,
        applies: true,
        total: 2,
        pending: 2,
      },
    ])
  })

  it('D7: ya está adentro de la fase, la espera era de entrada, y hoy hay un repuesto que no llegó', () => {
    const rows = facts.statusLatePending as Record<string, unknown>[]
    const late = rows.find((r) => r.reached === 'passed')
    expect(late).toEqual({
      state_name: FASE_USA,
      wait_state_name: ESPERADA,
      is_blocking: true,
      reached: 'passed',
      applies: true,
      reason: null,
      total: 1,
      arrived: 0,
      pending: 1,
      label: `Repuestos en «${ESPERADA}» (llegaron 0 de 1)`,
    })
    expect(facts.statusLatePendingChina).toEqual([
      {
        state_name: FASE_CHINA,
        reached: 'passed',
        applies: true,
        total: 1,
        pending: 1,
      },
    ])
  })

  it('quién lo ve: sin la logística del vehículo o sin china.unit.read, ninguna fila; anon no ejecuta', () => {
    expect(facts.statusGateNoLogistics).toEqual([{ n: 0 }])
    expect(facts.statusGateNoChina).toEqual([{ n: 0 }])
    expect(facts.statusGateChina).toEqual([{ n: 1 }])
    expect(cases.statusAsAnon?.sqlstate).toBe('42501')
    expect(cases.statusChinaAsAnon?.sqlstate).toBe('42501')
  })
})

describe('H10 — el atajo en el otro sentido: mandar el vehículo a la papelera', () => {
  it('la vista previa cuenta los repuestos que dejarían de esperar al vehículo, y sólo del que los tiene', () => {
    expect(facts.trashPreview).toEqual([
      {
        state_name: 'Sonda H10 Listo',
        wait_state_name: FASE_USA,
        items: 1,
      },
    ])
    // Con sólo parts.project.read ve; sin ella, vacío; anon no ejecuta.
    expect(facts.trashPreviewReadsOnly).toEqual([{ n: 1 }])
    expect(facts.trashPreviewNoPartsRead).toEqual([{ n: 0 }])
    expect(cases.trashPreviewAsAnon?.sqlstate).toBe('42501')
  })

  it('mandarlo a la papelera deja una fila en la bitácora del vehículo; sin esperas de repuestos al vehículo, nada', () => {
    expect(cases.trashUsa9).toEqual({ sqlstate: null, message: null })
    expect(facts.trashRows).toEqual([
      {
        table: 'vehicles',
        cause: 'vehicle_trashed',
        label: 'Sonda H10 usa9 · H10-usa9',
        waits: [{ state: 'Sonda H10 Listo', waits_for: FASE_USA, items: 1 }],
        actor: true,
        actorIs: 'Carlos Mendoza',
        note: null,
        hasItem: false,
        hasClosedAt: false,
        projectOk: false,
      },
    ])
    expect(cases.trashUsa10).toEqual({ sqlstate: null, message: null })
    expect(facts.trashNoWaitRows).toEqual([])
  })

  it('ya en la papelera, no hay nada más que avisar y el panel no devuelve el vehículo', () => {
    expect(facts.trashPreviewAfter).toEqual([{ n: 0 }])
    expect(facts.trashStatusAfter).toEqual([{ n: 0 }])
  })
})

describe('H10 — estructura', () => {
  const FUNCTIONS = facts.functions as Record<
    string,
    {
      securityDefiner: boolean
      volatility: string
      anon: boolean
      authenticated: boolean
      searchPath: string
    }
  >

  it('las diez funciones son DEFINER con search_path fijo y ninguna ejecuta anon', () => {
    expect(Object.keys(FUNCTIONS).sort()).toEqual(
      [
        '_log_parts_wait_lift',
        '_parts_wait_lift_rows',
        '_vehicle_trash_wait_lift_rows',
        'china_unit_wait_status',
        'part_wait_lift_preview',
        'trg_part_items_wait_lift',
        'trg_part_projects_wait_lift',
        'trg_vehicles_trash_wait_lift',
        'vehicle_trash_wait_preview',
        'vehicle_wait_status',
      ].sort(),
    )
    for (const [name, f] of Object.entries(FUNCTIONS)) {
      expect(f.securityDefiner, name).toBe(true)
      expect(f.searchPath, name).toBe('public')
      expect(f.anon, name).toBe(false)
    }
  })

  it('sólo los cuatro lectores ejecuta authenticated; las internas y los triggers, nadie', () => {
    const readers = [
      'china_unit_wait_status',
      'part_wait_lift_preview',
      'vehicle_trash_wait_preview',
      'vehicle_wait_status',
    ]
    for (const [name, f] of Object.entries(FUNCTIONS)) {
      expect(f.authenticated, name).toBe(readers.includes(name))
    }
  })

  it('los tres triggers son BEFORE UPDATE OF sobre la columna que miran, para que los números sean los de antes', () => {
    expect(facts.triggers).toEqual({
      trg_part_items_wait_lift:
        'CREATE TRIGGER trg_part_items_wait_lift BEFORE UPDATE OF surplus_at ON public.part_items FOR EACH ROW EXECUTE FUNCTION trg_part_items_wait_lift()',
      trg_part_projects_wait_lift:
        'CREATE TRIGGER trg_part_projects_wait_lift BEFORE UPDATE OF closed_at ON public.part_projects FOR EACH ROW EXECUTE FUNCTION trg_part_projects_wait_lift()',
      trg_vehicles_trash_wait_lift:
        'CREATE TRIGGER trg_vehicles_trash_wait_lift BEFORE UPDATE OF deleted_at ON public.vehicles FOR EACH ROW EXECUTE FUNCTION trg_vehicles_trash_wait_lift()',
    })
    expect(facts.logAction).toBe(1)
  })

  it('los triggers sólo reaccionan al paso NULL → valor y no rechazan nada', () => {
    const projects = sqlFunction('trg_part_projects_wait_lift').src
    const items = sqlFunction('trg_part_items_wait_lift').src
    const vehicles = sqlFunction('trg_vehicles_trash_wait_lift').src
    expect(projects).toMatch(
      /old\.closed_at is null and new\.closed_at is not null/,
    )
    expect(items).toMatch(
      /old\.surplus_at is null and new\.surplus_at is not null/,
    )
    expect(vehicles).toMatch(
      /old\.deleted_at is null and new\.deleted_at is not null/,
    )
    for (const src of [projects, items, vehicles]) {
      expect(src).not.toMatch(/raise exception/i)
      expect(src).toMatch(/return new/)
    }
  })

  it('«en curso» es fase actual no final, y la papelera queda afuera', () => {
    const rows = sqlFunction('_parts_wait_lift_rows').src
    // USA: vivo y en una fase no final; China: en una fase no final. Sólo esperas que bloquean y fases activas.
    expect(rows).toMatch(/v\.deleted_at IS NULL/)
    expect(rows.match(/NOT cs\.is_final/g)).toHaveLength(2)
    expect(rows.match(/r\.is_blocking/g)).toHaveLength(2)
    expect(rows.match(/s\.is_active/g)).toHaveLength(2)
    // La entidad todavía no llegó a la fase que lleva la espera.
    expect(rows).toMatch(/_vehicle_reached_state/)
    expect(rows).toMatch(/_china_unit_reached_state/)
    expect(sqlFunction('_vehicle_trash_wait_lift_rows').src).toMatch(
      /v\.deleted_at IS NULL/,
    )
    expect(sqlFunction('vehicle_wait_status').src).toMatch(
      /v\.deleted_at IS NULL/,
    )
  })

  it('los gates son los de siempre: logística del vehículo, china.unit.read, parts.project.read', () => {
    expect(sqlFunction('vehicle_wait_status').src).toMatch(
      /can_access_vehicle_logistics\(v\.id\)/,
    )
    expect(sqlFunction('china_unit_wait_status').src).toMatch(
      /has_permission\('china\.unit\.read'\)/,
    )
    expect(sqlFunction('part_wait_lift_preview').src).toMatch(
      /has_permission\('parts\.project\.read'\)/,
    )
    expect(sqlFunction('vehicle_trash_wait_preview').src).toMatch(
      /has_permission\('parts\.project\.read'\)/,
    )
  })

  it('cada función nueva lleva su REVOKE estático y con firma completa a anon', () => {
    for (const sig of [
      '_parts_wait_lift_rows"("uuid", "uuid")',
      '_log_parts_wait_lift"("uuid", "text", "uuid", "jsonb")',
      'trg_part_projects_wait_lift"()',
      'trg_part_items_wait_lift"()',
      'part_wait_lift_preview"("uuid", "uuid")',
      'vehicle_wait_status"("uuid"[])',
      'china_unit_wait_status"("uuid"[])',
      '_vehicle_trash_wait_lift_rows"("uuid")',
      'trg_vehicles_trash_wait_lift"()',
      'vehicle_trash_wait_preview"("uuid"[])',
    ]) {
      expect(migrationText, sig).toContain(
        `REVOKE ALL ON FUNCTION "public"."${sig} FROM "anon";`,
      )
    }
  })
})
