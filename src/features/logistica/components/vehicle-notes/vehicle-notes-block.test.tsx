// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  TimelineDocument,
  TimelineEntry,
  TimelineLooseNote,
  TimelineMove,
  TimelineNoteData,
} from '../../lib/vehicle-timeline'

/**
 * El bloc de notas del vehículo (S2): qué se pinta por cada tipo de entrada, qué botones salen
 * (sólo en la nota propia), y qué pasa en pantalla según salga el guardado — sobre todo cuando
 * la nota SÍ se guardó pero un archivo falló.
 *
 * Se mockean las actions y la orquestación de subida: lo que se prueba es la pantalla. Lo que
 * decide la base (autoría, tope, papelera) lo miden `vehicle-notes.sql-parity.test.ts` y el e2e.
 */

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const saveNoteWithFiles = vi.fn()
const attachFilesToNote = vi.fn()
vi.mock('../../queries/vehicle-note-files.client', () => ({
  saveNoteWithFiles: (args: unknown) => saveNoteWithFiles(args),
  attachFilesToNote: (args: unknown) => attachFilesToNote(args),
}))
const updateVehicleNote = vi.fn()
const deleteVehicleNote = vi.fn()
vi.mock('../../actions/vehicle-note-actions', () => ({
  updateVehicleNote: (args: unknown) => updateVehicleNote(args),
  deleteVehicleNote: (id: string) => deleteVehicleNote(id),
}))
vi.mock('@/features/vehiculos/queries/vehicle-documents.client', () => ({
  validateVehicleDocumentFile: (file: File) =>
    file.name.endsWith('.exe') ? 'Formato no admitido.' : null,
}))

import { VehicleNotesBlock } from './vehicle-notes-block'

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const VEHICLE = 'veh-1'
const TYPES = [
  { id: 't1', name: 'Factura' },
  { id: 't2', name: 'DUI' },
]

function noteData(over: Partial<TimelineNoteData> = {}): TimelineNoteData {
  return {
    id: 'n1',
    body: 'Texto de la nota',
    authorId: 'u1',
    authorName: 'Ana',
    createdAt: '2026-10-05T15:00:00Z',
    editedAt: null,
    mine: true,
    documents: [],
    ...over,
  }
}

const loose = (over: Partial<TimelineLooseNote> = {}): TimelineLooseNote => ({
  kind: 'note',
  at: '2026-10-05T15:00:00Z',
  phaseName: 'En puerto',
  ...noteData(),
  ...over,
})

const move = (over: Partial<TimelineMove> = {}): TimelineMove => ({
  kind: 'move',
  id: 'm1',
  at: '2026-10-04T15:00:00Z',
  fromName: 'En subasta',
  toName: 'En puerto',
  authorName: 'Ana',
  note: null,
  ...over,
})

const doc = (over: Partial<TimelineDocument> = {}): TimelineDocument => ({
  id: 'd1',
  filename: 'factura.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 10,
  status: 'uploaded',
  storagePath: 'v/1-factura.pdf',
  documentTypeName: 'Factura',
  createdAt: '2026-10-05T15:00:00Z',
  ...over,
})

