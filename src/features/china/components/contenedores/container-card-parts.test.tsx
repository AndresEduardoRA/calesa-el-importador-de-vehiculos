// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChinaState, ContainerGroup } from '../../types'

vi.mock('../../actions/container-actions', () => ({
  confirmChinaContainerArrival: vi.fn(),
  saveChinaContainerTransport: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/china/contenedores',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

import { ContainerCard } from './container-card'

/**
 * C6 (docs/flujos-por-origen.md §2.3, §5.4): la tarjeta de un contenedor dice cuántos repuestos
 * viajan con sus unidades. Hermano de `container-card.test.tsx`, que no se toca.
 */

const STATES: ChinaState[] = [
  {
    id: 's1',
    name: 'En tránsito',
    color: '#888888',
    isInitial: true,
    isFinal: false,
    isActive: true,
    sortOrder: 1,
  },
]

function group(partCount: number | null | undefined): ContainerGroup {
  return {
    container: 'MSKU1234567',
    firstDeparted: null,
    lastDeparted: null,
    firstEta: '2026-12-01',
    lastEta: '2026-12-01',
    editableCount: 1,
    lastUpdatedAt: '2026-10-01T00:00:00Z',
    ...(partCount === undefined ? {} : { partCount }),
    lockedUnits: [],
    units: [],
    editableTransports: [],
  }
}

describe('ContainerCard — repuestos que viajan', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  function render(partCount: number | null | undefined) {
    act(() => {
      root.render(
        <ContainerCard
          group={group(partCount)}
          states={STATES}
          transitions={[]}
          canAdvance={false}
          canEdit={false}
          offer={null}
          onResult={vi.fn()}
        />,
      )
    })
  }

  it('dice cuántos repuestos viajan, en singular y en plural', () => {
    render(1)
    expect(host.querySelector('[data-part-count]')?.textContent).toBe(
      '1 repuesto viaja',
    )
    render(3)
    expect(host.querySelector('[data-part-count]')?.textContent).toBe(
      '3 repuestos viajan',
    )
  })

  it('sin repuestos que viajen (0), sin dato (null: quien mira no los lee) o sin la columna, no dice nada', () => {
    for (const n of [0, null, undefined]) {
      render(n)
      expect(host.querySelector('[data-part-count]')).toBeNull()
    }
  })
})
