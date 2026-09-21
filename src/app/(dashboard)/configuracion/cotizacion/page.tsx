import Link from 'next/link'
import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader, Card } from '@/components/ui/ui'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import { QuoteDisplayDefaultsCard } from '@/features/cotizaciones/components/quote-display-defaults-card'
import { QuoteExchangeLabelsCard } from '@/features/cotizaciones/components/quote-exchange-labels-card'
import { QuoteGasolineDpDefaultsCard } from '@/features/cotizaciones/components/quote-gasoline-dp-defaults-card'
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

export const dynamic = 'force-dynamic'

/**
 * El admin conserva esta ruta (`requireRole` no cambia), pero sólo los
 * defaults acotados: `QuoteGasolineDpDefaultsCard` y
 * `QuoteDisplayDefaultsCard`, porque el ⚙ del cotizador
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
  await requireRole('admin', 'owner')
  const canSeeFormulas = await canSeeQuoteFormulas()

  const {
    settings,
    usaHistory,
    chinaHistory,
    officeHistory,
    gasolineDpDefaults,
  } = await getCotizacionConfigData(canSeeFormulas)

  const rates = canSeeFormulas && settings ? quoteRates(settings) : null

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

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
          subtitle="Valores por defecto que puedes ajustar sin abrir la fórmula completa."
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
          }}
          rates={rates}
          onSaveDraft={saveFormulaDraft}
          onPublish={publishFormulaDraft}
          onLoadIntoDraft={loadFormulaVersionIntoDraft}
          onDiscardDraft={discardFormulaDraft}
        />
      )}

      <QuoteGasolineDpDefaultsCard defaults={gasolineDpDefaults} />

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
            automático&quot; en el historial de arriba). Los tres tipos de
            cambio siguen sin versionar; oficial/paralelo tienen además el atajo
            del topbar. El modo de cambio y el total en bolivianos con los que
            arranca una cotización nueva —uno por origen— se editan arriba; el ⚙
            del propio cotizador también los edita, pero sólo el del origen que
            tiene abierto. Las tablas de ayuda (depreciación, impuestos, rutas
            de transporte) tienen su propio editor dentro del cotizador y
            tampoco pasan por acá.
          </p>
        ) : (
          <p className="text-sm text-(--color-ink-soft)">
            El factor DP gasolina, el modo de cambio y el total en bolivianos
            con los que arranca una cotización nueva se editan arriba. El factor
            tiene un valor independiente para USA y China; cada cotización puede
            sobrescribirlo desde su propia celda.
          </p>
        )}
        <Link
          href="/cotizaciones/nuevo"
          className="btn btn-secondary btn-sm mt-3"
        >
          Ir al cotizador
        </Link>
      </Card>
    </div>
  )
}
