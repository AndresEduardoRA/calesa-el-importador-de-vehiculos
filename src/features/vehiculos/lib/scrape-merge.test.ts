import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { VehicleFormDefaults } from '@/features/vehiculos/components/vehicle-form/types'
import {
  applyChoice,
  applyPhotoChoice,
  formDataToDefaults,
  mergePhotos,
  mergeScrapeOntoStored,
  scrapedToFormValues,
  vinChangeWarning,
  MERGE_FIELDS,
} from './scrape-merge'
import { mapApibaraVehicleToScrapedData } from './vehicle-auction/parse'
import {
  COPART_RICH,
  COPART_SPARSE,
} from './vehicle-auction/fixtures/apibara-recorded'

/** Un vehículo guardado con TODO lo que el formulario lleva. */
const STORED: VehicleFormDefaults = {
  lot: '98436375',
  name: 'Utility Trailer del cliente',
  vin: '3UTVS2533S8449039',
  year: '2025',
  color: 'Rojo',
  transmission: 'manual',
  mileage: '5000',
  location: 'Ciudad Vieja',
  engine_type: '6.2L 8',
  cylinders: '8',
  drivetrain: 'ALL WHEEL DRIVE',
  fuel_type: 'gasolina',
  has_key: 'true',
  title_code: 'SALVAGE CERTIFICATE',
  run_and_drive: 'false',
  body_style: 'SUV',
  vehicle_type: 'TRAILERS',
  primary_damage: 'All over',
  secondary_damage: 'Hail',
  buy_now_price: '20500',
  estimated_retail_value: '31000',
  auction_end_at: '2026-09-01T14:00:00+00:00',
  auction_date: '2026-09-01',
  yard_time_zone: 'America/New_York',
  auction_note: 'Revisar el título',
  sale_status: 'SOLD',
  sale_flags: ['BUY_NOW'],
  source_url: 'https://www.copart.com/lot/98436375',
  image_url: 'https://img/a.jpg',
  image_url_2: 'https://img/b.jpg',
}

const sparse = () =>
  scrapedToFormValues('98436375', mapApibaraVehicleToScrapedData(COPART_SPARSE))
const rich = () =>
  scrapedToFormValues('51015256', mapApibaraVehicleToScrapedData(COPART_RICH))

function change(m: ReturnType<typeof mergeScrapeOntoStored>, key: string) {
  return m.changes.find((c) => c.key === key)
}

describe('mergeScrapeOntoStored — un valor vacío nunca vacía lo guardado', () => {
  it('lo que apibara no trae queda como estaba', () => {
    const m = mergeScrapeOntoStored(STORED, sparse())
    // COPART_SPARSE: motor, transmisión, combustible, tracción, carrocería nulos y odómetro 0.
    for (const key of [
      'engine_type',
      'transmission',
      'fuel_type',
      'drivetrain',
      'body_style',
      'mileage',
    ] as const) {
      expect(m.merged[key]).toBe(STORED[key])
    }
    expect(m.missing).toEqual(
      expect.arrayContaining([
        'Motor',
        'Transmisión',
        'Combustible',
        'Tren motriz',
        'Carrocería',
        'Kilometraje',
      ]),
    )
  })

  it('el VIN ausente no se vacía (no dispara H2)', () => {
    const incoming = { ...sparse(), vin: undefined }
    const m = mergeScrapeOntoStored(STORED, incoming)
    expect(m.merged.vin).toBe(STORED.vin)
    expect(change(m, 'vin')).toBeUndefined()
    expect(m.missing).toContain('VIN')
  })

  it('un VIN en blanco tampoco', () => {
    const m = mergeScrapeOntoStored(STORED, { ...sparse(), vin: '   ' })
    expect(m.merged.vin).toBe(STORED.vin)
  })

  it('lo que el scrape nunca trae se siembra desde lo guardado', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    expect(m.merged).toMatchObject({
      cylinders: '8',
      estimated_retail_value: '31000',
      yard_time_zone: 'America/New_York',
      auction_note: 'Revisar el título',
      sale_status: 'SOLD',
      sale_flags: ['BUY_NOW'],
    })
  })

  it('sin nada que traer, el formulario es lo guardado, clave por clave', () => {
    const m = mergeScrapeOntoStored(STORED, {})
    expect(m.merged).toEqual({ ...STORED, all_images: undefined })
    expect(m.changes).toEqual([])
  })
})

