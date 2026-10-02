import { describe, expect, it } from 'vitest'
import { deriveProjectStatus, type StatusPhase } from './project-status'

const PHASES: StatusPhase[] = [
  { id: 'buying', name: 'COMPRANDO', color: '#111', isFinal: false },
  { id: 'route', name: 'RUTA', color: '#222', isFinal: false },
  { id: 'workshop', name: 'EN TALLER', color: '#333', isFinal: false },
  { id: 'delivered', name: 'ENTREGADO', color: '#444', isFinal: true },
  { id: 'lost', name: 'PERDIDO', color: '#555', isFinal: true },
]

function derive(stateIds: string[], closedAt: string | null = null) {
  return deriveProjectStatus({
    items: stateIds.map((stateId) => ({ stateId })),
    phases: PHASES,
    closedAt,
  })
}

describe('deriveProjectStatus', () => {
  it('cuenta por fase, sólo las que tienen repuestos, en el orden del flujo', () => {
    const s = derive(['route', 'buying', 'route', 'delivered'])
    expect(s.counts.map((c) => [c.name, c.count])).toEqual([
      ['COMPRANDO', 1],
      ['RUTA', 2],
      ['ENTREGADO', 1],
    ])
    expect(s.total).toBe(4)
  })

  it('la fase más atrasada es la primera del flujo con un repuesto NO final', () => {
    expect(derive(['workshop', 'route', 'delivered']).mostBehind?.name).toBe(
      'RUTA',
    )
    // Un repuesto en una fase final antes en el orden no cuenta como atrasado.
    const reordered = deriveProjectStatus({
      items: [{ stateId: 'delivered' }, { stateId: 'workshop' }],
      phases: [PHASES[3]!, ...PHASES.filter((p) => p.id !== 'delivered')],
      closedAt: null,
    })
    expect(reordered.mostBehind?.name).toBe('EN TALLER')
  })

  it('completo: hay repuestos y todos están en una fase final', () => {
    const s = derive(['delivered', 'lost'])
    expect(s.complete).toBe(true)
    expect(s.mostBehind).toBeNull()
    expect(s.openCount).toBe(0)
    expect(s.finalCount).toBe(2)
  })

  it('un solo repuesto sin terminar y el proyecto no está completo', () => {
    expect(derive(['delivered', 'route']).complete).toBe(false)
  })

  it('sin repuestos no hay nada completo ni atrasado', () => {
    const s = derive([])
    expect(s.complete).toBe(false)
    expect(s.mostBehind).toBeNull()
    expect(s.counts).toEqual([])
  })

  it('cerrado es closed_at, y es independiente de «completo»', () => {
    expect(derive(['route'], '2026-10-02T12:00:00Z')).toMatchObject({
      closed: true,
      complete: false,
    })
    expect(derive(['delivered'])).toMatchObject({
      closed: false,
      complete: true,
    })
  })

  it('un repuesto en una fase que ya no está en la lista no rompe los conteos', () => {
    const s = derive(['fantasma', 'route'])
    expect(s.total).toBe(2)
    expect(s.counts.map((c) => c.name)).toEqual(['RUTA'])
  })
})
