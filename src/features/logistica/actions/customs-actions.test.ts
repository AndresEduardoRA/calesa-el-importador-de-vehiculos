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
import { TRIBUTOS_EXPENSE_CATEGORY_ID } from '../lib/tax-payment'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

const fields = {
  expenseCategoryId: TRIBUTOS_EXPENSE_CATEGORY_ID,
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
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-1' } },
        }),
      },
      from: vi.fn((table: string) => {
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
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-1' } },
        }),
      },
      from: vi.fn((table: string) => {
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

  it('borra varias declaraciones en una sola mutación', async () => {
    const select = vi.fn().mockResolvedValue({
      data: [{ id: 'declaration-1' }, { id: 'declaration-2' }],
      error: null,
    })
    const byIds = vi.fn().mockReturnValue({ select })
    const remove = vi.fn().mockReturnValue({ in: byIds })
    const supabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-1' } },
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