describe('VehicleNotesBlock', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    for (const fn of [
      refresh,
      saveNoteWithFiles,
      attachFilesToNote,
      updateVehicleNote,
      deleteVehicleNote,
    ]) {
      fn.mockReset()
    }
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function render(
    entries: TimelineEntry[],
    over: {
      canWrite?: boolean
      canAttach?: boolean
      documentUrls?: Record<string, string | null>
    } = {},
  ) {
    act(() => {
      root.render(
        <VehicleNotesBlock
          vehicleId={VEHICLE}
          entries={entries}
          documentTypes={TYPES}
          documentUrls={over.documentUrls ?? {}}
          canWrite={over.canWrite ?? true}
          canAttach={over.canAttach ?? true}
        />,
      )
    })
  }

  const text = () => container.textContent ?? ''
  const button = (name: string | RegExp) =>
    Array.from(document.body.querySelectorAll('button')).find((b) => {
      const t = b.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      return typeof name === 'string' ? t === name : name.test(t)
    })
  const buttons = (name: RegExp) =>
    Array.from(document.body.querySelectorAll('button')).filter((b) =>
      name.test(b.textContent ?? ''),
    )

  async function click(el: Element | undefined | null) {
    expect(el, 'elemento a tocar').toBeTruthy()
    await act(async () => (el as HTMLElement).click())
  }

  function type(el: HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )!.set!
    act(() => {
      setter.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  const composeField = () =>
    document.body.querySelector<HTMLTextAreaElement>(
      'form[aria-label="Agregar una nota"] textarea',
    )!

  describe('las entradas', () => {
    it('un cambio de fase dice «De → A», cuándo y quién, y sin nota no lleva texto debajo', () => {
      render([move()])
      expect(text()).toContain('En subasta → En puerto')
      expect(text()).toContain('Ana')
      expect(text()).toContain('04 oct 2026')
      expect(document.body.querySelector('p')).toBeNull()
    })

    it('la primera entrada al flujo no tiene origen: «Entró a …»', () => {
      render([move({ fromName: null })])
      expect(text()).toContain('Entró a En puerto')
    })

    it('la nota editable de un cambio de fase se ve debajo, con Editar y Borrar si es mía', () => {
      render([
        move({ note: { kind: 'editable', note: noteData({ body: 'Salió' }) } }),
      ])
      expect(text()).toContain('Salió')
      expect(button(/Editar/)).toBeTruthy()
      expect(button(/Borrar/)).toBeTruthy()
    })

    it('la nota del historial es de sólo lectura: se nota que no se edita y no tiene botones', () => {
      render([
        move({
          note: {
            kind: 'readonly',
            body: 'Cambio automático al vencer la subasta',
          },
        }),
      ])
      expect(text()).toContain('Cambio automático al vencer la subasta')
      expect(text()).toContain('Nota del historial: no se edita')
      expect(buttons(/Editar|Borrar/)).toHaveLength(0)
    })

    it('una nota suelta dice autor, fecha, la fase en la que estaba y el texto', () => {
      render([loose()])
      expect(text()).toContain('Ana')
      expect(text()).toContain('05 oct 2026')
      expect(text()).toContain('En la fase «En puerto»')
      expect(text()).toContain('Texto de la nota')
    })

    it('una nota de antes de que el vehículo entrara al flujo lo dice', () => {
      render([loose({ phaseName: null })])
      expect(text()).toContain('Antes de entrar al flujo')
    })

    it('una nota editada dice «editada» con la fecha', () => {
      render([loose({ editedAt: '2026-10-06T15:00:00Z' })])
      expect(text()).toContain('editada 06 oct 2026')
    })

    it('las entradas salen en el orden recibido (ya viene resuelto: lo más nuevo arriba)', () => {
      render([
        loose({ id: 'n2', body: 'Segunda' }),
        move(),
        loose({ id: 'n3', body: 'Primera', phaseName: null }),
      ])
      const t = text()
      expect(t.indexOf('Segunda')).toBeLessThan(
        t.indexOf('En subasta → En puerto'),
      )
      expect(t.indexOf('En subasta → En puerto')).toBeLessThan(
        t.indexOf('Primera'),
      )
    })
  })

  describe('Editar y Borrar sólo en la nota propia', () => {
    it('la nota de otra persona no muestra ningún botón', () => {
      render([loose({ mine: false, authorName: 'Beto' })])
      expect(text()).toContain('Beto')
      expect(buttons(/Editar|Borrar/)).toHaveLength(0)
    })

    it('la propia muestra los dos, también en una mezcla con la de otro', () => {
      render([loose({ id: 'a', mine: true }), loose({ id: 'b', mine: false })])
      expect(buttons(/Editar/)).toHaveLength(1)
      expect(buttons(/Borrar/)).toHaveLength(1)
    })
  })

  describe('documentos de la nota', () => {
    it('nombre con enlace a la URL ya firmada, tipo y estado', () => {
      render(
        [
          loose({
            documents: [
              doc(),
              doc({
                id: 'd2',
                filename: 'dui.pdf',
                documentTypeName: 'DUI',
                status: 'approved',
              }),
            ],
          }),
        ],
        { documentUrls: { d1: 'https://files.test/f.pdf', d2: null } },
      )
      const link = document.body.querySelector<HTMLAnchorElement>(
        'a[href="https://files.test/f.pdf"]',
      )
      expect(link?.textContent).toContain('factura.pdf')
      expect(link?.target).toBe('_blank')
      expect(link?.rel).toContain('noopener')
      expect(text()).toContain('Por revisar')
      expect(text()).toContain('Aprobado')
      // Sin URL el nombre queda como texto, sin enlace.
      expect(text()).toContain('dui.pdf')
      expect(document.body.querySelectorAll('a')).toHaveLength(1)
    })
  })

  describe('el formulario de nota nueva', () => {
    it('sin permiso de escribir no hay formulario; sin permiso de adjuntar, no hay «Adjuntar archivo»', () => {
      render([loose()], { canWrite: false })
      expect(document.body.querySelector('form')).toBeNull()

      act(() => root.unmount())
      root = createRoot(container)
      render([loose()], { canAttach: false })
      expect(composeField()).toBeTruthy()
      expect(button(/Adjuntar archivo/)).toBeUndefined()
    })

    it('con permiso hay «Adjuntar archivo»', () => {
      render([])
      expect(button(/Adjuntar archivo/)).toBeTruthy()
    })

    it('el estado vacío dice qué es esto y, con permiso, invita a escribir', () => {
      render([])
      expect(text()).toContain('Todavía no hay nada en la bitácora')
      expect(text()).toContain('Escribí la primera arriba')
      act(() => root.unmount())
      root = createRoot(container)
      render([], { canWrite: false })
      expect(text()).toContain('Todavía no hay nada en la bitácora')
      expect(text()).not.toContain('Escribí la primera')
    })

    it('el campo tiene el tope de 2000 y un contador que cuenta', () => {
      render([])
      const field = composeField()
      expect(field.getAttribute('maxlength')).toBe('2000')
      expect(text()).toContain('0 / 2000')
      type(field, 'hola')
      expect(text()).toContain('4 / 2000')
    })

    it('vacía o sólo espacios y saltos de línea: no guarda y lo dice', async () => {
      render([])
      await click(button('Guardar nota'))
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'Escribí la nota.',
      )
      type(composeField(), ' \n\t  \n')
      await click(button('Guardar nota'))
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'Escribí la nota.',
      )
      expect(saveNoteWithFiles).not.toHaveBeenCalled()
    })

    it('guarda con el texto y sin archivos, limpia el campo y no refresca (la action revalida)', async () => {
      saveNoteWithFiles.mockResolvedValue({
        noteId: 'n9',
        attached: 0,
        error: null,
      })
      render([])
      type(composeField(), 'Llamé a la naviera')
      await click(button('Guardar nota'))

      expect(saveNoteWithFiles).toHaveBeenCalledWith({
        vehicleId: VEHICLE,
        body: 'Llamé a la naviera',
        files: [],
      })
      expect(composeField().value).toBe('')
      // Éxito: la action de la nota revalida; no hay un segundo render.
      expect(refresh).not.toHaveBeenCalled()
    })

    it('NO se guardó nada (sin noteId): el texto se conserva y el error se ve', async () => {
      saveNoteWithFiles.mockResolvedValue({
        noteId: null,
        attached: 0,
        error: 'El vehículo no existe o está en la papelera.',
      })
      render([])
      type(composeField(), 'Texto que no se puede perder')
      await click(button('Guardar nota'))

      expect(composeField().value).toBe('Texto que no se puede perder')
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'El vehículo no existe o está en la papelera.',
      )
      expect(refresh).not.toHaveBeenCalled()
    })

    it('la nota SÍ se guardó pero un archivo falló: se limpia el campo (no se guarda dos veces), el error se ve y la lista se lee de nuevo', async () => {
      saveNoteWithFiles.mockResolvedValue({
        noteId: 'n9',
        attached: 0,
        error:
          'La nota se guardó, pero no se pudo subir «virus.exe» (Formato no admitido).',
      })
      render([])
      type(composeField(), 'Nota con adjunto malo')
      await click(button('Guardar nota'))

      expect(composeField().value).toBe('')
      expect(
        document.body.querySelector('[role="alert"]')?.textContent,
      ).toContain('La nota se guardó, pero no se pudo subir «virus.exe»')
      expect(refresh).toHaveBeenCalledTimes(1)
      // Guardar otra vez, sin escribir nada, no manda la misma nota de nuevo.
      await click(button('Guardar nota'))
      expect(saveNoteWithFiles).toHaveBeenCalledTimes(1)
    })

    it('un doble clic mientras guarda no manda dos veces', async () => {
      let resolve!: (v: unknown) => void
      saveNoteWithFiles.mockReturnValue(new Promise((r) => (resolve = r)))
      render([])
      type(composeField(), 'Una sola vez')
      const save = button('Guardar nota')!
      await act(async () => {
        save.click()
      })
      expect(button('Guardando…')?.disabled).toBe(true)
      await act(async () => {
        button('Guardando…')!.click()
      })
      expect(saveNoteWithFiles).toHaveBeenCalledTimes(1)
      await act(async () => resolve({ noteId: 'n', attached: 0, error: null }))
    })

    it('cada archivo pide su tipo: sin tipo no se guarda', async () => {
      render([])
      const input =
        document.body.querySelector<HTMLInputElement>('input[type="file"]')!
      type(composeField(), 'Con archivo')
      const file = new File(['x'], 'factura.pdf', { type: 'application/pdf' })
      Object.defineProperty(input, 'files', {
        value: [file],
        configurable: true,
      })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(text()).toContain('factura.pdf')
      expect(document.body.querySelector('select')).toBeTruthy()

      await click(button('Guardar nota'))
      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'Elegí el tipo de cada archivo.',
      )
      expect(saveNoteWithFiles).not.toHaveBeenCalled()
    })

    it('con el tipo elegido manda archivo y tipo a saveNoteWithFiles, y un archivo se puede quitar', async () => {
      saveNoteWithFiles.mockResolvedValue({
        noteId: 'n9',
        attached: 1,
        error: null,
      })
      render([])
      const input =
        document.body.querySelector<HTMLInputElement>('input[type="file"]')!
      type(composeField(), 'Con archivo')
      const a = new File(['x'], 'a.pdf', { type: 'application/pdf' })
      const b = new File(['y'], 'b.pdf', { type: 'application/pdf' })
      Object.defineProperty(input, 'files', {
        value: [a, b],
        configurable: true,
      })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await click(
        document.body.querySelector('button[aria-label="Quitar b.pdf"]'),
      )
      expect(text()).not.toContain('b.pdf')

      const select = document.body.querySelector<HTMLSelectElement>('select')!
      await act(async () => {
        select.value = 't2'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await click(button('Guardar nota'))
      expect(saveNoteWithFiles).toHaveBeenCalledWith({
        vehicleId: VEHICLE,
        body: 'Con archivo',
        files: [{ file: a, documentTypeId: 't2' }],
      })
    })

    it('un archivo que el bucket no acepta se avisa en su fila, sin bloquear el guardado', async () => {
      render([])
      const input =
        document.body.querySelector<HTMLInputElement>('input[type="file"]')!
      const file = new File(['x'], 'virus.exe', {
        type: 'application/x-msdownload',
      })
      Object.defineProperty(input, 'files', {
        value: [file],
        configurable: true,
      })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(text()).toContain('No se va a poder subir: Formato no admitido.')
    })
  })

  describe('editar', () => {
    it('Editar abre el formulario en el lugar con el texto y el mismo tope; Cancelar no guarda nada', async () => {
      render([loose({ body: 'Original' })])
      await click(button(/Editar/))

      const editor = document.body.querySelector<HTMLTextAreaElement>(
        'form[aria-label="Editar la nota"] textarea',
      )!
      expect(editor.value).toBe('Original')
      expect(editor.getAttribute('maxlength')).toBe('2000')
      type(editor, 'Cambiado')
      await click(button('Cancelar'))

      expect(updateVehicleNote).not.toHaveBeenCalled()
      expect(text()).toContain('Original')
      expect(
        document.body.querySelector('form[aria-label="Editar la nota"]'),
      ).toBeNull()
    })

    it('Guardar manda el texto nuevo, cierra y no refresca (la action revalida)', async () => {
      updateVehicleNote.mockResolvedValue({ ok: true })
      render([loose({ body: 'Original' })])
      await click(button(/Editar/))
      type(
        document.body.querySelector<HTMLTextAreaElement>(
          'form[aria-label="Editar la nota"] textarea',
        )!,
        'Cambiado',
      )
      await click(button('Guardar'))

      expect(updateVehicleNote).toHaveBeenCalledWith({
        noteId: 'n1',
        body: 'Cambiado',
      })
      expect(attachFilesToNote).not.toHaveBeenCalled()
      expect(
        document.body.querySelector('form[aria-label="Editar la nota"]'),
      ).toBeNull()
      expect(refresh).not.toHaveBeenCalled()
    })

    it('sin cambios, Guardar no llama a nada (no marca la nota como editada)', async () => {
      render([loose({ body: 'Original' })])
      await click(button(/Editar/))
      await click(button('Guardar'))
      expect(updateVehicleNote).not.toHaveBeenCalled()
      expect(refresh).not.toHaveBeenCalled()
    })

    it('si la action rechaza (otra pestaña ya la borró), el error se ve en el formulario y la lista se lee de nuevo', async () => {
      updateVehicleNote.mockResolvedValue({
        error: 'No se guardó: la nota ya no existe o no la escribiste vos.',
      })
      render([loose({ body: 'Original' })])
      await click(button(/Editar/))
      type(
        document.body.querySelector<HTMLTextAreaElement>(
          'form[aria-label="Editar la nota"] textarea',
        )!,
        'Cambiado',
      )
      await click(button('Guardar'))

      expect(document.body.querySelector('[role="alert"]')?.textContent).toBe(
        'No se guardó: la nota ya no existe o no la escribiste vos.',
      )
      expect(refresh).toHaveBeenCalled()
      // El formulario sigue con lo escrito.
      expect(
        document.body.querySelector<HTMLTextAreaElement>(
          'form[aria-label="Editar la nota"] textarea',
        )!.value,
      ).toBe('Cambiado')
    })

    it('se pueden agregar archivos a una nota propia: attachFilesToNote, sin tocar el texto si no cambió', async () => {
      attachFilesToNote.mockResolvedValue({
        noteId: 'n1',
        attached: 1,
        error: null,
      })
      render([loose({ body: 'Original' })])
      await click(button(/Editar/))
      const input = document.body.querySelector<HTMLInputElement>(
        'form[aria-label="Editar la nota"] input[type="file"]',
      )!
      const file = new File(['x'], 'nuevo.pdf', { type: 'application/pdf' })
      Object.defineProperty(input, 'files', {
        value: [file],
        configurable: true,
      })
      await act(async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const select = document.body.querySelector<HTMLSelectElement>(
        'form[aria-label="Editar la nota"] select',
      )!
      await act(async () => {
        select.value = 't1'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await click(button('Guardar'))

      expect(updateVehicleNote).not.toHaveBeenCalled()
      expect(attachFilesToNote).toHaveBeenCalledWith({
        vehicleId: VEHICLE,
        noteId: 'n1',
        files: [{ file, documentTypeId: 't1' }],
      })
    })

    it('no hay forma de quitar un archivo de una nota: queda fuera (se maneja desde Documentos)', async () => {
      render([loose({ documents: [doc()] })], {
        documentUrls: { d1: 'https://files.test/f.pdf' },
      })
      await click(button(/Editar/))
      expect(
        document.body.querySelector('[aria-label="Archivos de la nota"]'),
      ).toBeTruthy()
      expect(buttons(/Quitar|Desvincular|Eliminar/i)).toHaveLength(0)
    })

    it('sin permiso de adjuntar, editar no ofrece archivos', async () => {
      render([loose()], { canAttach: false })
      await click(button(/Editar/))
      expect(
        document.body.querySelector(
          'form[aria-label="Editar la nota"] input[type="file"]',
        ),
      ).toBeNull()
    })
  })

  describe('borrar', () => {
    it('pide confirmación y aclara que los archivos NO se borran; cancelar no borra', async () => {
      render([loose()])
      await click(button(/Borrar/))
      expect(document.body.textContent).toContain(
        'Los archivos que lleva NO se borran',
      )
      expect(document.body.textContent).not.toContain(
        'cambio de fase: el cambio queda sin nota',
      )
      await click(button('Cancelar'))
      expect(deleteVehicleNote).not.toHaveBeenCalled()
    })

    it('la nota de un cambio de fase avisa que el cambio queda sin nota', async () => {
      render([move({ note: { kind: 'editable', note: noteData() } })])
      await click(button(/Borrar/))
      expect(document.body.textContent).toContain('el cambio queda sin nota')
    })

    it('al confirmar borra, avisa y no refresca (la action revalida)', async () => {
      deleteVehicleNote.mockResolvedValue({ ok: true })
      render([loose()])
      await click(button(/Borrar/))
      await click(button('Borrar nota'))
      expect(deleteVehicleNote).toHaveBeenCalledWith('n1')
      expect(refresh).not.toHaveBeenCalled()
    })

    it('si la action rechaza (la borró otra pestaña), la pantalla sigue entera y se vuelve a leer', async () => {
      deleteVehicleNote.mockResolvedValue({
        error: 'No se borró: la nota ya no existe o no la escribiste vos.',
      })
      render([loose()])
      await click(button(/Borrar/))
      await click(button('Borrar nota'))
      expect(refresh).toHaveBeenCalled()
      expect(composeField()).toBeTruthy()
    })
  })
})
