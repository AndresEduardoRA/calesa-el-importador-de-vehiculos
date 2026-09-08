import { fmtDayMonth } from '@/lib/dates'
import { dayDiff } from './inbox-buckets'

/**
 * Categoría de gasto «Tributos aduaneros» y tipo de documento «Comprobante de
 * pago de tributos aduaneros», los dos fijados por el seed
 * (`supabase/seed/02_catalogos.sql:79` y `:56`, con `ON CONFLICT (id) DO
 * NOTHING`).
 *
 * Van por **id** y no por nombre a propósito: la Decisión 2 del rediseño
 * vuelve editable el nombre de un tipo de documento desde la pantalla de
 * configuración, así que el nombre deja de ser una clave estable. El id sí lo
 * es, y es el mismo que usa `logistics_customs_tax_status()` del lado de SQL —
 * si alguna vez cambian, cambian en los dos lados a la vez.
 */
export const TRIBUTOS_EXPENSE_CATEGORY_ID =
  'e2000000-0000-0000-0000-000000000011'
export const TAX_RECEIPT_DOCUMENT_TYPE_ID =
  'e1000000-0000-0000-0000-000000000010'

/**
 * El estado de pago de una DUI. **Lo decide SQL, no esto**: sale tal cual de
 * `logistics_customs_tax_status()`, cuyo `case` es el único lugar del proyecto
 * donde vive la condición de «pagada» (ver el `COMMENT` de esa función). Acá
 * solo se lo nombra para poder mapearlo a copy.
 */
export type TaxPaymentStatus =
  'sin-vehiculos' | 'sin-pago' | 'parcial' | 'pagado'

/** Espejo de una fila de `logistics_customs_tax_status()`. */
export interface DeclarationTaxStatus {
  declarationId: string
  taxDueDate: string | null
  /** Vehículos activos de la DUI **que el caller puede ver** (§E.3). */
  activeVehicles: number
  paidVehicles: number
  lastPaymentDate: string | null
  amountUsd: number | null
  vehiclesWithReceipt: number
  status: TaxPaymentStatus
}

/**
 * `critico` rojo · `aviso` ámbar→copper · `ok` verde · `pendiente` gris.
 * `pendiente` cubre los dos casos sin urgencia —sin plazo cargado y plazo
 * lejano—: en los dos el gris dice lo mismo, «no mires acá hoy».
 */
export type TaxDueTone = 'critico' | 'aviso' | 'ok' | 'pendiente'

/**
 * Cómo se pinta cada tono. Vive acá y no en la tabla porque desde G11 lo usan
 * **dos** superficies —la columna «Plazo de tributos» de `/declaraciones` y la
 * fila «Declaración de aduana» de la ficha del vehículo— y una segunda copia es
 * exactamente lo que `lib/aforo.ts` documenta como el origen de su bug: cuatro
 * copias, tres variantes, todas pintando texto con el hue base en vez del token
 * `-ink`. Los `-ink` conmutan con el tema; los hues base no.
 */
export const TAX_DUE_TONE_CLASS: Record<TaxDueTone, string> = {
  critico: 'font-semibold text-(--color-rust-ink)',
  aviso: 'font-medium text-(--color-copper-ink)',
  ok: 'font-medium text-(--color-pine-ink)',
  pendiente: 'text-(--color-ink-faint)',
}

export interface TaxDueLabel {
  text: string
  tone: TaxDueTone
  /** Sub-línea opcional de la celda. Es donde se cuentan los casos que el
   *  prototipo no dibuja: cobertura parcial, comprobante faltante, DUI sin
   *  vehículos. */
  hint: string | null
}

/** Lo mínimo para redactar la columna y elegir la acción de la fila. */
export interface CustomsRowInput {
  duiNumber: string | null
  tax: DeclarationTaxStatus
}

/**
 * El texto de la columna «Plazo de tributos», **compartido por la tabla y por
 * la página de detalle**. Que sea una sola función es el punto: las dos
 * superficies hablan del mismo hecho y no pueden redactarlo distinto.
 *
 * Los umbrales espejan los de `TaxDueBadge` (`customs-card.tsx:54-77`), que
 * sigue vivo en el resumen del vehículo: vencido o venciendo mañana es rojo,
 * hasta tres días es aviso, el resto es gris.
 *
 * `today` entra por parámetro y no se llama a `boliviaToday()` acá adentro:
 * `lib/` es puro y esto se testea con fechas fijas.
 */
