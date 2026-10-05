import 'server-only'

import { getCurrentProfile } from '@/features/auth/lib/auth'
import {
  getExchangeRates,
  type ExchangeMode,
} from '@/features/configuracion/queries/exchange-rates'
import { getPerspective } from '@/lib/layout/perspective'
import { getLogisticsPermissions } from './logistics-permissions'

export interface LogisticsDrawerContext {
  /** `null` si no hay sesión resuelta — el drawer degrada a solo lectura. */
  currentUserId: string | null
  role: string
  /** Dueño o admin por la perspectiva: lo piden los drawers prestados de
   *  leads y cotizaciones para SUS acciones (reasignar, anular…), que siguen
   *  siendo por rol. No decide nada de la sección Logística, que va por clave. */
  isAdmin: boolean
  /** Subir / revisar documentos desde la tab Documentos (`DocumentChecklistPanel`). */
  canWriteDocuments: boolean
  /** Cómo mostrar los importes en la ficha comercial y en la cotización. */
  exchangeMode: ExchangeMode
}

/**
 * Lo que necesitan las superficies que el drawer de logística monta prestadas
 * de otras features: `VehicleQuickDrawerBody`, `LeadQuickDrawerBody` y
 * `QuoteQuickDrawerBody` piden usuario, rol y tipo de cambio, y el checklist
 * pide el permiso de escritura. Las cuatro páginas del módulo (lista, fase,
 * embarque, DUI) montan el mismo drawer y necesitan exactamente esto.
 *
 * Es composición, no una consulta nueva: las cuatro fuentes ya existen y están
 * cacheadas por request (`getPerspective`, `getCurrentProfile` y
 * `getExchangeRates` con `React.cache()`; `getEffectivePermissions()` por
 * dentro de los permisos). Llamarla en las cuatro páginas cuesta lo mismo que
 * llamarla en una.
 */
export async function getLogisticsDrawerContext(): Promise<LogisticsDrawerContext> {
  const [{ role }, profile, rates, permissions] = await Promise.all([
    getPerspective(),
    getCurrentProfile(),
    getExchangeRates(),
    getLogisticsPermissions(),
  ])

  const isAdmin = role === 'admin' || role === 'owner'

  return {
    currentUserId: profile?.id ?? null,
    role,
    isAdmin,
    canWriteDocuments: permissions.canWriteDocuments,
    exchangeMode: rates?.mode ?? 'both',
  }
}
