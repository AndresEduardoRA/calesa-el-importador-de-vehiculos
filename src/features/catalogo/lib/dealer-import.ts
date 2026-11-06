import {
  invalidDealerPayload,
  isDealerVehicleType,
  type DealerVehiclePayload,
} from '@/features/catalogo/lib/dealer-vehicle-draft'
import type { DealerVehicleType } from '@/features/catalogo/lib/dealer-vehicle-limits'

/**
 * Carga masiva de fichas dealer desde un CSV (`scripts/datos/precios-dealer-usa.csv`,
 * `scripts/importar-precios-dealer.ts`). Todo lo de acá es puro, sin I/O: leer el
 * CSV, fusionar las filas de una misma ficha y armar el plan (crear / actualizar /
 * sin cambios) contra las fichas que ya hay. El script sólo lee, imprime y escribe.
 */

export const DEALER_IMPORT_COLUMNS = [
  'brand',
  'model',
  'trim',
  'year',
  'price_new',
  'price_used',
  'vehicle_type',
] as const

/** Una fila del CSV, ya limpia: sin espacios sobrantes, año y precios como número. */
export interface DealerImportRow {
  /** Número de línea del CSV (1 = encabezado), para los mensajes de error. */
  line: number
  brand: string
  model: string
  trim: string
  year: number
  priceNew: number | null
  priceUsed: number | null
  vehicleType: DealerVehicleType
}

/** Una ficha a cargar: las filas con la misma clave natural, fusionadas. */
export interface DealerImportVehicle {
  brand: string
  model: string
  trim: string
  year: number
  priceNew: number | null
  priceUsed: number | null
  vehicleType: DealerVehicleType
  /** Cuántas filas del CSV la aportaron (2 = las dos mitades de «nuevo» y «usado»). */
  sourceRows: number
}

/** Lo que el plan necesita saber de una ficha que ya existe. */
export interface ExistingDealerVehicle {
  id: string
  brand: string | null
  model: string | null
  trim: string | null
  year: number | null
  dealer_price_new_usd: number | string | null
  dealer_price_used_usd: number | string | null
  is_active: boolean
  created_at: string
}

export type DealerImportAction = 'create' | 'update' | 'unchanged'

export interface DealerImportPricePatch {
  dealer_price_new_usd?: number
  dealer_price_used_usd?: number
  dealer_price_at: string
}

export interface DealerImportPlanItem {
  action: DealerImportAction
  vehicle: DealerImportVehicle
  title: string
  /** Lo que se inserta (`create`) — pasó por `invalidDealerPayload`. */
  payload: DealerVehiclePayload
  /** Si ya existe: la ficha elegida y cuántas otras comparten su clave. */
  existing: ExistingDealerVehicle | null
  extraMatches: number
  /** Sólo `update`: los precios que difieren, con la fecha. */
  patch: DealerImportPricePatch | null
  /** Motivo por el que la fila no se puede cargar (`invalidDealerPayload`). */
  error: string | null
}

export interface DealerImportTotals {
  create: number
  update: number
  unchanged: number
  errors: number
  /** Fichas a cargar cuya clave está repetida entre las que ya existen: se usa la más antigua. */
  ambiguous: number
}

export interface DealerImportPlan {
  items: DealerImportPlanItem[]
  totals: DealerImportTotals
}

// ── CSV ──────────────────────────────────────────────────────────────────────

/** Lector mínimo de CSV (RFC 4180: comillas dobles, `""` y saltos dentro de comillas). */
function parseCsvRecords(text: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = []
  let cells: string[] = []
  let cell = ''
  let quoted = false
  let line = 1
  let recordLine = 1
  const flushCell = () => {
    cells.push(cell)
    cell = ''
  }
  const flushRecord = () => {
    flushCell()
    if (cells.some((c) => c.trim() !== '')) {
      out.push({ line: recordLine, cells })
    }
    cells = []
  }
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i)
    if (quoted) {
      if (ch === '"') {
        if (src.charAt(i + 1) === '"') {
          cell += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        if (ch === '\n') {
          line++
        }
        cell += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      flushCell()
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src.charAt(i + 1) === '\n') {
        i++
      }
      flushRecord()
      line++
      recordLine = line
    } else {
      cell += ch
    }
  }
  if (quoted) {
    throw new Error(
      `CSV: comillas sin cerrar (registro de la línea ${recordLine})`,
    )
  }
  if (cell !== '' || cells.length > 0) {
    flushRecord()
  }
  return out
}

function cleanText(v: string): string {
  return v.replace(/\s+/g, ' ').trim()
}

