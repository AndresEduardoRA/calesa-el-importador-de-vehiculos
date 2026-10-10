import { describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import {
  deleteCustomsDeclarations,
  registerCustomsTaxPayment,
} from './customs-actions'
type FakeSupabase = Awaited<ReturnType<typeof createClient>>

/** La categoría y el tipo marcados «Se usa como» (H13): ya no hay ids fijos. */
const TAX_CATEGORY_ID = 'category-tributos'
const RECEIPT_TYPE_ID = 'doctype-comprobante'

/** `from(<catálogo>).select('id').eq('purpose_key', …).maybeSingle()` con la marca dada. */
function marked(id: string | null) {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        maybeSingle: vi
          .fn()
          .mockResolvedValue({ data: id ? { id } : null, error: null }),
      }),
    }),
  }
}

const fields = {
  expenseCategoryId: TAX_CATEGORY_ID,
  contactCompanyId: 'company-1',
  currency: 'usd' as const,
  exchangeRateApplied: null,
  expenseDate: '2026-09-23',
  targetTotal: 100,
}

const rows = [{ vehicleId: 'vehicle-1', amount: 100 }]

describe('customs-actions', () => {
  it('registra el pago con comprobante aunque el tipo documental fijo ya no exista', async () => {
    const documentSelect = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: '23503',
        message:
          'insert or update on table "vehicle_documents" violates foreign key constraint "vehicle_documents_document_type_id_fkey"',
      },
    })
    const documentInsert = vi.fn().mockReturnValue({ select: documentSelect })
    const expenseInsert = vi.fn().mockResolvedValue({ error: null })
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => {
        if (table === 'expense_categories') {
          return marked(TAX_CATEGORY_ID)
        }
        if (table === 'document_types') {
          return marked(RECEIPT_TYPE_ID)
        }
        if (table === 'vehicle_documents') {
          return { insert: documentInsert }
        }
        if (table === 'vehicle_expenses') {
          return { insert: expenseInsert }
        }
        throw new Error(`Tabla inesperada: ${table}`)
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await registerCustomsTaxPayment(
      'declaration-1',
      'DUI-1',
      fields,
      rows,
      'customs/declaration-1/receipt.pdf',
      { name: 'receipt.pdf', mimeType: 'application/pdf', size: 1234 },
    )

    expect(result).toEqual({ ok: true })
    expect(expenseInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        vehicle_id: 'vehicle-1',
        receipt_storage_path: 'customs/declaration-1/receipt.pdf',
      }),
    ])
  })

  it('no oculta errores documentales distintos de la FK del tipo borrado', async () => {
    const documentSelect = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'Sin permiso documental' },
    })
    const documentInsert = vi.fn().mockReturnValue({ select: documentSelect })
    const expenseInsert = vi.fn()
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => {
        if (table === 'expense_categories') {
          return marked(TAX_CATEGORY_ID)
        }
        if (table === 'document_types') {
          return marked(RECEIPT_TYPE_ID)
        }
        if (table === 'vehicle_documents') {
          return { insert: documentInsert }
        }
        if (table === 'vehicle_expenses') {
          return { insert: expenseInsert }
        }
        throw new Error(`Tabla inesperada: ${table}`)
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await registerCustomsTaxPayment(
      'declaration-1',
      'DUI-1',
      fields,
      rows,
      'customs/declaration-1/receipt.pdf',
      { name: 'receipt.pdf', mimeType: 'application/pdf', size: 1234 },
    )

    expect(result).toEqual({
      error: 'Sin permiso documental',
      orphanPath: 'customs/declaration-1/receipt.pdf',
    })
    expect(expenseInsert).not.toHaveBeenCalled()
  })

  it('sin ninguna categoría marcada como tributos no registra nada y dice dónde marcarla', async () => {
    const expenseInsert = vi.fn()
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => {
        if (table === 'expense_categories') {
          return marked(null)
        }
        if (table === 'document_types') {
          return marked(RECEIPT_TYPE_ID)
        }
        return { insert: expenseInsert }
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await registerCustomsTaxPayment(
      'declaration-1',
      'DUI-1',
      fields,
      rows,
      null,
      null,
    )

    expect(result).toEqual({
      error: expect.stringContaining('Categorías de gasto'),
    })
    expect(expenseInsert).not.toHaveBeenCalled()
  })

  it('rechaza una categoría que no es la marcada como tributos', async () => {
    const expenseInsert = vi.fn()
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => {
        if (table === 'expense_categories') {
          return marked(TAX_CATEGORY_ID)
        }
        if (table === 'document_types') {
          return marked(RECEIPT_TYPE_ID)
        }
        return { insert: expenseInsert }
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await registerCustomsTaxPayment(
      'declaration-1',
      'DUI-1',
      { ...fields, expenseCategoryId: 'otra-categoria' },
      rows,
      null,
      null,
    )

    expect(result).toEqual({
      error: 'Esta acción registra solo tributos aduaneros.',
    })
    expect(expenseInsert).not.toHaveBeenCalled()
  })

  it('sin tipo marcado como comprobante registra el pago con el archivo en el gasto, sin copia documental', async () => {
    const documentInsert = vi.fn()
    const expenseInsert = vi.fn().mockResolvedValue({ error: null })
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn((table: string) => {
        if (table === 'expense_categories') {
          return marked(TAX_CATEGORY_ID)
        }
        if (table === 'document_types') {
          return marked(null)
        }
        if (table === 'vehicle_documents') {
          return { insert: documentInsert }
        }
        return { insert: expenseInsert }
      }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await registerCustomsTaxPayment(
      'declaration-1',
      'DUI-1',
      fields,
      rows,
      'customs/declaration-1/receipt.pdf',
      { name: 'receipt.pdf', mimeType: 'application/pdf', size: 1234 },
    )

    expect(result).toEqual({ ok: true })
    expect(documentInsert).not.toHaveBeenCalled()
    expect(expenseInsert).toHaveBeenCalledWith([
      expect.objectContaining({
        receipt_storage_path: 'customs/declaration-1/receipt.pdf',
      }),
    ])
  })

  it('borra varias declaraciones en una sola mutación', async () => {
    const select = vi.fn().mockResolvedValue({
      data: [{ id: 'declaration-1' }, { id: 'declaration-2' }],
      error: null,
    })
    const byIds = vi.fn().mockReturnValue({ select })
    const remove = vi.fn().mockReturnValue({ in: byIds })
    const supabase = {
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: { claims: { sub: 'user-1' } },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({ delete: remove }),
    } as unknown as FakeSupabase
    vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

    const result = await deleteCustomsDeclarations([
      'declaration-1',
      'declaration-2',
    ])

    expect(byIds).toHaveBeenCalledWith('id', ['declaration-1', 'declaration-2'])
    expect(result).toEqual({ ok: true, deletedCount: 2 })
  })
})
