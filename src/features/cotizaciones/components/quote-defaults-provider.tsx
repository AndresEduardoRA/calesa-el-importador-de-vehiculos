'use client'

import { createContext, useContext, useMemo } from 'react'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import type { AppSettings } from '@/types/database'

interface QuoteDefaultsContext {
  /** Sólo admin/owner puede editar los valores por defecto del sistema. */
  canEdit: boolean
  /** Fila `app_settings` vigente — la fuente de los valores por defecto. */
  settings: AppSettings | null
  /** Factores de depreciación activos que alimentan las pills del wizard. */
  depreciation: DepreciationTables
}

const Ctx = createContext<QuoteDefaultsContext>({
  canEdit: false,
  settings: null,
  depreciation: { usa: [], usa_moto: [], china: [] },
})

/**
 * Da a las celdas del cotizador acceso a los valores por defecto globales y al
 * permiso para editarlos, sin perforar el rol por decenas de `XCell`. Mismo
 * patrón que `useLive`, que el `XCell` ya consume.
 */
export function QuoteDefaultsProvider({
  canEdit,
  settings,
  depreciation,
  children,
}: {
  canEdit: boolean
  settings: AppSettings
  /**
   * Requerida a propósito: un montaje que la omitiera dejaría al cotizador sin
   * pills de depreciación, y eso no lo detecta ni el lint ni el typecheck si la
   * prop es opcional. El valor por defecto del contexto (tablas vacías) existe
   * solo porque React lo exige, y solo alcanza a los consumidores montados
   * fuera del cotizador, que no renderizan pills.
   */
  depreciation: DepreciationTables
  children: React.ReactNode
}) {
  const value = useMemo(
    () => ({ canEdit, settings, depreciation }),
    [canEdit, settings, depreciation],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/**
 * Fuera del cotizador (donde no hay provider) devuelve `canEdit: false` y las
 * tablas de depreciación vacías, de modo que el `XCell` nunca muestra el
 * control de valor por defecto.
 */
export function useQuoteDefaults(): QuoteDefaultsContext {
  return useContext(Ctx)
}
