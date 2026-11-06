import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  dealerImportKey,
  dealerImportTitle,
  isValidDealerImportDate,
  mergeDealerImportRows,
  parseDealerImportCsv,
  planDealerImport,
  type ExistingDealerVehicle,
} from '@/features/catalogo/lib/dealer-import'

const HEADER = 'brand,model,trim,year,price_new,price_used,vehicle_type'
const FECHA = '2026-11-06'

function csv(...lines: string[]): string {
  return `${[HEADER, ...lines].join('\n')}\n`
}

function existing(
  over: Partial<ExistingDealerVehicle> = {},
): ExistingDealerVehicle {
  return {
    id: '00000000-0000-0000-0000-00000000000a',
    brand: 'Toyota',
    model: '4RUNNER',
    trim: 'LIMITED 4WD',
    year: 2026,
    dealer_price_new_usd: '65700.00',
    dealer_price_used_usd: '57500.00',
    is_active: true,
    created_at: '2026-11-01T10:00:00Z',
    ...over,
  }
}

describe('parseDealerImportCsv', () => {
  it('lee las filas, recorta espacios y pasa año y precios a número', () => {
    const rows = parseDealerImportCsv(
      csv(
        'Toyota,4RUNNER, LIMITED  4WD ,2026,65700,57500,auto',
        'Toyota,TACOMA,SR5 4WD,2026,,44000,auto',
      ),
    )
    expect(rows).toEqual([
      {
        line: 2,
        brand: 'Toyota',
        model: '4RUNNER',
        trim: 'LIMITED 4WD',
        year: 2026,
        priceNew: 65700,
        priceUsed: 57500,
        vehicleType: 'auto',
      },
      expect.objectContaining({
        line: 3,
        priceNew: null,
        priceUsed: 44000,
      }),
    ])
  })

  it('acepta CRLF, BOM, comillas y líneas en blanco', () => {
    const rows = parseDealerImportCsv(
      `﻿${HEADER}\r\n\r\n"Ford","MUSTANG","GT, PREMIUM",2026,58000,,auto\r\n`,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ trim: 'GT, PREMIUM', line: 3 })
  })

  it('rechaza un encabezado distinto', () => {
    expect(() => parseDealerImportCsv('marca,modelo\nToyota,RAV4\n')).toThrow(
      /encabezado/,
    )
  })

  it.each([
    [
      'otro número de columnas',
      'Toyota,RAV4,LE,2026,1000',
      /línea 2: 5 columnas/,
    ],
    ['año inválido', 'Toyota,RAV4,LE,abc,1000,,auto', /año «abc»/],
    ['tipo inválido', 'Toyota,RAV4,LE,2026,1000,,suv', /tipo «suv»/],
    ['precio cero', 'Toyota,RAV4,LE,2026,0,,auto', /price_new «0»/],
    ['precio no numérico', 'Toyota,RAV4,LE,2026,,12k,auto', /price_used «12k»/],
    ['sin ningún precio', 'Toyota,RAV4,LE,2026,,,auto', /ningún precio/],
    ['sin modelo', 'Toyota,,LE,2026,1000,,auto', /marca y modelo/],
  ])('rechaza %s, con el número de línea', (_name, line, message) => {
    expect(() => parseDealerImportCsv(csv(line))).toThrow(message)
  })
})

describe('mergeDealerImportRows', () => {
  it('junta el precio nuevo y el usado de una misma ficha (mayúsculas y espacios no cuentan)', () => {
    const merged = mergeDealerImportRows(
      parseDealerImportCsv(
        csv(
          'Chevrolet,CORVETTE STINGRAY,1LT,2026,80000,,auto',
          'Chevrolet,CORVETTE STINGRAY,3LT,2026,,81300,auto',
          'chevrolet,Corvette  Stingray,1lt,2026,,72700,auto',
        ),
      ),
    )
    expect(merged).toHaveLength(2)
    expect(merged[0]).toMatchObject({
      trim: '1LT',
      priceNew: 80000,
      priceUsed: 72700,
      sourceRows: 2,
    })
    expect(merged[1]).toMatchObject({ trim: '3LT', sourceRows: 1 })
  })

  it('no confunde años distintos', () => {
    const merged = mergeDealerImportRows(
      parseDealerImportCsv(
        csv(
          'Toyota,RAV4,LE 4WD,2025,30000,,auto',
          'Toyota,RAV4,LE 4WD,2026,31000,,auto',
        ),
      ),
    )
    expect(merged).toHaveLength(2)
  })

  it('corta si dos filas traen el mismo precio con valores distintos', () => {
    expect(() =>
      mergeDealerImportRows(
        parseDealerImportCsv(
          csv(
            'Toyota,RAV4,LE,2026,30000,,auto',
            'Toyota,RAV4,LE,2026,31000,,auto',
          ),
        ),
      ),
    ).toThrow(/dos price_new distintos/)
  })

  it('corta si dos filas de una ficha traen otro tipo', () => {
    expect(() =>
      mergeDealerImportRows(
        parseDealerImportCsv(
          csv(
            'Toyota,RAV4,LE,2026,30000,,auto',
            'Toyota,RAV4,LE,2026,,25000,hybrid',
          ),
        ),
      ),
    ).toThrow(/otro tipo/)
  })
})

