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
import {
  DealerQuote,
  type DealerPrefill,
} from '@/features/cotizaciones/dealer/components/quote'
import { QuoteDefaultsProvider } from '@/features/cotizaciones/components/quote-defaults-provider'
import {
  defaultExchangeModeForSource,
  defaultShowBobForSource,
  isExchangeModeForSource,
  visibleExchangeModesForSource,
} from '@/features/configuracion/lib/quote-settings'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'
import type { WizardPrefill } from '@/features/cotizaciones/usa/types'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { DepreciationTables } from '@/features/cotizaciones/depreciation'
import type { DepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import type {
  FormulaVersion,
  PublishedFormulas,
} from '@/features/cotizaciones/queries/formula-versions'
import type { AppSettings, CatalogCategory } from '@/types/database'

export function NewQuoteSwitcher({
  settings,
  formulas,
  editFormula = null,
  asesor,
  usaPrefill,
  categories,
  chinaPrefill,
  officePrefill,
  dealerPrefill,
  depreciation,
  depreciationRows,
  canManageCatalog = false,
  canManageDealerCatalog = false,
  initialSource = 'usa',
  currentUserId,
  currentUserRole,
  initialExchangeMode,
  initialShowBob,
  editQuoteId,
  autoOpenVehicleCreate,
}: {
  settings: AppSettings
  /** Las versiones publicadas: con las que se cotiza al crear. La de Compra
   * dealer USA puede faltar (`null`): la opción queda deshabilitada. */
  formulas: PublishedFormulas
  /**
   * Sólo al EDITAR: la versión con la que se creó esa cotización, que puede
   * estar archivada. `null` significa `formula_version_id IS NULL`, o sea una
   * cotización anterior al versionado: sus
   * defaults salen de la publicada —los mismos números que daba `app_settings`—
   * y la fila **se queda en NULL**, porque apuntarla a la v1 afirmaría algo
   * falso con la autoridad de una FK.
   */
  editFormula?: FormulaVersion | null
  asesor: string
  usaPrefill?: WizardPrefill | undefined
  categories: CatalogCategory[]
  chinaPrefill?: ChinaPrefill | undefined
  officePrefill?: OfficePrefill | undefined
  dealerPrefill?: DealerPrefill | undefined
  /** Requerida: sin ella el cotizador se queda sin pills de depreciación. */
  depreciation: DepreciationTables
  /** Requerida: filas completas para `DepreciationModal` (ver el provider). */
  depreciationRows: DepreciationFactorRows
  canManageCatalog?: boolean
  /**
   * Dueño y admin (según la perspectiva): crean y editan fichas del catálogo dealer
   * desde el drawer del cotizador. Aparte de `canManageCatalog` a propósito: ese lo
   * pasa sólo `/nuevo` y habilita el «+» de China; en `/editar` China no se toca,
   * pero dealer sí lo necesita (el asesor elige y vincula; no crea ni edita).
   */
  canManageDealerCatalog?: boolean
  initialSource?: ImportSource
  currentUserId?: string
  currentUserRole?: string
  /** Preset al "cotizar de nuevo" desde una cotización existente; si no viene, se usa el default de app_settings. */
  initialExchangeMode?: ExchangeMode | undefined
  initialShowBob?: boolean | undefined
  /**
   * Si viene, se está EDITANDO esa cotización: los wizards guardan con
   * `updateQuote`/`updateChinaQuote`/`updateOfficeQuote`/`updateDealerQuote` y el selector de origen
   * queda fijo, porque `import_source` no se cambia sobre una cotización ya
   * guardada (el motor y las columnas que escribe son otros).
   */
  editQuoteId?: string | undefined
  /** Deep-link desde `/vehiculos?origen=usa`: solo aplica a `UsaQuote`. */
  autoOpenVehicleCreate?: boolean | undefined
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // Sin fórmula publicada de dealer, un `?source=dealer` cae en USA en vez de
  // montar un cotizador que no tiene con qué calcular.
  const [source, setSource] = useState<ImportSource>(
    initialSource === 'dealer' && !formulas.dealer ? 'usa' : initialSource,
  )
  // `initialExchangeMode` ya viene validado contra el origen inicial cuando
  // sale de un deep-link (`nuevo/page.tsx`) o, al editar, es el valor propio
  // de la cotización — histórico, y por eso NO se valida acá (ver el caso de
  // una China vieja guardada en 'official': se muestra tal cual, no se
  // reescribe). Sólo el fallback al default (sin `initialExchangeMode`) usa
  // el del origen inicial.
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode>(
    initialExchangeMode ??
      defaultExchangeModeForSource(initialSource, settings),
  )
  const [showBob, setShowBob] = useState<boolean>(
    initialShowBob ?? defaultShowBobForSource(initialSource, settings),
  )

  // Refleja el tab en ?source= para que persista al recargar. Editando no se
  // cambia de origen: sería otra cotización, no la misma editada (por eso
  // `editQuoteId` corta acá antes de tocar nada).
  //
  // El modo elegido a mano se conserva SI sigue teniendo lectura válida Y está
  // visible en el origen nuevo. Si no, cae al default de ESE origen: ocultar
  // una opción en China no debe hacer que reaparezca al llegar desde USA.
  // `showBob` no tiene esa restricción —todo origen admite mostrar u ocultar
  // Bs— así que cruza tal cual.
  const selectSource = (next: ImportSource) => {
    if (editQuoteId) {
      return
    }
    setSource(next)
    if (
      !isExchangeModeForSource(next, exchangeMode) ||
      !visibleExchangeModesForSource(next, settings).includes(exchangeMode)
    ) {
      setExchangeMode(defaultExchangeModeForSource(next, settings))
    }
    const params = new URLSearchParams(Array.from(searchParams.entries()))
    params.set('source', next)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  // Los valores por defecto del cotizador se editan desde las propias celdas;
  // sólo admin/owner ven ese control.
  const canEditDefaults =
    currentUserRole === 'admin' || currentUserRole === 'owner'

  // Con qué fórmula calcula el wizard, y qué id se persiste.
  //
  // Editando manda la versión de LA COTIZACIÓN, aunque esté archivada (§4.2):
  // corregir un título no puede mover un total. Si esa cotización es anterior
  // al versionado (`editFormula === null`) se cae en la publicada —idénticos
  // números a los de `app_settings`— pero el id persistido sigue siendo `null`.
  // Creando manda la publicada del origen elegido.
  const publishedForSource: FormulaVersion | null = formulas[source]
  const activeFormula = editQuoteId
    ? (editFormula ?? publishedForSource)
    : publishedForSource
  const formulaVersionId = editQuoteId
    ? (editFormula?.id ?? null)
    : (publishedForSource?.id ?? null)

  // El estrechamiento sale de la unión discriminada de `FormulaVersion`, no de
  // un `as`. La rama de fallback es inalcanzable en la práctica —la FK compuesta
  // `quotes_formula_version_fk` impide que una cotización apunte a la fórmula de
  // otro origen— pero se escribe igual: es lo que hace innecesario el cast.
  const usaParams =
    activeFormula?.source === 'usa' ? activeFormula.params : formulas.usa.params
  const chinaParams =
    activeFormula?.source === 'china'
      ? activeFormula.params
      : formulas.china.params
  const dealerParams =
    activeFormula?.source === 'dealer'
      ? activeFormula.params
      : (formulas.dealer?.params ?? null)

  // Un `switch` exhaustivo y no una cadena de ternarios: hasta Compra dealer
  // USA, un origen sin rama montaba el cotizador de China en silencio.
  function renderWizard() {
    switch (source) {
      case 'office':
        return (
          <OfficeQuote
            key={editQuoteId ?? 'new'}
            settings={settings}
            formulaVersionId={formulaVersionId}
            prefill={officePrefill}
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
        )
      case 'usa':
        return (
          <UsaQuote
            // Remonta al cambiar de cotización: `prefill` sólo se lee en el
            // inicializador lazy del `useState` del wizard.
            key={editQuoteId ?? 'new'}
            settings={settings}
            formula={usaParams}
            formulaVersionId={formulaVersionId}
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
            autoOpenVehicleCreate={autoOpenVehicleCreate}
          />
        )
      case 'china':
        return (
          <ChinaQuote
            key={editQuoteId ?? 'new'}
            settings={settings}
            formula={chinaParams}
            formulaVersionId={formulaVersionId}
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
        )
      case 'dealer':
        // Sin fórmula publicada no se llega acá (el estado inicial cae en USA
        // y la opción del selector está deshabilitada); el `null` es por tipos.
        return dealerParams ? (
          <DealerQuote
            // Una pareja en edición se remonta cuando cambia su `updated_at`:
            // tras un conflicto, «Recargar» (`router.refresh()`) trae la versión
            // nueva y el estado local —que se lee sólo al montar— no puede
            // quedarse con lo que el otro ya pisó.
            key={
              editQuoteId
                ? `${editQuoteId}:${dealerPrefill?.pair?.updatedAt ?? ''}`
                : 'new'
            }
            settings={settings}
            formula={dealerParams}
            formulaVersionId={formulaVersionId}
            prefill={dealerPrefill}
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
            canManageDealerCatalog={canManageDealerCatalog}
          />
        ) : null
    }
  }

  return (
    <QuoteDefaultsProvider
      canEdit={canEditDefaults}
      settings={settings}
      depreciation={depreciation}
      depreciationRows={depreciationRows}
      source={source}
      published={formulas}
    >
      {renderWizard()}
    </QuoteDefaultsProvider>
  )
}
