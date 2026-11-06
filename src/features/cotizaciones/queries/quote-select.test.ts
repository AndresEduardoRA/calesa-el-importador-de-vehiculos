import { describe, expect, it } from 'vitest'
import {
  onlyCoverPhoto,
  QUOTE_DETAIL_SELECT,
  QUOTE_LINKS_COVER_SELECT,
  QUOTE_SHARE_SELECT,
} from '@/features/cotizaciones/queries/quote-select'

/**
 * La ficha del catálogo dealer en los selects de cotizaciones (docs/catalogo-dealer.md §5): una lista blanca de
 * título, año y fotos. La tabla guarda el dealer, la ubicación, el enlace, el VIN, la nota y el precio que le
 * pagamos al dealer, y ninguna de esas columnas puede viajar en un listado ni en lo que se manda a un cliente.
 */

/** El contenido entre paréntesis del embed que empieza en `alias:dealer_vehicles(`. */
function embedBody(select: string, alias: string): string {
  const start = select.indexOf(`${alias}:dealer_vehicles(`)
  expect(start, `${alias} debería estar en el select`).toBeGreaterThanOrEqual(0)
  let depth = 0
  let from = -1
  for (let i = select.indexOf('(', start); i < select.length; i++) {
    if (select[i] === '(') {
      if (depth === 0) {
        from = i + 1
      }
      depth++
    } else if (select[i] === ')') {
      depth--
      if (depth === 0) {
        return select.slice(from, i)
      }
    }
  }
  throw new Error('embed sin cerrar')
}

const FORBIDDEN = [
  'dealer_name',
  'dealer_location',
  'listing_url',
  'vin',
  'note',
  'dealer_price_usd',
  'dealer_price_new_usd',
  'dealer_price_used_usd',
  'dealer_price_at',
  'mileage_mi',
  '*',
]

describe('el embed de la ficha dealer', () => {
  it.each([
    ['QUOTE_DETAIL_SELECT', QUOTE_DETAIL_SELECT, 'dealerCover'],
    ['QUOTE_LINKS_COVER_SELECT', QUOTE_LINKS_COVER_SELECT, 'dealerCover'],
    ['QUOTE_SHARE_SELECT (portada)', QUOTE_SHARE_SELECT, 'dealerCover'],
    ['QUOTE_SHARE_SELECT (fotos)', QUOTE_SHARE_SELECT, 'dealerImages'],
  ])('%s sólo pide título, año y fotos', (_name, select, alias) => {
    const body = embedBody(select, alias)
    for (const column of FORBIDDEN) {
      expect(body, `«${column}» no puede viajar`).not.toMatch(
        new RegExp(`(^|[\\s,(])${column.replace('*', '\\*')}([\\s,)]|$)`),
      )
    }
    expect(body).toContain('images:dealer_vehicle_images(url, sort_order)')
  })

  it('el listado lleva el título y el año de la ficha; Compartir, sólo las fotos', () => {
    expect(embedBody(QUOTE_DETAIL_SELECT, 'dealerCover')).toMatch(
      /^title, year, images:/,
    )
    expect(embedBody(QUOTE_SHARE_SELECT, 'dealerImages')).toMatch(/^images:/)
  })
})

describe('onlyCoverPhoto', () => {
  it('acota a UNA foto por fila también las de la ficha dealer (si no, cada fila arrastra hasta 12)', () => {
    const limited: string[] = []
    const builder = {
      order: () => builder,
      limit: (_n: number, o: { referencedTable: string }) => {
        limited.push(o.referencedTable)
        return builder
      },
    }
    onlyCoverPhoto(builder)
    expect(limited).toEqual([
      'catalogCover.images',
      'office.images',
      'dealerCover.images',
    ])
  })
})
