import { describe, expect, it } from 'vitest'
import {
  toShareLinkedVehicle,
  type ShareChinaRow,
  type ShareOfficeRow,
} from '@/features/cotizaciones/lib/share-linked-vehicle'

const china: ShareChinaRow = {
  description: 'BYD Song Plus',
  brand: 'BYD',
  model: 'Song Plus',
  year: 2025,
  condition: 'used',
  mileage_km: 12000,
  fuel_type: 'plugin_hybrid',
  displacement_cc: 1498,
  drivetrain: 'delantera',
  transmission: 'automatic',
  body_style: 'crossover',
  dimensions: '4775x1890x1670',
  images: [
    { url: 'https://img/3.webp', sort_order: 2 },
    { url: 'https://img/1.webp', sort_order: 0 },
    { url: '', sort_order: 1 },
  ],
}

const office: ShareOfficeRow = {
  title: 'Hilux 2022 blanca',
  brand: 'Toyota',
  model: 'Hilux',
  year: 2022,
  color: 'Blanco',
  condition: 'used',
  mileage_km: 45000,
  transmission: 'manual',
  fuel_type: 'diesel',
  engine_type: '2.8 turbo',
  drivetrain: '4x4',
  body_style: 'pickup',
  doors: 4,
  passengers: 5,
  images: [{ url: 'https://img/h.webp', sort_order: 0 }],
}

function factsOf(v: ReturnType<typeof toShareLinkedVehicle>) {
  return Object.fromEntries(v.facts.map((f) => [f.label, f.value]))
}

describe('toShareLinkedVehicle · China', () => {
  it('nombre = description; fotos ordenadas por sort_order sin las vacías', () => {
    const v = toShareLinkedVehicle({ source: 'china', row: china })
    expect(v.name).toBe('BYD Song Plus')
    expect(v.photos).toEqual(['https://img/1.webp', 'https://img/3.webp'])
  })

  it('características rotuladas en español, con sus unidades', () => {
    const facts = factsOf(toShareLinkedVehicle({ source: 'china', row: china }))
    expect(facts['Marca']).toBe('BYD')
    expect(facts['Año']).toBe('2025')
    expect(facts['Condición']).toBe('Usado')
    expect(facts['Kilometraje']).toMatch(/12.?000 km/)
    expect(facts['Combustible']).toBe('Híbrido enchufable')
    expect(facts['Cilindrada']).toBe('1498 cc')
    expect(facts['Transmisión']).toBe('Automática')
    expect(facts['Tracción']).toBe('Delantera')
    expect(facts['Carrocería']).toBe('Crossover')
  })

  it('el kilometraje de un vehículo nuevo se ignora aunque la columna traiga un valor viejo', () => {
    const facts = factsOf(
      toShareLinkedVehicle({
        source: 'china',
        row: { ...china, condition: 'new', mileage_km: 500 },
      }),
    )
    expect(facts['Kilometraje']).toBeUndefined()
  })

  it('omite los campos vacíos y tolera `images` null', () => {
    const v = toShareLinkedVehicle({
      source: 'china',
      row: {
        description: 'Modelo',
        brand: null,
        model: null,
        year: null,
        condition: null,
        mileage_km: null,
        fuel_type: null,
        displacement_cc: null,
        drivetrain: null,
        transmission: null,
        body_style: null,
        dimensions: '  ',
        images: null,
      },
    })
    expect(v).toEqual({ name: 'Modelo', photos: [], facts: [] })
  })
})

describe('toShareLinkedVehicle · Oficina', () => {
  it('nombre = title; fotos y características de la unidad', () => {
    const v = toShareLinkedVehicle({ source: 'office', row: office })
    expect(v.name).toBe('Hilux 2022 blanca')
    expect(v.photos).toEqual(['https://img/h.webp'])
    const facts = factsOf(v)
    expect(facts['Color']).toBe('Blanco')
    expect(facts['Combustible']).toBe('Diésel')
    expect(facts['Motor']).toBe('2.8 turbo')
    expect(facts['Puertas']).toBe('4')
    expect(facts['Pasajeros']).toBe('5')
  })

  it('el kilometraje de Oficina no depende de la condición', () => {
    const facts = factsOf(
      toShareLinkedVehicle({
        source: 'office',
        row: { ...office, condition: null },
      }),
    )
    expect(facts['Kilometraje']).toMatch(/45.?000 km/)
  })

  it('un valor fuera del vocabulario se muestra tal cual, no se pierde', () => {
    const facts = factsOf(
      toShareLinkedVehicle({
        source: 'office',
        row: { ...office, drivetrain: 'Doble tracción', body_style: 'rural' },
      }),
    )
    expect(facts['Tracción']).toBe('Doble tracción')
    expect(facts['Carrocería']).toBe('rural')
  })
})

describe('toShareLinkedVehicle · dealer', () => {
  it('sólo las fotos, ordenadas por sort_order y sin las vacías: ni nombre ni características', () => {
    const v = toShareLinkedVehicle({
      source: 'dealer',
      row: {
        images: [
          { url: 'https://img/c.webp', sort_order: 2 },
          { url: '', sort_order: 1 },
          { url: 'https://img/a.webp', sort_order: 0 },
        ],
      },
    })
    expect(v).toEqual({
      name: '',
      photos: ['https://img/a.webp', 'https://img/c.webp'],
      facts: [],
    })
  })

  it('tolera `images` null', () => {
    expect(
      toShareLinkedVehicle({ source: 'dealer', row: { images: null } }),
    ).toEqual({ name: '', photos: [], facts: [] })
  })

  it('aunque la fila trajera más columnas, no sale ninguna (dealer, ubicación, enlace, VIN, nota, precio)', () => {
    const noisy = {
      images: [{ url: 'https://img/a.webp', sort_order: 0 }],
      dealer_name: 'Dealer Secreto',
      dealer_location: 'Miami, FL',
      listing_url: 'https://dealer.example.com/x',
      vin: '1HGBH41JXMN109186',
      note: 'nota interna',
      dealer_price_usd: 12345,
      dealer_price_new_usd: 23456,
      dealer_price_used_usd: 34567,
    }
    const out = JSON.stringify(
      toShareLinkedVehicle({ source: 'dealer', row: noisy }),
    )
    for (const leak of [
      'Dealer Secreto',
      'Miami',
      'dealer.example.com',
      '1HGBH41JXMN109186',
      'nota interna',
      '12345',
      '23456',
      '34567',
    ]) {
      expect(out).not.toContain(leak)
    }
  })
})

describe('toShareLinkedVehicle · lo que NO sale', () => {
  it('ningún texto lleva precios, VIN ni notas internas', () => {
    const noisy = {
      ...china,
      fob_usd: 12345,
      purchase_price_china: 54321,
      note: 'costo interno',
    }
    const text = JSON.stringify(
      toShareLinkedVehicle({ source: 'china', row: noisy as ShareChinaRow }),
    )
    expect(text).not.toMatch(/12345|54321|costo interno/)
  })
})
