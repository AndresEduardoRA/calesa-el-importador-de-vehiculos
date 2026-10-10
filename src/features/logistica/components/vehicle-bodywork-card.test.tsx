// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  BodyworkAmounts,
  BodyworkShop,
  VehicleBodyworkStatus,
} from '../lib/bodywork'
import type { SaveBodyworkResult } from '../actions/vehicle-bodywork-actions'
import { VehicleBodyworkCard } from './vehicle-bodywork-card'

/**
 * La tarjeta «Chapería» (paso 2) y su modal: los estados del presupuesto, el chapista con o sin
 * teléfono, lo pagado sólo a quien lee los pagos, los avisos de conversión, «Editar» sólo con la
 * clave, y el PT409 que no cierra el modal e invita a recargar.
 */

const refresh = vi.fn()
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const ALEJO: BodyworkShop = { id: 's1', name: 'ALEJO', phone: null }
const JESUS: BodyworkShop = { id: 's2', name: 'JESUS', phone: '+591 700-11122' }

function amounts(over: Partial<BodyworkAmounts> = {}): BodyworkAmounts {
  return {
    paid: 300,
    paidPct: 30,
    bobPerUsd: 12,
    convertedCount: 0,
    convertedSource: 0,
    unconvertedCount: 0,
    unconvertedSource: 0,
    ...over,
  }
}

function status(
  over: Partial<VehicleBodyworkStatus> = {},
): VehicleBodyworkStatus {
  return {
    vehicleId: 'v1',
    hasRow: true,
    budgetAmount: 1000,
    budgetCurrency: 'USD',
    shop: ALEJO,
    notes: null,
    updatedAt: '2026-10-08T16:46:03.605304+00:00',
    workshopArrivedAt: null,
    amounts: amounts(),
    thresholds: [],
    ...over,
  }
}

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  refresh.mockReset()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

async function render(props: {
  status?: VehicleBodyworkStatus
  canWrite?: boolean
  canEditContacts?: boolean
  shopOptions?: BodyworkShop[] | null
  onSave?: (fd: FormData) => Promise<SaveBodyworkResult>
}) {
  await act(async () => {
    root.render(
      <VehicleBodyworkCard
        status={props.status ?? status()}
        shopOptions={
          props.shopOptions === undefined ? [ALEJO, JESUS] : props.shopOptions
        }
        canWrite={props.canWrite ?? true}
        canEditContacts={props.canEditContacts ?? true}
        onSave={props.onSave ?? (() => Promise.resolve({ ok: true }))}
      />,
    )
  })
}

/** El texto visible, con los espacios duros de `Intl` («Bs 1.200») como espacios comunes. */
function text(): string {
  return (document.body.textContent ?? '').replace(/\u00a0/g, ' ')
}

function button(label: string): HTMLButtonElement {
  const el = [...document.body.querySelectorAll('button')].find((b) =>
    b.textContent?.includes(label),
  )
  if (!el) {
    throw new Error(`no hay botón «${label}»`)
  }
  return el
}

describe('la tarjeta', () => {
  it('presupuesto, moneda, chapista, «Pagado 30 %» con la barra, sin umbral', async () => {
    await render({})
    expect(text()).toContain('Chapería')
    expect(text()).toContain('$1,000')
    expect(text()).toContain('USD')
    expect(text()).toContain('ALEJO')
    expect(text()).toContain('Pagado 30 %')
    expect(text()).toContain('$300 de $1,000')
    expect(text()).not.toMatch(/umbral/i)
    const bar = document.body.querySelector('[role="progressbar"]')
    expect(bar?.getAttribute('aria-valuenow')).toBe('30')
  })

  it('«Sin presupuesto» sin fila, y «Sin chapería» con presupuesto 0: sin barra', async () => {
    await render({
      status: status({
        hasRow: false,
        budgetAmount: null,
        budgetCurrency: null,
        shop: null,
        amounts: null,
        updatedAt: null,
      }),
    })
    expect(text()).toContain('Sin presupuesto')
    expect(text()).toContain('Sin chapista')
    expect(document.body.querySelector('[role="progressbar"]')).toBeNull()

    await render({
      status: status({ budgetAmount: 0, amounts: amounts({ paidPct: null }) }),
    })
    expect(text()).toContain('Sin chapería (presupuesto 0)')
    expect(document.body.querySelector('[role="progressbar"]')).toBeNull()
  })

  it('chapista sin teléfono: «Sin teléfono · cargalo en Contactos» con enlace a admin y dueño', async () => {
    await render({})
    expect(text()).toContain('Sin teléfono')
    const link = document.body.querySelector(
      'a[href="/configuracion/contactos"]',
    )
    expect(link?.textContent).toBe('cargalo en Contactos')

    await render({ canEditContacts: false })
    expect(text()).toContain('Sin teléfono')
    expect(
      document.body.querySelector('a[href="/configuracion/contactos"]'),
    ).toBeNull()
  })

  it('chapista con teléfono: enlace tel:', async () => {
    await render({ status: status({ shop: JESUS }) })
    const tel = document.body.querySelector('a[href^="tel:"]')
    expect(tel?.getAttribute('href')).toBe('tel:+59170011122')
    expect(tel?.textContent).toContain('+591 700-11122')
  })

  it('quien no lee los pagos ve el estado sin cifras', async () => {
    await render({ status: status({ amounts: null }), canWrite: false })
    expect(text()).toContain('$1,000')
    expect(text()).not.toContain('Pagado')
    expect(text()).not.toContain('$300')
    expect(text()).toContain(
      'Lo pagado lo ven quienes leen los pagos del cliente.',
    )
  })

  it('dice cuándo hubo conversión y cuándo un pago no cuenta por falta de tasa', async () => {
    await render({
      status: status({
        amounts: amounts({
          convertedCount: 1,
          convertedSource: 1200,
          unconvertedCount: 1,
          unconvertedSource: 600,
        }),
      }),
    })
    expect(text()).toContain(
      'Incluye Bs 1.200 convertidos a Bs 12,00 por USD (dólar paralelo).',
    )
    expect(text()).toContain(
      '1 pago de chapería (Bs 600) no cuenta: no hay dólar paralelo cargado para convertirlo a USD.',
    )
  })

  it('la llegada al chapista, en sólo lectura (viene de Transporte)', async () => {
    await render({ status: status({ workshopArrivedAt: '2026-10-05' }) })
    expect(text()).toContain('Llegada al chapista')
    expect(text()).toContain('05 oct 2026')
    await render({})
    expect(text()).toContain('(se carga en Transporte)')
  })

  it('«Editar» sólo con la clave', async () => {
    await render({ canWrite: false, shopOptions: null })
    expect(() => button('Editar')).toThrow()
    await render({})
    expect(button('Editar')).toBeTruthy()
  })
})

