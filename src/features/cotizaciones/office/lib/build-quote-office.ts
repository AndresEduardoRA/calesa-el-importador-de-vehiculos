import type { QuoteKind, TablesInsert } from '@/types/database'
import type { QuoteRates } from '@/features/configuracion/lib/quote-formula'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/**
 * Motor de cálculo de cotizaciones de OFICINA — venta en plaza a precio cerrado.
 *
 * El vehículo ya está en Bolivia, publicado en el catálogo Oficina. No hay nada
 * que importar: ni FOB, ni flete, ni seguro, ni CIF, ni GA/IVA/ICE, ni póliza.
 * Solo un precio acordado con el cliente, una rebaja opcional y el tipo de
 * cambio del día. Por eso este archivo es dos órdenes de magnitud más corto que
 * `build-quote-usa.ts` (300 líneas) y `build-quote-china.ts` (345): no es que
 * falte lógica, es que el negocio no la tiene.
 *
 * TRES DESVIACIONES RESPECTO DE LOS OTROS DOS MOTORES, LAS TRES A PROPÓSITO
 * (la tercera está en el docblock de `defaultOfficeInputs`: no recibe params)
 *
 * 1. NO HAY SPLIT PARALELO/OFICIAL. En USA (`build-quote-usa.ts:166-169`) y en
 *    China (`build-quote-china.ts:222-232`) el total en Bs se parte en dos
 *    porque los IMPUESTOS se pagan al tipo de cambio oficial y el resto al
 *    paralelo. Una venta en plaza no paga impuestos de importación, así que no
 *    queda nada del lado oficial: el total va entero al paralelo. Se guarda
 *    igual `official_dollar`, como dato de referencia de la fecha en que se
 *    cotizó.
 *
 *    Corolario: este motor NO recibe `exchange_mode`, igual que los otros dos.
 *    En USA y China ese campo jamás altera un valor persistido — solo decide qué
 *    columna se MUESTRA (`lib/build-editor-quote.ts:40-43`). Si acá moviera
 *    `computed_total_bob`, Oficina sería el único origen donde un control de
 *    presentación reescribe una columna calculada, y el historial
 *    (`quote_revisions`) registraría «Total Bs: 69.600 → 50.400» por haber
 *    tocado un selector. Por eso el wizard Oficina tampoco muestra ese selector.
 *
 * 2. `total_usd_blue === total_usd`. No es un olvido ni un copy-paste. Un precio
 *    cerrado en dólares no tiene conversión de ida y vuelta que hacer: no existe
 *    un "total al oficial" distinto del que se acordó. China ya sienta el
 *    precedente (`build-quote-china.ts:236`) y su tarjeta de tasación declara
 *    `totalUsdOfficial: null`.
 *
 * NO HAY SNAPSHOT (ni `constants_snapshot` ni uno propio). El snapshot de China
 * existe para congelar ~15 constantes de negocio y que "Cotizar de nuevo" no
 * recalcule con los valores globales de hoy. Acá las únicas constantes son los
 * tres tipos de cambio, y ésos ya tienen columna plana propia.
 */

const round = (n: number) => Math.round(n * 100) / 100

// ── Inputs editables ────────────────────────────────────────────────────────

export interface OfficeInputs {
  /**
   * Precio cerrado acordado con el cliente. Se persiste en `fob_or_msrp`, la
   * columna de "precio de compra base" que los tres orígenes llenan.
   */
  agreed_price_usd: number
  /** Rebaja en USD sobre el precio acordado. 0 = sin descuento. */
  discount_usd: number
  /** TC paralelo: el que efectivamente se cobra en plaza. */
  blue_dollar: number
  /** TC oficial. No entra en el cálculo; se guarda como referencia del día. */
  official_dollar: number
  /** TC aduanero. Sólo lo usa la presentación cuando se elige ese modo. */
  customs_dollar: number
}

