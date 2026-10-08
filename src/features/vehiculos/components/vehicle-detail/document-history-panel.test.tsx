// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VehicleDocumentRow } from '@/features/vehiculos/queries/vehicle-logistics'
import type { DocumentType } from '@/types/database'
import { DocumentHistoryPanel } from './document-history-panel'

/**
 * El cajón Documentos con vencimientos (paso 4 de «chapería, llegadas y vencimientos»): la fecha
 * bajo el estado («Vence el», «Vence en N d», «Vencido»), aprobar —un clic sin nada que decir, el
 * diálogo con fecha o con un anterior que archivar— y «Corregir vencimiento». Corre el
 * `useVehicleDocuments` de verdad; se mockea la capa que toca la tabla.
 *
 * Hoy es 2026-10-08 en La Paz (sólo se falsea `Date`).
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const calls: string[] = []
const setVehicleDocumentStatus = vi.fn(
  async (id: string, ...rest: unknown[]) => {
    calls.push(`status:${id}`)
    void rest
    return {} as { error?: string }
  },
)
const deleteVehicleDocument = vi.fn(async (id: string) => {
  calls.push(`delete:${id}`)
  return {} as { error?: string }
})
const setVehicleDocumentExpiry = vi.fn(
  async (_id: string, _expiresOn: string | null) => ({}) as { error?: string },
)
const uploadVehicleDocument = vi.fn(async (_args: unknown) => ({}))

vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  uploadVehicleDocument: (args: unknown) => uploadVehicleDocument(args),
  setVehicleDocumentStatus: (id: string, ...rest: unknown[]) =>
    setVehicleDocumentStatus(id, ...rest),
  setVehicleDocumentClientVisible: vi.fn(async () => ({})),
  setVehicleDocumentExpiry: (id: string, expiresOn: string | null) =>
    setVehicleDocumentExpiry(id, expiresOn),
  deleteVehicleDocument: (id: string) => deleteVehicleDocument(id),
}))

function doc(
  id: string,
  overrides: Partial<VehicleDocumentRow> = {},
): VehicleDocumentRow {
  return {
    id,
    document_type_id: 'seguro',
    document_type_name: 'Seguro',
    document_type_client_visible_allowed: false,
    status: 'approved',
    storage_path: `v/${id}.pdf`,
    filename: `${id}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: 10,
    issued_at: null,
    received_at: null,
    expires_on: null,
    document_type_expiry: null,
    reviewed_at: null,
    notes: null,
    created_at: '2026-10-01T12:00:00Z',
    is_client_visible: false,
    signedUrl: `https://files.test/${id}.pdf`,
    ...overrides,
  }
}

const TYPES = [
  { id: 'seguro', name: 'Seguro' } as DocumentType,
  { id: 'sat', name: 'SAT' } as DocumentType,
]

describe('DocumentHistoryPanel — vencimientos', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-08T15:00:00Z'))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    calls.length = 0
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  function render(
    documents: VehicleDocumentRow[],
    oneFileTypeIds?: ReadonlySet<string>,
  ) {
    act(() => {
      root.render(
        <DocumentHistoryPanel
          vehicleId="v1"
          documents={documents}
          documentTypes={TYPES}
          canWrite
          {...(oneFileTypeIds ? { oneFileTypeIds } : {})}
        />,
      )
    })
  }

  function rowOf(filename: string): HTMLTableRowElement {
    const row = [...container.querySelectorAll('tr')].find((r) =>
      (r.textContent ?? '').includes(filename),
    )
    if (!row) {
      throw new Error(`No hay fila para ${filename}`)
    }
    return row
  }

  function buttonIn(scope: ParentNode, title: string): HTMLButtonElement {
    const b = scope.querySelector<HTMLButtonElement>(`button[title="${title}"]`)
    if (!b) {
      throw new Error(`No hay botón «${title}»`)
    }
    return b
  }

  function bodyButton(text: string): HTMLButtonElement {
    const b = [...document.body.querySelectorAll('button')].find(
      (x) => (x.textContent ?? '').trim() === text,
    )
    if (!b) {
      throw new Error(`No hay botón «${text}»`)
    }
    return b
  }

  async function click(el: HTMLElement) {
    await act(async () => {
      el.click()
    })
  }

  it('cada documento con fecha la muestra: lejos «Vence el», a 30 días o menos con badge-copper, y un aprobado vencido con badge-rust y «no cuenta para pasar de fase»', () => {
    render([
      doc('lejos', { expires_on: '2027-01-15' }),
      doc('pronto', { expires_on: '2026-10-20' }),
      doc('vencido', { expires_on: '2026-10-02' }),
      doc('sinfecha'),
    ])
    expect(rowOf('lejos').textContent).toContain('Vence el 15/01/2027')
    expect(rowOf('lejos').querySelector('.badge-copper')).toBeNull()

    const pronto = rowOf('pronto')
    expect(pronto.textContent).toContain('Vence el 20/10/2026')
    expect(pronto.querySelector('.badge-copper')?.textContent).toBe(
      'Vence en 12 d',
    )

    const vencido = rowOf('vencido')
    expect(vencido.querySelector('.badge-rust')?.textContent).toBe('Vencido')
    expect(vencido.textContent).toContain(
      'Vencido el 02/10/2026 · no cuenta para pasar de fase',
    )

    expect(rowOf('sinfecha').textContent).not.toMatch(/Vence/)
  })

  it('aprobar sin fecha y sin anterior es un clic, como siempre (sin diálogo)', async () => {
    render([doc('nuevo', { status: 'uploaded' })])
    await click(buttonIn(rowOf('nuevo'), 'Aprobar'))
    expect(document.body.textContent).not.toContain('Aprobar documento')
    expect(setVehicleDocumentStatus).toHaveBeenCalledWith(
      'nuevo',
      'approved',
      undefined,
    )
  })

  it('aprobar uno con fecha abre el diálogo, que la muestra; sin tocarla, la fecha no viaja', async () => {
    render([doc('nuevo', { status: 'uploaded', expires_on: '2026-12-31' })])
    await click(buttonIn(rowOf('nuevo'), 'Aprobar'))
    expect(document.body.textContent).toContain('Aprobar documento')
    expect(document.body.textContent).toContain('Vence el')
    expect(setVehicleDocumentStatus).not.toHaveBeenCalled()

    await click(bodyButton('Aprobar'))
    expect(setVehicleDocumentStatus).toHaveBeenCalledWith(
      'nuevo',
      'approved',
      undefined,
      undefined,
    )
  })

  it('en el diálogo se puede corregir la fecha antes de aprobar: quitarla viaja en el mismo UPDATE', async () => {
    render([doc('nuevo', { status: 'uploaded', expires_on: '2026-12-31' })])
    await click(buttonIn(rowOf('nuevo'), 'Aprobar'))
    const clear = document.body.querySelector<HTMLElement>(
      '[role="button"][aria-label="Limpiar"]',
    )!
    await click(clear)
    await click(bodyButton('Aprobar'))
    expect(setVehicleDocumentStatus).toHaveBeenCalledWith(
      'nuevo',
      'approved',
      undefined,
      null,
    )
  })

  it('renovación anticipada en un requisito de un archivo: ofrece «Archivar el anterior», y archiva DESPUÉS de aprobar el nuevo', async () => {
    render(
      [
        doc('nuevo', { status: 'uploaded', expires_on: '2027-10-01' }),
        doc('viejo', { expires_on: '2026-10-20' }),
      ],
      new Set(['seguro']),
    )
    await click(buttonIn(rowOf('nuevo'), 'Aprobar'))
    expect(document.body.textContent).toContain('Archivar el anterior')
    expect(document.body.textContent).toContain('hay 2, máx. 1')
    const checkbox = [
      ...document.body.querySelectorAll<HTMLInputElement>(
        'input[type="checkbox"]',
      ),
    ].find((c) => (c.closest('label')?.textContent ?? '').includes('Archivar'))
    expect(checkbox?.checked).toBe(true)

    await click(bodyButton('Aprobar'))
    expect(calls).toEqual(['status:nuevo', 'delete:viejo'])
  })

  it('no ofrece archivar un anterior vencido (ya no cuenta) ni en un requisito de varios archivos', async () => {
    render(
      [
        doc('nuevo', { status: 'uploaded' }),
        doc('viejo', { expires_on: '2026-10-01' }),
      ],
      new Set(['seguro']),
    )
    await click(buttonIn(rowOf('nuevo'), 'Aprobar'))
    expect(document.body.textContent).not.toContain('Aprobar documento')
    expect(setVehicleDocumentStatus).toHaveBeenCalledTimes(1)

    act(() => root.unmount())
    root = createRoot(container)
    vi.clearAllMocks()
    render([
      doc('nuevo2', { status: 'uploaded' }),
      doc('viejo2', { expires_on: '2027-01-01' }),
    ])
    await click(buttonIn(rowOf('nuevo2'), 'Aprobar'))
    expect(document.body.textContent).not.toContain('Archivar el anterior')
    expect(deleteVehicleDocument).not.toHaveBeenCalled()
  })

  it('«Corregir vencimiento» en un aprobado con fecha, «Cargar vencimiento» sin fecha; quitarla la guarda en null', async () => {
    render([
      doc('confecha', { expires_on: '2026-12-31' }),
      doc('sinfecha'),
      doc('porrevisar', { status: 'uploaded' }),
    ])
    expect(() =>
      buttonIn(rowOf('sinfecha'), 'Cargar vencimiento'),
    ).not.toThrow()
    expect(() =>
      buttonIn(rowOf('porrevisar'), 'Corregir vencimiento'),
    ).toThrow()

    await click(buttonIn(rowOf('confecha'), 'Corregir vencimiento'))
    expect(document.body.textContent).toContain(
      'El cambio queda en la bitácora con la fecha de antes y la de después.',
    )
    // Sin cambiar nada no se puede guardar.
    expect(bodyButton('Guardar').disabled).toBe(true)
    await click(
      document.body.querySelector<HTMLElement>(
        '[role="dialog"] [role="button"][aria-label="Limpiar"], [role="button"][aria-label="Limpiar"]',
      )!,
    )
    await click(bodyButton('Guardar'))
    expect(setVehicleDocumentExpiry).toHaveBeenCalledWith('confecha', null)
  })

  it('la subida tiene «Vence el (opcional)» junto al tipo', () => {
    render([])
    expect(container.textContent).toContain('Vence el (opcional)')
  })
})
