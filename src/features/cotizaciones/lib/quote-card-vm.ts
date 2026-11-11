import {
  IMPORT_SOURCE_LABEL,
  KIND_LABEL,
} from '@/features/cotizaciones/constants'
import {
  assertFinalVehicleLink,
  DEALER_PRELIMINARY_ONLY,
} from '@/features/cotizaciones/lib/quote-validation'
import { resolveLinkedVehicle } from '@/features/cotizaciones/lib/quote-linked-vehicle'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import type { SoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import type { UserRole } from '@/types/database'

export type QuoteValidationLevel = 'valid' | 'reported' | 'invalid'

/** Mismos textos que se van a mostrar en el semáforo — "active" solo dice
 * "nadie la reportó", no "alguien la aprobó", por eso no es "Aprobado". */
const VALIDATION_LABEL: Record<QuoteValidationLevel, string> = {
  valid: 'Vigente',
  reported: 'Reportada',
  invalid: 'Inválida',
}

/**
 * Único lugar donde vive el criterio de nivel de validación — hoy duplicado
 * inline en `status-semaphore.tsx:14-15`; ese componente debería importar
 * esta función en vez de repetir la regla (no se hace en este cambio).
 */
export function quoteValidationLevel(
  status: string,
  reportsCount: number | null | undefined,
): QuoteValidationLevel {
  if (status === 'invalid') {
    return 'invalid'
  }
  if ((reportsCount ?? 0) > 0) {
    return 'reported'
  }
  return 'valid'
}

export type QuoteCardActionKey =
  'convert_to_sale' | 'review_and_authorize' | 'reactivate'

const PRIMARY_ACTION_LABEL: Record<QuoteValidationLevel, QuoteCardActionKey> = {
  valid: 'convert_to_sale',
  reported: 'review_and_authorize',
  invalid: 'reactivate',
}

const ACTION_LABEL: Record<QuoteCardActionKey, string> = {
  convert_to_sale: 'Convertir en venta',
  review_and_authorize: 'Revisar y autorizar',
  reactivate: 'Reactivar para corregir',
}

/** Los 6 costos base que arma el wizard. NOT NULL en `quotes`
 * (`database.generated.ts:2858-2916`), nunca `null` — así que "vacío" y "$0
 * real" son indistinguibles a nivel de fila. `kind` es por
 * eso una HEURÍSTICA de UI, no un dato persistido: no hay columna
 * `no_cost`/`is_free` y no se migra una porque `quotes` es una tabla
 * compartida por `cotizaciones`, `leads` y `vehiculos`. */
function sumBaseCosts(quote: QuoteDetail): number {
  return (
    quote.auction +
    quote.fob_or_msrp +
    quote.crane +
    quote.transport +
    quote.commission +
    quote.documentation
  )
}

/**
 * El total "oficial" en USD de una cotización, para cualquier origen.
 *
 * En USA/Oficina `computed_total_usd` YA ES ese número (el motor lo arma
 * sumando dólares). En China esa columna guarda el paralelo
 * (`total_usd_blue === total_usd` siempre, el motor arma `total_bob` y recién
 * después divide por el paralelo) — el total oficial real se deriva de
 * `china_snapshot` (`chinaNominalTotalUsd`, `china/lib/build-quote-china.ts`).
 * Único lugar donde vive este `if`: `resolvePrimaryPrice` y `official` de
 * abajo lo comparten para no poder divergir.
 */
function resolveOfficialTotalUsd(quote: QuoteDetail): number {
  return quote.import_source === 'china'
    ? chinaNominalTotalUsd(quote.china_snapshot)
    : (quote.computed_total_usd ?? 0)
}

/**
 * El monto que "manda" en la card, resuelto una sola vez acá — antes la card
 * elegía entre 4 `computed_*` con un ternario propio (`quote-card.tsx:
 * 185-213`). Mismo fallback `?? 0` que ya usa `quote-appraisal.ts:194-197`
 * para NULL/no-calculado, no uno nuevo.
 *
 * `amountBob` sigue la MISMA regla que ya aplican el drawer del listado
 * (`quote-appraisal.ts` → `resumen-tab.tsx`: `{appraisal.showBob && …}`) y
 * `lib/export-data.ts` (las tres tarjetas de exportación, vía
 * `showBob: quote.show_bob`): se muestra si `show_bob` es `true`, sin
 * condicionarlo al modo. Lo que se guardó en `computed_total_bob` ya está
 * resuelto cuando se guardó la cotización —"Lo que NO cambia" en
 * `formula-exchange-legend.tsx`—: es el mismo número en `official`/`blue`/
 * `both`, y en `unified` es el de la suma de las líneas × paralelo
 * (`engineOfficialDollar` coaccionó el oficial antes del motor). Acá no hay
 * un "Bs oficial" distinto que resolver, sólo se lee la columna. Antes acá
 * `amountBob` sólo se
 * mostraba en modo `both`, ignorando `show_bob` — eso dejaba a China (que
 * hasta 20260914130000 no tenía `'both'` como opción) sin Bs en la tarjeta
 * aunque `quote_show_bob_china` fuera `true`, mientras el drawer y el export
 * de esa misma cotización sí los mostraban.
 */
function resolvePrimaryPrice(
  quote: QuoteDetail,
  resolvedExchangeMode: ExchangeMode,
  labels: QuoteExchangeLabels,
): { amountUsd: number; label: string | null; amountBob: number | null } {
  const amountBob = quote.show_bob ? (quote.computed_total_bob ?? 0) : null
  const resolved = rateForMode(
    resolvedExchangeMode,
    {
      official: resolveOfficialTotalUsd(quote),
      parallel: quote.computed_total_usd_blue ?? 0,
    },
    labels,
  )
  return { amountUsd: resolved.rate, label: resolved.label, amountBob }
}

/**
 * Tira comparativa oficial-vs-paralelo: son los dos TOTALES en USD (no las
 * tasas crudas), confirmado con el usuario porque es la pregunta que le
 * importa a un asesor ("¿cuánto más/menos cobro con paralelo?"). `null`
 * cuando `blue_dollar === 0`: es el DEFAULT de la columna, señal de que
 * nunca se registró una tasa paralela para esta fila (y el propio cálculo
 * de origen ya fuerza `computed_total_usd_blue` a 0 en ese caso,
 * `build-quote-usa.ts:191`) — comparar ahí daría un spread de -100% falso.
 */
function computeSpreadPercent(
  officialTotal: number,
  parallelTotal: number,
  blueDollar: number,
): number | null {
  if (blueDollar === 0 || officialTotal === 0) {
    return null
  }
  return ((parallelTotal - officialTotal) / officialTotal) * 100
}

/**
 * Los 5 frenos "por datos" de la celda `valid` (punto 5 del documento) más
 * `ctx.live`. Orden: `live` primero (mismo criterio que `canEdit`, que
 * chequea `!ctx.live` antes que nada) → (5a) ya es final → (5e) autoría →
 * (5f) vínculo de vehículo → (5c) unidad ya vendida → (5b) venta hermana.
 *
 * (5a) va ANTES que (5e), al revés que el orden real de la RPC
 * (`20260829010000_convert_quote_to_sale.sql:51-67`, que chequea autoría
 * primero por seguridad — acá no aplica: el botón deshabilitado nunca llama
 * a la RPC, así que no hay nada que proteger revelando el motivo). "Esta
 * cotización ya es una venta" es un hecho sobre la fila, no depende de quién
 * mira, y es más informativo que "no es tuya" para cualquier viewer.
 *
 * El orden entre (5a) y (5f) no cambia ningún resultado observable: el CHECK
 * `quotes_final_requires_vehicle` garantiza que una fila `kind='final'`
 * siempre tiene vínculo, así que nunca disparan a la vez.
 */
function convertToSaleDisabledReason(
  quote: QuoteDetail,
  ctx: QuoteCardVmContext,
  isAdminOrOwner: boolean,
): string | null {
  if (ctx.live) {
    return 'No disponible en modo live'
  }
  if (quote.kind === 'final') {
    return 'Esta cotización ya es una venta'
  }
  // Compra dealer USA: es un hecho del origen, no de quién mira — por eso va
  // antes del chequeo de autor (el mismo texto que `convert_quote_to_sale`).
  if (quote.import_source === 'dealer') {
    return DEALER_PRELIMINARY_ONLY
  }
  if (ctx.currentUserId !== quote.created_by && !isAdminOrOwner) {
    return 'Solo el autor o un admin puede convertirla'
  }
  const linkError = assertFinalVehicleLink('final', quote.import_source, {
    vehicle_id: quote.vehicle?.id,
    catalog_vehicle_id: quote.catalog_vehicle_id,
    office_vehicle_id: quote.office_vehicle_id,
  })
  if (linkError) {
    return linkError
  }
  if (quote.office?.status === 'sold') {
    return 'Este vehículo ya figura vendido en el catálogo'
  }
  if (ctx.soldElsewhere) {
    return 'Este vehículo ya se vendió en otra cotización'
  }
  return null
}

export interface QuoteCardVmContext {
  currentUserId: string
  currentUserRole: UserRole
  /** Estado optimista: puede adelantarse al `status` de la fila mientras
   * guarda. Mismo prop que ya recibe `QuoteCard` hoy. */
  status: string
  /** Modo presentación — deshabilita edición. Mismo prop que ya recibe
   * `QuoteCard` hoy. */
  live: boolean
  /** Ya resuelto por el caller (`quote.exchange_mode ?? default de la app`),
   * mismo nombre que ya usa `quote-quick-drawer-footer.tsx:53`. */
  resolvedExchangeMode: ExchangeMode
  /** Nombres vigentes: no son un hecho histórico de la cotización. */
  exchangeLabels?: QuoteExchangeLabels | undefined
  /** Depende de `favIds`, no es derivable de `QuoteDetail`. */
  isFav: boolean
  /** Depende del visited-store de toda la lista, no de esta fila sola. */
  isLastVisited: boolean
  quoteCountForVehicle?: number | undefined
  soldElsewhere?: SoldVehicleInfo | null | undefined
  /**
   * La otra mitad de la pareja dealer 20/40 (en la página, o hidratada aparte), si la hay. La card dice «Pareja ·
   * 40 pies: $…» con su monto; el monto sale del mismo `resolvePrimaryPrice` que el de la propia card.
   */
  pairSibling?: QuoteDetail | null | undefined
}

export interface QuoteCardVM {
  identity: {
    id: string
    title: string | null
    /** El vehículo enlazado, sea del origen que sea (o el rótulo de la papelera). */
    vehicleName: string | null
    /** Portada del vehículo enlazado; `null` = la card pinta el placeholder. */
    vehicleImageUrl: string | null
    /**
     * Línea «modelo (año)» bajo el título. Sólo China y Oficina, y sólo si dice
     * algo que el título no dice: en USA el título ya es el vehículo, y esa
     * card no cambia.
     */
    vehicleLine: string | null
    creatorName: string | null
    leadName: string | null
    createdAt: string
    kind: { key: string; label: string; isFinal: boolean }
    importSource: { key: string; label: string }
    /** «20 pies» / «40 pies» de una Compra dealer USA (suelta o en pareja); `null` en los otros orígenes. */
    dealerContainer: string | null
  }
  validation: {
    level: QuoteValidationLevel
    label: string
    /** Motivo del último REPORTE (`quotes.report_reason`), no de la
     * invalidación: pasar a `invalid` vía `set_quote_status` no persiste
     * ningún motivo propio (inventario §4). El VM no fabrica texto de
     * relleno cuando es `null`. */
    reason: string | null
  }
  price: {
    kind: 'priced' | 'no_cost'
    primary: {
      amountUsd: number
      label: string | null
      amountBob: number | null
    }
    official: number
    parallel: number
    spreadPercent: number | null
  }
  siblings: {
    quoteCountForVehicle: number | null
    soldElsewhere: SoldVehicleInfo | null
    /** La otra versión de la pareja dealer: su id (para abrirla), su rótulo de contenedor y su monto. */
    pair: { id: string; containerLabel: string; amountUsd: number } | null
  }
  primaryAction: {
    key: QuoteCardActionKey
    label: string
    /** Descriptor únicamente — el VM no ejecuta ninguna mutación. */
    enabled: boolean
    /** Motivo a mostrar como tooltip cuando `enabled` es `false`; `null`
     * cuando no hay nada que explicar. Único lugar donde vive el texto —
     * `quote-card.tsx` no tiene su propio ternario. */
    disabledReason: string | null
  }
  viewer: {
    isAdminOrOwner: boolean
    canEdit: boolean
    canDelete: boolean
    isFav: boolean
    favCount: number
    isLastVisited: boolean
  }
}

/** La línea hacia la otra versión de la pareja, o `null` si no hay hermana (suelta o fuera de la página). */
function pairLine(ctx: QuoteCardVmContext): QuoteCardVM['siblings']['pair'] {
  const sibling = ctx.pairSibling
  const containerLabel = dealerContainerLabel(sibling?.dealer_container)
  if (!sibling || containerLabel === null) {
    return null
  }
  return {
    id: sibling.id,
    containerLabel,
    amountUsd: resolvePrimaryPrice(
      sibling,
      ctx.resolvedExchangeMode,
      ctx.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS,
    ).amountUsd,
  }
}

export function toQuoteCardVM(
  quote: QuoteDetail,
  ctx: QuoteCardVmContext,
): QuoteCardVM {
  const level = quoteValidationLevel(ctx.status, quote.reports_count)
  const isAdminOrOwner =
    ctx.currentUserRole === 'owner' || ctx.currentUserRole === 'admin'
  const canDelete = ctx.currentUserId === quote.created_by || isAdminOrOwner
  const canEdit =
    !ctx.live &&
    ctx.status !== 'invalid' &&
    (quote.kind === 'final' ? isAdminOrOwner : canDelete)

  const official = resolveOfficialTotalUsd(quote)
  const parallel = quote.computed_total_usd_blue ?? 0

  const actionKey = PRIMARY_ACTION_LABEL[level]
  // `canEdit` excluye explícitamente `status === 'invalid'`
  // (`quote-quick-drawer-body.tsx:230-233`), así que "corregir" una
  // cotización inválida no puede rutear al editor. `reactivate` (RPC
  // `set_quote_status` → 'active', ya existente) es la mutación real: sólo
  // admin/owner puede llamarla.
  const roleGateReason = isAdminOrOwner
    ? null
    : 'Solo un admin o el dueño puede hacer esto'
  const primaryActionDisabledReason: Record<QuoteCardActionKey, string | null> =
    {
      convert_to_sale: convertToSaleDisabledReason(quote, ctx, isAdminOrOwner),
      review_and_authorize: roleGateReason,
      reactivate: roleGateReason,
    }
  const disabledReason = primaryActionDisabledReason[actionKey]
  // Sólo la fila 'valid' reformula el label — una final que cae en
  // reported/invalid (caso de borde teórico) no se toca.
  const label =
    actionKey === 'convert_to_sale' && quote.kind === 'final'
      ? 'Venta'
      : ACTION_LABEL[actionKey]

  const title = quote.title ?? quote.vehicle?.name ?? null
  const linked = resolveLinkedVehicle(quote, { seesTrash: isAdminOrOwner })
  const vehicleLine =
    quote.import_source === 'usa' ||
    linked.name == null ||
    linked.name === title
      ? null
      : linked.year != null
        ? `${linked.name} (${linked.year})`
        : linked.name

  return {
    identity: {
      id: quote.id,
      title,
      vehicleName: linked.name,
      vehicleImageUrl: linked.coverUrl,
      vehicleLine,
      creatorName: quote.creator?.full_name ?? null,
      leadName: quote.lead?.full_name ?? null,
      createdAt: quote.created_at,
      kind: {
        key: quote.kind,
        label: KIND_LABEL[quote.kind] ?? quote.kind,
        isFinal: quote.kind === 'final',
      },
      importSource: {
        key: quote.import_source,
        label: IMPORT_SOURCE_LABEL[quote.import_source] ?? quote.import_source,
      },
      dealerContainer:
        quote.import_source === 'dealer'
          ? dealerContainerLabel(quote.dealer_container)
          : null,
    },
    validation: {
      level,
      label: VALIDATION_LABEL[level],
      reason: quote.report_reason,
    },
    price: {
      kind: sumBaseCosts(quote) === 0 ? 'no_cost' : 'priced',
      primary: resolvePrimaryPrice(
        quote,
        ctx.resolvedExchangeMode,
        ctx.exchangeLabels ?? FALLBACK_QUOTE_EXCHANGE_LABELS,
      ),
      official,
      parallel,
      spreadPercent: computeSpreadPercent(
        official,
        parallel,
        quote.blue_dollar,
      ),
    },
    siblings: {
      quoteCountForVehicle: ctx.quoteCountForVehicle ?? null,
      soldElsewhere: ctx.soldElsewhere ?? null,
      pair: pairLine(ctx),
    },
    primaryAction: {
      key: actionKey,
      label,
      enabled: disabledReason == null,
      disabledReason,
    },
    viewer: {
      isAdminOrOwner,
      canEdit,
      canDelete,
      isFav: ctx.isFav,
      favCount: quote.favorites_count ?? 0,
      isLastVisited: ctx.isLastVisited,
    },
  }
}
