'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { UsaQuote } from '@/features/cotizaciones/usa/components/quote'
import {
  ChinaQuote,
  type ChinaPrefill,
} from '@/features/cotizaciones/china/components/quote'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'
import type { WizardPrefill } from '@/features/cotizaciones/usa/types'
import type {
  CatalogVehicleCard,
  ExchangeMode,
} from '@/features/cotizaciones/types'
import type {
  AppSettings,
  CatalogCategory,
  LeadSafe,
  Vehicle,
} from '@/types/database'

export function NewQuoteSwitcher({
  settings,
  vehicles,
  leads,
  asesor,
  usaPrefill,
  categories,
  catalogVehicles,
  chinaPrefill,
  canManageCatalog = false,
  initialSource = 'usa',
  currentUserId,
  currentUserRole,
  initialExchangeMode,
  initialShowBob,
}: {
  settings: AppSettings
  vehicles: Pick<Vehicle, 'id' | 'name' | 'lot'>[]
  leads: Pick<LeadSafe, 'id' | 'full_name'>[]
  asesor: string
  usaPrefill?: WizardPrefill | undefined
  categories: CatalogCategory[]
  catalogVehicles: CatalogVehicleCard[]
  chinaPrefill?: ChinaPrefill | undefined
  canManageCatalog?: boolean
  initialSource?: ImportSource
  currentUserId?: string
  currentUserRole?: string
  /** Preset al "cotizar de nuevo" desde una cotización existente; si no viene, se usa el default de app_settings. */
  initialExchangeMode?: ExchangeMode | undefined
  initialShowBob?: boolean | undefined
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

  // Refleja el tab en ?source= para que persista al recargar.
  const selectSource = (next: ImportSource) => {
    setSource(next)
    const params = new URLSearchParams(Array.from(searchParams.entries()))
    params.set('source', next)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  if (source === 'usa') {
    return (
      <UsaQuote
        settings={settings}
        vehicles={vehicles}
        leads={leads}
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
      />
    )
  }

  return (
    <ChinaQuote
      settings={settings}
      categories={categories}
      vehicles={catalogVehicles}
      leads={leads}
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
    />
  )
}
