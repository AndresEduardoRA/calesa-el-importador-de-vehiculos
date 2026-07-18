import type { CopartScrapedData } from './types'
import type { SaleStatus } from '@/types/database'

/**
 * Parsing puro del JSON SOLR de Copart → `CopartScrapedData` (mapeo al schema de
 * `vehicles`). No hace red ni toca la base: es la única pieza a modificar si
 * Copart cambia sus claves o el formato de su respuesta. El transporte vive en
 * `fetch.ts` y la orquestación/persistencia en `actions/actions-copart.ts`.
 */

export const MIN_VEHICLE_YEAR = 2025

// ──────────────────────────────────────────────────────────────────────────────
// VALIDACIÓN DE TÍTULO
// ──────────────────────────────────────────────────────────────────────────────

const REJECTED_TITLE_KEYWORDS = [
  'mv-907a',
  'bill of sale',
  'parts only',
  'junk',
  'junked',
  'duplicate',
  'scrap',
  'flood',
  'absent',
  'tbo',
  'vin altered',
  'applied with 1799',
  'owner attested',
  'repossession',
  'claim paid',
  'title pending',
  'nonrepairable',
  'non-repairable',
  'papers only',
]

export function validateTitleCode(titleCode?: string): string | null {
  if (!titleCode) {
    return null
  }
  const lower = titleCode.toLowerCase()
  for (const kw of REJECTED_TITLE_KEYWORDS) {
    if (lower.includes(kw)) {
      return `Título rechazado: "${titleCode}". Este tipo de documento no se acepta.`
    }
  }
  return null
}

// ──────────────────────────────────────────────────────────────────────────────
// PARSEO DEL JSON SOLR DE COPART
// Campos conocidos:
//   ld=nombre  lcy=año  mkn=marca  lm=modelo  clr=color  tsmn=transmisión
//   yn=patio   orr=odómetro  ad=fecha subasta
//   egn=motor  drv=tren motriz  ft=combustible  tcd=título  rd=run&drive
//   dd=daño primario  sdd/sddr=daño secundario  cy=cilindros  hk=llave
//   vehTypDesc=tipo vehículo  bstl=carrocería
//   hb=puja actual  bnp=precio buy-now  lotPlugAcv=valor retail estimado
//   dynamicLotDetails.currentBid=puja actual  dynamicLotDetails.buyTodayBid=buy now
// ──────────────────────────────────────────────────────────────────────────────

