// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { VehiclePayment } from '@/types/database'
import type { ActionResult } from '@/features/vehiculos/types'
import { PaymentsPanel } from './payments-panel'

/**
 * Confirmar un pago pendiente desde la ficha: el botón «Confirmar» sale sólo en un pago pendiente
 * y sin devolución, sólo para quien puede editar pagos y sólo si llega la action; pide una
 * confirmación explícita corta y, tras confirmar, refresca la pantalla.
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
    concept: 'Pintura',
    amount_usd: 300,
    amount_bob: null,
    payment_method: 'cash',
    payment_date: '2026-10-01',
    reference: null,
    note: null,
    is_confirmed: false,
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
    purpose: 'bodywork',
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
  vi.mocked(toast.error).mockReset()
  vi.mocked(toast.success).mockReset()
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

async function render(props: {
  payments: VehiclePayment[]
  isAdminOrOwner?: boolean
  onConfirmPayment?: (id: string) => Promise<ActionResult>
}) {
  await act(async () => {
    root.render(
      <PaymentsPanel
        payments={props.payments}
        leadId="l1"
        isAdminOrOwner={props.isAdminOrOwner ?? true}
        onAddPayment={() => Promise.resolve({ ok: true })}
        {...(props.onConfirmPayment
          ? { onConfirmPayment: props.onConfirmPayment }
          : {})}
      />,
    )
  })
}

function confirmButtons(): HTMLButtonElement[] {
  return [
    ...document.body.querySelectorAll<HTMLButtonElement>(
      '[data-testid="confirm-payment"]',
    ),
  ]
}

function dialogButton(label: string): HTMLButtonElement {
  const el = [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!el) {
    throw new Error(`no hay botón «${label}»`)
  }
  return el
}

describe('PaymentsPanel — confirmar un pago pendiente', () => {
  it('sólo el pendiente tiene el botón', async () => {
    await render({
      payments: [
        payment({ id: 'p1', concept: 'Pendiente' }),
        payment({ id: 'p2', concept: 'Confirmado', is_confirmed: true }),
      ],
      onConfirmPayment: () => Promise.resolve({ ok: true }),
    })
    expect(confirmButtons()).toHaveLength(1)
    const row = confirmButtons()[0]?.closest('tr')?.previousElementSibling
    expect(row?.textContent).toContain('Pendiente')
  })

  it('un pago pendiente con devolución no lo ofrece', async () => {
    await render({
      payments: [payment({ refund_status: 'pending' })],
      onConfirmPayment: () => Promise.resolve({ ok: true }),
    })
    expect(confirmButtons()).toHaveLength(0)
  })

  it('sin permiso de editar pagos, o sin la action, no hay botón', async () => {
    await render({
      payments: [payment()],
      isAdminOrOwner: false,
      onConfirmPayment: () => Promise.resolve({ ok: true }),
    })
    expect(confirmButtons()).toHaveLength(0)
    await render({ payments: [payment()] })
    expect(confirmButtons()).toHaveLength(0)
  })

  it('pide confirmación; cancelar no confirma nada', async () => {
    const onConfirmPayment = vi.fn(() => Promise.resolve({ ok: true }))
    await render({ payments: [payment()], onConfirmPayment })
    await act(async () => {
      confirmButtons()[0]?.click()
    })
    expect(document.body.textContent).toContain('Confirmar pago')
    expect(document.body.textContent).toContain('$300')
    expect(document.body.textContent).toContain('% de chapería')
    await act(async () => {
      dialogButton('Cancelar').click()
    })
    expect(onConfirmPayment).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('confirmar llama a la action con el id y no refresca (la action revalida)', async () => {
    const onConfirmPayment = vi.fn(() => Promise.resolve({ ok: true }))
    await render({ payments: [payment()], onConfirmPayment })
    await act(async () => {
      confirmButtons()[0]?.click()
    })
    await act(async () => {
      dialogButton('Confirmar pago').click()
    })
    expect(onConfirmPayment).toHaveBeenCalledTimes(1)
    expect(onConfirmPayment).toHaveBeenCalledWith('p1')
    expect(toast.success).toHaveBeenCalledWith('Pago confirmado')
    // La action revalida: la respuesta ya trae la pantalla nueva.
    expect(refresh).not.toHaveBeenCalled()
  })

  it('si la action falla muestra el error y no refresca', async () => {
    const onConfirmPayment = vi.fn(() =>
      Promise.resolve({ error: 'No se pudo' }),
    )
    await render({ payments: [payment()], onConfirmPayment })
    await act(async () => {
      confirmButtons()[0]?.click()
    })
    await act(async () => {
      dialogButton('Confirmar pago').click()
    })
    expect(toast.error).toHaveBeenCalledWith('No se pudo')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('el doble clic en el botón no manda dos confirmaciones', async () => {
    let release: (r: ActionResult) => void = () => undefined
    const onConfirmPayment = vi.fn(
      () => new Promise<ActionResult>((resolve) => (release = resolve)),
    )
    await render({ payments: [payment()], onConfirmPayment })
    await act(async () => {
      confirmButtons()[0]?.click()
    })
    await act(async () => {
      dialogButton('Confirmar pago').click()
    })
    // Mientras la primera sigue en vuelo, el botón está deshabilitado: otro clic no abre otro diálogo.
    expect(confirmButtons()[0]?.disabled).toBe(true)
    await act(async () => {
      confirmButtons()[0]?.click()
    })
    expect(document.body.textContent).not.toContain(
      'Desde acá no se puede deshacer',
    )
    await act(async () => {
      release({ ok: true })
    })
    expect(onConfirmPayment).toHaveBeenCalledTimes(1)
  })
})
