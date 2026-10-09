import { describe, expect, it } from 'vitest'
import {
  chinaPurchase,
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  chinaPricesFromPrefill,
  withMsrp,
  withMsrpFrozenPurchase,
  withMsrpLinkedPurchase,
  withPurchase,
} from '@/features/cotizaciones/china/lib/china-prices'

describe('chinaPricesFromPrefill', () => {
  it('sin prefill, sin precios y vinculado', () => {
    expect(chinaPricesFromPrefill(undefined)).toEqual({
      fob_or_msrp: 0,
      purchase_china: null,
    })
  })

  it('una cotización vieja (sin msrp) arranca vinculada: MSRP = compra', () => {
    expect(chinaPricesFromPrefill({ purchase_china: 15000 })).toEqual({
      fob_or_msrp: 15000,
      purchase_china: null,
    })
  })

  it('msrp igual a la compra sigue vinculado', () => {
    expect(
      chinaPricesFromPrefill({ purchase_china: 15000, msrp: 15000 }),
    ).toEqual({ fob_or_msrp: 15000, purchase_china: null })
  })

  it('si el MSRP difiere de la compra arranca desvinculado, con los dos', () => {
    expect(
      chinaPricesFromPrefill({ purchase_china: 12000, msrp: 15000 }),
    ).toEqual({ fob_or_msrp: 15000, purchase_china: 12000 })
  })

  it('un msrp sin compra no inventa una compra en 0', () => {
    expect(chinaPricesFromPrefill({ msrp: 15000 })).toEqual({
      fob_or_msrp: 15000,
      purchase_china: null,
    })
  })
})

describe('«No» de la póliza: despejar el MSRP', () => {
  it('vinculado: escribe el MSRP y la compra lo sigue', () => {
    const next = withMsrp({ fob_or_msrp: 10000, purchase_china: null }, 14000)
    expect(next.fob_or_msrp).toBe(14000)
    expect(chinaPurchase(next)).toBe(14000)
  })

  it('desvinculado: escribe sólo el MSRP, la compra no se mueve', () => {
    const next = withMsrp({ fob_or_msrp: 10000, purchase_china: 8000 }, 14000)
    expect(next.fob_or_msrp).toBe(14000)
    expect(next.purchase_china).toBe(8000)
    expect(chinaPurchase(next)).toBe(8000)
  })

  it('conserva el resto del estado', () => {
    const next = withMsrp(
      { fob_or_msrp: 1, purchase_china: null, title: 'x' },
      2,
    )
    expect(next.title).toBe('x')
  })
})

describe('withPurchase', () => {
  it('desvincula: la compra queda fijada y el MSRP no se mueve', () => {
    const next = withPurchase(
      { fob_or_msrp: 10000, purchase_china: null },
      9000,
    )
    expect(next).toEqual({ fob_or_msrp: 10000, purchase_china: 9000 })
  })
})

describe('el par recorre el motor de punta a punta', () => {
  it('mover la compra desvinculada no cambia la póliza; mover el MSRP sí', () => {
    const base: ChinaInputs = {
      fob_or_msrp: 20000,
      purchase_china: null,
      blue_dollar: 12.6,
      official_dollar: 12.26,
      gasoline_dp_factor: 0.8,
      export_docs: 200,
      transfer_percent: 0.05,
      crane: 300,
      transport: 400,
      deconsolidation: 900,
      land_transport: 600,
      logistics_commission: 500,
      entry_docs: 100,
      sure_percent: 0.02,
      flete: 600,
      gto_pto: 50,
      gto_garage: 100,
      utility: 20,
      ga_percent: 0.05,
      iva_percent: 0.13,
      ice_percent: 0.1,
      policy_garage_invoice: 100,
      policy_agencia: 150,
      policy_gas_and_sao: 70,
      policy_sales_invoice: 300,
      policy_storage: 160,
      policy_manual_usd: null,
    }
    const a = computeChinaQuote(withPurchase(base, 17000))
    const b = computeChinaQuote(withPurchase(base, 18000))
    expect(b.poliza_usd).toBe(a.poliza_usd)
    expect(b.total_bob).toBeGreaterThan(a.total_bob)

    const c = computeChinaQuote(withMsrp(withPurchase(base, 17000), 22000))
    expect(c.poliza_usd).toBeGreaterThan(a.poliza_usd)
    expect(c.snapshot.purchase_china).toBe(17000)
  })
})

