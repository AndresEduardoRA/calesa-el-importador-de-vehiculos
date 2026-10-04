// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DocumentRequirement,
  DocumentTypeOption,
} from '@/features/repuestos/lib/item-documents'
import type { ChinaDocument } from '../../../lib/unit-documents'
import type { ChinaState, ChinaTransition } from '../../../types'
import { UnitDocumentsCard } from './unit-documents-card'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const uploadChinaDocument = vi.fn()
const setChinaDocumentStatus = vi.fn()
const deleteChinaDocument = vi.fn()
const fetchChinaDocumentUrl = vi.fn()
vi.mock('../../../queries/unit-documents.client', () => ({
  uploadChinaDocument: (...a: unknown[]) => uploadChinaDocument(...a),
  setChinaDocumentStatus: (...a: unknown[]) => setChinaDocumentStatus(...a),
  deleteChinaDocument: (...a: unknown[]) => deleteChinaDocument(...a),
  fetchChinaDocumentUrl: (...a: unknown[]) => fetchChinaDocumentUrl(...a),
}))
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => refresh() }),
}))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('sonner', () => ({
  toast: {
    error: (m: string) => toastError(m),
    success: (m: string) => toastSuccess(m),
  },
}))
// La confirmación de borrar: aceptada sin abrir el modal.
vi.mock('@/components/ui/use-confirm', () => ({
  useConfirm: () => ({ confirm: async () => true, dialog: null }),
}))

const PDF = 'application/pdf'

function state(id: string, name: string, over: Partial<ChinaState> = {}) {
  return {
    id,
    name,
    color: '#000',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 0,
    ...over,
  } satisfies ChinaState
}

const states = [
  state('s1', 'Pagado', { isInitial: true }),
  state('s2', 'Embarcado'),
]
const transitions: ChinaTransition[] = [{ fromStateId: 's1', toStateId: 's2' }]
const types: DocumentTypeOption[] = [
  { id: 't1', name: 'BL' },
  { id: 't2', name: 'Factura' },
]
const requirements: DocumentRequirement[] = [
  {
    stateId: 's2',
    documentTypeId: 't1',
    documentTypeName: 'BL',
    minFiles: 2,
    maxFiles: 4,
    allowedMimeTypes: [PDF],
    isBlocking: true,
  },
]

function doc(over: Partial<ChinaDocument> = {}): ChinaDocument {
  return {
    id: 'd1',
    unitId: 'u1',
    documentTypeId: 't1',
    status: 'approved',
    hasFile: true,
    filename: 'bl-1.pdf',
    mimeType: PDF,
    sizeBytes: 2048,
    notes: null,
    createdAt: '2026-10-01T00:00:00Z',
    uploadedBy: null,
    reviewedAt: null,
    ...over,
  }
}