export function parseLotDetailsJson(
  payload: Record<string, unknown>,
): CopartScrapedData {
  const data = payload.data as Record<string, unknown> | undefined
  const lot = (data?.lotDetails ?? data ?? payload) as Record<string, unknown>
  const dld = (data?.dynamicLotDetails ?? {}) as Record<string, unknown>
  const result: CopartScrapedData = {}

  const ld = str(lot.ld)
  if (ld) {
    result.name = toTitleCase(ld)
  } else {
    const parts = [num(lot.lcy), str(lot.mkn), str(lot.lm)].filter(Boolean)
    if (parts.length) {
      result.name = toTitleCase(parts.join(' '))
    }
  }

  const year = num(lot.lcy)
  if (year && year > 1980) {
    result.year = year
  }

  const clr = str(lot.clr)
  if (clr) {
    result.color = toTitleCase(clr)
  }

  const tsmn = str(lot.tsmn)
  if (tsmn) {
    result.transmission = normTransmission(tsmn)
  }

  const yn = str(lot.yn)
  if (yn) {
    result.location = yn
  }

  const odo = pickOdometer(lot)
  if (odo) {
    result.mileage = odo
  }

  // Zona horaria del yard: SIEMPRE preferir ianaTimeZone del payload, luego la
  // abreviatura `tz` (p.ej. "EDT"), y sólo si faltan ambas el default.
  const yardTz = resolveYardTimeZone(str(lot.ianaTimeZone), str(lot.tz))
  result.yard_time_zone = yardTz

  // Fecha/hora de subasta = `ad` (epoch UTC). La hora del día viene de `at`
  // ("HH:mm:ss", hora local del yard). NO usar `lad` (subasta anterior) ni `lu`.
  const ad = num(lot.ad)
  if (ad && ad > 0) {
    const wc = buildAuctionWallClock(ad, str(lot.at), yardTz)
    if (wc) {
      result.auction_date = wc.date
      result.auction_end_at = wc.datetime
    }
  }

  const egn = str(lot.egn)
  if (egn) {
    result.engine_type = toTitleCase(egn)
  }

  const drv = str(lot.drv)
  if (drv) {
    result.drivetrain = drv.toUpperCase()
  }

  const ft = str(lot.ft)
  if (ft) {
    result.fuel_type = toTitleCase(ft)
  }

  const tcd = str(lot.tcd) ?? str(lot.titl) ?? str(lot.td)
  if (tcd) {
    result.title_code = tcd
  }

  const rdVal = lot.rd ?? dld.rd
  if (rdVal != null && rdVal !== '') {
    if (typeof rdVal === 'boolean') {
      result.run_and_drive = rdVal
    } else if (typeof rdVal === 'number') {
      result.run_and_drive = rdVal !== 0
    } else {
      const rdStr = String(rdVal).toLowerCase().trim()
      if (/^(yes|y|true|1)$/.test(rdStr)) {
        result.run_and_drive = true
      } else if (/^(no|n|false|0)$/.test(rdStr)) {
        result.run_and_drive = false
      }
    }
  }

  const bnp = num(lot.bnp) ?? num(dld.buyTodayBid)
  if (bnp && bnp > 0) {
    result.buy_now_price = bnp
  }

  const acv = num(lot.lotPlugAcv)
  if (acv && acv > 0) {
    result.estimated_retail_value = acv
  }

  // ── Daños ────────────────────────────────────────────────────────────────
  const dd = str(lot.dd)
  if (dd) {
    result.primary_damage = toTitleCase(dd)
  }

  const sdd = str(lot.sdd) ?? str(lot.sddr)
  if (sdd) {
    result.secondary_damage = toTitleCase(sdd)
  }

  // ── Características ──────────────────────────────────────────────────────
  const cy = str(lot.cy)
  if (cy) {
    result.cylinders = cy
  }

  const hk = str(lot.hk)
  if (hk !== undefined) {
    result.has_key = hk.toUpperCase() === 'YES'
  }

  const vehType = str(lot.vehTypDesc) ?? str(lot.vehicleTypeCode)
  if (vehType) {
    result.vehicle_type = toTitleCase(vehType)
  }

  const bstl = str(lot.bstl)
  if (bstl) {
    result.body_style = toTitleCase(bstl)
  }

  const ln = str(lot.ln)
  if (ln) {
    result.lot = ln
  }

  // ── Estados de Copart (dos ejes) ───────────────────────────────────────────
  result.sale_status = normalizeStatus(lot, dld, yardTz)
  result.sale_flags = normalizeFlags(lot, dld)

  return result
}

// ──────────────────────────────────────────────────────────────────────────────
// NORMALIZACIÓN DE ESTADOS DE COPART
// Mapea los valores crudos del scrape a las columnas sale_status / sale_flags.
// Claves confirmadas (payload data.lotDetails / dynamicLotDetails):
//   saleStatus (dld), lotSold (lot/dld), ess, lsts, pbf, bnp.
// ──────────────────────────────────────────────────────────────────────────────

/** Lee el estado de venta crudo de Copart (dynamicLotDetails.saleStatus). */
function rawSaleStatus(
  lot: Record<string, unknown>,
  dld: Record<string, unknown>,
): string {
  return (str(dld.saleStatus) ?? str(lot.saleStatus) ?? '').toUpperCase()
}

function normalizeStatus(
  lot: Record<string, unknown>,
  dld: Record<string, unknown>,
  yardTz: string,
): SaleStatus {
  // Vendida: lotSold en lot o en dynamicLotDetails.
  if (boolish(lot.lotSold) || boolish(dld.lotSold)) {
    return 'SOLD'
  }

  const status = rawSaleStatus(lot, dld)
  const ess = (str(lot.ess) ?? '').toUpperCase()
  const lsts = (str(lot.lsts) ?? '').toUpperCase()

  if (status.includes('NO_SALE')) {
    return 'NO_SALE'
  }
  if (status.includes('CANCEL')) {
    return 'CANCELLED'
  }

  // Pendiente de aprobación. Espejos: ess "On Approval", lsts "O".
  if (status === 'ON_APPROVAL' || ess === 'ON APPROVAL' || lsts === 'O') {
    return 'PENDING'
  }
  // ON_MINIMUM_BID / cualquier variante con "MINIMUM_BID" ⇒ pendiente.
  if (status.includes('MINIMUM_BID')) {
    return 'PENDING'
  }

  // Venta libre (sin reserva): LIVE si la subasta es hoy, si no FUTURE.
  if (status === 'PURE_SALE') {
    return isAuctionToday(num(lot.ad), yardTz) ? 'LIVE' : 'FUTURE'
  }

  if (status) {
    console.warn(
      `[copart] saleStatus no reconocido: "${status}" (lote ${str(lot.ln) ?? '?'})`,
    )
  }
  return 'UNKNOWN'
}