describe('el modal', () => {
  async function openModal(
    onSave: (fd: FormData) => Promise<SaveBodyworkResult>,
    st = status(),
  ) {
    await render({ onSave, status: st })
    await act(async () => {
      button('Editar').click()
    })
  }

  async function submit() {
    const form = document.body.querySelector('form')
    await act(async () => {
      form?.requestSubmit()
    })
  }

  it('manda presupuesto, moneda, chapista, notas y el updated_at visto', async () => {
    const onSave = vi.fn((_fd: FormData) =>
      Promise.resolve({ ok: true as const }),
    )
    await openModal(onSave, status({ notes: 'pintura' }))
    await submit()
    const fd = onSave.mock.calls[0]![0]
    expect(fd.get('budget_amount')).toBe('1000')
    expect(fd.get('budget_currency')).toBe('USD')
    expect(fd.get('shop_company_id')).toBe('s1')
    expect(fd.get('notes')).toBe('pintura')
    expect(fd.get('expected_updated_at')).toBe(
      '2026-10-08T16:46:03.605304+00:00',
    )
    // La action revalida y el modal cierra: no hay un segundo render.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('el chapista guardado que ya no está entre los talleres se sigue ofreciendo (no se vacía al guardar)', async () => {
    const onSave = vi.fn((_fd: FormData) =>
      Promise.resolve({ ok: true as const }),
    )
    const viejo: BodyworkShop = {
      id: 's9',
      name: 'Taller privado',
      phone: null,
    }
    await openModal(onSave, status({ shop: viejo }))
    const options = [
      ...document.body.querySelectorAll(
        'select[name="shop_company_id"] option',
      ),
    ].map((o) => o.textContent)
    expect(options).toEqual([
      'Sin chapista',
      'ALEJO',
      'JESUS',
      'Taller privado',
    ])
    await submit()
    expect(onSave.mock.calls[0]![0].get('shop_company_id')).toBe('s9')
  })

  it('sin fila: el updated_at esperado va vacío', async () => {
    const onSave = vi.fn((_fd: FormData) =>
      Promise.resolve({ ok: true as const }),
    )
    await openModal(
      onSave,
      status({
        hasRow: false,
        budgetAmount: null,
        budgetCurrency: null,
        shop: null,
        updatedAt: null,
        amounts: null,
      }),
    )
    await submit()
    expect(onSave.mock.calls[0]![0].get('expected_updated_at')).toBe('')
    expect(onSave.mock.calls[0]![0].get('budget_currency')).toBe('USD')
  })

  it('PT409: el modal no se cierra, muestra el mensaje y ofrece «Recargar»', async () => {
    const onSave = vi.fn((_fd: FormData) =>
      Promise.resolve({
        error:
          'La chapería de este vehículo cambió en otra pestaña… Recargá la pantalla para ver cómo quedó.',
        conflict: true as const,
      }),
    )
    await openModal(onSave)
    await submit()
    const alert = document.body.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('cambió en otra pestaña')
    expect(refresh).not.toHaveBeenCalled()
    // Guardar queda deshabilitado: lo que se ve ya no es lo que hay.
    expect(button('Guardar').disabled).toBe(true)
    await act(async () => {
      button('Recargar').click()
    })
    expect(refresh).toHaveBeenCalled()
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
  })

  it('otro error: el modal sigue abierto y sin aviso de conflicto', async () => {
    const onSave = vi.fn((_fd: FormData) =>
      Promise.resolve({ error: 'La empresa elegida no es un taller…' }),
    )
    await openModal(onSave)
    await submit()
    expect(document.body.querySelector('[role="alert"]')).toBeNull()
    expect(document.body.querySelector('form')).not.toBeNull()
    expect(refresh).not.toHaveBeenCalled()
  })
})
