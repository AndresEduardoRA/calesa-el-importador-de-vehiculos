/**
 * «Se usa como» de los dos catálogos que intervienen en el pago de tributos (H13,
 * `expense_categories.purpose_key` y `document_types.purpose_key`): el propósito cableado por
 * código que cumple una fila configurable, como `contact_categories.purpose_key` en Contactos.
 * Únicos por propósito; los marca la pantalla de `/configuracion/flujos` y los valida un `CHECK`.
 *
 * - `customs_taxes`: la categoría de gasto cuyos gastos son los tributos de una DUI. La lee la
 *   base en `_customs_tax_category_id()` y decide «pagada» y la clave «Tributos pagados».
 * - `customs_tax_receipt`: el tipo de documento con el que «Registrar pago» archiva el
 *   comprobante en cada vehículo. No decide ningún veredicto.
 *
 * Ya no hay ids fijos: antes eran `e2…011` y `e1…010` del seed, que siguen marcados.
 */
export const CUSTOMS_TAXES_PURPOSE = 'customs_taxes'
export const CUSTOMS_TAX_RECEIPT_PURPOSE = 'customs_tax_receipt'

/** Cómo se dice cada propósito en el selector «Se usa como». */
export const EXPENSE_CATEGORY_PURPOSE_LABEL: Record<string, string> = {
  [CUSTOMS_TAXES_PURPOSE]: 'Tributos aduaneros',
}
export const DOCUMENT_TYPE_PURPOSE_LABEL: Record<string, string> = {
  [CUSTOMS_TAX_RECEIPT_PURPOSE]: 'Comprobante de tributos',
}