describe('título y clave natural', () => {
  it('el título es «Marca Modelo Versión Año»', () => {
    expect(
      dealerImportTitle({
        brand: 'Toyota',
        model: '4RUNNER',
        trim: 'LIMITED 4WD',
        year: 2026,
      }),
    ).toBe('Toyota 4RUNNER LIMITED 4WD 2026')
    expect(
      dealerImportTitle({
        brand: 'Ford',
        model: 'F-150',
        trim: '',
        year: 2026,
      }),
    ).toBe('Ford F-150 2026')
  })

  it('la clave no distingue mayúsculas ni espacios, y trata null como vacío', () => {
    expect(dealerImportKey(' toyota', '4Runner', 'limited  4wd', 2026)).toBe(
      dealerImportKey('Toyota', '4RUNNER', 'LIMITED 4WD', 2026),
    )
    expect(dealerImportKey('Ford', 'F-150', null, 2026)).toBe(
      dealerImportKey('Ford', 'F-150', '', 2026),
    )
  })
})

describe('planDealerImport', () => {
  const vehicles = mergeDealerImportRows(
    parseDealerImportCsv(
      csv(
        'Toyota,4RUNNER,LIMITED 4WD,2026,65700,57500,auto',
        'Toyota,4RUNNER,SR5 4WD,2026,46200,44300,auto',
        'Toyota,SEQUOIA,TRD PRO 4WD,2026,,77500,auto',
      ),
    ),
  )

  it('sobre una base vacía todo se crea, con el payload del alta y la fecha', () => {
    const plan = planDealerImport(vehicles, [], FECHA)
    expect(plan.totals).toEqual({
      create: 3,
      update: 0,
      unchanged: 0,
      errors: 0,
      ambiguous: 0,
    })
    expect(plan.items[0]).toMatchObject({
      action: 'create',
      title: 'Toyota 4RUNNER LIMITED 4WD 2026',
      payload: {
        brand: 'Toyota',
        model: '4RUNNER',
        trim: 'LIMITED 4WD',
        year: 2026,
        vehicle_type: 'auto',
        dealer_price_new_usd: 65700,
        dealer_price_used_usd: 57500,
        dealer_price_at: FECHA,
        mileage_mi: null,
        note: null,
      },
    })
    expect(plan.items[2]?.payload).toMatchObject({
      dealer_price_new_usd: null,
      dealer_price_used_usd: 77500,
    })
  })

  it('idempotente: con las fichas ya cargadas, la segunda pasada no cambia nada', () => {
    const first = planDealerImport(vehicles, [], FECHA)
    const loaded = first.items.map((it, i) =>
      existing({
        id: `00000000-0000-0000-0000-0000000000${10 + i}`,
        brand: it.payload.brand,
        model: it.payload.model,
        trim: it.payload.trim,
        year: it.payload.year,
        dealer_price_new_usd: it.payload.dealer_price_new_usd,
        dealer_price_used_usd: it.payload.dealer_price_used_usd,
      }),
    )
    const second = planDealerImport(vehicles, loaded, '2026-12-31')
    expect(second.totals).toEqual({
      create: 0,
      update: 0,
      unchanged: 3,
      errors: 0,
      ambiguous: 0,
    })
    expect(second.items.every((i) => i.patch == null)).toBe(true)
  })

  it('encuentra la ficha sin distinguir mayúsculas y actualiza sólo los precios que difieren', () => {
    const plan = planDealerImport(
      vehicles,
      [
        existing({
          brand: 'TOYOTA',
          model: '4runner',
          trim: 'limited 4wd',
          dealer_price_new_usd: '60000.00',
          dealer_price_used_usd: '57500.00',
        }),
      ],
      FECHA,
    )
    expect(plan.items[0]).toMatchObject({
      action: 'update',
      patch: { dealer_price_new_usd: 65700, dealer_price_at: FECHA },
    })
    expect(plan.items[0]?.patch).not.toHaveProperty('dealer_price_used_usd')
    expect(plan.totals).toMatchObject({ create: 2, update: 1, unchanged: 0 })
  })

  it('un precio que el CSV no trae no se toca; uno que la ficha no tenía se completa', () => {
    const only = vehicles.slice(2) // SEQUOIA: sólo usado
    const keep = planDealerImport(
      only,
      [
        existing({
          model: 'SEQUOIA',
          trim: 'TRD PRO 4WD',
          dealer_price_new_usd: '90000.00',
          dealer_price_used_usd: '77500.00',
        }),
      ],
      FECHA,
    )
    expect(keep.items[0]?.action).toBe('unchanged')

    const fill = planDealerImport(
      only,
      [
        existing({
          model: 'SEQUOIA',
          trim: 'TRD PRO 4WD',
          dealer_price_new_usd: '90000.00',
          dealer_price_used_usd: null,
        }),
      ],
      FECHA,
    )
    expect(fill.items[0]).toMatchObject({
      action: 'update',
      patch: { dealer_price_used_usd: 77500, dealer_price_at: FECHA },
    })
  })

  it('con varias fichas de la misma clave elige la más antigua y lo informa', () => {
    const plan = planDealerImport(
      vehicles.slice(0, 1),
      [
        existing({
          id: 'b',
          created_at: '2026-11-03T00:00:00Z',
          dealer_price_new_usd: '1.00',
        }),
        existing({
          id: 'a',
          created_at: '2026-11-01T00:00:00Z',
          dealer_price_new_usd: '2.00',
        }),
      ],
      FECHA,
    )
    expect(plan.items[0]?.existing?.id).toBe('a')
    expect(plan.items[0]?.extraMatches).toBe(1)
    expect(plan.totals.ambiguous).toBe(1)
  })

  it('una ficha archivada también cuenta como existente (no se duplica)', () => {
    const plan = planDealerImport(
      vehicles.slice(0, 1),
      [existing({ is_active: false })],
      FECHA,
    )
    expect(plan.items[0]?.action).toBe('unchanged')
  })

  it('una fila que el alta rechazaría queda con error', () => {
    const [v] = vehicles
    const bad = planDealerImport(
      [{ ...v!, brand: 'X', model: 'Y', year: 1800 }],
      [],
      FECHA,
    )
    expect(bad.items[0]?.error).toMatch(/año/)
    expect(bad.totals.errors).toBe(1)
  })
})

