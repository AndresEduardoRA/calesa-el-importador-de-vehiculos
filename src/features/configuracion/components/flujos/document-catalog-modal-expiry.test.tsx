// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentTypeUsage } from '@/features/configuracion/lib/flow-model'
import { DocumentCatalogModal } from './document-catalog-modal'

/**
 * El «Catálogo de documentos» con qué vence (paso 5 de «chapería, llegadas y vencimientos»): la
 * explicación de «bloqueante / no bloqueante» con un documento vencido (D6), el interruptor «Vence»,
 * «Cuando vence: Renovar / Pedir la renovación», la vigencia y los días de aviso, «Guardar» sólo con
 * un cambio, sin la clave sólo el resumen, y «Recargar» ante el conflicto PT409.
 */

function usage(
  id: string,
  name: string,
  overrides: Partial<DocumentTypeUsage> = {},
): DocumentTypeUsage {
  return {
    id,
    name,
    description: null,
    isActive: true,
    sortOrder: 10,
    phaseCount: 1,
    blockingPhaseCount: 1,
    documentCount: 0,
    documentReferenceCount: 0,
    expiry: null,
    updatedAt: '2026-10-08T12:00:00.123456+00:00',
    ...overrides,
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
  vi.clearAllMocks()
})

function render(
  types: DocumentTypeUsage[],
  {
    canWrite = true,
    onSetExpiry = vi.fn(),
    error = null as string | null,
    stale = false,
    onReload = vi.fn(),
  } = {},
) {
  act(() => {
    root.render(
      <DocumentCatalogModal
        open
        documentTypes={types}
        canWrite={canWrite}
        busy={false}
        error={error}
        onClose={vi.fn()}
        onCreate={vi.fn()}
        onSetActive={vi.fn()}
        onMove={vi.fn()}
        onDelete={vi.fn()}
        onSetExpiry={onSetExpiry}
        stale={stale}
        onReload={onReload}
      />,
    )
  })
  return { onSetExpiry, onReload }
}

async function click(el: Element) {
  await act(async () => {
    ;(el as HTMLElement).click()
  })
}

async function typeInto(el: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function button(text: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').trim().endsWith(text),
  )
}

describe('DocumentCatalogModal — qué vence', () => {
  it('explica que un vencido cuenta como si faltara, y que bloquea o avisa según el requisito de cada fase (D6)', () => {
    render([usage('seguro', 'Seguro')])
    const text = document.body.textContent ?? ''
    expect(text).toContain('Documentos que vencen')
    expect(text).toContain('como si faltara')
    expect(text).toContain('(alerta bloqueante)')
    expect(text).toContain('(alerta no bloqueante)')
    expect(text).toContain(
      'Qué bloquea se elige en «Qué pide para entrar» de cada fase',
    )
  })

  it('marcar «Vence», «Pedir la renovación», 365 días de vigencia y aviso a 30: guarda eso con el updated_at leído', async () => {
    const { onSetExpiry } = render([usage('seguro', 'Seguro')])
    expect(button('Guardar')).toBeUndefined()
    await click(
      document.body.querySelector(
        '[role="switch"][aria-label="Vence: Seguro"]',
      )!,
    )
    expect(document.body.textContent).toContain('Renovar (subimos uno nuevo)')
    expect(document.body.textContent).toContain(
      'Pedir la renovación (avisarle a alguien)',
    )
    const radios = [
      ...document.body.querySelectorAll<HTMLInputElement>(
        'input[type="radio"]',
      ),
    ]
    expect(radios[0]!.checked).toBe(true)
    await click(radios[1]!)
    await typeInto(
      document.body.querySelector(
        'input[aria-label="Vigencia sugerida en días: Seguro"]',
      )!,
      '365',
    )
    await typeInto(
      document.body.querySelector('input[aria-label="Días de aviso: Seguro"]')!,
      '30',
    )
    await click(button('Guardar')!)
    expect(onSetExpiry).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'seguro',
        updatedAt: '2026-10-08T12:00:00.123456+00:00',
      }),
      { mode: 'request', validityDays: 365, warnDays: 30 },
    )
  })

  it('apagar «Vence» en uno que vence guarda «no vence», sin días', async () => {
    const { onSetExpiry } = render([
      usage('seguro', 'Seguro', {
        expiry: { mode: 'renew', validityDays: 365, warnDays: 30 },
      }),
    ])
    await click(
      document.body.querySelector(
        '[role="switch"][aria-label="Vence: Seguro"]',
      )!,
    )
    await click(button('Guardar')!)
    expect(onSetExpiry).toHaveBeenCalledWith(expect.anything(), {
      mode: null,
      validityDays: null,
      warnDays: null,
    })
  })

  it('días inválidos no se guardan', async () => {
    render([usage('seguro', 'Seguro')])
    await click(
      document.body.querySelector(
        '[role="switch"][aria-label="Vence: Seguro"]',
      )!,
    )
    await typeInto(
      document.body.querySelector(
        'input[aria-label="Vigencia sugerida en días: Seguro"]',
      )!,
      '0',
    )
    expect(document.body.textContent).toContain(
      'La vigencia es un número de días mayor que 0',
    )
    expect(button('Guardar')!.disabled).toBe(true)
  })

  it('sin logistics.catalog.write sólo se lee el resumen', () => {
    render(
      [
        usage('seguro', 'Seguro', {
          expiry: { mode: 'renew', validityDays: 365, warnDays: 30 },
        }),
        usage('sat', 'SAT'),
      ],
      { canWrite: false },
    )
    expect(document.body.querySelector('[role="switch"]')).toBeNull()
    expect(document.body.textContent).toContain(
      'Vence · Renovar · 365 d de vigencia · avisa 30 d antes',
    )
    expect(document.body.textContent).toContain('No vence')
  })

  it('el conflicto PT409 ofrece «Recargar» en el mismo modal', async () => {
    const { onReload } = render([usage('seguro', 'Seguro')], {
      error:
        'Este tipo de documento cambió en otra pestaña o por otra persona mientras lo editabas. Recargá la pantalla para ver cómo quedó.',
      stale: true,
    })
    await click(button('Recargar')!)
    expect(onReload).toHaveBeenCalled()
  })
})
