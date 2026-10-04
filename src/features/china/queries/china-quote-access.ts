import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { QuoteChinaAccess } from '../types'

/**
 * Qué ve y qué hace quien mira una cotización China en cuanto a sus unidades: `china.unit.read` (el
 * «2 de 3» y los enlaces) y `china.unit.write` (anotar cuántas cubre la venta y crearlas). De la
 * puerta única del frontend (`getEffectivePermissions()`, ya intersectada con la perspectiva): un
 * dueño simulando asesor no ve el bloque de más.
 *
 * Lo calcula la página servidora y baja por props hasta el drawer, porque el navegador no conoce la
 * perspectiva simulada. El límite real son la RLS y las RPC.
 */
export async function getChinaQuoteAccess(): Promise<QuoteChinaAccess> {
  const can = await getEffectivePermissions()
  return {
    canRead: can.has('china.unit.read'),
    canWrite: can.has('china.unit.write'),
  }
}
