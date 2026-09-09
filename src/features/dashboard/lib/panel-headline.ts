import { fmtUsd } from '@/lib/utils'
import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'
import type { OwnerCommittedMoney } from '@/features/dashboard/queries/owner-committed'
import type { OwnerMarginsData } from '@/features/dashboard/queries/owner-margins'
import { buildDocumentBuckets, sortByAgeDesc } from './admin-insights'
import { monthLabel } from './bolivia-month'

export interface PanelHeadline {
  titular: string
  bajada: string
}

/**
 * Titular del inicio de admin: cuántos vehículos están bloqueados ahora mismo
 * y, si hay alguno, cuál es el más viejo y qué documento traba a más gente.
 * Todo sale de `getAdminOperations()` ya cargado — nada nuevo que consultar.
 */
export function buildAdminHeadline(
  blockedRows: AdminAlertRow[],
  staleCount: number,
): PanelHeadline {
  if (blockedRows.length === 0) {
    return {
      titular: 'Sin vehículos bloqueados en logística.',
      bajada:
        'Ningún vehículo en fase logística tiene un documento pendiente de aprobación ni de un tercero.',
    }
  }

  const oldest = sortByAgeDesc(blockedRows)[0]
  const topDoc = buildDocumentBuckets(blockedRows)[0]

  const staleClause =
    staleCount > 0
      ? ` y ${staleCount} ${staleCount === 1 ? 'superó' : 'superaron'} el límite de días en su estado.`
      : '.'

  return {
    titular: `${blockedRows.length} ${blockedRows.length === 1 ? 'vehículo está bloqueado' : 'vehículos están bloqueados'} en logística${staleClause}`,
    bajada:
      oldest == null
        ? ''
        : topDoc == null
          ? `El más antiguo es un ${oldest.name} con ${oldest.daysInState} días.`
          : `El más antiguo es un ${oldest.name} con ${oldest.daysInState} días. De los ${blockedRows.length} bloqueados, ${topDoc.count} esperan el mismo documento: ${topDoc.label}.`,
  }
}

/**
 * Titular del inicio de dueño: la ganancia del mes en curso (o, sin acceso a
 * márgenes, un resumen genérico) más la plata comprometida como bajada. Sale
 * de `getOwnerMargins()` y `getOwnerCommittedMoney()` ya cargados.
 */
export function buildOwnerHeadline(
  margins: OwnerMarginsData,
  committed: OwnerCommittedMoney,
): PanelHeadline {
  const label = monthLabel(margins.month)
  const bajadaComprometida = committed.hasAccess
    ? `Plata comprometida: ${fmtUsd(committed.totalUsd)} en ${committed.vehicleCount} ${committed.vehicleCount === 1 ? 'vehículo' : 'vehículos'} sin venta registrada.`
    : null

  if (!margins.hasMarginAccess) {
    return {
      titular: `Resumen de ${label}.`,
      bajada:
        bajadaComprometida ??
        'Tu perspectiva actual no incluye lectura de márgenes ni de gastos de logística.',
    }
  }

  if (margins.rows.length === 0) {
    return {
      titular: `Todavía no hay ventas cerradas en ${label}.`,
      bajada: bajadaComprometida ?? '',
    }
  }

  return {
    titular: `Cerrado ${label}: ${margins.rows.length} ${margins.rows.length === 1 ? 'venta' : 'ventas'} y ${fmtUsd(margins.totalMarginUsd)} de ganancia.`,
    bajada:
      bajadaComprometida ??
      `Ganancia = precio de venta − costo real.${margins.rowsWithoutPrice > 0 ? ` ${margins.rowsWithoutPrice} sin precio de venta cargado.` : ''}`,
  }
}
