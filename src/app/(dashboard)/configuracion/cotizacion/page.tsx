import Link from 'next/link'
import { redirect } from 'next/navigation'
import { requireProfile } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader, Card } from '@/components/ui/ui'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import { QuoteDisplayDefaultsCard } from '@/features/cotizaciones/components/quote-display-defaults-card'
import { QuoteExchangeLabelsCard } from '@/features/cotizaciones/components/quote-exchange-labels-card'
import {
  saveFormulaDraft,
  publishFormulaDraft,
  loadFormulaVersionIntoDraft,
  discardFormulaDraft,
} from '@/features/configuracion/actions/formula-actions'
import { quoteRates } from '@/features/configuracion/lib/quote-formula'
import { quoteExchangeLabels } from '@/features/configuracion/lib/quote-settings'
import { getCotizacionConfigData } from '@/features/configuracion/queries/cotizacion-config'
import { canSeeQuoteFormulas } from '@/features/configuracion/queries/quote-formula-visibility'
import {
  canConfigPartQuote,
  getPartQuoteConfig,
} from '@/features/configuracion/queries/part-quote-config'
import { PartQuoteConfigSection } from '@/features/configuracion/components/cotizador-repuestos/part-quote-config-section'

export const dynamic = 'force-dynamic'

/**
 * El admin conserva esta ruta (`requireRole` no cambia), pero sólo la mitad
 * que no es fórmula: `QuoteDisplayDefaultsCard`, porque el ⚙ del cotizador
 * (`QuoteModeDefaultModal`) la enlaza explícitamente para los otros dos
 * orígenes — romper ese enlace sería daño colateral, no el objetivo. `
 * FormulasAdmin` (la grilla armada y el historial de versiones) desaparece
 * para quien no pasa `canSeeQuoteFormulas()`, que es una restricción de
 * presentación y no de permiso: ver `queries/quote-formula-visibility.ts` y
 * docs/DECISIONES.md (2026-09-15).
 *
 * El título y la bajada de `PageHeader` cambian con la misma condición: un
 * admin no puede aterrizar en una página que promete "Fórmula de
 * cotización" con celdas amarillas y no encontrar ninguna.
 */
export default async function CotizacionConfigPage() {
  // El gate (docs/repuestos-y-flujos.md §5.3): entra admin/owner (vehículos, como
  // siempre) **o** quien tiene `parts.quote_config.write` (la sección de repuestos).
  // Quien sólo tiene la clave no ve nada de vehículos; quien no tiene ninguna de las
  // dos vuelve al panel, como antes con `requireRole`.
  const profile = await requireProfile()
  const isAdminOrOwner = profile.role === 'admin' || profile.role === 'owner'
  const canConfigParts = await canConfigPartQuote()
  if (!isAdminOrOwner && !canConfigParts) {
    redirect('/dashboard')
  }

  return (
    <div className="section space-y-8">
      <BackLink
        href={isAdminOrOwner ? '/configuracion' : '/dashboard'}
        label={isAdminOrOwner ? 'Configuración' : 'Inicio'}
      />
      {isAdminOrOwner && <VehicleQuoteConfig />}
      {canConfigParts && <PartsQuoteConfig withHeader={!isAdminOrOwner} />}
    </div>
  )
}

/** Las secciones de vehículos de siempre: no cambian con B9. */
async function VehicleQuoteConfig() {
  const canSeeFormulas = await canSeeQuoteFormulas()

  const { settings, usaHistory, chinaHistory, officeHistory, dealerHistory } =
    await getCotizacionConfigData(canSeeFormulas)

  const rates = canSeeFormulas && settings ? quoteRates(settings) : null

  return (
    <>
      {canSeeFormulas ? (
        <PageHeader
          title="Fórmula de cotización"
          subtitle="Las celdas amarillas son las que se editan. Todo lo demás se calcula, igual que en la planilla."
          action={
            <Link
              href="/configuracion/cotizacion/plantillas"
              className="btn btn-secondary btn-sm"
            >
              Plantillas de la tarjeta
            </Link>
          }
        />
      ) : (
        <PageHeader
          title="Cotización"
          subtitle="El modo por defecto, el total en bolivianos y las opciones visibles del encabezado para cada origen."
          action={
            <Link
              href="/configuracion/cotizacion/plantillas"
              className="btn btn-secondary btn-sm"
            >
              Plantillas de la tarjeta
            </Link>
          }
        />
      )}

      {canSeeFormulas && (
        <FormulasAdmin
          history={{
            usa: usaHistory,
            china: chinaHistory,
            office: officeHistory,
            dealer: dealerHistory,
          }}
          rates={rates}
          onSaveDraft={saveFormulaDraft}
          onPublish={publishFormulaDraft}
          onLoadIntoDraft={loadFormulaVersionIntoDraft}
          onDiscardDraft={discardFormulaDraft}
        />
      )}

      {settings && (
        <>
          <QuoteExchangeLabelsCard labels={quoteExchangeLabels(settings)} />
          <QuoteDisplayDefaultsCard settings={settings} />
        </>
      )}

      <Card className="p-6">
        {canSeeFormulas ? (
          <p className="text-sm text-(--color-ink-soft)">
            Cada ⚙ del cotizador ya publica acá: tocar una celda de impuestos,
            costos o póliza en el wizard crea y publica al instante la versión
            siguiente de la fórmula de ese origen (marcada &quot;⚙
            automático&quot; en el historial de arriba). Los tipos de cambio
            siguen sin versionar; oficial/paralelo tienen además el atajo del
            topbar. El modo de cambio, el total en bolivianos y las opciones
            visibles del selector del encabezado —uno por origen— se editan
            arriba; el ⚙ del propio cotizador también los edita, pero sólo el
            del origen que tiene abierto. Las tablas de ayuda (depreciación,
            impuestos, rutas de transporte) tienen su propio editor dentro del
            cotizador y tampoco pasan por acá.
          </p>
        ) : (
          <p className="text-sm text-(--color-ink-soft)">
            El modo de cambio, el total en bolivianos y las opciones visibles
            del selector del encabezado —uno por origen— se editan arriba; el ⚙
            del propio cotizador también los edita, pero sólo el del origen que
            tiene abierto.
          </p>
        )}
        <Link
          href="/cotizaciones/nuevo"
          className="btn btn-secondary btn-sm mt-3"
        >
          Ir al cotizador
        </Link>
      </Card>
    </>
  )
}

/**
 * La sección **Repuestos** (B9). Quien llega sólo con la clave ve ADEMÁS su propio
 * encabezado (no hay nada de vehículos que lo encabece); para admin/owner va debajo
 * de las de vehículos, y el ⚙ del cotizador de repuestos enlaza a `#repuestos`.
 */
async function PartsQuoteConfig({ withHeader }: { withHeader: boolean }) {
  const config = await getPartQuoteConfig()
  return (
    <>
      {withHeader && (
        <PageHeader
          title="Cotizador de repuestos"
          subtitle="El factor de los importados, el recargo de los locales, la logística por tramo de costo y la caja por tipo de pieza."
        />
      )}
      <PartQuoteConfigSection config={config} />
    </>
  )
}
