// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehiclePayment } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import { PaymentsPanel } from './payments-panel'

/**
 * Pagos de la ficha comercial, paso 2 de chapería: el renglón «Chapería: pagado X de Y», la marca
 * «Chapería» en los pagos de chapería, el cambio de propósito de un pago ya registrado y la casilla
 * «Es pago de chapería» en el alta.
 */

const refresh = vi.fn()
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))

function payment(over: Partial<VehiclePayment> = {}): VehiclePayment {
  return {
    id: 'p1',
    vehicle_id: 'v1',
    lead_id: 'l1',
    concept: 'Cuota 1',
    amount_usd: 500,
    amount_bob: null,
    payment_method: 'cash',
    payment_date: '2026-10-01',
    reference: null,
    note: null,
    is_confirmed: true,
    confirmed_by: null,
    confirmed_at: null,
    created_by: 'u1',
    updated_by: null,
    deleted_at: null,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    refund_status: 'none',
    refund_amount_usd: null,
    refund_amount_bob: null,
    refund_method: null,
    refund_reference: null,
    refund_reason: null,
    refunded_by: null,
    refunded_at: null,
    purpose: 'vehicle',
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
  payments: VehiclePayment[]
  bodyworkLine?: string | null
  onSetPurpose?: (
    id: string,
    purpose: 'vehicle' | 'bodywork',
  ) => Promise<ActionResult>
}) {
  await act(async () => {
    root.render(
      <PaymentsPanel
        payments={props.payments}
        leadId="l1"
        isAdminOrOwner
        onAddPayment={() => Promise.resolve({ ok: true })}
        onSetRefund={() => Promise.resolve({ ok: true })}
        {...(props.onSetPurpose ? { onSetPurpose: props.onSetPurpose } : {})}
        bodyworkLine={props.bodyworkLine ?? null}
      />,
    )
  })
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

describe('PaymentsPanel — chapería', () => {
  it('el renglón de cabecera «Chapería: pagado X de Y»', async () => {
    await render({
      payments: [payment()],
      bodyworkLine: 'Chapería: pagado $300 de $1,000',
    })
    expect(
      document.body.querySelector('[data-testid="bodywork-paid-line"]')
        ?.textContent,
    ).toBe('Chapería: pagado $300 de $1,000')
  })

  it('sin renglón cuando no llega', async () => {
    await render({ payments: [payment()] })
    expect(
      document.body.querySelector('[data-testid="bodywork-paid-line"]'),
    ).toBeNull()
  })

  it('marca los pagos de chapería y no los demás', async () => {
    await render({
      payments: [
        payment({ id: 'p1', concept: 'Reserva' }),
        payment({ id: 'p2', concept: 'Pintura', purpose: 'bodywork' }),
      ],
    })
    const rows = [...document.body.querySelectorAll('tbody tr')].map(
      (r) => r.textContent ?? '',
    )
    expect(rows.find((r) => r.includes('Pintura'))).toContain('Chapería')
    expect(rows.find((r) => r.includes('Reserva'))).not.toContain('Chapería')
  })

  it('cambia el propósito: marca uno del vehículo como chapería, y desmarca uno de chapería', async () => {
    const onSetPurpose = vi.fn((_id: string, _p: 'vehicle' | 'bodywork') =>
      Promise.resolve({ ok: true }),
    )
    await render({
      payments: [
        payment({ id: 'p1', concept: 'Reserva' }),
        payment({ id: 'p2', concept: 'Pintura', purpose: 'bodywork' }),
      ],
      onSetPurpose,
    })
    await act(async () => {
      button('Marcar como chapería').click()
    })
    expect(onSetPurpose).toHaveBeenCalledWith('p1', 'bodywork')
    await act(async () => {
      button('No es de chapería').click()
    })
    expect(onSetPurpose).toHaveBeenCalledWith('p2', 'vehicle')
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sin la action de propósito no se ofrece el cambio', async () => {
    await render({ payments: [payment()] })
    expect(() => button('Marcar como chapería')).toThrow()
  })

  it('el alta trae la casilla «Es pago de chapería»', async () => {
    await render({ payments: [] })
    await act(async () => {
      button('Registrar pago').click()
    })
    const box = document.body.querySelector<HTMLInputElement>(
      'input[name="is_bodywork"]',
    )
    expect(box?.type).toBe('checkbox')
    expect(box?.checked).toBe(false)
    expect(box?.closest('label')?.textContent).toContain('Es pago de chapería')
  })
})