export function taxDueLabel(
  { duiNumber, tax }: CustomsRowInput,
  today: string,
): TaxDueLabel {
  if (tax.status === 'pagado') {
    const missing = tax.paidVehicles - tax.vehiclesWithReceipt
    return {
      text: tax.lastPaymentDate
        ? `Pagado el ${fmtDayMonth(tax.lastPaymentDate)}`
        : 'Pagado',
      tone: 'ok',
      // Monto sin comprobante: cuenta como pagada igual —lo que mueve el plazo
      // es la plata— pero la falta se dice, no se esconde. El tipo además ya
      // es requisito esperado de la fase 023, así que también aparece solo en
      // el checklist del vehículo.
      hint:
        missing > 0
          ? `Falta el comprobante en ${missing} de ${tax.paidVehicles}`
          : null,
    }
  }

  const partial =
    tax.status === 'parcial'
      ? `Parcial: ${tax.paidVehicles} de ${tax.activeVehicles} pagados`
      : tax.status === 'sin-vehiculos'
        ? 'Sin vehículos amparados'
        : null

  if (tax.taxDueDate == null) {
    return {
      // Copy del prototipo para la fila sin DUI. Con número pero sin plazo el
      // hecho es otro y el texto también.
      text: duiNumber == null ? 'Sin plazo: falta el DUI' : 'Sin plazo cargado',
      tone: 'pendiente',
      hint: partial,
    }
  }

  const days = dayDiff(today, tax.taxDueDate)
  if (days < 0) {
    return { text: `Vencido hace ${-days} d`, tone: 'critico', hint: partial }
  }
  if (days === 0) {
    return { text: 'Vence hoy', tone: 'critico', hint: partial }
  }
  return {
    text: `Vence en ${days} d`,
    tone: days <= 3 ? 'aviso' : 'pendiente',
    hint: partial,
  }
}

export type CustomsActionKind =
  'cargar-numero' | 'registrar-pago' | 'cerrar-dui' | 'ver-plazos'

export interface CustomsRowAction {
  kind: CustomsActionKind
  label: string
  /** El prototipo reserva el botón primario para las filas críticas. */
  primary: boolean
  /** Permiso que hace falta para que el verbo se ofrezca. `null` = ninguno. */
  permission: 'customs' | 'expenses' | null
}

/**
 * La acción contextual de la fila — las cuatro del prototipo, en orden de
 * precedencia. Reproduce sus 6 filas (`Logística Rediseño.dc.html:1042-1048`):
 *
 * | Fila del prototipo         | Estado                       | Acción         |
 * | -------------------------- | ---------------------------- | -------------- |
 * | `Sin número todavía`       | sin `dui_number`             | Cargar número  |
 * | `Pagado el 12 jul`         | `pagado`                     | Cerrar DUI     |
 * | `Vencido hace 30/18 d`     | vencida                      | Registrar pago |
 * | `Vence hoy`                | vence hoy                    | Registrar pago |
 * | `Vence en 3 d`             | resto                        | Ver plazos     |
 *
 * `Registrar pago` es la única primaria, igual que el `tone === 'critico'` del
 * prototipo (`:1433`). Y una DUI **parcial** cae en `Registrar pago` aunque ya
 * tenga plata cargada: le falta cobertura y el plazo la sigue corriendo.
 */
export function customsRowAction(
  { duiNumber, tax }: CustomsRowInput,
  today: string,
): CustomsRowAction {
  if (duiNumber == null) {
    return {
      kind: 'cargar-numero',
      label: 'Cargar número',
      primary: false,
      permission: 'customs',
    }
  }
  if (tax.status === 'pagado') {
    return {
      kind: 'cerrar-dui',
      label: 'Cerrar DUI',
      primary: false,
      permission: 'customs',
    }
  }
  if (tax.taxDueDate != null && dayDiff(today, tax.taxDueDate) <= 0) {
    return {
      kind: 'registrar-pago',
      label: 'Registrar pago',
      primary: true,
      permission: 'expenses',
    }
  }
  return {
    kind: 'ver-plazos',
    label: 'Ver plazos',
    primary: false,
    permission: null,
  }
}

/**
 * ¿Se dibuja el verbo? §E.4: sin permiso de escritura «se va `Nueva
 * declaración` y las acciones por fila; la tabla queda». `Ver plazos` no pide
 * ninguno —es navegación, no una acción— así que sobrevive; el resto
 * desaparece en vez de ofrecer algo que el servidor va a rechazar. Un asesor
 * sin `logistics.expense.write` ve `Ver plazos` donde un admin ve `Registrar
 * pago`.
 */
export function canRunCustomsAction(
  action: CustomsRowAction,
  perms: { canWriteCustoms: boolean; canWriteExpenses: boolean },
): boolean {
  if (action.permission === 'customs') {
    return perms.canWriteCustoms
  }
  if (action.permission === 'expenses') {
    return perms.canWriteExpenses
  }
  return true
}