function parsePrice(raw: string, line: number, column: string): number | null {
  const t = raw.trim()
  if (!t) {
    return null
  }
  const n = Number(t)
  if (!Number.isFinite(n) || !(n > 0)) {
    throw new Error(
      `CSV línea ${line}: ${column} «${t}» no es un precio mayor a cero`,
    )
  }
  return n
}

/**
 * Lee el CSV. El encabezado tiene que ser exactamente `DEALER_IMPORT_COLUMNS`
 * (en ese orden): una columna de más o de menos es un error, no una suposición.
 * Falla con el número de línea en la primera fila inválida — mejor parar que
 * cargar medio archivo.
 */
export function parseDealerImportCsv(text: string): DealerImportRow[] {
  const records = parseCsvRecords(text)
  const header = records[0]
  if (!header) {
    throw new Error('CSV vacío')
  }
  const got = header.cells.map((c) => c.trim())
  if (got.join(',') !== DEALER_IMPORT_COLUMNS.join(',')) {
    throw new Error(
      `CSV: el encabezado debe ser «${DEALER_IMPORT_COLUMNS.join(',')}» y es «${got.join(',')}»`,
    )
  }
  return records.slice(1).map(({ line, cells }) => {
    if (cells.length !== DEALER_IMPORT_COLUMNS.length) {
      throw new Error(
        `CSV línea ${line}: ${cells.length} columnas, se esperaban ${DEALER_IMPORT_COLUMNS.length}`,
      )
    }
    const [brand, model, trim, year, priceNew, priceUsed, vehicleType] =
      cells as [string, string, string, string, string, string, string]
    const b = cleanText(brand)
    const m = cleanText(model)
    if (!b || !m) {
      throw new Error(`CSV línea ${line}: marca y modelo son obligatorios`)
    }
    const y = Number(year.trim())
    if (!Number.isInteger(y) || y < 1900 || y > 2100) {
      throw new Error(`CSV línea ${line}: el año «${year.trim()}» no es válido`)
    }
    const type = vehicleType.trim()
    if (!isDealerVehicleType(type)) {
      throw new Error(`CSV línea ${line}: el tipo «${type}» no es válido`)
    }
    const pn = parsePrice(priceNew, line, 'price_new')
    const pu = parsePrice(priceUsed, line, 'price_used')
    if (pn == null && pu == null) {
      throw new Error(`CSV línea ${line}: la fila no tiene ningún precio`)
    }
    return {
      line,
      brand: b,
      model: m,
      trim: cleanText(trim),
      year: y,
      priceNew: pn,
      priceUsed: pu,
      vehicleType: type,
    }
  })
}

// ── Clave natural, título y fusión ───────────────────────────────────────────

/** La clave natural de una ficha: marca, modelo, versión y año, sin distinguir mayúsculas ni espacios de más. */
export function dealerImportKey(
  brand: string | null,
  model: string | null,
  trim: string | null,
  year: number | null,
): string {
  const norm = (v: string | null) => cleanText(v ?? '').toLowerCase()
  return [norm(brand), norm(model), norm(trim), year ?? ''].join('|')
}

/** `Marca Modelo Versión Año`, como el ejemplo del formulario («Toyota RAV4 Hybrid 2024»). */
export function dealerImportTitle(v: {
  brand: string
  model: string
  trim: string
  year: number
}): string {
  return [v.brand, v.model, v.trim, String(v.year)].filter(Boolean).join(' ')
}

/**
 * Junta las filas con la misma clave natural en una ficha (una fila con el precio
 * nuevo y otra con el usado pasan a ser una ficha con los dos). Dos filas que
 * traen el mismo precio con valores distintos, o con otro tipo, no se fusionan:
 * es un dato contradictorio y se corta. Conserva el orden de la primera aparición.
 */
export function mergeDealerImportRows(
  rows: DealerImportRow[],
): DealerImportVehicle[] {
  const byKey = new Map<string, DealerImportVehicle>()
  for (const r of rows) {
    const key = dealerImportKey(r.brand, r.model, r.trim, r.year)
    const cur = byKey.get(key)
    if (!cur) {
      byKey.set(key, {
        brand: r.brand,
        model: r.model,
        trim: r.trim,
        year: r.year,
        priceNew: r.priceNew,
        priceUsed: r.priceUsed,
        vehicleType: r.vehicleType,
        sourceRows: 1,
      })
      continue
    }
    const label = dealerImportTitle(cur)
    if (cur.vehicleType !== r.vehicleType) {
      throw new Error(
        `CSV línea ${r.line}: «${label}» repetida con otro tipo (${cur.vehicleType} / ${r.vehicleType})`,
      )
    }
    for (const [field, column] of [
      ['priceNew', 'price_new'],
      ['priceUsed', 'price_used'],
    ] as const) {
      const incoming = r[field]
      if (incoming == null) {
        continue
      }
      if (cur[field] != null && cur[field] !== incoming) {
        throw new Error(
          `CSV línea ${r.line}: «${label}» repetida con dos ${column} distintos (${cur[field]} / ${incoming})`,
        )
      }
      cur[field] = incoming
    }
    cur.sourceRows++
  }
  return [...byKey.values()]
}

