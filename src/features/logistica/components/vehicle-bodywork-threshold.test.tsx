// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhaseLock } from '@/lib/phase-lock'
import type {
  BodyworkAmounts,
  BodyworkThreshold,
  VehicleBodyworkStatus,
} from '../lib/bodywork'
import { VehicleBodyworkCard } from './vehicle-bodywork-card'

/**
 * Paso 3b de chapería: la tarjeta con el umbral POR FASE («Pagado 30 % · umbral 50 %», cada fase
 * que lo pide con «cumple / no cumple») —con cifras sólo a quien lee los pagos— y el aviso de fase
 * del modal («Lo pide la fase «X»: no se puede dejar vacío») junto al presupuesto y al chapista.
 */

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
  }: {
    href: string
    children: React.ReactNode
  }) => <a href={href}>{children}</a>,
}))

function amounts(over: Partial<BodyworkAmounts> = {}): BodyworkAmounts {
  return {
    paid: 600,
    paidPct: 30,
    bobPerUsd: 12,
    convertedCount: 0,
    convertedSource: 0,
    unconvertedCount: 0,
    unconvertedSource: 0,
    ...over,
  }
}

function threshold(over: Partial<BodyworkThreshold> = {}): BodyworkThreshold {
  return {
    stateId: 's50',
    stateName: 'Chaperio',
    isCurrent: false,
    isBlocking: true,
    thresholdPct: 50,
    meets: false,
    ...over,
  }
}

function status(
  over: Partial<VehicleBodyworkStatus> = {},
): VehicleBodyworkStatus {
  return {
    vehicleId: 'v1',
    hasRow: true,
    budgetAmount: 2000,
    budgetCurrency: 'USD',
    shop: { id: 's1', name: 'ALEJO', phone: null },
    notes: null,
    updatedAt: '2026-10-08T16:46:03.605304+00:00',
    workshopArrivedAt: null,
    amounts: amounts(),
    thresholds: [
      threshold({ stateId: 'cur', isCurrent: true }),
      threshold({
        stateId: 'next',
        stateName: 'Entrega',
        thresholdPct: 100,
        isBlocking: false,
      }),
    ],
    ...over,
  }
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
  document.body.innerHTML = ''
})

async function render(st: VehicleBodyworkStatus, phaseLock?: PhaseLock) {
  await act(async () => {
    root.render(
      <VehicleBodyworkCard
        status={st}
        shopOptions={[{ id: 's1', name: 'ALEJO', phone: null }]}
        canWrite
        canEditContacts
        onSave={() => Promise.resolve({ ok: true })}
        {...(phaseLock ? { phaseLock } : {})}
      />,
    )
  })
}

function text(): string {
  return (document.body.textContent ?? '').replace(/ /g, ' ')
}

describe('la tarjeta con umbral', () => {
  it('la barra dice «Pagado 30 % · umbral 50 %» (el de la fase actual) y marca cada umbral', async () => {
    await render(status())
    expect(text()).toContain('Pagado 30 % · umbral 50 %')
    const bar = document.body.querySelector('[role="progressbar"]')
    // El de 100 % no se dibuja: es el borde de la barra.
    const marks = bar?.querySelectorAll('span[aria-hidden]') ?? []
    expect([...marks].map((m) => (m as HTMLElement).style.left)).toEqual([
      '50%',
    ])
  })

  it('cada fase que lo pide, con su %, de qué fase es y si cumple', async () => {
    await render(status())
    const items = [
      ...document.body.querySelectorAll(
        '[data-testid="bodywork-thresholds"] li',
      ),
    ].map((li) => li.textContent)
    expect(items).toEqual([
      'Fase actual «Chaperio» · 50 %No cumple el pago mínimo',
      'Para entrar a «Entrega» · 100 % (solo avisa)No cumple el pago mínimo',
    ])
  })

  it('sin fase actual que lo pida, la barra nombra el de la próxima', async () => {
    await render(
      status({
        amounts: amounts({ paid: 1200, paidPct: 60 }),
        thresholds: [threshold({ meets: true })],
      }),
    )
    expect(text()).toContain('Pagado 60 % · umbral 50 %')
    expect(text()).toContain(
      'Para entrar a «Chaperio» · 50 %Cumple el pago mínimo',
    )
  })

  it('a quien no lee los pagos: sin cifras ni el % de la fase, sólo «cumple / no cumple»', async () => {
    await render(
      status({
        amounts: null,
        thresholds: [
          threshold({ isCurrent: true, thresholdPct: null, meets: true }),
          threshold({
            stateId: 'n',
            stateName: 'Entrega',
            thresholdPct: null,
          }),
        ],
      }),
    )
    expect(text()).not.toMatch(/Pagado|umbral \d|\d+ %|\$600/)
    expect(text()).toContain('Fase actual «Chaperio»Cumple el pago mínimo')
    expect(text()).toContain('Para entrar a «Entrega»No cumple el pago mínimo')
  })

  it('ninguna fase lo pide: ni «umbral» ni la lista', async () => {
    await render(status({ thresholds: [] }))
    expect(text()).not.toMatch(/umbral/i)
    expect(
      document.body.querySelector('[data-testid="bodywork-thresholds"]'),
    ).toBeNull()
  })
})

describe('el aviso de fase del modal', () => {
  async function openModal(st: VehicleBodyworkStatus, phaseLock?: PhaseLock) {
    await render(st, phaseLock)
    const edit = [...document.body.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Editar'),
    )
    await act(async () => {
      edit?.click()
    })
  }

  it('junto al presupuesto y al chapista que la fase pide: «Lo pide la fase «X»: no se puede dejar vacío»', async () => {
    await openModal(status(), {
      phaseName: 'Chaperio',
      fieldKeys: ['bodywork.budget', 'bodywork.shop'],
    })
    const hints = text().match(/Lo pide la fase «Chaperio»/g) ?? []
    expect(hints).toHaveLength(2)
    expect(text()).toContain(
      'Lo pide la fase «Chaperio»: no se puede dejar vacío. 0 = no lleva chapería.',
    )
  })

  it('el umbral no avisa en el modal (subir el presupuesto no se frena), y un campo vacío tampoco', async () => {
    await openModal(status({ budgetAmount: null, shop: null }), {
      phaseName: 'Chaperio',
      fieldKeys: [
        'bodywork.budget',
        'bodywork.shop',
        'bodywork.threshold_paid',
      ],
    })
    expect(text()).not.toContain('Lo pide la fase')
    expect(text()).toContain('Vacío = todavía sin presupuesto.')
  })

  it('sin aviso de fase, los textos de siempre', async () => {
    await openModal(status())
    expect(text()).not.toContain('Lo pide la fase')
  })
})