/**
 * Valores por defecto del wizard Oficina.
 *
 * TERCERA DESVIACIÓN A PROPÓSITO: es el único `default*Inputs` que **no recibe
 * `params` de una versión**. Oficina no tiene ningún parámetro versionable:
 * una venta en plaza no importa nada, así
 * que su fila de `quote_formula_versions` existe con `params = {}` sólo para
 * que el modelo sea simétrico. Lo único que necesita son los tres tipos de
 * cambio, que NO se versionan y siguen viniendo de `app_settings` (§1.2) —
 * exactamente el mismo hecho que ya explica por qué este motor no tiene
 * snapshot.
 */
export function defaultOfficeInputs(rates: QuoteRates): OfficeInputs {
  return {
    agreed_price_usd: 0,
    discount_usd: 0,
    blue_dollar: rates.blue_dollar,
    official_dollar: rates.official_dollar,
    customs_dollar: rates.customs_dollar,
  }
}

// ── Salida del cálculo ──────────────────────────────────────────────────────

export interface OfficeComputed {
  /** Precio acordado, antes del descuento. */
  subtotal_usd: number
  /** Descuento ya acotado a [0, subtotal]. */
  discount_usd: number
  total_usd: number
  total_bob: number
  /** Igual a `total_usd`: no hay total oficial separado. Ver el docblock. */
  total_usd_blue: number
}

export function computeOfficeQuote(i: OfficeInputs): OfficeComputed {
  const subtotal = i.agreed_price_usd

  // Acotado en el motor y no en la UI: las server actions recalculan sin
  // confiar en el cliente, así que un descuento mayor al precio (o negativo)
  // tiene que morir acá y no producir un total en negativo en la BD.
  const discount = Math.min(Math.max(0, i.discount_usd), Math.max(0, subtotal))

  // Se redondea el total ANTES de pasarlo a bolivianos, no después: así
  // `total_bob === total_usd × blue_dollar` exactamente, que es la cuenta que el
  // cliente hace con la calculadora sobre la tarjeta. Derivarlo del valor sin
  // redondear las desalinea por centavos.
  const total_usd = round(subtotal - discount)

  return {
    subtotal_usd: round(subtotal),
    discount_usd: round(discount),
    total_usd,
    total_bob: round(total_usd * i.blue_dollar),
    total_usd_blue: total_usd,
  }
}

// ── Tipo de cambio de PRESENTACIÓN ──────────────────────────────────────────

/**
 * El TC que se MUESTRA, según el selector del wizard.
 *
 * OJO: esto NO es lo que se guarda. `quotes.computed_total_bob` es canónica y
 * está SIEMPRE al paralelo (ver `computeOfficeQuote`), porque una venta en plaza
 * se cobra al paralelo y porque un control de presentación no debe reescribir
 * una columna calculada — el historial (`quote_revisions`) difiende columnas y
 * registraría un cambio de precio que nunca ocurrió.
 *
 * En modo `official` el boliviano mostrado DIFIERE a propósito del de la
 * columna. Esa divergencia es una decisión tomada, y vive acá y solo acá: todas
 * las superficies de display (tarjeta de exportación, tasación del drawer,
 * listado) pasan por estas dos funciones en vez de multiplicar por su cuenta.
 */
export function officeDisplayRate(
  exchangeMode: ExchangeMode | null | undefined,
  i: Pick<OfficeInputs, 'blue_dollar' | 'official_dollar' | 'customs_dollar'>,
): number {
  return rateForMode(
    exchangeMode ?? 'blue',
    {
      official: i.official_dollar,
      parallel: i.blue_dollar,
      customs: i.customs_dollar,
    },
    FALLBACK_QUOTE_EXCHANGE_LABELS,
  ).rate
}

/** El total en Bs que se MUESTRA, al TC elegido. Ver `officeDisplayRate`. */
export function officeDisplayBob(totalUsd: number, rate: number): number {
  return round(totalUsd * rate)
}

