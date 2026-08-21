'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { UsaQuote } from '@/features/cotizaciones/usa/components/quote'
import {
  ChinaQuote,
  type ChinaPrefill,
} from '@/features/cotizaciones/china/components/quote'
import {
  OfficeQuote,
  type OfficePrefill,
} from '@/features/cotizaciones/office/components/quote'
import { QuoteDefaultsProvider } from '@/features/cotizaciones/components/quote-defaults-provider'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'
import type { WizardPrefill } from '@/features/cotizaciones/usa/types'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import type { AppSettings, CatalogCategory, Vehicle } from '@/types/database'

export function NewQuoteSwitcher({
  settings,
  vehicles,
  asesor,
  usaPrefill,
  categories,
  chinaPrefill,
  officePrefill,
  depreciation,
  canManageCatalog = false,
  initialSource = 'usa',
  currentUserId,
  currentUserRole,
  initialExchangeMode,
  initialShowBob,
  editQuoteId,
}: {
  settings: AppSettings
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  asesor: string
  usaPrefill?: WizardPrefill | undefined
  categories: CatalogCategory[]
  chinaPrefill?: ChinaPrefill | undefined
  officePrefill?: OfficePrefill | undefined
  /** Requerida: sin ella el cotizador se queda sin pills de depreciación. */
  depreciation: DepreciationTables
  canManageCatalog?: boolean
  initialSource?: ImportSource
  currentUserId?: string
  currentUserRole?: string
  /** Preset al "cotizar de nuevo" desde una cotización existente; si no viene, se usa el default de app_settings. */
  initialExchangeMode?: ExchangeMode | undefined
  initialShowBob?: boolean | undefined
  /**
   * Si viene, se está EDITANDO esa cotización: los wizards guardan con
   * `updateQuote`/`updateChinaQuote`/`updateOfficeQuote` y el selector de origen
   * queda fijo, porque `import_source` no se cambia sobre una cotización ya
   * guardada (el motor y las columnas que escribe son otros).
   */
  editQuoteId?: string | undefined
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [source, setSource] = useState<ImportSource>(initialSource)
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode>(
    initialExchangeMode ??
      (settings.quote_exchange_mode as ExchangeMode) ??
      'both',
  )
  const [showBob, setShowBob] = useState<boolean>(
    initialShowBob ?? settings.quote_show_bob ?? false,
  )

  // Refleja el tab en ?source= para que persista al recargar. Editando no se
  // cambia de origen: sería otra cotización, no la misma editada.
  const selectSource = (next: ImportSource) => {
    if (editQuoteId) {
      return
    }
    setSource(next)
    const params = new URLSearchParams(Array.from(searchParams.entries()))
    params.set('source', next)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  // Los valores por defecto del cotizador se editan desde las propias celdas;
  // sólo admin/owner ven ese control.
  const canEditDefaults =
    currentUserRole === 'admin' || currentUserRole === 'owner'

  return (
    <QuoteDefaultsProvider
      canEdit={canEditDefaults}
      settings={settings}
      depreciation={depreciation}
    >
      {source === 'office' ? (
        <OfficeQuote
          key={editQuoteId ?? 'new'}
          settings={settings}
          prefill={officePrefill}
          asesor={asesor}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          source={source}
          onSourceChange={selectSource}
          exchangeMode={exchangeMode}
          onExchangeModeChange={setExchangeMode}
          showBob={showBob}
          onShowBobChange={setShowBob}
          editQuoteId={editQuoteId}
        />
      ) : source === 'usa' ? (
        <UsaQuote
          // Remonta al cambiar de cotización: `prefill` sólo se lee en el
          // inicializador lazy del `useState` del wizard.
          key={editQuoteId ?? 'new'}
          settings={settings}
          vehicles={vehicles}
          prefill={usaPrefill}
          asesor={asesor}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          source={source}
          onSourceChange={selectSource}
          exchangeMode={exchangeMode}
          onExchangeModeChange={setExchangeMode}
          showBob={showBob}
          onShowBobChange={setShowBob}
          editQuoteId={editQuoteId}
        />
      ) : (
        <ChinaQuote
          key={editQuoteId ?? 'new'}
          settings={settings}
          categories={categories}
          prefill={chinaPrefill}
          asesor={asesor}
          canManageCatalog={canManageCatalog}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          source={source}
          onSourceChange={selectSource}
          exchangeMode={exchangeMode}
          onExchangeModeChange={setExchangeMode}
          showBob={showBob}
          onShowBobChange={setShowBob}
          editQuoteId={editQuoteId}
        />
      )}
    </QuoteDefaultsProvider>
  )
}
