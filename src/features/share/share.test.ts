import { describe, expect, it } from 'vitest'
import { buildVehicleText } from './share'
import type { ShareableQuote } from './quote-share'

function makeQuote(
  vehicleOverrides: Partial<NonNullable<ShareableQuote['vehicle']>> = {},
): ShareableQuote {
  return {
    id: 'quote-1',
    title: 'Toyota Corolla 2020',
    created_at: '2026-01-01T00:00:00.000Z',
    reference_url: null,
    exchange_mode: 'official',
    computed_total_usd: 1000,
    computed_total_usd_blue: null,
    creator: null,
    vehicle: {
      id: 'vehicle-1',
      name: 'Toyota Corolla 2020',
      lot: '12345678',
      year: 2020,
      image_url: null,
      source_url: null,
      auction_date: null,
      ...vehicleOverrides,
    },
  }
}

describe('buildVehicleText', () => {
  it('no agrega línea de nota cuando el vehículo no tiene auction_note', () => {
    const withoutNote = buildVehicleText(makeQuote({ auction_note: null }))
    const withUndefined = buildVehicleText(makeQuote({}))

    expect(withoutNote).not.toContain('Nota de subasta')
    expect(withUndefined).not.toContain('Nota de subasta')
    expect(withoutNote).toBe(withUndefined)
  })

  it('no agrega línea de nota cuando auction_note es solo espacios', () => {
    const text = buildVehicleText(makeQuote({ auction_note: '   ' }))

    expect(text).not.toContain('Nota de subasta')
  })

  it('agrega la nota de subasta entre el lote y el bloque técnico', () => {
    const text = buildVehicleText(
      makeQuote({ auction_note: 'Golpe frontal leve, arranca y anda' }),
    )
    const lines = text.split('\n')

    expect(lines).toContain(
      'Nota de subasta: Golpe frontal leve, arranca y anda',
    )

    const loteIndex = lines.findIndex((l) => l.startsWith('Lote:'))
    const noteIndex = lines.findIndex((l) => l.startsWith('Nota de subasta:'))
    const anoIndex = lines.findIndex((l) => l.startsWith('Año:'))

    expect(loteIndex).toBeGreaterThanOrEqual(0)
    expect(noteIndex).toBeGreaterThan(loteIndex)
    expect(anoIndex).toBeGreaterThan(noteIndex)
  })

  it('conserva los saltos de línea internos de una nota multilínea sin romper el resto del texto', () => {
    const text = buildVehicleText(
      makeQuote({
        auction_note: 'Línea uno\nLínea dos',
        color: 'Blanco',
      }),
    )
    const lines = text.split('\n')

    expect(lines).toContain('Nota de subasta: Línea uno')
    expect(lines).toContain('Línea dos')
    expect(lines).toContain('Color: Blanco')
    expect(lines).toContain('Año: 2020')
  })
})

describe('buildVehicleText · vehículo de catálogo (China/Oficina)', () => {
  const linked = {
    name: 'BYD Song Plus',
    photos: ['https://img/1.webp'],
    facts: [
      { label: 'Año', value: '2025' },
      { label: 'Combustible', value: 'Híbrido enchufable' },
    ],
  }
  const catalogQuote = (
    over: Partial<ShareableQuote> = {},
  ): ShareableQuote => ({
    ...makeQuote(),
    vehicle: null,
    title: 'Song Plus para Juana',
    linkedVehicle: linked,
    ...over,
  })

  it('lista título, modelo y características, con asesor al final', () => {
    expect(buildVehicleText(catalogQuote(), 'bolivia', 'Marcos')).toBe(
      [
        'Song Plus para Juana',
        'Vehículo: BYD Song Plus',
        'Año: 2025',
        'Combustible: Híbrido enchufable',
        'Asesor: Marcos',
      ].join('\n'),
    )
  })

  it('no repite el nombre si el título ya es el modelo, y no inventa URL ni lote', () => {
    const text = buildVehicleText(catalogQuote({ title: 'BYD Song Plus' }))
    expect(text.split('\n')[0]).toBe('BYD Song Plus')
    expect(text).not.toMatch(/Vehículo:|URL|Lote|subasta/i)
  })

  it('sin título usa el nombre del modelo', () => {
    expect(buildVehicleText(catalogQuote({ title: null })).split('\n')[0]).toBe(
      'BYD Song Plus',
    )
  })

  it('sin vehículo de catálogo (null o aún sin cargar) cae al texto de siempre', () => {
    expect(buildVehicleText(catalogQuote({ linkedVehicle: null }))).toBe(
      'Song Plus para Juana',
    )
    const { linkedVehicle: _drop, ...pending } = catalogQuote()
    expect(buildVehicleText(pending)).toBe('Song Plus para Juana')
  })

  it('USA no cambia: con `vehicle` manda el texto de subasta aunque venga linkedVehicle', () => {
    const usa = { ...makeQuote(), linkedVehicle: linked }
    expect(buildVehicleText(usa)).toBe(buildVehicleText(makeQuote()))
  })
})

describe('buildVehicleText · resumen sin vehículo (Compra dealer USA)', () => {
  const dealer = (summary: ShareableQuote['summary']): ShareableQuote => ({
    ...makeQuote(),
    title: 'Corolla para Ana',
    vehicle: null,
    summary,
  })

  it('sin `sections` el texto es el de siempre: título, encabezado, líneas, nota y asesor', () => {
    const text = buildVehicleText(
      dealer({
        heading: 'CONTENEDOR',
        lines: ['A: $1', 'B: $2'],
        footer: 'Nota',
      }),
      'bolivia',
      'Marcos',
    )
    expect(text.split('\n')).toEqual([
      'Corolla para Ana',
      'CONTENEDOR',
      'A: $1',
      'B: $2',
      'Nota',
      'Asesor: Marcos',
    ])
  })

  it('con `sections` cada bloque va separado por una línea en blanco y la nota al final', () => {
    const text = buildVehicleText(
      dealer({
        heading: 'LAS DOS',
        lines: ['Común: $1'],
        sections: [
          { heading: 'UNO', lines: ['X: $2', 'Total: $3'] },
          { heading: 'DOS', lines: ['Y: $4', 'Total: $5'] },
        ],
        footer: 'Nota',
      }),
    )
    expect(text.split('\n')).toEqual([
      'Corolla para Ana',
      'LAS DOS',
      'Común: $1',
      '',
      'UNO',
      'X: $2',
      'Total: $3',
      '',
      'DOS',
      'Y: $4',
      'Total: $5',
      '',
      'Nota',
    ])
  })

  it('con una ficha dealer vinculada (sólo fotos) el texto sigue siendo el resumen, no el de «vehículo de catálogo»', () => {
    const summary = { heading: 'CONTENEDOR', lines: ['A: $1'], footer: 'Nota' }
    const sinFicha = buildVehicleText(dealer(summary), 'bolivia', 'Marcos')
    const conFicha = buildVehicleText(
      {
        ...dealer(summary),
        linkedVehicle: { name: '', photos: ['a.webp', 'b.webp'], facts: [] },
      },
      'bolivia',
      'Marcos',
    )
    expect(conFicha).toBe(sinFicha)
    expect(conFicha).not.toMatch(/Vehículo:/)
  })
})
