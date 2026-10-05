import { describe, expect, it } from 'vitest'
import { decisionContainerNotice } from './decision-card'

/** H9: «Para continuar» (USA) cruza la marca de la fase actual con lo que pide el destino. */
const PAGADO = { name: 'Pagado', allows_container_assignment: false }
const EMBARCADO = { id: 's-emb', name: 'Embarcado' }

describe('decisionContainerNotice', () => {
  it('avisa cuando el destino pide el contenedor, falta, y la fase actual no deja asignarlo', () => {
    const note = decisionContainerNotice({
      currentState: PAGADO,
      target: EMBARCADO,
      missingContainerStateIds: ['s-emb'],
    })
    expect(note).toContain('«Embarcado» pide el contenedor para entrar')
    expect(note).toContain('el flujo de USA')
  })

  it('no avisa si lo que falta es de otra fase, si la fase actual deja asignar o no hay destino', () => {
    expect(
      decisionContainerNotice({
        currentState: PAGADO,
        target: EMBARCADO,
        missingContainerStateIds: ['s-otra'],
      }),
    ).toBeNull()
    expect(
      decisionContainerNotice({
        currentState: { ...PAGADO, allows_container_assignment: true },
        target: EMBARCADO,
        missingContainerStateIds: ['s-emb'],
      }),
    ).toBeNull()
    expect(
      decisionContainerNotice({
        currentState: PAGADO,
        target: null,
        missingContainerStateIds: ['s-emb'],
      }),
    ).toBeNull()
  })
})
