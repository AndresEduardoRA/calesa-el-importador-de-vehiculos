'use client'

import { createContext, useContext, useMemo } from 'react'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import type { DepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import type { PublishedFormulas } from '@/features/cotizaciones/queries/formula-versions'
import type { AppSettings, ImportSource } from '@/types/database'

interface QuoteDefaultsContext {
  /** Sólo admin/owner puede editar los valores por defecto del sistema. */
  canEdit: boolean
  /**
   * Fila `app_settings` vigente. Después de 20260827000000 ya NO es la fuente
   * de los valores por defecto del cálculo: sólo de lo que no se versiona —los
   * dos tipos de cambio, el modo de presentación y las opciones visibles del
   * encabezado— que sigue gobernando `update_quote_constants`.
   */
  settings: AppSettings | null
  /** Factores de depreciación activos que alimentan las pills del wizard. */
  depreciation: DepreciationTables
  /**
   * Filas completas (con `id`/`is_active`/`sort_order`, incluidas las
   * inactivas) que consume `DepreciationModal` para editar. Sólo la page la
   * puebla con datos reales cuando `canEdit`; para todos los demás llega
   * vacía por diseño, para no traer la tabla completa a quien no puede
   * tocarla — el disparador del modal ya está gateado por `canEdit`, así que
   * nunca se llega a necesitar de todos modos.
   */
  depreciationRows: DepreciationFactorRows
  /**
   * Origen del wizard abierto. El ⚙ lo necesita para dos cosas: decir a QUÉ
   * origen afecta el cambio, y saber qué versión publicar — 12 de las 28 claves
   * versionadas son de USA y de China a la vez, así que la clave sola no
   * alcanza.
   */
  source: ImportSource
  /**
   * Las tres versiones PUBLICADAS. Es lo que el ⚙ toma como «actual por
   * defecto» y como base de la versión N+1 — y no la fórmula con la que está
   * calculando el wizard, que al editar una cotización vieja es la suya
   * (archivada). Son dos cosas distintas a propósito.
   */
  published: PublishedFormulas | null
}

const Ctx = createContext<QuoteDefaultsContext>({
  canEdit: false,
  settings: null,
  depreciation: { usa: [], usa_moto: [], china: [], china_moto: [] },
  depreciationRows: { usa: [], usa_moto: [], china: [], china_moto: [] },
  source: 'usa',
  published: null,
})

/**
 * Da a las celdas del cotizador acceso a los valores por defecto globales y al
 * permiso para editarlos, sin perforar el rol por decenas de `XCell`. Mismo
 * patrón que `useLive`, que el `XCell` ya consume.
 *
 * El `source` viaja por acá y no por las ~40 props `defaultSetting` del
 * `XCell`: es un dato del wizard entero, no de cada celda, y sumarlo a cada
 * llamada sería 40 oportunidades de escribir el origen equivocado.
 */
export function QuoteDefaultsProvider({
  canEdit,
  settings,
  depreciation,
  depreciationRows,
  source,
  published,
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
  /** Ídem, para las filas completas que consume `DepreciationModal`. */
  depreciationRows: DepreciationFactorRows
  source: ImportSource
  published: PublishedFormulas
  children: React.ReactNode
}) {
  const value = useMemo(
    () => ({
      canEdit,
      settings,
      depreciation,
      depreciationRows,
      source,
      published,
    }),
    [canEdit, settings, depreciation, depreciationRows, source, published],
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
