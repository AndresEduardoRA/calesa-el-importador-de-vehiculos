// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  VehicleDocumentRequirement,
  VehicleDocumentRow,
} from '@/features/vehiculos/queries/vehicle-logistics'
import type { VehicleState } from '@/types/database'
import type { DecisionRequirementRow } from '../../lib/decision-card'
import { AdvancePanel } from './advance-panel'

/**
 * El camino de validación del paso guiado, que la lib pura no puede cubrir:
 * que **nada se mueva** hasta confirmar (ni al abrir, ni al subir), que el
 * botón esté deshabilitado mientras algo frena, y que un rechazo del RPC deje
 * el panel abierto con la nota puesta.
 *
 * Se mockea `vehicle-documents.client` (la capa que toca Storage y la tabla)
 * y **no** el hook: así corre el `useVehicleDocuments` de verdad, que es
 * justamente lo que se quiere probar reusado.
 */

/**
 * jsdom no implementa `matchMedia` y `useMediaQuery` (el que elige si el panel
 * entra de costado o por abajo) lo consulta en el primer render. Se stubea en
 * ancho de teléfono: el paso guiado completo tiene que poder hacerse ahí, que
 * es lo que estos casos prueban.
 */
let matchesDesktop = false
window.matchMedia = ((query: string) => ({
  matches: matchesDesktop,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

const uploadVehicleDocument = vi.fn(
  async (_args: unknown) => ({}) as { error?: string },
)

vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  uploadVehicleDocument: (args: unknown) => uploadVehicleDocument(args),
  setVehicleDocumentStatus: vi.fn(async () => ({})),
  setVehicleDocumentClientVisible: vi.fn(async () => ({})),
  deleteVehicleDocument: vi.fn(async () => ({})),
}))

const nacionalizacion = {
  id: 'nac',
  name: 'En nacionalización',
  color: '#111111',
  allowed_roles: [],
  is_active: true,
} as unknown as VehicleState

/** Por defecto «un archivo» (mín. 1, máx. 1): la forma que no es de varios. */
function row(
  id: string,
  name: string,
  blocking: boolean,
  shape: Partial<
    Pick<
      VehicleDocumentRequirement,
      'minFiles' | 'maxFiles' | 'allowedMimeTypes'
    >
  > = {},
): DecisionRequirementRow<VehicleDocumentRequirement> {
  return {
    requirement: {
      documentTypeId: id,
      documentTypeName: name,
      isBlocking: true,
      minFiles: 1,
      maxFiles: 1,
      allowedMimeTypes: null,
      ...shape,
    },
    blocking,
  }
}

function uploadedDoc(typeId: string): VehicleDocumentRow {
  return {
    id: `doc-${typeId}`,
    document_type_id: typeId,
    document_type_name: typeId,
    document_type_client_visible_allowed: false,
    status: 'uploaded',
    storage_path: 'p',
    filename: 'f.pdf',
    mime_type: 'application/pdf',
    size_bytes: 10,
    issued_at: null,
    received_at: null,
    expires_on: null,
    document_type_expiry: null,
    reviewed_at: null,
    notes: null,
    created_at: '2026-01-02T00:00:00Z',
    is_client_visible: false,
    signedUrl: 'https://files.test/mic.pdf',
  }
}

function fotoDoc(
  id: string,
  status: string,
  notes: string | null = null,
): VehicleDocumentRow {
  return {
    ...uploadedDoc('fotos'),
    id,
    status,
    notes,
    filename: `${id}.jpg`,
    signedUrl: `https://files.test/${id}.jpg`,
  }
}

function buttonByText(text: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').includes(text),
  )
  if (!found) {
    throw new Error(
      `No hay botón con "${text}". Hay: ${[
        ...document.body.querySelectorAll('button'),
      ]
        .map((b) => b.textContent)
        .join(' | ')}`,
    )
  }
  return found as HTMLButtonElement
}

