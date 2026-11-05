import { describe, expect, it } from 'vitest'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import {
  dealerArrivingTypePatch,
  dealerTypeOfferLabel,
  dealerVehicleSelection,
  dealerVehicleUnlink,
  type DealerVehicleLink,
} from '@/features/cotizaciones/dealer/lib/dealer-vehicle-selection'
import type { VehicleType } from '@/features/cotizaciones/usa/types'

/**
 * Elegir una ficha del catálogo dealer: qué pisa, qué sugiere y qué deja al
 * asesor decidir (docs/catalogo-dealer.md §4.2). La regla vive en una función pura.
 */

const DEPRECIATION: DepreciationTables = {
  usa: [
    { year: 2026, factor: 1 },
    { year: 2025, factor: 0.9 },
  ],
  usa_moto: [
    { year: 2026, factor: 30 },
    { year: 2025, factor: 25 },
  ],
  china: [],
  china_moto: [],
}

const CTX = {
  depreciation: DEPRECIATION,
  documentationDefault: 700,
  hybridExportDefaults: { 20: 1200, 40: 600 },
}

const FICHA: DealerVehicleLink = {
  id: 'f1',
  title: 'Toyota RAV4 2024 · Miami',
  vehicle_type: 'auto',
  dealer_price_usd: 21500,
}

const from = (type: VehicleType, gasoline_dp_factor = 0.9) => ({
  vehicle_type: type,
  gasoline_dp_factor,
})

describe('dealerVehicleSelection', () => {
  it('vincula y pisa el título y el precio, y deja el precio «sugerido»', () => {
    const r = dealerVehicleSelection(from('auto'), FICHA, {
      ...CTX,
      editing: false,
    })
    expect(r.patch).toEqual({
      dealer_vehicle_id: 'f1',
      title: 'Toyota RAV4 2024 · Miami',
      dealer_price: 21500,
    })
    expect(r.priceSuggested).toBe(true)
    expect(r.typeOffer).toBeNull()
  })

  it('una ficha sin precio no toca el precio ni el punto «sugerido»', () => {
    const r = dealerVehicleSelection(
      from('auto'),
      { ...FICHA, dealer_price_usd: null },
      { ...CTX, editing: false },
    )
    expect(r.patch).not.toHaveProperty('dealer_price')
    expect(r.priceSuggested).toBeNull()
  })

  it('en una cotización nueva el tipo de la ficha corre la regla de la pill', () => {
    const r = dealerVehicleSelection(
      from('auto', 0.9),
      { ...FICHA, vehicle_type: 'moto' },
      { ...CTX, editing: false },
    )
    expect(r.patch).toMatchObject({
      vehicle_type: 'moto',
      documentation: 0,
      hybrid_export_20: null,
      hybrid_export_40: null,
      // 0,9 era el factor del año 2025 en la tabla de autos: pasa al de motos.
      gasoline_dp_factor: 25,
    })
    expect(r.typeOffer).toBeNull()
  })

  it('con el mismo tipo no toca documentación, export ni factor DP', () => {
    const r = dealerVehicleSelection(from('auto'), FICHA, {
      ...CTX,
      editing: false,
    })
    for (const k of [
      'vehicle_type',
      'documentation',
      'gasoline_dp_factor',
      'hybrid_export_20',
      'hybrid_export_40',
    ]) {
      expect(r.patch, k).not.toHaveProperty(k)
    }
  })

  it('al editar una guardada el tipo NO cambia solo: se ofrece', () => {
    const r = dealerVehicleSelection(
      from('auto'),
      { ...FICHA, vehicle_type: 'moto' },
      { ...CTX, editing: true },
    )
    for (const k of [
      'vehicle_type',
      'documentation',
      'gasoline_dp_factor',
      'hybrid_export_20',
    ]) {
      expect(r.patch, k).not.toHaveProperty(k)
    }
    expect(r.typeOffer).toBe('moto')
    // Título y precio sí se pisan, también al editar.
    expect(r.patch).toMatchObject({ title: FICHA.title, dealer_price: 21500 })
  })

  it('al editar con el mismo tipo no hay nada que ofrecer', () => {
    const r = dealerVehicleSelection(from('auto'), FICHA, {
      ...CTX,
      editing: true,
    })
    expect(r.typeOffer).toBeNull()
  })

  it('un tipo desconocido en la ficha se ignora (no rompe el cotizador)', () => {
    const r = dealerVehicleSelection(
      from('auto'),
      { ...FICHA, vehicle_type: 'camion' },
      { ...CTX, editing: false },
    )
    expect(r.patch).not.toHaveProperty('vehicle_type')
    expect(r.typeOffer).toBeNull()
  })
})

describe('dealerVehicleUnlink', () => {
  it('sólo borra el vínculo y apaga el «sugerido»: título, precio y tipo quedan', () => {
    const r = dealerVehicleUnlink()
    expect(r.patch).toEqual({ dealer_vehicle_id: null })
    expect(r.priceSuggested).toBe(false)
    expect(r.typeOffer).toBeNull()
  })
})

describe('dealerArrivingTypePatch', () => {
  it('un tipo sin sus montos (el «Cotizar» de una ficha) corre la regla desde los defaults', () => {
    expect(
      dealerArrivingTypePatch(from('auto', 0.9), { vehicle_type: 'moto' }, CTX),
    ).toEqual({ documentation: 0, gasoline_dp_factor: 25 })
  })

  it('lo que la URL trae no se pisa (recotizar y editar llevan todo)', () => {
    expect(
      dealerArrivingTypePatch(
        from('auto', 0.9),
        { vehicle_type: 'moto', documentation: 0, gasoline_dp_factor: 22 },
        CTX,
      ),
    ).toEqual({})
  })

  it('sin tipo, o con el tipo de partida, no hay nada que reponer', () => {
    expect(dealerArrivingTypePatch(from('auto'), {}, CTX)).toEqual({})
    expect(
      dealerArrivingTypePatch(from('auto'), { vehicle_type: 'auto' }, CTX),
    ).toEqual({})
  })
})

describe('dealerTypeOfferLabel', () => {
  it('usa el rótulo de la pill', () => {
    expect(dealerTypeOfferLabel('moto')).toBe('Moto')
    expect(dealerTypeOfferLabel('auto')).toBe('Auto Gasolina')
  })
})
