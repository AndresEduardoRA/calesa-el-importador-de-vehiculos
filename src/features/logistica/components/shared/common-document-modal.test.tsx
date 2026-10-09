// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocumentType } from '@/types/database'
import { CommonDocumentModal } from './common-document-modal'

/**
 * El «Documento común» de un embarque o una declaración con los tipos que vencen (paso 5 de «chapería,
 * llegadas y vencimientos»): un tipo que vence pide «Vence el» (prellenado con la vigencia sugerida)
 * y «Emitido el (opcional)» y se los pasa a `onUpload`; un tipo que no vence queda como antes.
 * Hoy es 2026-10-08 en La Paz (sólo se falsea `Date`).
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

function docType(
  id: string,
  name: string,
  expiry: { mode: string; days: number | null } | null,
): DocumentType {
  return {
    id,
    name,
    expiry_mode: expiry?.mode ?? null,
    default_validity_days: expiry?.days ?? null,
    expiry_warn_days: null,
  } as DocumentType
}

const PLAIN = docType('plain', 'Bill of Lading', null)
const WITH_DAYS = docType('days', 'Póliza', { mode: 'renew', days: 365 })
const NO_DAYS = docType('nodays', 'Permiso', { mode: 'request', days: null })

let container: HTMLDivElement
let root: Root
const onUpload = vi.fn(
  async (..._args: unknown[]) => ({}) as { error?: string },
)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-08T15:00:00Z'))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.useRealTimers()
  vi.clearAllMocks()
})

function render(types: DocumentType[]) {
  act(() => {
    root.render(
      <CommonDocumentModal
        open
        onClose={() => {}}
        vehicleCount={3}
        documentTypes={types}
        onUpload={(file, typeId, expiry) => onUpload(file, typeId, expiry)}
      />,
    )
  })
}

/** El panel de un `Modal` (no lleva rol): el que contiene su título. */
function modalBody(): HTMLElement {
  const title = [...document.body.querySelectorAll('h1,h2,h3')].find(
    (h) => h.textContent === 'Documento común',
  )
  return title?.parentElement?.parentElement?.parentElement as HTMLElement
}

function button(text: string): HTMLButtonElement {
  const b = [...document.body.querySelectorAll('button')].find((x) =>
    (x.textContent ?? '').includes(text),
  )
  if (!b) {
    throw new Error(`No hay botón «${text}»`)
  }
  return b
}

async function pickFile() {
  const input = document.body.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement
  const file = new File(['x'], 'doc.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  return file
}

async function chooseType(id: string) {
  const select = document.body.querySelector('select') as HTMLSelectElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLSelectElement.prototype,
      'value',
    )?.set?.call(select, id)
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

async function submit() {
  await act(async () => {
    button('Subir y aplicar a todos').click()
  })
}

describe('un tipo que no vence', () => {
  it('el diálogo es el de siempre: sin fechas, y sube sin vencimiento', async () => {
    render([PLAIN, WITH_DAYS])
    expect(modalBody().textContent).not.toContain('Vence el')
    expect(modalBody().textContent).not.toContain('Emitido el')
    expect(modalBody().innerHTML).toMatchInlineSnapshot(
      `"<div class="flex shrink-0 items-center justify-between gap-4 border-b border-(--color-line) p-4"><div class="min-w-0"><h2 class="truncate font-semibold">Documento común</h2></div><button type="button" class="btn btn-ghost btn-sm" aria-label="Cerrar"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg></button></div><div class="min-h-0 flex-1 overflow-y-auto p-4"><div class="space-y-3"><p class="text-sm text-(--color-ink-soft)">Se sube una sola vez y queda registrado en los 3 vehículo(s) activos.</p><div><label class="label">Tipo de documento *</label><select class="select"><option value="" disabled="">Elegir tipo…</option><option value="plain">Bill of Lading</option><option value="days">Póliza</option></select></div><div><label class="label">Archivo *</label><input accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif" class="text-sm" type="file"></div><div class="flex gap-2 border-t border-(--color-line) pt-3"><button type="button" class="btn btn-copper btn-sm"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-upload" aria-hidden="true"><path d="M12 3v12"></path><path d="m17 8-5-5-5 5"></path><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path></svg>Subir y aplicar a todos</button><button type="button" class="btn btn-ghost btn-sm">Cancelar</button></div></div></div>"`,
    )

    const file = await pickFile()
    await submit()
    expect(onUpload).toHaveBeenCalledWith(file, 'plain', null)
  })
})

describe('un tipo que vence', () => {
  it('con vigencia sugerida: «Vence el» viene prellenado con hoy + los días y se escribe en la subida', async () => {
    render([WITH_DAYS])
    expect(modalBody().textContent).toContain('Vence el *')
    expect(modalBody().textContent).toContain('Emitido el (opcional)')
    expect(modalBody().textContent).toContain('8 oct 2027')

    const file = await pickFile()
    await submit()
    expect(onUpload).toHaveBeenCalledWith(file, 'days', {
      expiresOn: '2027-10-08',
      issuedOn: null,
    })
  })

  it('sin vigencia sugerida: «Vence el» queda vacío y es obligatorio', async () => {
    render([NO_DAYS])
    expect(modalBody().textContent).toContain('Elegí la fecha')

    await pickFile()
    await submit()
    expect(modalBody().textContent).toContain(
      'Cargá la fecha de vencimiento: este tipo de documento vence.',
    )
    expect(onUpload).not.toHaveBeenCalled()
  })

  it('al cambiar de tipo, los campos aparecen y desaparecen, y la fecha sigue al tipo elegido', async () => {
    render([PLAIN, WITH_DAYS, NO_DAYS])
    expect(modalBody().textContent).not.toContain('Vence el')

    await chooseType('days')
    expect(modalBody().textContent).toContain('8 oct 2027')

    await chooseType('nodays')
    expect(modalBody().textContent).not.toContain('8 oct 2027')
    expect(modalBody().textContent).toContain('Elegí la fecha')

    await chooseType('plain')
    expect(modalBody().textContent).not.toContain('Vence el')
  })

  it('si la subida falla, muestra el error y no cierra', async () => {
    onUpload.mockResolvedValueOnce({ error: 'new row violates RLS' })
    render([WITH_DAYS])
    await pickFile()
    await submit()
    expect(modalBody().textContent).toContain('new row violates RLS')
  })
})