describe('edición de la celda MSRP: «Sí» y «No»', () => {
  it('«Sí» con la compra vinculada: MSRP nuevo, sigue vinculada', () => {
    expect(
      withMsrpLinkedPurchase(
        { fob_or_msrp: 10000, purchase_china: null },
        12000,
      ),
    ).toEqual({ fob_or_msrp: 12000, purchase_china: null })
  })

  it('«Sí» con la compra desvinculada: MSRP nuevo y la compra se revincula', () => {
    expect(
      withMsrpLinkedPurchase(
        { fob_or_msrp: 10000, purchase_china: 8000 },
        12000,
      ),
    ).toEqual({ fob_or_msrp: 12000, purchase_china: null })
  })

  it('«No» con la compra vinculada: MSRP nuevo y la compra queda fija en el valor previo', () => {
    expect(
      withMsrpFrozenPurchase(
        { fob_or_msrp: 10000, purchase_china: null },
        12000,
      ),
    ).toEqual({ fob_or_msrp: 12000, purchase_china: 10000 })
  })

  it('«No» con la compra desvinculada: MSRP nuevo y la compra intacta', () => {
    expect(
      withMsrpFrozenPurchase(
        { fob_or_msrp: 10000, purchase_china: 8000 },
        12000,
      ),
    ).toEqual({ fob_or_msrp: 12000, purchase_china: 8000 })
  })

  it('conservan el resto del estado', () => {
    expect(
      withMsrpFrozenPurchase(
        { fob_or_msrp: 1, purchase_china: null, title: 'x' },
        2,
      ).title,
    ).toBe('x')
    expect(
      withMsrpLinkedPurchase(
        { fob_or_msrp: 1, purchase_china: 5, title: 'x' },
        2,
      ).title,
    ).toBe('x')
  })
})

describe('«No» en la celda MSRP, de punta a punta con el motor', () => {
  const base: ChinaInputs = {
    fob_or_msrp: 20000,
    purchase_china: null,
    blue_dollar: 12.6,
    official_dollar: 12.26,
    gasoline_dp_factor: 0.8,
    export_docs: 200,
    transfer_percent: 0.05,
    crane: 300,
    transport: 400,
    deconsolidation: 900,
    land_transport: 600,
    logistics_commission: 500,
    entry_docs: 100,
    sure_percent: 0.02,
    flete: 600,
    gto_pto: 50,
    gto_garage: 100,
    utility: 20,
    ga_percent: 0.05,
    iva_percent: 0.13,
    ice_percent: 0.1,
    policy_garage_invoice: 100,
    policy_agencia: 150,
    policy_gas_and_sao: 70,
    policy_sales_invoice: 300,
    policy_storage: 160,
    policy_manual_usd: null,
  }

  it('la póliza por fórmula sigue al MSRP nuevo; compra y transferencia no se mueven', () => {
    const before = computeChinaQuote(base)
    const after = computeChinaQuote(withMsrpFrozenPurchase(base, 25000))
    expect(after.poliza_usd).toBeGreaterThan(before.poliza_usd)
    expect(after.snapshot.purchase_china).toBe(before.snapshot.purchase_china)
    expect(after.transfer).toBe(before.transfer)
    expect(after.snapshot.msrp).toBe(25000)
  })

  it('«Sí» es lo de siempre: la póliza y la compra siguen al MSRP, sin clave msrp', () => {
    const after = computeChinaQuote(withMsrpLinkedPurchase(base, 25000))
    expect(after.snapshot.purchase_china).toBe(25000)
    expect('msrp' in after.snapshot).toBe(false)
    expect(after.poliza_usd).toBeGreaterThan(computeChinaQuote(base).poliza_usd)
  })

  it('con póliza manual no cambia nada de la póliza, ni con «Sí» ni con «No»', () => {
    const manual = { ...base, policy_manual_usd: 2500 }
    const before = computeChinaQuote(manual)
    const no = computeChinaQuote(withMsrpFrozenPurchase(manual, 25000))
    expect(no.poliza_usd).toBe(2500)
    expect(no.total_bob).toBe(before.total_bob)
    expect(no.snapshot.policy_usd).toBe(2500)
    const si = computeChinaQuote(withMsrpLinkedPurchase(manual, 25000))
    expect(si.poliza_usd).toBe(2500)
    expect(si.snapshot.policy_manual).toBe(true)
  })
})