describe('isValidDealerImportDate', () => {
  it('acepta fechas reales y rechaza el resto', () => {
    expect(isValidDealerImportDate('2026-11-06')).toBe(true)
    expect(isValidDealerImportDate('2026-02-30')).toBe(false)
    expect(isValidDealerImportDate('06/11/2026')).toBe(false)
  })
})

describe('scripts/datos/precios-dealer-usa.csv (el Excel de precios dealer)', () => {
  const text = fs.readFileSync(
    path.resolve(
      import.meta.dirname,
      '../../../../scripts/datos/precios-dealer-usa.csv',
    ),
    'utf8',
  )
  const rows = parseDealerImportCsv(text)
  const merged = mergeDealerImportRows(rows)

  it('68 filas con datos que quedan en 66 fichas', () => {
    expect(rows).toHaveLength(68)
    expect(merged).toHaveLength(66)
  })

  it('16 con los dos precios, 45 sólo con el nuevo y 5 sólo con el usado', () => {
    const both = merged.filter((v) => v.priceNew != null && v.priceUsed != null)
    const onlyNew = merged.filter(
      (v) => v.priceNew != null && v.priceUsed == null,
    )
    const onlyUsed = merged.filter(
      (v) => v.priceNew == null && v.priceUsed != null,
    )
    expect([both.length, onlyNew.length, onlyUsed.length]).toEqual([16, 45, 5])
  })

  it('Corvette Stingray 1LT y 2LT quedan fusionadas, con sus dos precios', () => {
    const find = (trim: string) =>
      merged.filter((v) => v.model === 'CORVETTE STINGRAY' && v.trim === trim)
    expect(find('1LT')).toEqual([
      expect.objectContaining({
        priceNew: 80000,
        priceUsed: 72700,
        sourceRows: 2,
      }),
    ])
    expect(find('2LT')).toEqual([
      expect.objectContaining({
        priceNew: 101300,
        priceUsed: 77300,
        sourceRows: 2,
      }),
    ])
    expect(find('3LT')).toHaveLength(1)
  })

  it('la separación modelo / versión es la de la tabla, no una heurística', () => {
    const pick = (brand: string, model: string, trim: string) =>
      merged.find(
        (v) => v.brand === brand && v.model === model && v.trim === trim,
      )
    expect(pick('Toyota', '4RUNNER', 'LIMITED 4WD')).toMatchObject({
      priceNew: 65700,
      priceUsed: 57500,
    })
    expect(pick('Ford', 'F-150', 'RAPTOR 4WD')).toBeDefined()
    expect(pick('Ford', 'MUSTANG MACH-E', 'GT AWD')).toBeDefined()
    expect(pick('Lexus', 'GX 550', 'OVERTRAIL 4WD')).toBeDefined()
  })

  it('limpieza: sin espacios sobrantes y la errata de «HIGH COUNTRY» corregida', () => {
    expect(merged.find((v) => v.model === 'SUBURBAN')?.trim).toBe('Z71 4WD')
    expect(
      merged.find((v) => v.model === 'TAHOE' && /HIGH/.test(v.trim))?.trim,
    ).toBe('HIGH COUNTRY 4WD')
    expect(text).not.toMatch(/COUNRTY/)
    for (const v of merged) {
      expect(dealerImportTitle(v)).toBe(dealerImportTitle(v).trim())
    }
  })

  it('tipo: híbrido para todo «HYBRID», los LX 700h y los Mach-E; el resto, auto', () => {
    const hybrid = merged.filter((v) => v.vehicleType === 'hybrid')
    const expected = merged.filter(
      (v) =>
        /HYBRID/.test(`${v.model} ${v.trim}`) ||
        v.model === 'LX 700h' ||
        v.model === 'MUSTANG MACH-E',
    )
    expect(hybrid.map(dealerImportTitle).sort()).toEqual(
      expected.map(dealerImportTitle).sort(),
    )
    expect(
      merged
        .filter((v) => v.model === 'MUSTANG MACH-E')
        .map((v) => v.vehicleType),
    ).toEqual(['hybrid', 'hybrid', 'hybrid'])
    expect(
      merged.filter((v) => v.model === 'LX 700h').map((v) => v.vehicleType),
    ).toEqual(['hybrid', 'hybrid'])
    expect(merged.filter((v) => v.vehicleType === 'auto').length).toBe(
      merged.length - hybrid.length,
    )
    expect(merged.every((v) => v.vehicleType !== ('moto' as never))).toBe(true)
  })

  it('el plan sobre una base vacía crea 66 y ninguna falla la validación del alta; la segunda pasada da 0', () => {
    const first = planDealerImport(merged, [], FECHA)
    expect(first.totals).toMatchObject({ create: 66, update: 0, errors: 0 })
    const loaded = first.items.map((it, i) =>
      existing({
        id: `id-${i}`,
        brand: it.payload.brand,
        model: it.payload.model,
        trim: it.payload.trim,
        year: it.payload.year,
        dealer_price_new_usd: it.payload.dealer_price_new_usd,
        dealer_price_used_usd: it.payload.dealer_price_used_usd,
      }),
    )
    expect(planDealerImport(merged, loaded, FECHA).totals).toEqual({
      create: 0,
      update: 0,
      unchanged: 66,
      errors: 0,
      ambiguous: 0,
    })
  })

  it('los títulos no se repiten (no hay dos fichas con el mismo título)', () => {
    const titles = merged.map((v) => dealerImportTitle(v).toLowerCase())
    expect(new Set(titles).size).toBe(titles.length)
  })
})
