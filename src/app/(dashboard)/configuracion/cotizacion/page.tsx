import Link from 'next/link'
import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader, Card } from '@/components/ui/ui'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import { QuoteDisplayDefaultsCard } from '@/features/cotizaciones/components/quote-display-defaults-card'
import {
  saveFormulaDraft,
  publishFormulaDraft,
  loadFormulaVersionIntoDraft,
  discardFormulaDraft,
} from '@/features/configuracion/actions/formula-actions'
import { quoteRates } from '@/features/configuracion/lib/quote-formula'
import { getCotizacionConfigData } from '@/features/configuracion/queries/cotizacion-config'

export const dynamic = 'force-dynamic'

export default async function CotizacionConfigPage() {
  await requireRole('admin', 'owner')

  const { settings, usaHistory, chinaHistory, officeHistory } =
    await getCotizacionConfigData()

  const rates = settings ? quoteRates(settings) : null

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion" label="Configuración" />

      <PageHeader
        title="Fórmula de cotización"
        subtitle="Las celdas amarillas son las que se editan. Todo lo demás se calcula, igual que en la planilla."
      />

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

      {settings && <QuoteDisplayDefaultsCard settings={settings} />}

      <Card className="p-6">
        <p className="text-sm text-(--color-ink-soft)">
          Cada ⚙ del cotizador ya publica acá: tocar una celda de impuestos,
          costos o póliza en el wizard crea y publica al instante la versión
          siguiente de la fórmula de ese origen (marcada &quot;⚙
          automático&quot; en el historial de arriba). El tipo de cambio
          (oficial y paralelo) sigue sin versionar y se edita aparte, como el
          dólar del topbar. El modo de cambio y el total en bolivianos con los
          que arranca una cotización nueva —uno por origen— se editan arriba; el
          ⚙ del propio cotizador también los edita, pero sólo el del origen que
          tiene abierto. Las tablas de ayuda (depreciación, impuestos, rutas de
          transporte) tienen su propio editor dentro del cotizador y tampoco
          pasan por acá.
        </p>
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
