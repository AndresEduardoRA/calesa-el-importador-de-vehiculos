import { describe, expect, it } from 'vitest'
import {
  chinaAppraisalSections,
  officeAppraisalSections,
} from '@/features/cotizaciones/lib/quote-appraisal'

describe('officeAppraisalSections', () => {
  it('precio acordado y descuento en negativo, sin póliza', () => {
    const [section] = officeAppraisalSections({
      fob_or_msrp: 25000,
      discount_usd: 1500,
    })
    expect(section?.items).toEqual([
      { label: 'Precio acordado', value: 25000 },
      { label: 'Descuento', value: -1500 },
    ])
  })

  it('sin descuento no hay fila de descuento', () => {
    const [section] = officeAppraisalSections({
      fob_or_msrp: 25000,
      discount_usd: null,
    })
    expect(section?.items.map((i) => i.label)).toEqual(['Precio acordado'])
  })
})

describe('chinaAppraisalSections', () => {
  it('lee el snapshot, con la póliza y sus porcentajes', () => {
    const sections = chinaAppraisalSections({
      purchase_china: 15000,
      policy_usd: 2400,
      constants_used: { quote_china_ga_percent: 0.1 },
    })
    expect(sections.map((s) => s.title)).toEqual([
      'Compra y exportación en China',
      'Importación',
      'Nacionalización (póliza)',
    ])
    expect(sections[0]?.items[0]).toEqual({
      label: 'Compra en China',
      value: 15000,
    })
    expect(sections[2]?.items[0]?.value).toBe(2400)
  })

  it('sin snapshot, todo en cero (no revienta)', () => {
    const all = chinaAppraisalSections(null).flatMap((s) => s.items)
    expect(all.every((i) => i.value === 0)).toBe(true)
  })
})