function normalizeFlags(
  lot: Record<string, unknown>,
  dld: Record<string, unknown>,
): string[] {
  const flags = new Set<string>()
  const status = rawSaleStatus(lot, dld)

  // Puja preliminar abierta.
  if (boolish(lot.pbf)) {
    flags.add('PRE_BID_OPEN')
  }

  // Compra inmediata: precio buy-now > 0 (en muchos lotes bnp === 0).
  const buyNow = num(lot.bnp)
  if (buyNow && buyNow > 0) {
    flags.add('BUY_NOW')
  }

  // Con reserva: estados ON_APPROVAL / ON_MINIMUM_BID.
  if (status === 'ON_APPROVAL' || status === 'ON_MINIMUM_BID') {
    flags.add('HAS_RESERVE')
  }

  // Venta libre (sin reserva).
  if (status === 'PURE_SALE') {
    flags.add('PURE_SALE')
  }

  // Nota: sbf/sealedBid (sealed bid) no tiene flag en el enum actual; se omite.

  return [...flags]
}

/** ¿La fecha de subasta (`ad`) cae hoy según el calendario local del yard? */
function isAuctionToday(ad: number | undefined, yardTz: string): boolean {
  if (!ad || ad <= 0) {
    return false
  }
  const dayIn = (ms: number) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: yardTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms))
  return dayIn(ad) === dayIn(Date.now())
}

function boolish(v: unknown): boolean {
  if (typeof v === 'boolean') {
    return v
  }
  if (typeof v === 'number') {
    return v !== 0
  }
  if (typeof v === 'string') {
    return /^(yes|y|true|1)$/i.test(v.trim())
  }
  return false
}

function pickOdometer(lot: Record<string, unknown>): number | undefined {
  for (const key of ['orr', 'ord', 'odometer', 'odo']) {
    const v = lot[key]
    if (typeof v === 'number' && v > 0) {
      return Math.round(v)
    }
    if (typeof v === 'string') {
      const m = parseInt(v.replace(/[^0-9]/g, ''), 10)
      if (m > 0) {
        return m
      }
    }
  }
  return undefined
}

// ──────────────────────────────────────────────────────────────────────────────
// PARSEO DE IMÁGENES COPART
// ──────────────────────────────────────────────────────────────────────────────

export function parseLotImagesJson(payload: Record<string, unknown>): string[] {
  const data = payload.data as Record<string, unknown> | undefined
  const imagesList = data?.imagesList as Record<string, unknown> | undefined
  const content = imagesList?.content
  if (!Array.isArray(content)) {
    return []
  }

  const sorted = [...content].sort((a, b) => {
    const aSeq =
      typeof (a as Record<string, unknown>)?.imageSeqNumber === 'number'
        ? ((a as Record<string, unknown>).imageSeqNumber as number)
        : 0
    const bSeq =
      typeof (b as Record<string, unknown>)?.imageSeqNumber === 'number'
        ? ((b as Record<string, unknown>).imageSeqNumber as number)
        : 0
    return aSeq - bSeq
  })

  const urls: string[] = []
  for (const item of sorted) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const img = item as Record<string, unknown>
    const url =
      (typeof img.highResUrl === 'string' && img.highResUrl) ||
      (typeof img.fullUrl === 'string' && img.fullUrl) ||
      (typeof img.thumbnailUrl === 'string' && img.thumbnailUrl) ||
      ''
    if (url && isCopartImageUrl(url)) {
      urls.push(url)
    }
  }
  return urls
}

function isCopartImageUrl(u: string): boolean {
  return u.startsWith('https://cs.copart.com/') && u.length > 40
}

// ──────────────────────────────────────────────────────────────────────────────
// HELPERS GENÉRICOS
// ──────────────────────────────────────────────────────────────────────────────

