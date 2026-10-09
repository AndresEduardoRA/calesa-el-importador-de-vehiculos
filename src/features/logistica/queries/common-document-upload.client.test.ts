import { beforeEach, describe, expect, it, vi } from 'vitest'

const upload = vi.fn(async (..._args: unknown[]) => ({ error: null }))
const remove = vi.fn(async (..._args: unknown[]) => ({ error: null }))
const insert = vi.fn(
  async (..._args: unknown[]) => ({ error: null }) as { error: unknown },
)

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    storage: { from: () => ({ upload, remove }) },
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert }),
  }),
}))

import { uploadCommonDocument } from './common-document-upload.client'

const file = new File(['x'], 'bl.pdf', { type: 'application/pdf' })
const base = {
  pathPrefix: 'shipments/ref/R1',
  vehicleIds: ['v1', 'v2', 'v3'],
  documentTypeId: 't1',
  file,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('uploadCommonDocument: las fechas de un tipo que vence', () => {
  it('las mismas fechas en TODAS las filas, que apuntan al mismo objeto', async () => {
    const res = await uploadCommonDocument({
      ...base,
      expiry: { expiresOn: '2027-10-08', issuedOn: '2026-10-01' },
    })
    expect(res).toEqual({})
    const rows = insert.mock.calls[0]?.[0] as Record<string, unknown>[]
    expect(rows).toHaveLength(3)
    expect(new Set(rows.map((r) => r.expires_on))).toEqual(
      new Set(['2027-10-08']),
    )
    expect(new Set(rows.map((r) => r.issued_at))).toEqual(
      new Set(['2026-10-01']),
    )
    expect(new Set(rows.map((r) => r.storage_path)).size).toBe(1)
  })

  it('sin «Emitido el», no escribe issued_at', async () => {
    await uploadCommonDocument({
      ...base,
      expiry: { expiresOn: '2027-10-08', issuedOn: null },
    })
    const rows = insert.mock.calls[0]?.[0] as Record<string, unknown>[]
    expect(rows.every((r) => 'expires_on' in r && !('issued_at' in r))).toBe(
      true,
    )
  })

  it('un tipo que no vence: las filas salen exactamente como antes, sin columnas de fecha', async () => {
    await uploadCommonDocument(base)
    const rows = insert.mock.calls[0]?.[0] as Record<string, unknown>[]
    expect(rows[0]).toEqual({
      vehicle_id: 'v1',
      document_type_id: 't1',
      status: 'uploaded',
      storage_path: expect.stringMatching(/^shipments\/ref\/R1\/\d+-bl\.pdf$/),
      filename: 'bl.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1,
      uploaded_by: 'u1',
    })
  })

  it('si el INSERT falla, borra el objeto y devuelve el error', async () => {
    insert.mockResolvedValueOnce({ error: { message: 'permission denied' } })
    const res = await uploadCommonDocument({
      ...base,
      expiry: { expiresOn: '2027-10-08', issuedOn: null },
    })
    expect(res).toEqual({ error: 'permission denied' })
    const uploadedPath = upload.mock.calls[0]?.[0]
    expect(remove).toHaveBeenCalledWith([uploadedPath])
  })

  it('el CHECK de la fecha se dice como se lee', async () => {
    insert.mockResolvedValueOnce({
      error: { message: 'violates "vehicle_documents_expires_on_check"' },
    })
    const res = await uploadCommonDocument({
      ...base,
      expiry: { expiresOn: '2026-09-01', issuedOn: '2026-10-01' },
    })
    expect(res.error).toBe(
      'El vencimiento no puede ser anterior a la fecha de emisión del documento.',
    )
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