function file(name: string, type: string, size = 1000): File {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

describe('UnitDocumentsCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.clearAllMocks()
    uploadChinaDocument.mockResolvedValue({})
    setChinaDocumentStatus.mockResolvedValue({})
    deleteChinaDocument.mockResolvedValue({})
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(
    documents: ChinaDocument[],
    opts: {
      canWrite?: boolean
      reqs?: DocumentRequirement[]
      types?: DocumentTypeOption[]
    } = {},
  ) {
    act(() => {
      root.render(
        <UnitDocumentsCard
          unitId="u1"
          currentStateId="s1"
          states={states}
          transitions={transitions}
          requirements={opts.reqs ?? requirements}
          documentTypes={opts.types ?? types}
          documents={documents}
          canWrite={opts.canWrite ?? true}
        />,
      )
    })
  }

  const text = () => container.textContent ?? ''
  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (b) =>
        b.textContent?.trim() === label ||
        b.getAttribute('aria-label') === label,
    ) as HTMLButtonElement | undefined

  async function click(el: Element | undefined) {
    expect(el).toBeDefined()
    await act(async () => {
      ;(el as HTMLElement).click()
    })
  }

  async function pickFiles(files: File[]) {
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }

  it('es una sección «Documentos» y muestra lo que pide la próxima fase: «PDF · 2 a 4», cuánto hay aprobado y cuánto espera revisión', () => {
    render([doc(), doc({ id: 'd2', status: 'uploaded', filename: 'bl-2.pdf' })])
    expect(container.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Documentos',
    )
    expect(text()).toContain('Para pasar a «Embarcado»')
    expect(
      container.querySelector('[data-requirement-caption]')?.textContent,
    ).toBe('PDF · 2 a 4')
    expect(
      container.querySelector('[data-requirement-progress]')?.textContent,
    ).toContain('1 de 2 aprobados')
    expect(text()).toContain('1 por revisar')
    expect(
      container
        .querySelector('[data-requirement-met]')
        ?.getAttribute('data-requirement-met'),
    ).toBe('false')
    expect(text()).toContain('bl-1.pdf')
  })

  it('con el mínimo aprobado el requisito se ve cumplido', () => {
    render([doc(), doc({ id: 'd2', filename: 'bl-2.pdf' })])
    expect(
      container
        .querySelector('[data-requirement-met]')
        ?.getAttribute('data-requirement-met'),
    ).toBe('true')
    expect(text()).toContain('2 de 2 aprobados')
  })

  it('sin china.document.write se ve todo y no se puede tocar nada', () => {
    render([doc({ status: 'uploaded' })], { canWrite: false })
    expect(text()).toContain('bl-1.pdf')
    expect(button('Agregar archivos a BL')).toBeUndefined()
    expect(button('Aprobar bl-1.pdf')).toBeUndefined()
    expect(button('Borrar bl-1.pdf')).toBeUndefined()
    expect(container.querySelector('select')).toBeNull()
  })

  it('una unidad sin documentos y sin permiso lo dice; con permiso ofrece subir de otro tipo', () => {
    render([], { reqs: [], canWrite: false })
    expect(text()).toContain('Esta unidad no tiene documentos.')
    act(() => root.unmount())
    root = createRoot(container)
    render([], { reqs: [] })
    expect(text()).toContain('La próxima fase no pide documentos.')
    expect(text()).toContain('Agregar un documento de otro tipo')
  })

  it('si el catálogo no tiene tipos activos, lo dice en vez de ofrecer un selector vacío', () => {
    render([], { reqs: [], types: [] })
    expect(text()).toContain('No hay tipos de documento cargados')
    expect(container.querySelector('select')).toBeNull()
  })

  it('subir: elegir archivos no sube nada; «Subir» sube cada uno con la unidad, el tipo y el requisito, y relee', async () => {
    render([doc()])
    await click(button('Agregar archivos a BL'))
    await pickFiles([file('a.pdf', PDF), file('b.pdf', PDF)])

    expect(uploadChinaDocument).not.toHaveBeenCalled() // commit diferido
    expect(container.querySelectorAll('[data-staged-file]')).toHaveLength(2)
    await click(button('Subir 2 archivos'))

    expect(uploadChinaDocument).toHaveBeenCalledTimes(2)
    expect(uploadChinaDocument.mock.calls[0]![0]).toMatchObject({
      unitId: 'u1',
      documentTypeId: 't1',
      requirement: { allowedMimeTypes: [PDF] },
    })
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(toastSuccess).toHaveBeenCalledWith('2 archivos subidos.')
    expect(container.querySelector('form')).toBeNull()
  })

  it('un BL «sólo PDF» no acepta una imagen: queda marcada y no se sube; el PDF sí', async () => {
    render([])
    await click(button('Agregar archivos a BL'))
    await pickFiles([file('foto.jpg', 'image/jpeg'), file('ok.pdf', PDF)])

    expect(text()).toContain('Este documento pide PDF.')
    await click(button('Subir'))
    expect(uploadChinaDocument).toHaveBeenCalledTimes(1)
    expect(
      (uploadChinaDocument.mock.calls[0]![0] as { file: File }).file.name,
    ).toBe('ok.pdf')
    // El inválido queda a la vista y el formulario sigue abierto.
    expect(container.querySelector('form')).not.toBeNull()
    expect(text()).toContain('foto.jpg')
  })

  it('cancelar descarta lo elegido y no sube NADA', async () => {
    render([])
    await click(button('Agregar archivos a BL'))
    await pickFiles([file('a.pdf', PDF)])
    await click(button('Cancelar'))
    expect(uploadChinaDocument).not.toHaveBeenCalled()
    expect(container.querySelector('form')).toBeNull()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('si una subida falla, el motivo queda junto al archivo y los demás se suben', async () => {
    uploadChinaDocument
      .mockResolvedValueOnce({ error: 'Bucket caído' })
      .mockResolvedValueOnce({})
    render([])
    await click(button('Agregar archivos a BL'))
    await pickFiles([file('a.pdf', PDF), file('b.pdf', PDF)])
    await click(button('Subir 2 archivos'))
    expect(uploadChinaDocument).toHaveBeenCalledTimes(2)
    expect(text()).toContain('Bucket caído')
    expect(refresh).toHaveBeenCalledTimes(1) // lo que sí subió se relee
    expect(container.querySelector('form')).not.toBeNull()
  })

  it('avisa —sin impedir— cuando los archivos nuevos pasarían del tope', async () => {
    render([
      doc({ id: 'a' }),
      doc({ id: 'b', filename: 'b.pdf' }),
      doc({ id: 'c', filename: 'c.pdf' }),
      doc({ id: 'd', filename: 'd.pdf' }),
    ])
    await click(button('Agregar archivos a BL'))
    await pickFiles([file('e.pdf', PDF)])
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(
      /habría 5 y se admiten hasta 4/,
    )
    expect(button('Subir')?.disabled).toBe(false)
  })

  it('aprobar, rechazar y borrar llaman a la base y relean', async () => {
    render([doc({ status: 'uploaded' })])
    await click(button('Aprobar bl-1.pdf'))
    expect(setChinaDocumentStatus).toHaveBeenCalledWith('d1', 'approved')
    await click(button('Rechazar bl-1.pdf'))
    expect(setChinaDocumentStatus).toHaveBeenCalledWith('d1', 'rejected')
    await click(button('Borrar bl-1.pdf'))
    expect(deleteChinaDocument).toHaveBeenCalledWith('d1')
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it('un error de la base al revisar se muestra y no relee', async () => {
    setChinaDocumentStatus.mockResolvedValue({ error: 'No tenés permiso' })
    render([doc({ status: 'uploaded' })])
    await click(button('Aprobar bl-1.pdf'))
    expect(toastError).toHaveBeenCalledWith('No tenés permiso')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('abrir un archivo pide una URL firmada por id de documento (nunca la ruta del objeto)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    fetchChinaDocumentUrl.mockResolvedValue({ url: 'https://firmada/x' })
    render([doc()])
    await click(button('bl-1.pdf'))
    expect(fetchChinaDocumentUrl).toHaveBeenCalledWith('d1')
    expect(open).toHaveBeenCalledWith(
      'https://firmada/x',
      '_blank',
      'noopener,noreferrer',
    )
    open.mockRestore()
  })

  it('un documento de un tipo que la próxima fase no pide va en «Otros documentos»', () => {
    render([doc({ documentTypeId: 't2', filename: 'factura.pdf' })])
    expect(text()).toContain('Otros documentos')
    expect(text()).toContain('Factura')
    expect(text()).toContain('factura.pdf')
  })
})
