import { describe, expect, it } from 'vitest'
import { containerAdvanceNotice } from './container-window'

/**
 * La tarjeta «Avanzar» cuando la fase siguiente pide el contenedor y la actual no deja asignarlo
 * (H9, «Avanzar de la ficha no sabe de la marca»): sin esto la persona queda trabada sin saber por
 * qué ni quién puede destrabarla.
 */
const CLOSED = { phaseName: 'Pagado', allowed: false }

describe('containerAdvanceNotice', () => {
  it('nombra la causa, las dos salidas y quién puede encender la marca, en los tres flujos', () => {
    for (const [flow, who] of [
      ['usa', 'el flujo de USA'],
      ['china', 'el flujo China'],
      ['parts', 'el flujo de Repuestos'],
    ] as const) {
      const note = containerAdvanceNotice({
        flow,
        window: CLOSED,
        targetName: 'Embarcado',
        targetNeedsContainer: true,
      })
      expect(note).toContain('«Embarcado» pide el contenedor para entrar')
      expect(note).toContain('en «Pagado» no se asigna contenedor')
      expect(note).toContain('encendiendo «Se puede asignar contenedor»')
      expect(note).toContain('Configuración → Flujos')
      expect(note).toContain('el dueño, un admin o quien tenga un rol')
      expect(note).toContain(who)
      expect(note).toContain('pasándolo antes por una fase donde sí se asigne')
    }
  })

  it('no dice nada si la fase actual deja asignar, si la siguiente no lo pide o ya está cargado', () => {
    const base = {
      flow: 'usa',
      targetName: 'Embarcado',
    } as const
    expect(
      containerAdvanceNotice({
        ...base,
        window: { phaseName: 'Pagado', allowed: true },
        targetNeedsContainer: true,
      }),
    ).toBeNull()
    expect(
      containerAdvanceNotice({
        ...base,
        window: CLOSED,
        targetNeedsContainer: false,
      }),
    ).toBeNull()
    expect(
      containerAdvanceNotice({
        ...base,
        window: null,
        targetNeedsContainer: true,
      }),
    ).toBeNull()
  })
})
