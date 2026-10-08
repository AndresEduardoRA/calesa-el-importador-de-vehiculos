import type { NotificationRow } from '@/types/database'

/**
 * A dónde lleva una notificación del listado, según la tabla a la que apunta (`ref_table`). `null`
 * cuando no trae referencia o apunta a algo sin pantalla propia: se muestra sin enlace en vez de
 * mandar a un destino inventado.
 *
 * El aviso de demora de una unidad China (`china_units`, D1) abre su ficha; el de plazo de tributos
 * (`customs_declarations`) abre la declaración. Los dos del paso 5 de chapería —un documento que vence
 * (`document_expiring`) y «Pedir la renovación» (`document_renewal_requested`)— apuntan a `vehicles`
 * y abren la ficha del vehículo, como el cambio de fase. Los dos service workers
 * (`public/sw.js` y `/api/sw`) resuelven el mismo destino al hacer clic en el aviso del navegador:
 * lo fija `src/app/api/sw/service-workers.test.ts`.
 *
 * Puro: sin I/O ni React.
 */
export function refHref(
  n: Pick<NotificationRow, 'ref_table' | 'ref_id'>,
): string | null {
  if (!n.ref_table || !n.ref_id) {
    return null
  }
  if (n.ref_table === 'vehicles') {
    return `/vehiculos/usa/${n.ref_id}`
  }
  if (n.ref_table === 'leads') {
    return `/leads/${n.ref_id}`
  }
  if (n.ref_table === 'events') {
    return `/agenda`
  }
  if (n.ref_table === 'china_units') {
    return `/china/unidades/${n.ref_id}`
  }
  if (n.ref_table === 'customs_declarations') {
    return `/logistica/declaraciones/${n.ref_id}`
  }
  return null
}
