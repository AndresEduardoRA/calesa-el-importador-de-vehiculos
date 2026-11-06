import { describe, expect, it } from 'vitest'
import { buildEditorQuote } from '@/features/cotizaciones/lib/build-editor-quote'
import type { QuoteForShare } from '@/features/cotizaciones/queries/quote-for-share'

/** Compartir en `/compartir/[id]` para una Compra dealer USA (docs/catalogo-dealer.md §5). */

function dealerQuote(over: Record<string, unknown> = {}): QuoteForShare {
  return {
    id: 'q1',
    import_source: 'dealer',
    title: 'Corolla para Ana',
    exchange_mode: 'blue',
    computed_total_usd: 100,
    computed_total_usd_blue: 110,
    china_snapshot: null,
    vehicle: null,
    catalog: null,
    office: null,
    officeImages: null,
    dealerCover: null,
    dealerImages: null,
    dealer_vehicle_id: null,
    catalog_vehicle_id: null,
    office_vehicle_id: null,
    ...over,
  } as unknown as QuoteForShare
}

describe('buildEditorQuote · dealer', () => {
  it('con ficha: todas las fotos en el orden de la ficha, y su nombre y año', () => {
    const editor = buildEditorQuote(
      dealerQuote({
        dealer_vehicle_id: 'f1',
        dealerCover: { title: 'Toyota Corolla 2019', year: 2019, images: [] },
        dealerImages: {
          images: [
            { url: 'c.webp', sort_order: 2 },
            { url: '', sort_order: 1 },
            { url: 'a.webp', sort_order: 0 },
          ],
        },
      }),
      { seesTrash: false },
    )
    expect(editor.photos).toEqual(['a.webp', 'c.webp'])
    expect(editor.vehicleName).toBe('Toyota Corolla 2019')
    expect(editor.year).toBe(2019)
    expect(editor.title).toBe('Corolla para Ana')
    expect(editor.lot).toBeNull()
  })

  it('sin ficha: el estado vacío de siempre (sin fotos, el título del asesor)', () => {
    const editor = buildEditorQuote(dealerQuote(), { seesTrash: true })
    expect(editor.photos).toEqual([])
    expect(editor.vehicleName).toBeNull()
    expect(editor.year).toBeNull()
  })

  it('una ficha archivada sin fotos no inventa ninguna', () => {
    const editor = buildEditorQuote(
      dealerQuote({
        dealer_vehicle_id: 'f1',
        dealerCover: { title: 'Archivada', year: null, images: [] },
        dealerImages: { images: [] },
      }),
      { seesTrash: false },
    )
    expect(editor.photos).toEqual([])
    expect(editor.vehicleName).toBe('Archivada')
  })

  it('el editor no recibe nada de la ficha fuera de nombre, año y fotos', () => {
    const editor = buildEditorQuote(
      dealerQuote({
        dealerCover: { title: 'X', year: 2020, images: [] },
        dealerImages: { images: [{ url: 'a.webp', sort_order: 0 }] },
        // Aunque alguien ampliara el select por error, `buildEditorQuote` no lo copia al editor.
        dealer_name: 'Dealer Secreto',
        vin: '1HGBH41JXMN109186',
        dealer_price_usd: 12345,
        dealer_price_new_usd: 23456,
        dealer_price_used_usd: 34567,
      }),
      { seesTrash: false },
    )
    const out = JSON.stringify(editor)
    expect(out).not.toContain('Dealer Secreto')
    expect(out).not.toContain('1HGBH41JXMN109186')
    expect(out).not.toContain('12345')
    expect(out).not.toContain('23456')
    expect(out).not.toContain('34567')
  })
})
