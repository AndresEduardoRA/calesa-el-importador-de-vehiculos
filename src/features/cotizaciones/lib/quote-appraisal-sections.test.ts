import { describe, expect, it } from 'vitest'
import {
  chinaAppraisalSections,
  dealerAppraisalSections,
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

describe('dealerAppraisalSections', () => {
  const base = {
    dealer_container: 20,
    dealer_destination: null,
    auction: 65000,
    fees_percent: 0.1,
    computed_fees: 6500,
    transfer_percent: 0.04,
    computed_transfer_usa: 2860,
    crane: 1200,
    transport: 9000,
    hybrid_export_cost: 1200,
    commission: 1000,
    documentation: 700,
  }

  it('lado EE. UU. con el contenedor y sus filas, y la póliza manual en una línea', () => {
    const sections = dealerAppraisalSections({
      ...base,
      constants_snapshot: { policy_manual: true, nationalization_usd: 23000 },
      computed_tax_total: null,
      computed_policy: null,
    })
    expect(sections.map((s) => s.title)).toEqual([
      'Lado Estados Unidos · 20 pies (al paralelo)',
      'Nacionalización (al oficial)',
    ])
    expect(sections[0]?.items.map((i) => i.label)).toEqual([
      'Precio del dealer',
      'Fee / tax del dealer',
      'Transferencia',
      'Grúa',
      'Transporte',
      'Export híbrido / eléctrico',
      'Comisión',
      'Documentación',
    ])
    expect(sections[1]?.items).toEqual([
      { label: 'Póliza manual', value: 23000, hint: 'fijada a mano' },
    ])
  })

  it('sin export híbrido no hay fila; con póliza por fórmula, impuestos y despacho', () => {
    const sections = dealerAppraisalSections({
      ...base,
      hybrid_export_cost: 0,
      constants_snapshot: { nationalization_usd: 9800, ga_percent: 0.05 },
      computed_tax_total: 9070,
      computed_policy: 730,
    })
    expect(sections[0]?.items.map((i) => i.label)).not.toContain(
      'Export híbrido / eléctrico',
    )
    expect(sections[1]?.items.map((i) => [i.label, i.value])).toEqual([
      ['Impuestos (GA + IVA + ICE)', 9070],
      ['Despacho', 730],
    ])
    expect(JSON.stringify(sections)).not.toMatch(/Remate|subasta/)
  })

  it('con el destino elegido en la tabla de tarifas, el transporte lo nombra (docs/dealer-pareja.md §4)', () => {
    const sections = dealerAppraisalSections({
      ...base,
      dealer_destination: 'Miami',
      constants_snapshot: { policy_manual: true, nationalization_usd: 23000 },
      computed_tax_total: null,
      computed_policy: null,
    })
    const transporte = sections[0]?.items.find((i) =>
      i.label.startsWith('Transporte'),
    )
    expect(transporte).toEqual({ label: 'Transporte · Miami', value: 9000 })
  })
})