describe('AdvancePanel — nada se mueve hasta confirmar', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    uploadVehicleDocument.mockClear()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    matchesDesktop = false
  })

  function render(
    rows: DecisionRequirementRow<VehicleDocumentRequirement>[],
    documents: VehicleDocumentRow[],
    onConfirm: ReturnType<typeof vi.fn>,
    otherMissing: string[] = [],
    canWriteDocuments = true,
  ) {
    act(() => {
      root.render(
        <AdvancePanel
          vehicleId="v1"
          target={nacionalizacion}
          rows={rows}
          otherMissing={otherMissing}
          documents={documents}
          canWriteDocuments={canWriteDocuments}
          onConfirm={onConfirm as never}
        />,
      )
    })
  }

  it('con algo que frena, confirmar está deshabilitado y no llama a la action', async () => {
    const onConfirm = vi.fn(async () => ({ ok: true }))
    render(
      [row('mic', 'MIC/DTA', true), row('dui', 'DUI', false)],
      [],
      onConfirm,
    )

    act(() => buttonByText('Destrabar y avanzar').click())

    const confirm = buttonByText('Confirmar y mover a')
    expect(confirm.disabled).toBe(true)
    await act(async () => confirm.click())
    expect(onConfirm).not.toHaveBeenCalled()
    // Y la fila que frena está rotulada como tal.
    expect(document.body.textContent).toContain('Frena')
  })

  it('un dato o una espera sin cumplir también deshabilitan confirmar, aunque no haya ningún documento que frene (la base lo rechazaba recién al confirmar)', async () => {
    const onConfirm = vi.fn(async () => ({ ok: true }))
    render([], [], onConfirm, [
      'Naviera',
      'Repuestos en «Instalado» (llegaron 2 de 3)',
    ])

    act(() => buttonByText('Destrabar y avanzar').click())

    const confirm = buttonByText('Confirmar y mover a')
    expect(confirm.disabled).toBe(true)
    await act(async () => confirm.click())
    expect(onConfirm).not.toHaveBeenCalled()
    const text = document.body.textContent ?? ''
    // Cada uno se muestra con su motivo, sin subida ni aprobación, y la cuenta lo dice.
    expect(text).toContain('Naviera')
    expect(text).toContain('Repuestos en «Instalado» (llegaron 2 de 3)')
    expect(text).toContain('No se resuelve subiendo un documento')
    expect(text).toContain('2 requisitos sin cumplir todavía.')
    expect(document.body.querySelector('input[type="file"]')).toBeNull()
    expect(confirm.title).toBe(
      'Falta cumplir un dato o una espera que pide la fase destino',
    )
  })

  it('sin datos ni esperas que falten el panel es el de siempre: el texto del pie no cambió', () => {
    const onConfirm = vi.fn(async () => ({ ok: true }))
    render([row('mic', 'MIC/DTA', true)], [], onConfirm)
    act(() => buttonByText('Destrabar y avanzar').click())
    expect(document.body.textContent).toContain(
      '1 requisito sin aprobar todavía.',
    )
    expect(buttonByText('Confirmar y mover a').title).toBe(
      'Falta al menos un documento aprobado que pide la fase destino',
    )
  })

  it('subir un documento no mueve la fase, y la fila se actualiza sin cerrar el panel', async () => {
    const onConfirm = vi.fn(async () => ({ ok: true }))
    const rows = [row('mic', 'MIC/DTA', true)]
    render(rows, [], onConfirm)

    act(() => buttonByText('Destrabar y avanzar').click())
    // El motivo nombra la FASE destino, no el documento de la fila.
    expect(document.body.textContent).toContain(
      'rechaza el paso a En nacionalización',
    )

    const input = document.body.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['x'], 'mic.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { value: [file] })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })

    expect(uploadVehicleDocument).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()

    // Lo que hace `router.refresh()`: los mismos props, con el documento ya
    // subido. El panel sigue abierto y la fila cambió de motivo.
    render(rows, [uploadedDoc('mic')], onConfirm)
    expect(buttonByText('Confirmar y mover a').disabled).toBe(true)
    expect(document.body.textContent).toContain('esperando revisión')
    const fileLink = [...document.body.querySelectorAll('a')].find((a) =>
      (a.textContent ?? '').includes('Ver archivo'),
    )
    expect(fileLink?.getAttribute('href')).toBe('https://files.test/mic.pdf')
  })

  it('el campo «Nota (opcional)» lleva el tope de 2000 y su contador', () => {
    render([row('dui', 'DUI', false)], [], vi.fn())
    act(() => buttonByText('Avanzar a En nacionalización').click())

    const note = document.body.querySelector('textarea') as HTMLTextAreaElement
    expect(note.getAttribute('maxlength')).toBe('2000')
    expect(note.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.body.textContent).toContain('0 / 2000')
  })

  it('sin nada que frene, confirma por la action con la nota; un rechazo del RPC no cierra ni borra la nota', async () => {
    const onConfirm = vi
      .fn(async () => ({}) as { ok?: boolean; error?: string })
      .mockResolvedValueOnce({ error: 'Faltan documentos obligatorios' })
      .mockResolvedValueOnce({ ok: true })
    render([row('dui', 'DUI', false)], [], onConfirm)

    act(() => buttonByText('Avanzar a En nacionalización').click())

    const note = document.body.querySelector('textarea') as HTMLTextAreaElement
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(note, 'Llega el martes')
      note.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const confirm = buttonByText('Confirmar y mover a')
    expect(confirm.disabled).toBe(false)
    await act(async () => confirm.click())

    expect(onConfirm).toHaveBeenCalledWith('nac', 'Llega el martes')
    expect(document.body.textContent).toContain(
      'Faltan documentos obligatorios',
    )
    expect(
      (document.body.querySelector('textarea') as HTMLTextAreaElement).value,
    ).toBe('Llega el martes')

    // Reintentar por el mismo camino: el segundo intento pasa y el panel cierra.
    await act(async () => buttonByText('Confirmar y mover a').click())
    expect(onConfirm).toHaveBeenCalledTimes(2)
    // `Drawer` mantiene el nodo 300 ms para la animación de salida.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(document.body.querySelector('textarea')).toBeNull()
  })

  it('en teléfono el panel es hoja por abajo y la acción va anclada; en escritorio, panel lateral', () => {
    const onConfirm = vi.fn(async () => ({ ok: true }))
    render([row('dui', 'DUI', false)], [], onConfirm)

    const bar = document.body.querySelector('.fixed.inset-x-0.bottom-0')
    expect(bar).not.toBeNull()
    expect(bar?.className).toContain('lg:hidden')

    act(() => buttonByText('Avanzar a En nacionalización').click())
    expect(
      (document.body.querySelector('[role="dialog"]') as HTMLElement).className,
    ).toContain('bottom-0')

    act(() => root.unmount())
    matchesDesktop = true
    root = createRoot(container)
    render([row('dui', 'DUI', false)], [], onConfirm)
    act(() => buttonByText('Avanzar a En nacionalización').click())
    expect(
      (document.body.querySelector('[role="dialog"]') as HTMLElement).className,
    ).toContain('right-0')
  })
})