// Huso por defecto del yard cuando el payload no informa una zona reconocible.
// Debe coincidir con DEFAULT_YARD_TZ del componente VehicleAuctionCard.
const DEFAULT_YARD_TZ = 'America/Los_Angeles'

// Abreviaturas de zona que Copart suele incluir en el campo `tz`.
const TZ_ABBR: Record<string, string> = {
  PST: 'America/Los_Angeles',
  PDT: 'America/Los_Angeles',
  PT: 'America/Los_Angeles',
  MST: 'America/Denver',
  MDT: 'America/Denver',
  MT: 'America/Denver',
  CST: 'America/Chicago',
  CDT: 'America/Chicago',
  CT: 'America/Chicago',
  EST: 'America/New_York',
  EDT: 'America/New_York',
  ET: 'America/New_York',
}

/**
 * Resuelve la zona IANA del yard. Prioridad:
 *   1. `ianaTimeZone` del payload (si es un IANA con "/").
 *   2. Abreviatura `tz` (p.ej. "EDT") mapeada a IANA.
 *   3. Default sólo si faltan ambas.
 */
function resolveYardTimeZone(iana?: string, tzAbbr?: string): string {
  if (iana && iana.includes('/')) {
    return iana.trim()
  }
  if (tzAbbr) {
    const key = tzAbbr.trim().toUpperCase()
    if (TZ_ABBR[key]) {
      return TZ_ABBR[key]
    }
  }
  return DEFAULT_YARD_TZ
}

/** Hora de pared del yard formateando un epoch UTC en la zona del yard. */
function toYardWallClock(
  utcMs: number,
  timeZone: string,
): { date: string; datetime: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(utcMs))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  let hour = get('hour')
  if (hour === '24') {
    hour = '00'
  }
  const date = `${get('year')}-${get('month')}-${get('day')}`
  return { date, datetime: `${date}T${hour}:${get('minute')}` }
}

/**
 * Combina la FECHA de `ad` (calendario UTC de la subasta) con la HORA del día de
 * `at` ("HH:mm:ss", hora local del yard) → hora de pared local del yard.
 * Si `at` falta, deriva la hora desde `ad` en la zona del yard.
 */
function buildAuctionWallClock(
  ad: number,
  at: string | undefined,
  yardTz: string,
): { date: string; datetime: string } | null {
  const d = new Date(ad)
  if (isNaN(d.getTime())) {
    return null
  }

  const date = d.toISOString().slice(0, 10) // YYYY-MM-DD (calendario UTC)

  const tm = at?.match(/(\d{1,2}):(\d{2})/)
  if (tm) {
    const hhmm = `${String(Number(tm[1])).padStart(2, '0')}:${tm[2]}`
    return { date, datetime: `${date}T${hhmm}` }
  }

  // Sin `at`: tomamos fecha y hora directamente de `ad` en la zona del yard.
  return toYardWallClock(ad, yardTz)
}

// ──────────────────────────────────────────────────────────────────────────────
// EXTRACCIÓN DE LOTE + NORMALIZACIÓN DE CAMPOS
// ──────────────────────────────────────────────────────────────────────────────

export function extractCopartLot(input: string): string | null {
  const path = input.match(/\/lot\/(\d{6,})/)
  if (path) {
    return path[1]!
  }
  const query = input.match(/[?&]lot(?:Number)?=(\d{6,})/i)
  if (query) {
    return query[1]!
  }
  const bare = input.trim().match(/^(\d{6,})$/)
  if (bare) {
    return bare[1]!
  }
  return null
}

function normTransmission(
  raw: string,
): 'automatic' | 'manual' | 'cvt' | 'other' {
  const t = raw.toLowerCase()
  if (t.includes('auto')) {
    return 'automatic'
  }
  if (t.includes('cvt')) {
    return 'cvt'
  }
  if (t.includes('manual')) {
    return 'manual'
  }
  return 'other'
}

function str(v: unknown): string | undefined {
  if (typeof v === 'string' && v.trim()) {
    return v.trim()
  }
  if (typeof v === 'number') {
    return String(v)
  }
  return undefined
}

function num(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v
  }
  if (typeof v === 'string') {
    const n = Number(v.replace(/[^0-9.]/g, ''))
    if (Number.isFinite(n)) {
      return n
    }
  }
  return undefined
}

function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}
