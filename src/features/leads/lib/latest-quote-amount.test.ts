import { describe, expect, it } from 'vitest'
import {
  latestQuoteAmountByLead,
  type LeadQuoteAmountRow,
} from '@/features/leads/lib/latest-quote-amount'

const T = '2026-11-04T12:00:00+00:00'

const row = (
  o: Partial<LeadQuoteAmountRow> & { id: string },
): LeadQuoteAmountRow => ({
  lead_id: 'lead-1',
  created_at: T,
  computed_total_usd_blue: 100,
  dealer_container: null,
  ...o,
})

describe('latestQuoteAmountByLead', () => {
  it('la más reciente por created_at, no la de mayor monto ni la primera que llega', () => {
    const rows = [
      row({
        id: 'a',
        created_at: '2026-11-01T00:00:00+00:00',
        computed_total_usd_blue: 900,
      }),
      row({
        id: 'b',
        created_at: '2026-11-03T00:00:00+00:00',
        computed_total_usd_blue: 50,
      }),
      row({
        id: 'c',
        created_at: '2026-11-02T00:00:00+00:00',
        computed_total_usd_blue: 500,
      }),
    ]
    expect(latestQuoteAmountByLead(rows).get('lead-1')).toBe(50)
  })

  it('una pareja dealer empata en created_at: gana la de 20 pies con el orden de llegada que sea', () => {
    const p20 = row({
      id: 'p-20',
      dealer_container: 20,
      computed_total_usd_blue: 109600,
    })
    const p40 = row({
      id: 'p-40',
      dealer_container: 40,
      computed_total_usd_blue: 63460,
    })
    expect(latestQuoteAmountByLead([p20, p40]).get('lead-1')).toBe(109600)
    expect(latestQuoteAmountByLead([p40, p20]).get('lead-1')).toBe(109600)
  })

  it('una pareja más nueva gana a una cotización suelta más vieja, y una suelta más nueva gana a la pareja', () => {
    const old = row({
      id: 'old',
      created_at: '2026-10-01T00:00:00+00:00',
      computed_total_usd_blue: 7,
    })
    const pair = [
      row({ id: 'p-20', dealer_container: 20, computed_total_usd_blue: 20 }),
      row({ id: 'p-40', dealer_container: 40, computed_total_usd_blue: 40 }),
    ]
    expect(latestQuoteAmountByLead([old, ...pair]).get('lead-1')).toBe(20)
    const newer = row({
      id: 'new',
      created_at: '2026-11-05T00:00:00+00:00',
      computed_total_usd_blue: 9,
    })
    expect(latestQuoteAmountByLead([...pair, newer]).get('lead-1')).toBe(9)
  })

  it('empate sin contenedor: el id mayor, siempre el mismo', () => {
    const x = row({ id: 'aaa', computed_total_usd_blue: 1 })
    const y = row({ id: 'bbb', computed_total_usd_blue: 2 })
    expect(latestQuoteAmountByLead([x, y]).get('lead-1')).toBe(2)
    expect(latestQuoteAmountByLead([y, x]).get('lead-1')).toBe(2)
  })

  it('un contenedor gana a un NULL del mismo instante (el NULL va al final)', () => {
    const suelta = row({ id: 'zzz', computed_total_usd_blue: 1 })
    const dealer = row({
      id: 'aaa',
      dealer_container: 40,
      computed_total_usd_blue: 2,
    })
    expect(latestQuoteAmountByLead([suelta, dealer]).get('lead-1')).toBe(2)
  })

  it('microsegundos distintos en el mismo milisegundo: gana el texto mayor', () => {
    const a = row({
      id: 'a',
      created_at: '2026-11-04T12:00:00.123456+00:00',
      computed_total_usd_blue: 1,
    })
    const b = row({
      id: 'b',
      created_at: '2026-11-04T12:00:00.123457+00:00',
      computed_total_usd_blue: 2,
    })
    expect(latestQuoteAmountByLead([a, b]).get('lead-1')).toBe(2)
    expect(latestQuoteAmountByLead([b, a]).get('lead-1')).toBe(2)
  })

  it('la más reciente sin monto es «sin monto», no cae a la anterior', () => {
    const rows = [
      row({
        id: 'a',
        created_at: '2026-11-01T00:00:00+00:00',
        computed_total_usd_blue: 900,
      }),
      row({
        id: 'b',
        created_at: '2026-11-03T00:00:00+00:00',
        computed_total_usd_blue: null,
      }),
    ]
    expect(latestQuoteAmountByLead(rows).has('lead-1')).toBe(false)
  })

  it('un monto de 0 es un monto; cada lead por su cuenta; sin lead se ignora', () => {
    const rows = [
      row({ id: 'a', computed_total_usd_blue: 0 }),
      row({ id: 'b', lead_id: 'lead-2', computed_total_usd_blue: 5 }),
      row({ id: 'c', lead_id: null, computed_total_usd_blue: 77 }),
    ]
    const m = latestQuoteAmountByLead(rows)
    expect(m.get('lead-1')).toBe(0)
    expect(m.get('lead-2')).toBe(5)
    expect(m.size).toBe(2)
  })
})
