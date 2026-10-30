import { describe, expect, it } from 'vitest'
import {
  coverPhotoUrl,
  resolveLinkedVehicle,
} from '@/features/cotizaciones/lib/quote-linked-vehicle'

type Source = Parameters<typeof resolveLinkedVehicle>[0]

const NONE: Source = {
  import_source: 'china',
  vehicle: null,
  catalogCover: null,
  office: null,
  catalog_vehicle_id: null,
  office_vehicle_id: null,
}

describe('coverPhotoUrl', () => {
  it('elige la de menor sort_order sin importar el orden en que llegan', () => {
    expect(
      coverPhotoUrl([
        { url: 'c', sort_order: 2 },
        { url: 'a', sort_order: 0 },
        { url: 'b', sort_order: 1 },
      ]),
    ).toBe('a')
  })

  it('ignora URLs vacías o en blanco: nunca entrega un <img src=""> roto', () => {
    expect(
      coverPhotoUrl([
        { url: '', sort_order: 0 },
        { url: '   ', sort_order: 1 },
        { url: 'ok', sort_order: 2 },
      ]),
    ).toBe('ok')
  })

  it('sin fotos (vacío, null o undefined) es null', () => {
    expect(coverPhotoUrl([])).toBeNull()
    expect(coverPhotoUrl(null)).toBeNull()
    expect(coverPhotoUrl(undefined)).toBeNull()
  })
})

describe('resolveLinkedVehicle', () => {
  it('china: nombre, año y portada del catálogo', () => {
    expect(
      resolveLinkedVehicle(
        {
          ...NONE,
          catalog_vehicle_id: 'c1',
          catalogCover: {
            description: 'Changan CS55',
            year: 2024,
            images: [
              { url: 'second', sort_order: 1 },
              { url: 'first', sort_order: 0 },
            ],
          },
        },
        { seesTrash: false },
      ),
    ).toEqual({ name: 'Changan CS55', year: 2024, coverUrl: 'first' })
  })

  it('office: título, año y portada de la unidad', () => {
    expect(
      resolveLinkedVehicle(
        {
          ...NONE,
          import_source: 'office',
          office_vehicle_id: 'o1',
          office: {
            id: 'o1',
            title: 'Hilux 2022',
            brand: 'Toyota',
            model: 'Hilux',
            year: 2022,
            price_usd: 1,
            status: 'available',
            images: [{ url: 'hilux', sort_order: 0 }],
          },
        },
        { seesTrash: false },
      ),
    ).toEqual({ name: 'Hilux 2022', year: 2022, coverUrl: 'hilux' })
  })

  it('usa: lee `vehicle`, sin rótulo de papelera aunque no haya vehículo', () => {
    const base: Source = { ...NONE, import_source: 'usa' }
    expect(resolveLinkedVehicle(base, { seesTrash: true })).toEqual({
      name: null,
      year: null,
      coverUrl: null,
    })
    expect(
      resolveLinkedVehicle(
        {
          ...base,
          vehicle: {
            name: 'Corolla',
            year: 2020,
            image_url: 'copart.jpg',
          } as Source['vehicle'],
        },
        { seesTrash: false },
      ),
    ).toEqual({ name: 'Corolla', year: 2020, coverUrl: 'copart.jpg' })
  })

  it('vínculo puesto pero embed null (papelera): rótulo según quién mira, sin foto', () => {
    const trashed: Source = { ...NONE, catalog_vehicle_id: 'c1' }
    expect(resolveLinkedVehicle(trashed, { seesTrash: true })).toEqual({
      name: 'Vehículo en la papelera',
      year: null,
      coverUrl: null,
    })
    expect(resolveLinkedVehicle(trashed, { seesTrash: false }).name).toBe(
      'Vehículo no disponible',
    )
  })

  it('sin vínculo: todo null', () => {
    expect(resolveLinkedVehicle(NONE, { seesTrash: true })).toEqual({
      name: null,
      year: null,
      coverUrl: null,
    })
  })

  it('una cotización China con unidad de Oficina usa el modelo China, no la unidad', () => {
    const resolved = resolveLinkedVehicle(
      {
        ...NONE,
        catalog_vehicle_id: 'c1',
        office_vehicle_id: 'o1',
        catalogCover: {
          description: 'Modelo',
          year: null,
          images: [{ url: 'china.jpg', sort_order: 0 }],
        },
        office: {
          id: 'o1',
          title: 'Unidad',
          brand: 'X',
          model: null,
          year: null,
          price_usd: null,
          status: 'available',
          images: [{ url: 'office.jpg', sort_order: 0 }],
        },
      },
      { seesTrash: false },
    )
    expect(resolved).toMatchObject({ name: 'Modelo', coverUrl: 'china.jpg' })
  })
})
