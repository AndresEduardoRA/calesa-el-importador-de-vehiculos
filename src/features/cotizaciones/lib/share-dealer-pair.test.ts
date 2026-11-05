import { describe, expect, it, vi } from 'vitest'
import { buildShareDealerPair } from '@/features/cotizaciones/lib/share-dealer-pair'
import type { QuoteExportData } from '@/features/share/quote-export'
import type { ShareableQuote } from '@/features/share/quote-share'
import type { QuoteWithLinks } from '@/features/cotizaciones/types'

/**
 * Cuándo Compartir ofrece «Las dos» y cuándo abre con la cotización sola, sin selector
 * (docs/dealer-pareja.md §7). Los números del texto los prueba `dealer-share-prefill.test.ts`.
 */

const PAIR = 'pair-1'

function dealer(
  id: string,
  container: number | null,
  over: Partial<QuoteWithLinks> = {},
): QuoteWithLinks & ShareableQuote {
  return {
    id,
    import_source: 'dealer',
    dealer_pair_id: PAIR,
    dealer_container: container,
    title: 'Corolla para Ana',
    created_at: '2031-06-10T12:00:00Z',
    exchange_mode: 'blue',
    computed_total_usd: 100,
    computed_total_usd_blue: 100,
    computed_total_bob: 1230,
    blue_dollar: 12.3,
    official_dollar: 6.97,
    creator: { full_name: 'Diego Blanco', handle: 'diego' },
    vehicle: null,
    linkedVehicle: null,
    summary: null,
    ...over,
  } as unknown as QuoteWithLinks & ShareableQuote
}

const exportOf = vi.fn(
  (q: QuoteWithLinks) => ({ quoteId: q.id }) as unknown as QuoteExportData,
)

function pairOf(
  open: QuoteWithLinks & ShareableQuote,
  sibling: QuoteWithLinks | null,
) {
  return buildShareDealerPair({ shareQuote: open, sibling, exportOf })
}

describe('buildShareDealerPair', () => {
  it('abriendo la de 20: la de 20 arriba, con rótulos y el resumen de las dos', () => {
    const pair = pairOf(dealer('q20', 20), dealer('q40', 40))
    expect(
      pair?.versions.map((v) => [v.label, v.quote.id, v.exportData.quoteId]),
    ).toEqual([
      ['20 pies', 'q20', 'q20'],
      ['40 pies', 'q40', 'q40'],
    ])
    expect(pair?.bothLabel).toBe('20 y 40 pies')
    expect(pair?.bothSummary.sections?.map((s) => s.heading)).toEqual([
      '1 VEHÍCULO CONTENEDOR DE 20 PIES',
      '2 VEHÍCULOS CONTENEDOR DE 40 PIES',
    ])
  })

  it('abriendo la de 40 el orden es el mismo: la de 20 arriba', () => {
    const pair = pairOf(dealer('q40', 40), dealer('q20', 20))
    expect(pair?.versions.map((v) => v.quote.id)).toEqual(['q20', 'q40'])
  })

  it('con ficha vinculada la hermana usa las fotos de la abierta (el vínculo es de la pareja)', () => {
    const photos = { name: '', photos: ['a.webp', 'b.webp'], facts: [] }
    const open = dealer('q20', 20, {
      dealer_vehicle_id: 'fic-1',
      linkedVehicle: photos,
    } as never)
    const pair = pairOf(
      open,
      dealer('q40', 40, { dealer_vehicle_id: 'fic-1' } as never),
    )
    expect(pair?.versions[0].quote.linkedVehicle).toBe(photos)
    expect(pair?.versions[1].quote.linkedVehicle).toBe(photos)
  })

  it('si la hermana apuntara a otra ficha, no hereda fotos ajenas', () => {
    const photos = { name: '', photos: ['a.webp'], facts: [] }
    const open = dealer('q20', 20, {
      dealer_vehicle_id: 'fic-1',
      linkedVehicle: photos,
    } as never)
    const pair = pairOf(
      open,
      dealer('q40', 40, { dealer_vehicle_id: 'fic-2' } as never),
    )
    expect(pair?.versions[1].quote.linkedVehicle).toBeNull()
  })

  it('con la ficha todavía leyéndose (sin fotos) o sin ficha, la hermana sale sin fotos', () => {
    const open = dealer('q20', 20, { dealer_vehicle_id: 'fic-1' } as never)
    expect(
      pairOf(open, dealer('q40', 40, { dealer_vehicle_id: 'fic-1' } as never))
        ?.versions[1].quote.linkedVehicle,
    ).toBeNull()
    expect(
      pairOf(dealer('q20', 20), dealer('q40', 40))?.versions[1].quote
        .linkedVehicle,
    ).toBeNull()
  })

  it('la hermana sale lista para compartir: con su resumen y sin vehículo de catálogo', () => {
    const open = dealer('q20', 20, { summary: null } as never)
    const pair = pairOf(open, dealer('q40', 40))
    const sibling = pair?.versions[1].quote
    expect(sibling?.linkedVehicle).toBeNull()
    expect(sibling?.summary?.heading).toBe('2 VEHÍCULOS CONTENEDOR DE 40 PIES')
    // La abierta se pasa tal cual (ya viene con lo suyo).
    expect(pair?.versions[0].quote).toBe(open)
  })

  it.each([
    ['sin hermana', () => pairOf(dealer('q20', 20), null)],
    [
      'la hermana no es dealer',
      () =>
        pairOf(dealer('q20', 20), dealer('q40', 40, { import_source: 'usa' })),
    ],
    [
      'la abierta no es dealer',
      () =>
        pairOf(
          dealer('q20', 20, { import_source: 'china' }),
          dealer('q40', 40),
        ),
    ],
    [
      'no comparten pareja',
      () =>
        pairOf(
          dealer('q20', 20),
          dealer('q40', 40, { dealer_pair_id: 'otra' }),
        ),
    ],
    [
      'la abierta es suelta',
      () =>
        pairOf(dealer('q20', 20, { dealer_pair_id: null }), dealer('q40', 40)),
    ],
    ['las dos son de 20', () => pairOf(dealer('a', 20), dealer('b', 20))],
    [
      'un contenedor desconocido',
      () => pairOf(dealer('q20', 20), dealer('q30', 30)),
    ],
    [
      'un contenedor sin dato',
      () => pairOf(dealer('q20', 20), dealer('qn', null)),
    ],
  ])('%s → null (sin selector)', (_caso, build) => {
    expect(build()).toBeNull()
  })
})