// ── Fila persistida en public.quotes ────────────────────────────────────────

/**
 * Vínculos/clasificación de una cotización de oficina.
 *
 * NO tiene `vehicle_id` ni `catalog_vehicle_id`: el CHECK
 * `quotes_final_requires_vehicle` (20260821120000) solo acepta
 * `office_vehicle_id` para este origen, así que los otros dos vínculos no deben
 * ser ni siquiera expresables desde acá.
 */
export interface OfficeLinks {
  /** Vehículo del catálogo Oficina que se vende. Obligatorio si es final. */
  office_vehicle_id?: string | null
  lead_id?: string | null
  title?: string | null
  kind?: QuoteKind | undefined
  exchange_mode?: ExchangeMode | null
  show_bob?: boolean
  /** Ver `QuoteLinks.formula_version_id`. */
  formula_version_id?: string | null
  // Factura del proveedor. Se ignoran si la cotización no es final, igual que
  // hacen los wizards USA y China.
  invoice_number?: string | null
  invoice_url?: string | null
  invoice_amount_usd?: number | null
  invoice_date?: string | null
}

/**
 * Construye la fila de `public.quotes` para una cotización de oficina.
 *
 * LA LISTA DE CAMPOS ES DELIBERADAMENTE CORTA, igual que en `chinaQuoteRow`.
 * Todo lo que NO está acá queda en su DEFAULT (al insertar) o intacto (al
 * actualizar), y eso es correcto:
 *
 * - `computed_tax_ga/iva/ice/total`, `computed_cif`, `computed_policy` y
 *   `computed_total_unified` se quedan en `NULL` porque en una venta en plaza
 *   esos conceptos NO EXISTEN — no es que vivan en otro lado, como pasa en
 *   China con `china_snapshot`.
 * - `constants_snapshot` y `china_snapshot` se quedan en `NULL`: no hay
 *   constantes que congelar (ver el docblock del archivo).
 * - `auction`, `commission`, `documentation`, `fees_percent`,
 *   `participation_guarantee_percent` y `show_participation_guarantee` se quedan
 *   en sus defaults, que son valores de USA (500, 700, 0.13…) y acá no
 *   significan nada.
 *
 * Insert y update comparten esta única función a propósito: dejar que el update
 * arme su propia lista sería el camino directo a que las dos se separen sin dar
 * error de tipos ni de lint.
 */
export function officeQuoteRow(
  inputs: OfficeInputs,
  computed: OfficeComputed,
  links: OfficeLinks = {},
): Omit<TablesInsert<'quotes'>, 'created_by'> {
  const isFinal = (links.kind ?? 'preliminary') === 'final'
  return {
    import_source: 'office',
    kind: links.kind ?? 'preliminary',
    office_vehicle_id: links.office_vehicle_id ?? null,
    lead_id: links.lead_id ?? null,
    title: links.title ?? null,
    exchange_mode: links.exchange_mode ?? null,
    show_bob: links.show_bob ?? false,
    formula_version_id: links.formula_version_id ?? null,
    fob_or_msrp: inputs.agreed_price_usd,
    discount_usd: computed.discount_usd,
    blue_dollar: inputs.blue_dollar,
    official_dollar: inputs.official_dollar,
    customs_dollar: inputs.customs_dollar,
    computed_total_usd: computed.total_usd,
    computed_total_bob: computed.total_bob,
    computed_total_usd_blue: computed.total_usd_blue,
    // Sólo una cotización final lleva invoice. Pasar a preventa lo limpia.
    invoice_number: isFinal ? (links.invoice_number ?? null) : null,
    invoice_url: isFinal ? (links.invoice_url ?? null) : null,
    invoice_amount_usd: isFinal ? (links.invoice_amount_usd ?? null) : null,
    invoice_date: isFinal ? (links.invoice_date ?? null) : null,
  }
}
