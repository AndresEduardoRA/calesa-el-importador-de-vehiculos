// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlowCheck } from '@/features/configuracion/lib/flow-model'
import { FlowChecks } from './flow-checks'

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

const CHECKS: FlowCheck[] = [
  {
    key: 'umbral',
    tone: 'copper',
    label: 'Las 3 fases usan el umbral por defecto',
  },
  {
    key: 'fuera-de-regla:s2',
    tone: 'rust',
    label: '«Embarcado»: 3 unidades fuera de regla',
    stateId: 's2',
  },
]

describe('FlowChecks · el enlace al inspector', () => {
  it('la línea de una fase se abre en el inspector con un clic; las demás no son botones', () => {
    const onOpenPhase = vi.fn()
    act(() =>
      root.render(<FlowChecks checks={CHECKS} onOpenPhase={onOpenPhase} />),
    )
    const buttons = container.querySelectorAll('[data-testid="check-phase"]')
    expect(buttons).toHaveLength(1)
    expect(buttons[0]?.textContent).toBe(
      '«Embarcado»: 3 unidades fuera de regla',
    )
    act(() => (buttons[0] as HTMLButtonElement).click())
    expect(onOpenPhase).toHaveBeenCalledWith('s2')
    expect(container.textContent).toContain('umbral por defecto')
  })

  it('sin quien abra la fase, la línea se ve igual como texto', () => {
    act(() => root.render(<FlowChecks checks={CHECKS} />))
    expect(container.querySelector('[data-testid="check-phase"]')).toBeNull()
    expect(container.textContent).toContain(
      '«Embarcado»: 3 unidades fuera de regla',
    )
  })
})
