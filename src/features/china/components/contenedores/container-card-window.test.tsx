// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EMPTY_TRANSPORT,
  type ChinaState,
  type ContainerGroup,
  type ContainerLockedUnit,
} from '../../types'

const saveChinaContainerTransport = vi.fn()
const refresh = vi.fn()
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('../../actions/container-actions', () => ({
  confirmChinaContainerArrival: vi.fn(),
  saveChinaContainerTransport: (...args: unknown[]) =>
    saveChinaContainerTransport(...args),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/china/contenedores',
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ refresh, push: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast }))

import { ContainerCard } from './container-card'

/**
 * H9 (docs/auditoria-coherencia.md): editar el transporte del contenedor ENTERO toca a todas sus
 * unidades en curso, y `set_china_container_transport` rechaza si UNA está en una fase con «Se puede
 * asignar contenedor» apagada. La tarjeta lo ANTICIPA con lo que la query ya leyó
 * (`group.lockedUnits`, de la marca de la fase de cada unidad): el botón queda deshabilitado y un
 * aviso nombra las unidades y su fase —hasta tres y «y N más», como el mensaje de la base—. Hermano
 * de `container-card.test.tsx`, que no se toca.
 */

const STATES: ChinaState[] = [
  {
    id: 's-pag',
    name: 'Pagado',
    color: '#888888',
    isInitial: true,
    isFinal: false,
    isActive: true,
    sortOrder: 1,
    allowsContainerAssignment: false,
  },
  {
    id: 's-emb',
    name: 'Embarcado',
    color: '#888888',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 2,
    allowsContainerAssignment: true,
  },
]

const TOKEN = '2026-10-04T18:22:45.123456+00:00'

function locked(n: number): ContainerLockedUnit[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `u${i + 1}`,
    modelLabel: `Modelo ${i + 1}`,
    vin: `LGX000${i + 1}`,
    phaseName: 'Pagado',
  }))
}

function group(over: Partial<ContainerGroup> = {}): ContainerGroup {
  return {
    container: 'MSKU100',
    firstDeparted: null,
    lastDeparted: null,
    firstEta: null,
    lastEta: null,
    editableCount: 2,
    lastUpdatedAt: TOKEN,
    lockedUnits: [],
    units: [
      {
        id: 'u1',
        modelLabel: 'Modelo 1',
        vin: 'LGX0001',
        clientName: 'Ana Pérez',
        stateId: 's-pag',
        ordinal: null,
        transport: { ...EMPTY_TRANSPORT, container: 'MSKU100' },
      },
    ],
    editableTransports: [
      { ...EMPTY_TRANSPORT, container: 'MSKU100', booking: 'BK-1' },
    ],
    ...over,
  }
}

