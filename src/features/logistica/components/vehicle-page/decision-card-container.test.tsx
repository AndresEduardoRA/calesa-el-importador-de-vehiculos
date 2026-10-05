// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { DecisionCardData } from '../../lib/decision-card'

vi.mock('./advance-panel', () => ({ AdvancePanel: () => null }))

import { DecisionCard } from './decision-card'

/**
 * H9 en la ficha de logística (USA): «Para continuar» dice por qué la persona queda trabada cuando la
 * fase siguiente pide el contenedor y la actual no deja asignarlo.
 */

const DATA: DecisionCardData<never> = {
  target: { id: 's2', name: 'Embarcado' } as VehicleState,
  title: 'Falta Contenedor para entrar a Embarcado',
  subtitle: 'Es lo que pide Embarcado.',
  rows: [],
  otherMissing: ['Contenedor'],
}

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function render(containerNotice?: string | null) {
  act(() =>
    root.render(
      <DecisionCard
        data={DATA}
        reachable
        vehicleId="v1"
        documents={[]}
        canWriteDocuments
        {...(containerNotice !== undefined ? { containerNotice } : {})}
        onChangeState={vi.fn()}
      />,
    ),
  )
}

describe('DecisionCard · el contenedor que la fase actual no deja cargar', () => {
  it('muestra el aviso junto a lo que frena', () => {
    render(
      '«Embarcado» pide el contenedor para entrar, pero en «Pagado» no se asigna contenedor',
    )
    expect(
      container.querySelector('[data-testid="container-advance-notice"]')
        ?.textContent,
    ).toContain('en «Pagado» no se asigna contenedor')
  })

  it('sin aviso, la tarjeta es la de siempre', () => {
    render()
    expect(
      container.querySelector('[data-testid="container-advance-notice"]'),
    ).toBeNull()
    render(null)
    expect(
      container.querySelector('[data-testid="container-advance-notice"]'),
    ).toBeNull()
  })
})