describe('mergeScrapeOntoStored — qué cambia', () => {
  it('gana el nuevo y el diff dice guardado → nuevo', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    const color = change(m, 'color')!
    expect(color).toMatchObject({
      saved: 'Rojo',
      incoming: 'Black',
      defaultChoice: 'new',
      protectedByDefault: false,
    })
    expect(m.merged.color).toBe('Black')
    expect(m.merged.location).toBe('Windham (ME)')
  })

  it('el nombre guardado está protegido por defecto', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    expect(change(m, 'name')).toMatchObject({
      defaultChoice: 'saved',
      protectedByDefault: true,
    })
    expect(m.merged.name).toBe(STORED.name)
  })

  it('un campo guardado vacío se completa, también el nombre', () => {
    const m = mergeScrapeOntoStored(
      { ...STORED, name: '', color: undefined },
      rich(),
    )
    expect(change(m, 'color')).toMatchObject({ fills: true, saved: '' })
    expect(change(m, 'name')).toMatchObject({
      fills: true,
      defaultChoice: 'new',
      protectedByDefault: false,
    })
    expect(m.merged.name).toBe(rich().name)
  })

  it('no hay cambio donde sólo difieren mayúsculas, espacios o el formato del instante', () => {
    const m = mergeScrapeOntoStored(
      {
        ...STORED,
        color: ' black ',
        auction_end_at: '2026-04-24T10:00:00-04:00',
        location: 'WINDHAM  (ME)',
        mileage: '269624.0',
        source_url: 'http://copart.com/lot/51015256/algo',
      },
      { ...rich(), source_url: 'https://www.copart.com/lot/51015256' },
    )
    for (const key of [
      'color',
      'auction_end_at',
      'location',
      'mileage',
      'source_url',
    ]) {
      expect(change(m, key)).toBeUndefined()
    }
    expect(m.unchanged).toEqual(
      expect.arrayContaining([
        'Color',
        'Remate',
        'Ubicación',
        'Kilometraje',
        'Enlace',
      ]),
    )
  })

  it('el remate lleva su fecha de calendario', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    expect(m.merged.auction_end_at).toBe('2026-04-24T14:00:00.000Z')
    expect(m.merged.auction_date).toBe('2026-04-24')
  })

  it('cambiar el VIN guardado es una identidad en juego', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    expect(change(m, 'vin')).toMatchObject({
      identity: true,
      defaultChoice: 'new',
    })
  })

  it('completar un VIN vacío no lo es', () => {
    const m = mergeScrapeOntoStored({ ...STORED, vin: '' }, rich())
    expect(change(m, 'vin')).toMatchObject({ identity: false, fills: true })
  })

  it('run_and_drive sólo llega como true y no degrada un true guardado', () => {
    const m = mergeScrapeOntoStored(
      { ...STORED, run_and_drive: 'true' },
      sparse(), // run_condition 'Unknown' → ausente
    )
    expect(m.merged.run_and_drive).toBe('true')
    const up = mergeScrapeOntoStored(STORED, rich())
    expect(change(up, 'run_and_drive')).toMatchObject({
      savedLabel: 'No',
      incomingLabel: 'Sí',
    })
  })

  it('muestra los valores legibles', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    expect(change(m, 'transmission')).toMatchObject({
      savedLabel: 'Manual',
      incomingLabel: 'Automática',
    })
  })
})

describe('applyChoice', () => {
  it('«guardado» devuelve el valor guardado y no toca el resto del formulario vivo', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    const live = { ...m.merged, location: 'Escrito a mano' }
    const out = applyChoice(live, change(m, 'color')!, 'saved', STORED, rich())
    expect(out.color).toBe('Rojo')
    expect(out.location).toBe('Escrito a mano')
  })

  it('«nuevo» en el nombre protegido lo cambia', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    const out = applyChoice(m.merged, change(m, 'name')!, 'new', STORED, rich())
    expect(out.name).toBe(rich().name)
  })

  it('el remate vuelve con su fecha', () => {
    const m = mergeScrapeOntoStored(STORED, rich())
    const out = applyChoice(
      m.merged,
      change(m, 'auction_end_at')!,
      'saved',
      STORED,
      rich(),
    )
    expect(out.auction_end_at).toBe(STORED.auction_end_at)
    expect(out.auction_date).toBe('2026-09-01')
  })
})