describe('ContainerCard — una unidad en una fase donde no se asigna contenedor (H9)', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    for (const fn of [
      saveChinaContainerTransport,
      refresh,
      toast.success,
      toast.error,
      toast.warning,
    ]) {
      fn.mockReset()
    }
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    document.body.innerHTML = ''
  })

  function render(over: { group?: ContainerGroup; canEdit?: boolean } = {}) {
    act(() => {
      root.render(
        <ContainerCard
          group={over.group ?? group()}
          states={STATES}
          transitions={[]}
          canAdvance={false}
          canEdit={over.canEdit ?? true}
          offer={null}
          onResult={vi.fn()}
        />,
      )
    })
  }

  function editButton(): HTMLButtonElement | undefined {
    return Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Editar transporte',
    )
  }

  function notice(): HTMLElement | null {
    return host.querySelector<HTMLElement>('[data-container-locked]')
  }

  it('una unidad trabada: el botón queda deshabilitado y el aviso la nombra con su fase', () => {
    render({ group: group({ lockedUnits: locked(1) }) })
    expect(editButton()?.disabled).toBe(true)
    expect(notice()?.getAttribute('data-container-locked')).toBe('1')
    expect(notice()?.textContent).toContain('hay 1 unidad en una fase donde')
    expect(notice()?.textContent).toContain(
      '«Modelo 1» (VIN LGX0001) en «Pagado»',
    )
    expect(notice()?.textContent).toContain('«Se puede asignar contenedor»')
  })

  it('el botón apunta al aviso (se lee por qué no se puede)', () => {
    render({ group: group({ lockedUnits: locked(1) }) })
    expect(editButton()?.getAttribute('aria-describedby')).toBe(notice()?.id)
    expect(notice()?.id).toBeTruthy()
  })

  it('tres unidades: las nombra a las tres, en plural', () => {
    render({ group: group({ lockedUnits: locked(3) }) })
    const text = notice()?.textContent ?? ''
    expect(text).toContain('hay 3 unidades en una fase')
    for (const n of [1, 2, 3]) {
      expect(text).toContain(`«Modelo ${n}»`)
    }
    expect(text).not.toContain(' más)')
  })

  it('más de tres: nombra tres y dice «y N más», con la cuenta total', () => {
    render({ group: group({ lockedUnits: locked(5) }) })
    const text = notice()?.textContent ?? ''
    expect(text).toContain('hay 5 unidades en una fase')
    expect(text).toContain('«Modelo 3»')
    expect(text).not.toContain('«Modelo 4»')
    expect(text).toContain(' y 2 más)')
  })

  it('sin unidades trabadas el botón está habilitado y no hay aviso (ninguna fuera de ventana, o la que está es de una fase final)', () => {
    // `lockedUnits` ya excluye lo que está en fase final (lo decide `lockedContainerUnits`).
    render({ group: group({ lockedUnits: [] }) })
    expect(editButton()?.disabled).toBe(false)
    expect(editButton()?.hasAttribute('aria-describedby')).toBe(false)
    expect(notice()).toBeNull()
  })

  it('el aviso se ve aunque el filtro de fase esconda la unidad trabada (sale del grupo, no de las filas mostradas)', () => {
    render({
      group: group({
        units: [],
        editableCount: 2,
        lockedUnits: locked(1),
      }),
    })
    expect(editButton()?.disabled).toBe(true)
    expect(notice()?.textContent).toContain('«Modelo 1»')
  })

  it('quien no puede editar no ve ni el botón ni el aviso', () => {
    render({ canEdit: false, group: group({ lockedUnits: locked(1) }) })
    expect(editButton()).toBeUndefined()
    expect(notice()).toBeNull()
  })

  it('con el botón deshabilitado el modal no se abre', () => {
    render({ group: group({ lockedUnits: locked(1) }) })
    act(() => editButton()?.click())
    expect(
      document.body.querySelector('input[name="booking_reference"]'),
    ).toBeNull()
  })

  it('el rechazo largo de la base (por una unidad que cambió de fase mientras tanto) se muestra entero y dura lo que hace falta', async () => {
    const message =
      'No se pudo editar el contenedor "MSKU100": hay 1 unidad en una fase donde no se asigna contenedor («Modelo 1» (VIN LGX0001) en «Pagado»). Editarlo entero toca a todas sus unidades, y en esa fase el contenedor no se pone, no se cambia ni se vacía. No se cambió ninguna unidad. Pasá esa unidad a otra fase, o encendé «Se puede asignar contenedor» en esa fase (Configuración → Flujos).'
    saveChinaContainerTransport.mockResolvedValue({ error: message })
    render()
    act(() => editButton()?.click())
    const booking = document.body.querySelector<HTMLInputElement>(
      'input[name="booking_reference"]',
    ) as HTMLInputElement
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set?.call(booking, 'BK-2')
      booking.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      Array.from(document.body.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === 'Guardar')
        ?.click()
    })
    // `toastError`: el mensaje va sin recortar y la duración crece con el largo (tope de 15 s).
    expect(toast.error).toHaveBeenCalledWith(message, { duration: 15_000 })
    // No fue un conflicto: el modal sigue abierto con lo escrito y no se vuelve a leer.
    expect(refresh).not.toHaveBeenCalled()
    expect(
      document.body.querySelector<HTMLInputElement>(
        'input[name="booking_reference"]',
      )?.value,
    ).toBe('BK-2')
  })
})
