import { describe, expect, it } from 'vitest'
import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'
import { buildAdminWorkQueue, workBucket } from './admin-work-queue'

function row(over: Partial<AdminAlertRow> = {}): AdminAlertRow {
  return {
    vehicleId: 'v1',
    lot: 'L1',
    name: 'Vehículo',
    stateId: 's1',
    stateName: 'En patio',
    stateColor: null,
    daysInState: 3,
    staleThreshold: 15,
    blockedReasons: {},
    pendingDocsCount: 0,
    signals: [],
    severity: 0,
    ...over,
  }
}

const WAIT = 'Falta: Repuestos en «Instalado» (llegaron 2 de 3)'

describe('workBucket', () => {
  it('con documentos por revisar, la pelota está de nuestro lado: cola', () => {
    expect(
      workBucket(
        row({ blockedReasons: { s2: 'Falta: DUI' }, pendingDocsCount: 1 }),
      ),
    ).toBe('cola')
  })

  it('bloqueado sólo por una espera a repuestos (E2) y sin nada que revisar: «esperando a un tercero»', () => {
    // La espera es del otro flujo por definición: no es trabajo de esta cola.
    expect(workBucket(row({ blockedReasons: { s2: WAIT } }))).toBe('tercero')
  })

  it('sin bloqueo, ninguno de los dos', () => {
    expect(workBucket(row())).toBeNull()
  })
})

describe('buildAdminWorkQueue', () => {
  it('reparte las filas bloqueadas sin repetir ninguna', () => {
    const rows = [
      row({ vehicleId: 'a', blockedReasons: { s2: WAIT } }),
      row({
        vehicleId: 'b',
        blockedReasons: { s2: 'Falta: DUI' },
        pendingDocsCount: 2,
      }),
      row({ vehicleId: 'c' }),
    ]
    const queue = buildAdminWorkQueue(rows, [])
    expect(queue.cola.map((r) => r.vehicleId)).toEqual(['b'])
    expect(queue.tercero.map((r) => r.vehicleId)).toEqual(['a'])
    expect(queue.alerts).toHaveLength(3)
  })
})
