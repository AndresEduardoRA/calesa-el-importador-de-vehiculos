import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Las cuatro capas contra archivos huérfanos aplicadas a la subida de documentos
 * de repuestos (.claude/rules/imagenes.md, «Imágenes subidas por el usuario»; migración
 * 20261002290000). Se prueba la CONDUCTA con un cliente de Supabase simulado: qué
 * se sube, qué fila se escribe y —lo importante— cuándo se borra el objeto.
 */

const upload = vi.fn()
const remove = vi.fn()
const insert = vi.fn()
const rpc = vi.fn()
const update = vi.fn()

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    storage: { from: () => ({ upload, remove }) },
    from: () => ({
      insert,
      update: (...args: unknown[]) => {
        update(...args)
        return { eq: () => ({ select: () => updateResult() }) }
      },
    }),
    rpc,
  }),
}))

let updateResult: () => Promise<{ data: unknown; error: unknown }>

import {
  deletePartDocument,
  setPartDocumentStatus,
  uploadPartDocument,
} from './item-documents.client'

function pdf(
  name = 'Factura.pdf',
  type = 'application/pdf',
  size = 1234,
): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

const INPUT = { projectId: 'p1', itemId: 'i1', documentTypeId: 't1' }

beforeEach(() => {
  vi.clearAllMocks()
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
  insert.mockResolvedValue({ error: null })
  rpc.mockResolvedValue({ data: 0, error: null })
  updateResult = async () => ({ data: [{ id: 'd1' }], error: null })
})

describe('uploadPartDocument', () => {
  it('sube a parts/{proyecto}/{ítem}/… y registra la fila con el archivo; no manda quién lo subió (lo pone la base)', async () => {
    const result = await uploadPartDocument({ ...INPUT, file: pdf() })
    expect(result).toEqual({})

    const [path, , opts] = upload.mock.calls[0] as [string, File, object]
    expect(path).toMatch(/^parts\/p1\/i1\/[0-9a-f-]{36}-Factura\.pdf$/)
    expect(opts).toMatchObject({
      upsert: false,
      contentType: 'application/pdf',
    })

    expect(insert).toHaveBeenCalledWith({
      item_id: 'i1',
      document_type_id: 't1',
      status: 'uploaded',
      storage_path: path,
      filename: 'Factura.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1234,
    })
    expect(Object.keys(insert.mock.calls[0]![0] as object)).not.toContain(
      'uploaded_by',
    )
    expect(remove).not.toHaveBeenCalled()
  })

  it('dos subidas del mismo archivo no comparten objeto (un uuid en el nombre)', async () => {
    await uploadPartDocument({ ...INPUT, file: pdf() })
    await uploadPartDocument({ ...INPUT, file: pdf() })
    expect(upload.mock.calls[0]![0]).not.toBe(upload.mock.calls[1]![0])
  })

  it('rechaza un archivo inválido SIN tocar la red', async () => {
    const zip = await uploadPartDocument({
      ...INPUT,
      file: pdf('x.zip', 'application/zip'),
    })
    expect(zip.error).toMatch(/Formato no admitido/)
    const big = await uploadPartDocument({
      ...INPUT,
      file: pdf('x.pdf', 'application/pdf', 30 * 1024 * 1024),
    })
    expect(big.error).toMatch(/20 MB/)
    const wrong = await uploadPartDocument({
      ...INPUT,
      file: pdf('x.jpg', 'image/jpeg'),
      requirement: { allowedMimeTypes: ['application/pdf'] },
    })
    expect(wrong.error).toBe('Este documento pide PDF.')
    expect(upload).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })

  it('si el objeto no sube, no se escribe ninguna fila', async () => {
    upload.mockResolvedValue({ error: { message: 'Bucket caído' } })
    const result = await uploadPartDocument({ ...INPUT, file: pdf() })
    expect(result).toEqual({ error: 'Bucket caído' })
    expect(insert).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  describe('capas 2 y 3: la fila falla DESPUÉS de subir', () => {
    beforeEach(() => {
      insert.mockResolvedValue({
        error: { message: 'new row violates row-level security policy' },
      })
    })

    it('el objeto lo referencia 0 filas → se borra (rollback)', async () => {
      rpc.mockResolvedValue({ data: 0, error: null })
      const result = await uploadPartDocument({ ...INPUT, file: pdf() })
      expect(result.error).toMatch(/row-level security/)
      const path = upload.mock.calls[0]![0] as string
      expect(rpc).toHaveBeenCalledWith('storage_object_refcount', {
        p_bucket: 'vehicle-files',
        p_path: path,
      })
      expect(remove).toHaveBeenCalledWith([path])
    })

    it('si la base cuenta una referencia (la fila SÍ se escribió y se perdió la respuesta), el objeto se queda', async () => {
      rpc.mockResolvedValue({ data: 1, error: null })
      await uploadPartDocument({ ...INPUT, file: pdf() })
      expect(remove).not.toHaveBeenCalled()
    })

    it('si no se pudo contar, el objeto se queda: desconocido no es cero', async () => {
      rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } })
      await uploadPartDocument({ ...INPUT, file: pdf() })
      expect(remove).not.toHaveBeenCalled()
      rpc.mockResolvedValue({ data: '0', error: null })
      await uploadPartDocument({ ...INPUT, file: pdf() })
      expect(remove).not.toHaveBeenCalled()
    })
  })
})

describe('revisar y borrar', () => {
  it('aprobar manda sólo el estado (reviewed_by lo sella la base)', async () => {
    expect(await setPartDocumentStatus('d1', 'approved')).toEqual({})
    expect(update).toHaveBeenCalledWith({ status: 'approved' })
  })

  it('sin permiso la RLS filtra la fila y el UPDATE no falla: se avisa en vez de mentir', async () => {
    updateResult = async () => ({ data: [], error: null })
    const result = await setPartDocumentStatus('d1', 'rejected')
    expect(result.error).toMatch(/No tenés permiso/)
  })

  it('un error de la base se devuelve tal cual', async () => {
    updateResult = async () => ({ data: null, error: { message: 'boom' } })
    expect(await setPartDocumentStatus('d1', 'approved')).toEqual({
      error: 'boom',
    })
  })

  it('borrar es la RPC suave: no toca Storage', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    expect(await deletePartDocument('d1')).toEqual({})
    expect(rpc).toHaveBeenCalledWith('delete_part_item_document', {
      p_document_id: 'd1',
    })
    expect(remove).not.toHaveBeenCalled()
    rpc.mockResolvedValue({
      data: null,
      error: { message: 'No tenés permiso' },
    })
    expect(await deletePartDocument('d1')).toEqual({
      error: 'No tenés permiso',
    })
  })
})
