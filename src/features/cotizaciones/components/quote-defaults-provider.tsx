'use client'

import { createContext, useContext, useMemo } from 'react'
import type { AppSettings } from '@/types/database'

interface QuoteDefaultsContext {
  /** Sólo admin/owner puede editar los valores por defecto del sistema. */
  canEdit: boolean
  /** Fila `app_settings` vigente — la fuente de los valores por defecto. */
  settings: AppSettings | null
}

const Ctx = createContext<QuoteDefaultsContext>({
  canEdit: false,
  settings: null,
})

/**
 * Da a las celdas del cotizador acceso a los valores por defecto globales y al
 * permiso para editarlos, sin perforar el rol por decenas de `XCell`. Mismo
 * patrón que `useLive`, que el `XCell` ya consume.
 */
export function QuoteDefaultsProvider({
  canEdit,
  settings,
  children,
}: {
  canEdit: boolean
  settings: AppSettings
  children: React.ReactNode
}) {
  const value = useMemo(() => ({ canEdit, settings }), [canEdit, settings])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/**
 * Fuera del cotizador (donde no hay provider) devuelve `canEdit: false`, de
 * modo que el `XCell` nunca muestra el control de valor por defecto.
 */
export function useQuoteDefaults(): QuoteDefaultsContext {
  return useContext(Ctx)
}
