import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AuctionTimeValue } from './auction-time-value'

/**
 * `AuctionTimeValue` (fin de subasta en las fichas): sólo la hora de Bolivia,
 * con su rótulo. La hora del yard ya no se muestra en ninguna parte.
 */
describe('AuctionTimeValue', () => {
  it('muestra sólo la hora de Bolivia con su rótulo, sin la del yard', () => {
    const html = renderToStaticMarkup(
      <AuctionTimeValue iso="2026-12-20T03:30:00.000Z" />,
    )
    expect(html).toContain('19 dic 2026 · 11:30 PM')
    expect(html).toContain('(Bolivia)')
    expect(html.toLowerCase()).not.toContain('yard')
  })

  it('muestra "—" sin fecha', () => {
    expect(renderToStaticMarkup(<AuctionTimeValue iso={null} />)).toBe('—')
  })

  it('muestra la fecha sola cuando el valor es date-only', () => {
    expect(renderToStaticMarkup(<AuctionTimeValue iso="2026-12-20" />)).toBe(
      '20 dic 2026',
    )
  })
})