describe('mergePhotos', () => {
  const u = (n: number) => `https://img/${n}.jpg`

  it('sin fotos en el scrape no hay nada que mostrar y las guardadas quedan', () => {
    expect(mergePhotos([u(1), u(2)], [])).toBeNull()
    const m = mergeScrapeOntoStored(STORED, {
      ...sparse(),
      all_images: undefined,
    })
    expect(m.photos).toBeNull()
    expect(m.merged.image_url).toBe('https://img/a.jpg')
    expect(m.merged.image_url_2).toBe('https://img/b.jpg')
  })

  it('las guardadas se conservan en sus slots y las nuevas llenan los libres', () => {
    const p = mergePhotos([u(1), u(2)], [u(3), u(4), u(5), u(6), u(7)])!
    expect(p.proposed).toEqual([u(1), u(2), u(3), u(4), u(5)])
    expect(p.added).toEqual([u(3), u(4), u(5)])
    expect(p.lost).toEqual([u(1), u(2)])
    expect(p.scrape).toEqual([u(3), u(4), u(5), u(6), u(7)])
  })

  it('con 5 guardadas no entra ninguna nueva, y se dice qué descartaría el scrape', () => {
    const saved = [u(1), u(2), u(3), u(4), u(5)]
    const p = mergePhotos(saved, [u(6), u(7)])!
    expect(p.proposed).toEqual(saved)
    expect(p.added).toEqual([])
    expect(p.lost).toEqual(saved)
  })

  it('el mismo conjunto no es un cambio', () => {
    expect(mergePhotos([u(1), u(2)], [u(2), u(1), u(3)].slice(0, 2))).toBeNull()
  })

  it('no duplica y descarta vacías', () => {
    const p = mergePhotos([u(1), u(1), ' '], [u(1), u(2), u(2), ''])!
    expect(p.saved).toEqual([u(1)])
    expect(p.proposed).toEqual([u(1), u(2)])
  })

  it('el selector ofrece las del scrape y las guardadas', () => {
    const p = mergePhotos([u(1)], [u(2), u(3)])!
    expect(p.all).toEqual([u(2), u(3), u(1)])
  })

  it('applyPhotoChoice escribe las 5 columnas, con huecos vacíos', () => {
    const p = mergePhotos([u(1)], [u(2), u(3)])!
    expect(applyPhotoChoice({}, p, 'scrape')).toEqual({
      image_url: u(2),
      image_url_2: u(3),
      image_url_3: '',
      image_url_4: '',
      image_url_5: '',
    })
    expect(applyPhotoChoice({}, p, 'proposed').image_url_3).toBe(u(3))
    expect(applyPhotoChoice({}, p, 'saved')).toMatchObject({
      image_url: u(1),
      image_url_2: '',
    })
  })

  it('el merge completo usa la propuesta', () => {
    const m = mergeScrapeOntoStored(STORED, {
      ...rich(),
      all_images: [u(8), 'https://img/a.jpg'],
    })
    expect(m.merged.image_url).toBe('https://img/a.jpg')
    expect(m.merged.image_url_2).toBe('https://img/b.jpg')
    expect(m.merged.image_url_3).toBe(u(8))
    expect(m.merged.all_images).toEqual([
      u(8),
      'https://img/a.jpg',
      'https://img/b.jpg',
    ])
  })
})

describe('formDataToDefaults', () => {
  it('conserva lo escrito y los campos repetidos', () => {
    const fd = new FormData()
    fd.set('name', 'Mío')
    fd.set('year', '2024')
    fd.append('sale_flags', 'BUY_NOW')
    fd.append('sale_flags', 'HAS_RESERVE')
    expect(formDataToDefaults(fd, ['x'])).toEqual({
      name: 'Mío',
      year: '2024',
      sale_flags: ['BUY_NOW', 'HAS_RESERVE'],
      all_images: ['x'],
    })
  })
})

describe('vinChangeWarning', () => {
  const lock = { phaseName: 'Embarcado', fieldKeys: ['vehicle.vin'] }

  it('avisa si cambia y la fase lo pide', () => {
    const w = vinChangeWarning(lock, 'AAA111', 'bbb222')
    expect(w).toContain('AAA111')
    expect(w).toContain('BBB222')
    expect(w).toContain('Embarcado')
  })

  it('no avisa si es el mismo (sin mirar mayúsculas), si la fase no lo pide o si no había', () => {
    expect(vinChangeWarning(lock, 'AAA111', ' aaa111 ')).toBeNull()
    expect(
      vinChangeWarning(
        { ...lock, fieldKeys: ['vehicle.current_lead'] },
        'A',
        'B',
      ),
    ).toBeNull()
    expect(vinChangeWarning(null, 'A', 'B')).toBeNull()
    expect(vinChangeWarning(lock, '', 'B')).toBeNull()
  })

  it('vaciarlo dice lo que dice la base', () => {
    expect(vinChangeWarning(lock, 'AAA111', '')).toContain(
      'no se puede dejar vacío',
    )
  })
})

describe('cobertura de claves del UPDATE', () => {
  const src = readFileSync(
    join(__dirname, '..', 'actions', 'vehicle-crud.ts'),
    'utf8',
  )

  it('todo lo que updateVehicleFromForm lee del formulario lo trae fetchVehicleById', () => {
    // Si una clave falta acá, el formulario de un import-update nace sin ella y el UPDATE la
    // escribe null: es el bug que este módulo existe para evitar.
    const update = src.slice(
      src.indexOf('export async function updateVehicleFromForm'),
      src.indexOf('export async function createVehicleFromForm'),
    )
    const written = new Set(
      [...update.matchAll(/\bfd(?:Num)?\('(\w+)'\)/g)].map((m) => m[1]!),
    )
    written.add('sale_flags')
    expect(written.size).toBeGreaterThan(25)
    const fetchSql = src.slice(
      src.indexOf('export async function fetchVehicleById'),
      src.indexOf('export async function getVehicleUpdateAccess'),
    )
    const selected = new Set(
      /\.select\(\s*'([^']+)'/
        .exec(fetchSql)![1]!
        .split(',')
        .map((c) => c.trim()),
    )
    // `estimated_retail_value` etc. están en el select; `platform` y `updated_by` no son del formulario.
    expect([...written].filter((k) => !selected.has(k))).toEqual([])
  })

  it('las reglas del merge sólo nombran claves del formulario', () => {
    const keys = new Set<string>(Object.keys(STORED))
    expect(MERGE_FIELDS.map((f) => f.key).filter((k) => !keys.has(k))).toEqual(
      [],
    )
  })
})
