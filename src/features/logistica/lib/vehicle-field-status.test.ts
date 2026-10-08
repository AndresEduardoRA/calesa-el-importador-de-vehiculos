import { describe, expect, it } from 'vitest'

import { bodyworkThresholdKey, isVehicleFieldSet } from './vehicle-field-status'

const FULL_TRANSPORT = {
  carrier_company_id: 'c1',
  origin_port_id: 'p1',
  destination_port_id: 'p2',
  container_number: 'MSCU1234567',
  booking_reference: 'BK-1',
  departed_at: '2026-01-01',
  eta: '2026-02-01',
  chile_arrived_at: '2026-02-03',
  workshop_arrived_at: '2026-02-10',
}

const EMPTY_VEHICLE = { vin: null, current_lead_id: null }

describe('isVehicleFieldSet (espejo de _vehicle_field_is_set)', () => {
  it('cada field_key de transport.* da true cuando la columna está cargada', () => {
    expect(
      isVehicleFieldSet('transport.carrier', FULL_TRANSPORT, EMPTY_VEHICLE),
    ).toBe(true)
    expect(
      isVehicleFieldSet('transport.origin_port', FULL_TRANSPORT, EMPTY_VEHICLE),
    ).toBe(true)
    expect(
      isVehicleFieldSet(
        'transport.destination_port',
        FULL_TRANSPORT,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
    expect(
      isVehicleFieldSet(
        'transport.container_number',
        FULL_TRANSPORT,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
    expect(
      isVehicleFieldSet(
        'transport.booking_reference',
        FULL_TRANSPORT,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
    expect(
      isVehicleFieldSet('transport.departed_at', FULL_TRANSPORT, EMPTY_VEHICLE),
    ).toBe(true)
    expect(
      isVehicleFieldSet('transport.eta', FULL_TRANSPORT, EMPTY_VEHICLE),
    ).toBe(true)
  })

  it('las dos llegadas reales (transport.chile_arrived_at / workshop_arrived_at) leen su propia columna', () => {
    const onlyChile = { ...FULL_TRANSPORT, workshop_arrived_at: null }
    const onlyWorkshop = { ...FULL_TRANSPORT, chile_arrived_at: null }
    expect(
      isVehicleFieldSet(
        'transport.chile_arrived_at',
        FULL_TRANSPORT,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
    expect(
      isVehicleFieldSet(
        'transport.workshop_arrived_at',
        FULL_TRANSPORT,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
    expect(
      isVehicleFieldSet('transport.chile_arrived_at', onlyChile, EMPTY_VEHICLE),
    ).toBe(true)
    expect(
      isVehicleFieldSet(
        'transport.workshop_arrived_at',
        onlyChile,
        EMPTY_VEHICLE,
      ),
    ).toBe(false)
    expect(
      isVehicleFieldSet(
        'transport.chile_arrived_at',
        onlyWorkshop,
        EMPTY_VEHICLE,
      ),
    ).toBe(false)
    expect(
      isVehicleFieldSet(
        'transport.workshop_arrived_at',
        onlyWorkshop,
        EMPTY_VEHICLE,
      ),
    ).toBe(true)
  })

  it('las llegadas reales no se confunden con la llegada estimada (eta)', () => {
    const onlyEta = {
      ...FULL_TRANSPORT,
      chile_arrived_at: null,
      workshop_arrived_at: null,
    }
    expect(isVehicleFieldSet('transport.eta', onlyEta, EMPTY_VEHICLE)).toBe(
      true,
    )
    expect(
      isVehicleFieldSet('transport.chile_arrived_at', onlyEta, EMPTY_VEHICLE),
    ).toBe(false)
    expect(
      isVehicleFieldSet(
        'transport.workshop_arrived_at',
        onlyEta,
        EMPTY_VEHICLE,
      ),
    ).toBe(false)
  })

  it('vehicle.vin y vehicle.current_lead leen vehicles, no vehicle_transport', () => {
    expect(
      isVehicleFieldSet('vehicle.vin', null, {
        vin: 'JT123',
        current_lead_id: null,
      }),
    ).toBe(true)
    expect(
      isVehicleFieldSet('vehicle.current_lead', null, {
        vin: null,
        current_lead_id: 'lead-1',
      }),
    ).toBe(true)
  })

  it('transport = null (sin fila de vehicle_transport) da false para cualquier transport.*', () => {
    expect(isVehicleFieldSet('transport.carrier', null, EMPTY_VEHICLE)).toBe(
      false,
    )
    expect(
      isVehicleFieldSet('transport.container_number', null, EMPTY_VEHICLE),
    ).toBe(false)
    expect(
      isVehicleFieldSet('transport.chile_arrived_at', null, EMPTY_VEHICLE),
    ).toBe(false)
    expect(
      isVehicleFieldSet('transport.workshop_arrived_at', null, EMPTY_VEHICLE),
    ).toBe(false)
  })

  it('texto en blanco cuenta como no cargado (container_number, booking_reference, vin)', () => {
    const blank = {
      ...FULL_TRANSPORT,
      container_number: '   ',
      booking_reference: '',
    }
    expect(
      isVehicleFieldSet('transport.container_number', blank, EMPTY_VEHICLE),
    ).toBe(false)
    expect(
      isVehicleFieldSet('transport.booking_reference', blank, EMPTY_VEHICLE),
    ).toBe(false)
    expect(
      isVehicleFieldSet('vehicle.vin', null, {
        vin: '  ',
        current_lead_id: null,
      }),
    ).toBe(false)
  })

  it('un field_key desconocido da false (el catálogo lo rechazaría antes de llegar acá)', () => {
    expect(
      isVehicleFieldSet('algo.inventado', FULL_TRANSPORT, {
        vin: 'x',
        current_lead_id: 'y',
      }),
    ).toBe(false)
  })

  describe('las tres de chapería (paso 3b): las decide la base, acá se leen', () => {
    const BODYWORK = {
      has_budget: true,
      has_shop: true,
      threshold_met: { '50.00': true, '100.00': false },
    }

    it('presupuesto y chapista leen el bit de vehicle_bodywork_facts', () => {
      expect(
        isVehicleFieldSet(
          'bodywork.budget',
          null,
          EMPTY_VEHICLE,
          null,
          BODYWORK,
        ),
      ).toBe(true)
      expect(
        isVehicleFieldSet('bodywork.shop', null, EMPTY_VEHICLE, null, {
          ...BODYWORK,
          has_shop: false,
        }),
      ).toBe(false)
    })

    it('«Chapería pagada (umbral)» lee el bit del umbral DE LA FILA: cada fase el suyo', () => {
      expect(
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          EMPTY_VEHICLE,
          null,
          BODYWORK,
          50,
        ),
      ).toBe(true)
      expect(
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          EMPTY_VEHICLE,
          null,
          BODYWORK,
          100,
        ),
      ).toBe(false)
    })

    it('sin umbral, con un umbral que la base no informó, o sin hechos: false (como la base)', () => {
      expect(
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          EMPTY_VEHICLE,
          null,
          BODYWORK,
        ),
      ).toBe(false)
      expect(
        isVehicleFieldSet(
          'bodywork.threshold_paid',
          null,
          EMPTY_VEHICLE,
          null,
          BODYWORK,
          37,
        ),
      ).toBe(false)
      for (const key of [
        'bodywork.budget',
        'bodywork.shop',
        'bodywork.threshold_paid',
      ]) {
        expect(
          isVehicleFieldSet(key, FULL_TRANSPORT, EMPTY_VEHICLE, null, null, 50),
        ).toBe(false)
      }
    })

    it('la clave del umbral es numeric(5,2) como texto', () => {
      expect(bodyworkThresholdKey(50)).toBe('50.00')
      expect(bodyworkThresholdKey(12.5)).toBe('12.50')
      expect(bodyworkThresholdKey(100)).toBe('100.00')
    })
  })
})