// ── Plan ─────────────────────────────────────────────────────────────────────

export function isValidDealerImportDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) {
    return false
  }
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toISOString().slice(0, 10) === v
}

/** El payload de alta: el mismo que arma el formulario, con todo lo que el CSV no trae en `null`. */
export function dealerImportPayload(
  v: DealerImportVehicle,
  priceDate: string,
): DealerVehiclePayload {
  return {
    title: dealerImportTitle(v),
    brand: v.brand,
    model: v.model,
    year: v.year,
    trim: v.trim || null,
    mileage_mi: null,
    vin: null,
    color: null,
    dealer_name: null,
    dealer_location: null,
    listing_url: null,
    vehicle_type: v.vehicleType,
    dealer_price_new_usd: v.priceNew,
    dealer_price_used_usd: v.priceUsed,
    dealer_price_at: priceDate,
    note: null,
  }
}

function sameMoney(a: number | string | null, b: number | null): boolean {
  return a != null && b != null && Number(a) === b
}

/**
 * Cruza las fichas a cargar con las que ya existen (por clave natural) y decide,
 * una por una, qué hacer:
 *
 * - no existe → `create`;
 * - existe y algún precio del CSV difiere (o falta en la ficha) → `update`, sólo de
 *   esos precios (+ la fecha). Un precio que el CSV no trae no se toca, y nada más
 *   de la ficha (fotos, notas, tipo, título…) se pisa;
 * - existe y los precios ya coinciden → `unchanged`.
 *
 * Si hay varias fichas con la misma clave elige la más antigua (`created_at`, y el
 * `id` para desempatar: nunca `updated_at`, que cambia al editar) y lo informa en
 * `extraMatches`. Una fila que `invalidDealerPayload` rechaza queda con `error`.
 */
export function planDealerImport(
  vehicles: DealerImportVehicle[],
  existing: ExistingDealerVehicle[],
  priceDate: string,
): DealerImportPlan {
  const byKey = new Map<string, ExistingDealerVehicle[]>()
  for (const e of existing) {
    const key = dealerImportKey(e.brand, e.model, e.trim, e.year)
    const list = byKey.get(key)
    if (list) {
      list.push(e)
    } else {
      byKey.set(key, [e])
    }
  }
  for (const list of byKey.values()) {
    list.sort(
      (a, b) =>
        Date.parse(a.created_at) - Date.parse(b.created_at) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
  }

  const totals: DealerImportTotals = {
    create: 0,
    update: 0,
    unchanged: 0,
    errors: 0,
    ambiguous: 0,
  }
  const items = vehicles.map((vehicle): DealerImportPlanItem => {
    const payload = dealerImportPayload(vehicle, priceDate)
    const error = invalidDealerPayload(payload)
    const matches = byKey.get(
      dealerImportKey(vehicle.brand, vehicle.model, vehicle.trim, vehicle.year),
    )
    const found = matches?.[0] ?? null
    const extraMatches = matches ? matches.length - 1 : 0
    const base = {
      vehicle,
      title: payload.title,
      payload,
      existing: found,
      extraMatches,
      error,
    }
    if (error) {
      totals.errors++
    }
    if (extraMatches > 0) {
      totals.ambiguous++
    }
    if (!found) {
      totals.create++
      return { ...base, action: 'create', patch: null }
    }
    const newDiffers =
      vehicle.priceNew != null &&
      !sameMoney(found.dealer_price_new_usd, vehicle.priceNew)
    const usedDiffers =
      vehicle.priceUsed != null &&
      !sameMoney(found.dealer_price_used_usd, vehicle.priceUsed)
    if (!newDiffers && !usedDiffers) {
      totals.unchanged++
      return { ...base, action: 'unchanged', patch: null }
    }
    totals.update++
    const patch: DealerImportPricePatch = {
      ...(newDiffers && vehicle.priceNew != null
        ? { dealer_price_new_usd: vehicle.priceNew }
        : {}),
      ...(usedDiffers && vehicle.priceUsed != null
        ? { dealer_price_used_usd: vehicle.priceUsed }
        : {}),
      dealer_price_at: priceDate,
    }
    return { ...base, action: 'update', patch }
  })
  return { items, totals }
}
