import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { ShareExchangeMode } from '@/features/share/types'

// ─────────────────────────────────────────────────────────────────────────
// TIPOS DE DATOS de la tarjeta exportable (CRUD completo: edita / agrega /
// quita ítems y grupos).
//
// Son la forma de PRESENTACIÓN del export: viven en `share/` (la capa de
// exportación/compartir) y los produce `cotizaciones/` con sus builders. Las
// tarjetas concretas (USA/China) se pasan como `template`.
// ─────────────────────────────────────────────────────────────────────────

export type QuoteLineItem = {
  /** Concepto (columna izquierda) */
  label: string
  /** Monto en USD */
  value: number
  /** Descripción (columna teal) */
  description: string
  /** Color de la celda de valor; si omitido usa defaultValueAccent del grupo */
  valueAccent?: 'yellow' | 'green' | 'orange'
}

export type QuoteGroup = {
  items: QuoteLineItem[]
  /** "Paralelo" | "Oficial" */
  tipoCambio: string
  /** Tipo de cambio numérico, ej. 9.6 / 6.97 */
  rate: number
  /** Plazo de pago, ej. "2 días" / "7 días" / "3½ a 4 meses" */
  plazo: string
  /** Acento de color para las celdas de cambio/plazo */
  accent: 'parallel' | 'official'
  /** Color por defecto para celdas de valor en el grupo */
  defaultValueAccent?: 'yellow' | 'green' | 'orange'
  /** Color de las celdas de tipo de cambio (solo relevante para accent "parallel") */
  exchangeColor?: 'yellow' | 'green'
  /** Color de la celda de plazo (solo relevante para accent "parallel") */
  plazoColor?: 'yellow' | 'green'
  /** Color de las celdas de descripción del grupo; omitido = teal oscuro */
  descAccent?: 'light'
}

export type QuoteExportData = {
  /** Para nombre del archivo descargado */
  quoteId: string
  logoUrl?: string | null | undefined
  /** Fecha ya formateada, ej. "Sunday, June 07, 2026" */
  date: string
  /** Título superior centrado, ej. "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS" */
  category: string
  /** Título del vehículo, ej. "2025 TOYOTA COROLLA LE (HIBRIDO)" */
  title: string
  /** Iniciales / nombre del asesor, ej. "D.B." */
  asesor: string
  groups: QuoteGroup[]
  /** Total dólar paralelo */
  totalUsd: number
  /** Total dólar oficial (USD) */
  totalUsdOfficial?: number | undefined
  /** Total dólar unificado */
  totalUnified?: number | undefined
  /** Total en USD reexpresado al tipo de cambio aduanero. */
  totalUsdCustoms?: number | undefined
  /** Total en bolivianos */
  totalBob: number
  /**
   * Segundo boliviano, al TC oficial — solo Oficina lo produce (precio
   * cerrado sin USD oficial separado, pero el Bs sí varía según el TC
   * elegido; ver `officeDisplayRate`). `undefined` en USA/China.
   */
  totalBobOfficial?: number | undefined
  /** Controla qué filas de total se muestran. Default: 'both' (paralelo + BOB). */
  exchangeMode?: ShareExchangeMode | undefined
  /** Override explícito de si se muestra el total en bolivianos. Si se omite, se deriva de exchangeMode. */
  showBob?: boolean | undefined
  /** Nota junto al total */
  totalNote: string
  /** Nota referencial inferior */
  disclaimer: string
  /** Etiqueta de garantía */
  garantiaLabel: string
  /** Monto de garantía en USD */
  garantiaValue: number
  /** Si es false, oculta la fila de garantía en el export. Default true. */
  showParticipationGuarantee?: boolean | undefined
  /** Modo Live: oculta los símbolos de moneda ($/Bs), conservando el número. */
  hideCurrency?: boolean | undefined
  /**
   * Plantilla versionada ya resuelta (docs/plantillas-cotizacion.md §10),
   * para el renderer único `QuoteCard`. `undefined` = todavía no se intentó
   * resolver; `null` = se intentó y no se pudo (tabla vacía/inalcanzable o
   * definición inválida — `resolveCardTemplate` ya lo logueó). En los dos
   * casos `resolveExportTemplate` muestra `CardTemplateUnavailable` (§9.4):
   * no hay componente legado al que caer.
   */
  cardDefinition?: QuoteCardDefinition | null | undefined
  /** Bolsa plana de variables para `cardDefinition` (§4). Sólo tiene sentido
   *  junto con `cardDefinition`. */
  cardContext?: CardContext | undefined
}
