// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaRequirement,
  type ChinaState,
} from '../../types'

vi.mock('../../actions/unit-actions', () => ({ moveChinaUnit: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { UnitMoveCard } from './unit-move-card'

/**
 * H9 en la ficha China: la fase siguiente pide el contenedor, la actual no deja asignarlo → «Mover»
 * está deshabilitado y la tarjeta dice por qué y quién puede destrabarlo.
 */

const state = (
  id: string,
  name: string,
  over: Partial<ChinaState> = {},
): ChinaState => ({
  id,
  name,
  color: '#888888',
  isInitial: false,
  isFinal: false,
  isActive: true,
  sortOrder: 0,
  ...over,
})
const PAGADO = state('s-pagado', 'Pagado', { isInitial: true })
const EMBARCADO = state('s-emb', 'Embarcado')
const REQ: ChinaRequirement = {
  id: 'r1',
  stateId: 's-emb',
  kind: 'field',
  fieldKey: 'unit.container_number',
  waitPartStateId: null,
  documentTypeId: null,
  documentTypeName: null,
  minFiles: 1,
  maxFiles: null,
  allowedMimeTypes: null,
  isBlocking: true,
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

function render(over: {
  window: { phaseName: string; allowed: boolean } | null
  container?: string | null
}) {
  act(() =>
    root.render(
      <UnitMoveCard
        unitId="u1"
        current={PAGADO}
        states={[PAGADO, EMBARCADO]}
        transitions={[{ fromStateId: 's-pagado', toStateId: 's-emb' }]}
        requirements={[REQ]}
        waits={[]}
        facts={{
          vin: null,
          transport: { ...EMPTY_TRANSPORT, container: over.container ?? null },
        }}
        containerWindow={over.window}
        canAdvance
      />,
    ),
  )
  const el = container.querySelector('select') as HTMLSelectElement
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )?.set?.call(el, 's-emb')
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const notice = () =>
  container.querySelector('[data-testid="container-advance-notice"]')
const mover = () =>
  Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'Mover',
  ) as HTMLButtonElement

describe('UnitMoveCard · el contenedor que la fase actual no deja cargar', () => {
  it('explica por qué está trabada y quién puede encender la marca', () => {
    render({ window: { phaseName: 'Pagado', allowed: false } })
    expect(mover().disabled).toBe(true)
    expect(notice()?.textContent).toContain(
      '«Embarcado» pide el contenedor para entrar, pero en «Pagado» no se asigna contenedor',
    )
    expect(notice()?.textContent).toContain('el flujo China')
  })

  it('con la marca encendida no hay aviso (se carga en la tarjeta de transporte)', () => {
    render({ window: { phaseName: 'Pagado', allowed: true } })
    expect(notice()).toBeNull()
  })

  it('con el contenedor ya cargado no hay aviso aunque la marca esté apagada', () => {
    render({
      window: { phaseName: 'Pagado', allowed: false },
      container: 'MSKU1',
    })
    expect(notice()).toBeNull()
  })
})