describe('AdvancePanel — requisito de varios archivos', () => {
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
    matchesDesktop = false
  })

  function open(
    rows: DecisionRequirementRow<VehicleDocumentRequirement>[],
    documents: VehicleDocumentRow[],
    canWriteDocuments = true,
  ) {
    act(() => {
      root.render(
        <AdvancePanel
          vehicleId="v1"
          target={nacionalizacion}
          rows={rows}
          otherMissing={[]}
          documents={documents}
          canWriteDocuments={canWriteDocuments}
          onConfirm={vi.fn(async () => ({ ok: true })) as never}
        />,
      )
    })
    act(() =>
      [...document.body.querySelectorAll('button')]
        .find((b) => /Destrabar y avanzar|Avanzar a/.test(b.textContent ?? ''))!
        .click(),
    )
  }

  const text = () => document.body.textContent ?? ''
  const confirmButton = () => buttonByText('Confirmar y mover a')

  it('muestra todos sus archivos vivos, cuántos van aprobados contra el mínimo, y deja subir otro y aprobar cada uno', () => {
    open(
      [row('fotos', 'Fotos', true, { minFiles: 2, maxFiles: 4 })],
      [
        fotoDoc('f3', 'uploaded'),
        fotoDoc('f2', 'approved'),
        fotoDoc('f1', 'rejected', 'borrosa'),
      ],
    )
    for (const name of ['f1.jpg', 'f2.jpg', 'f3.jpg']) {
      expect(text()).toContain(name)
    }
    // Un solo aprobado de dos: frena, y lo dice con la cuenta.
    expect(text()).toContain('Van 1 de 2 aprobados (2 a 4)')
    expect(confirmButton().disabled).toBe(true)
    // Subir otro mientras no llegue al tope; aprobar el que espera revisión.
    expect(text()).toContain('Agregar otro')
    expect(
      document.body.querySelectorAll('button[title="Aprobar"]'),
    ).toHaveLength(1)
  })

  it('sin tope con 3 aprobados no frena y sigue dejando subir otro', () => {
    open(
      [row('fotos', 'Fotos', false, { minFiles: 1, maxFiles: null })],
      [
        fotoDoc('f1', 'approved'),
        fotoDoc('f2', 'approved'),
        fotoDoc('f3', 'approved'),
      ],
    )
    expect(text()).toContain('3 aprobados (sin tope)')
    expect(text()).toContain('sin tope')
    expect(text()).toContain('Agregar otro')
    expect(confirmButton().disabled).toBe(false)
  })

  it('con el tope alcanzado no ofrece subir y dice por qué', () => {
    open(
      [row('fotos', 'Fotos', false, { minFiles: 1, maxFiles: 2 })],
      [fotoDoc('f1', 'approved'), fotoDoc('f2', 'approved')],
    )
    expect(text()).not.toContain('Agregar otro')
    expect(document.body.querySelector('input[type="file"]')).toBeNull()
    expect(text()).toContain('Llegaste al máximo de 2 archivos')
  })

  it('un rechazado entre varios aprobados no frena, y se ve rechazado en la lista', () => {
    open(
      [row('fotos', 'Fotos', false, { minFiles: 2, maxFiles: 4 })],
      [
        fotoDoc('f3', 'rejected', 'borrosa'),
        fotoDoc('f2', 'approved'),
        fotoDoc('f1', 'approved'),
      ],
    )
    expect(text()).toContain('Rechazado')
    expect(text()).toContain('borrosa')
    expect(confirmButton().disabled).toBe(false)
  })

  it('con formatos restringidos, el selector de archivos sólo acepta esos', () => {
    open(
      [
        row('fotos', 'Fotos', true, {
          minFiles: 2,
          maxFiles: 4,
          allowedMimeTypes: ['application/pdf'],
        }),
      ],
      [],
    )
    const input = document.body.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    expect(input.accept).toContain('pdf')
    expect(input.accept).not.toContain('png')
  })

  it('un requisito de un archivo con formatos restringidos también los respeta', () => {
    open(
      [
        row('mic', 'MIC/DTA', true, {
          allowedMimeTypes: ['application/pdf'],
        }),
      ],
      [],
    )
    const input = document.body.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    expect(input.accept).toContain('pdf')
    expect(input.accept).not.toContain('png')
  })

  it('sin logistics.document.write lista los archivos y el estado, pero no sube ni aprueba', () => {
    open(
      [row('fotos', 'Fotos', true, { minFiles: 2, maxFiles: 4 })],
      [fotoDoc('f2', 'uploaded'), fotoDoc('f1', 'approved')],
      false,
    )
    expect(text()).toContain('f1.jpg')
    expect(text()).toContain('Van 1 de 2 aprobados')
    expect(document.body.querySelector('input[type="file"]')).toBeNull()
    expect(document.body.querySelector('button[title="Aprobar"]')).toBeNull()
    expect(text()).not.toContain('Agregar otro')
  })
})
