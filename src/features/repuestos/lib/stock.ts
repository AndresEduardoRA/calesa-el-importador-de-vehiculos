/**
 * El stock de repuestos (B8, decisión #6 de §14): un sobrante se **pasa a stock**
 * con una nota obligatoria y sale por **una sola operación** —mover el repuesto a
 * otro proyecto— con dos formas: reasignarlo a un proyecto existente o venderlo
 * suelto (a una venta suelta existente, o a una nueva con su cliente), poniendo
 * el precio y la moneda de la venta.
 *
 * Esto es la validación del formulario y el armado de los parámetros de la RPC
 * (`move_part_item_to_project`); la base vuelve a exigir todo (la regla es suya).
 * Puro, sin I/O ni React.
 */

import { isPartCurrency, type PartCurrency } from './money'

export const MAX_NOTE = 1000
export const MAX_NAME = 200

/** Cómo sale un repuesto del stock. */
export type StockMoveMode = 'reassign' | 'sale-new' | 'sale-existing'

export interface StockMoveForm {
  mode: StockMoveMode
  /** El proyecto elegido (reasignar, o una venta suelta existente). */
  targetProjectId: string | null
  /** Sólo `sale-new`: el cliente de la venta. */
  clientName: string
  clientPhone: string
  /** Texto del precio tal como se escribe; vacío = sin precio. */
  price: string
  currency: PartCurrency
  note: string
}

export const EMPTY_STOCK_MOVE: StockMoveForm = {
  mode: 'reassign',
  targetProjectId: null,
  clientName: '',
  clientPhone: '',
  price: '',
  currency: 'USD',
  note: '',
}

/** El precio que se escribió: un número ≥ 0, `null` si está vacío, `'invalid'` si no se entiende. */
export function parsePriceText(text: string): number | null | 'invalid' {
  const t = text.trim().replace(/\s/g, '')
  if (t === '') {
    return null
  }
  // Admite «70», «70.5», «70,5» y miles con punto («1.234,50»).
  const normalized = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)
    ? t.replace(/\./g, '').replace(',', '.')
    : t.replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return 'invalid'
  }
  const n = Number(normalized)
  return Number.isFinite(n) && n >= 0 && n < 1e10
    ? Math.round(n * 100) / 100
    : 'invalid'
}

/** Una venta (a una venta suelta, nueva o existente) necesita el precio de la venta. */
export function isSaleMode(mode: StockMoveMode): boolean {
  return mode !== 'reassign'
}

/**
 * El primer problema del formulario, en castellano, o `null` si se puede enviar.
 * La base repite estas reglas; esto sólo evita el viaje y dice qué falta.
 */
export function validateStockMove(form: StockMoveForm): string | null {
  if (form.mode === 'sale-new') {
    if (!form.clientName.trim()) {
      return 'Escribí el nombre del cliente de la venta.'
    }
  } else if (!form.targetProjectId) {
    return form.mode === 'reassign'
      ? 'Elegí el proyecto al que se reasigna.'
      : 'Elegí la venta suelta a la que se suma.'
  }

  const price = parsePriceText(form.price)
  if (price === 'invalid') {
    return 'El precio no es un número válido.'
  }
  if (isSaleMode(form.mode) && price === null) {
    return 'Poné el precio de la venta.'
  }
  if (!isPartCurrency(form.currency)) {
    return 'La moneda tiene que ser USD o BOB.'
  }
  if (form.note.trim().length > MAX_NOTE) {
    return `La nota admite hasta ${MAX_NOTE} caracteres.`
  }
  return null
}

/** Los parámetros de `move_part_item_to_project` (sin los de la persona: item y proyecto esperado). */
export interface StockMoveParams {
  p_target_project_id?: string
  p_new_client_name?: string
  p_new_client_phone?: string
  p_note?: string
  p_price?: number
  p_price_currency?: PartCurrency
}

/** `exactOptionalPropertyTypes`: sólo se mandan las claves con valor. */
export function toMoveParams(form: StockMoveForm): StockMoveParams {
  const price = parsePriceText(form.price)
  const note = form.note.trim()
  const phone = form.clientPhone.trim()
  return {
    ...(form.mode === 'sale-new'
      ? {
          p_new_client_name: form.clientName.trim().slice(0, MAX_NAME),
          ...(phone ? { p_new_client_phone: phone.slice(0, MAX_NAME) } : {}),
        }
      : form.targetProjectId
        ? { p_target_project_id: form.targetProjectId }
        : {}),
    ...(note ? { p_note: note } : {}),
    ...(typeof price === 'number'
      ? { p_price: price, p_price_currency: form.currency }
      : {}),
  }
}

/** La nota obligatoria de «pasar a stock»: recortada, o el motivo por el que no vale. */
export function validateSurplusNote(
  note: string,
): { ok: true; note: string } | { ok: false; error: string } {
  const trimmed = note.trim()
  if (!trimmed) {
    return {
      ok: false,
      error:
        'Escribí por qué el repuesto pasa a stock: la nota es obligatoria.',
    }
  }
  if (trimmed.length > MAX_NOTE) {
    return { ok: false, error: `La nota admite hasta ${MAX_NOTE} caracteres.` }
  }
  return { ok: true, note: trimmed }
}
