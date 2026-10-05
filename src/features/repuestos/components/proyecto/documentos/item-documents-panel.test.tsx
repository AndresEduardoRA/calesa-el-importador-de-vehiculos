// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DocumentRequirement,
  DocumentTypeOption,
  PartDocument,
  ProjectWait,
} from '../../../lib/item-documents'
import type { PartTransition, PedidoState, ProjectItem } from '../../../types'
import { ItemDocumentsPanel } from './item-documents-panel'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const uploadPartDocument = vi.fn()
const setPartDocumentStatus = vi.fn()
const deletePartDocument = vi.fn()
const fetchPartDocumentUrl = vi.fn()
vi.mock('../../../queries/item-documents.client', () => ({
  uploadPartDocument: (...a: unknown[]) => uploadPartDocument(...a),
  setPartDocumentStatus: (...a: unknown[]) => setPartDocumentStatus(...a),
  deletePartDocument: (...a: unknown[]) => deletePartDocument(...a),
  fetchPartDocumentUrl: (...a: unknown[]) => fetchPartDocumentUrl(...a),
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

const states: PedidoState[] = [
  {
    id: 's1',
    name: 'Comprando',
    color: '#000',
    isActive: true,
    isFinal: false,
    isInitial: true,
    allowsContainerAssignment: true,
  },
  {
    id: 's2',
    name: 'En ruta',
    color: '#000',
    isActive: true,
    isFinal: false,
    isInitial: false,
    allowsContainerAssignment: true,
  },
]
const transitions: PartTransition[] = [{ fromStateId: 's1', toStateId: 's2' }]
const types: DocumentTypeOption[] = [
  { id: 't1', name: 'Fotos de carga' },
  { id: 't2', name: 'Otro papel' },
]
const requirements: DocumentRequirement[] = [
  {
    stateId: 's2',
    documentTypeId: 't1',
    documentTypeName: 'Fotos de carga',
    minFiles: 2,
    maxFiles: 4,
    allowedMimeTypes: [PDF],
    isBlocking: true,
  },
]
const item = { id: 'i1', stateId: 's1' } as unknown as ProjectItem

function doc(over: Partial<PartDocument> = {}): PartDocument {
  return {
    id: 'd1',
    itemId: 'i1',
    documentTypeId: 't1',
    status: 'approved',
    hasFile: true,
    filename: 'carga-1.pdf',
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

describe('ItemDocumentsPanel', () => {
  let container: HTMLDivElement
  let root: Root
  let changed: number

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    vi.clearAllMocks()
    changed = 0
    uploadPartDocument.mockResolvedValue({})
    setPartDocumentStatus.mockResolvedValue({})
    deletePartDocument.mockResolvedValue({})
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(
    documents: PartDocument[],
    opts: {
      canWrite?: boolean
      reqs?: DocumentRequirement[]
      waits?: ProjectWait[]
    } = {},
  ) {
    act(() => {
      root.render(
        <ItemDocumentsPanel
          projectId="p1"
          item={item}
          states={states}
          transitions={transitions}
          requirements={opts.reqs ?? requirements}
          {...(opts.waits ? { waits: opts.waits } : {})}
          documentTypes={types}
          documents={documents}
          canWrite={opts.canWrite ?? true}
          onChanged={() => {
            changed += 1
          }}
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

  it('muestra lo que ESPERA la próxima fase a su vehículo: «Frena» si falta, «Cumplida» si llegó, «Solo avisa» si no bloquea (E2)', () => {
    render([], {
      reqs: [],
      waits: [
        {
          stateId: 's2',
          isBlocking: true,
          met: false,
          label: 'Vehículo en «En patio»',
        },
        {
          stateId: 's2',
          isBlocking: true,
          met: true,
          label: 'Vehículo en «Cargado»',
        },
        {
          stateId: 's2',
          isBlocking: false,
          met: false,
          label: 'Vehículo en «Aviso»',
        },
        // De una fase a la que este repuesto no puede ir desde donde está: no se muestra.
        {
          stateId: 'otra',
          isBlocking: true,
          met: false,
          label: 'Vehículo en «Ajeno»',
        },
      ],
    })
    expect(text()).toContain('Espera para pasar a «En ruta»')
    expect(text()).toContain('Vehículo en «En patio»')
    expect(text()).toContain('Frena')
    expect(text()).toContain('Cumplida')
    expect(text()).toContain('Solo avisa')
    expect(text()).not.toContain('Ajeno')
  })

  it('sin esperas el panel no dice nada de esperas', () => {
    render([doc()])
    expect(text()).not.toContain('Espera para pasar')
  })

  it('muestra lo que pide la próxima fase: «PDF · 2 a 4», cuánto hay aprobado y cuánto espera revisión', () => {
    render([
      doc(),
      doc({ id: 'd2', status: 'uploaded', filename: 'carga-2.pdf' }),
    ])
    expect(text()).toContain('Para pasar a «En ruta»')
    expect(text()).toContain('Fotos de carga')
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
    expect(text()).toContain('carga-1.pdf')
    expect(text()).toContain('Por revisar')
  })

  it('con el mínimo aprobado el requisito se ve cumplido', () => {
    render([doc(), doc({ id: 'd2', filename: 'carga-2.pdf' })])
    expect(
      container
        .querySelector('[data-requirement-met]')
        ?.getAttribute('data-requirement-met'),
    ).toBe('true')
    expect(text()).toContain('2 de 2 aprobados')
  })

  it('sin parts.document.write se ve todo y no se puede tocar nada', () => {
    render([doc({ status: 'uploaded' })], { canWrite: false })
    expect(text()).toContain('carga-1.pdf')
    expect(button('Agregar archivos a Fotos de carga')).toBeUndefined()
    expect(button('Aprobar carga-1.pdf')).toBeUndefined()
    expect(button('Borrar carga-1.pdf')).toBeUndefined()
    expect(container.querySelector('select')).toBeNull()
  })

  it('si la próxima fase no pide nada lo dice, y ofrece subir de otro tipo', () => {
    render([], { reqs: [] })
    expect(text()).toContain('La próxima fase no pide documentos.')
    expect(text()).toContain('Agregar un documento de otro tipo')
  })

  it('subir: elegir archivos no sube nada; «Subir» sube cada uno con el tipo y el requisito, y avisa para releer', async () => {
    render([doc()])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('a.pdf', PDF), file('b.pdf', PDF)])

    expect(uploadPartDocument).not.toHaveBeenCalled() // commit diferido
    expect(container.querySelectorAll('[data-staged-file]')).toHaveLength(2)
    expect(button('Subir 2 archivos')?.disabled).toBe(false)

    await click(button('Subir 2 archivos'))

    expect(uploadPartDocument).toHaveBeenCalledTimes(2)
    expect(uploadPartDocument.mock.calls[0]![0]).toMatchObject({
      projectId: 'p1',
      itemId: 'i1',
      documentTypeId: 't1',
      requirement: { allowedMimeTypes: [PDF] },
    })
    expect(changed).toBe(1)
    expect(toastSuccess).toHaveBeenCalledWith('2 archivos subidos.')
    // El formulario se cierra.
    expect(container.querySelector('form')).toBeNull()
  })

  it('un archivo de otro formato queda marcado y no se sube; el válido sí', async () => {
    render([])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('foto.jpg', 'image/jpeg'), file('ok.pdf', PDF)])

    expect(text()).toContain('Este documento pide PDF.')
    expect(button('Subir')?.disabled).toBe(false)
    await click(button('Subir'))
    expect(uploadPartDocument).toHaveBeenCalledTimes(1)
    expect(
      (uploadPartDocument.mock.calls[0]![0] as { file: File }).file.name,
    ).toBe('ok.pdf')
    // El inválido queda a la vista, el formulario sigue abierto.
    expect(container.querySelector('form')).not.toBeNull()
    expect(text()).toContain('foto.jpg')
  })

  it('cancelar descarta lo elegido y no sube NADA', async () => {
    render([])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('a.pdf', PDF)])
    await click(button('Cancelar'))
    expect(uploadPartDocument).not.toHaveBeenCalled()
    expect(container.querySelector('form')).toBeNull()
    expect(changed).toBe(0)
  })

  it('quitar un archivo elegido lo saca de la lista', async () => {
    render([])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('a.pdf', PDF), file('b.pdf', PDF)])
    await click(button('Quitar a.pdf'))
    expect(container.querySelectorAll('[data-staged-file]')).toHaveLength(1)
    expect(text()).not.toContain('a.pdf')
  })

  it('si una subida falla, el motivo queda junto al archivo y los demás se suben', async () => {
    uploadPartDocument
      .mockResolvedValueOnce({ error: 'Bucket caído' })
      .mockResolvedValueOnce({})
    render([])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('a.pdf', PDF), file('b.pdf', PDF)])
    await click(button('Subir 2 archivos'))
    expect(uploadPartDocument).toHaveBeenCalledTimes(2)
    expect(text()).toContain('Bucket caído')
    expect(changed).toBe(1) // lo que sí subió se relee
    expect(container.querySelector('form')).not.toBeNull()
  })

  it('avisa —sin impedir— cuando los archivos nuevos pasarían del tope', async () => {
    render([
      doc({ id: 'a' }),
      doc({ id: 'b', filename: 'b.pdf' }),
      doc({ id: 'c', filename: 'c.pdf' }),
      doc({ id: 'd', filename: 'd.pdf' }),
    ])
    await click(button('Agregar archivos a Fotos de carga'))
    await pickFiles([file('e.pdf', PDF)])
    expect(container.querySelector('[role="status"]')?.textContent).toMatch(
      /habría 5 y se admiten hasta 4/,
    )
    expect(button('Subir')?.disabled).toBe(false)
  })

  it('aprobar, rechazar y borrar llaman a la base y relean', async () => {
    render([doc({ status: 'uploaded' })])
    await click(button('Aprobar carga-1.pdf'))
    expect(setPartDocumentStatus).toHaveBeenCalledWith('d1', 'approved')
    await click(button('Rechazar carga-1.pdf'))
    expect(setPartDocumentStatus).toHaveBeenCalledWith('d1', 'rejected')
    await click(button('Borrar carga-1.pdf'))
    expect(deletePartDocument).toHaveBeenCalledWith('d1')
    expect(changed).toBe(3)
  })

  it('un error de la base al revisar se muestra y no relee', async () => {
    setPartDocumentStatus.mockResolvedValue({ error: 'No tenés permiso' })
    render([doc({ status: 'uploaded' })])
    await click(button('Aprobar carga-1.pdf'))
    expect(toastError).toHaveBeenCalledWith('No tenés permiso')
    expect(changed).toBe(0)
  })

  it('un documento de un tipo que la próxima fase no pide va en «Otros documentos»', () => {
    render([doc({ documentTypeId: 't2', filename: 'otro.pdf' })])
    expect(text()).toContain('Otros documentos')
    expect(text()).toContain('Otro papel')
    expect(text()).toContain('otro.pdf')
  })
})
