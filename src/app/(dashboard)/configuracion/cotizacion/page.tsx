import Link from 'next/link'
import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader, Card } from '@/components/ui/ui'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import {
  saveFormulaDraft,
  publishFormulaDraft,
  revertFormulaVersion,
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
        kicker="Configuración"
        title="Cotización"
        subtitle="Fórmulas versionadas por origen. Los valores por defecto se editan en el cotizador, con el ⚙ de cada celda."
      />

      <section className="space-y-4">
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            Los valores por defecto del cotizador (impuestos, costos, tipo de
            cambio) y sus tablas de ayuda se editan desde el propio cotizador,
            en la celda o el modal de ayuda de cada valor. Busca el ⚙ junto a
            cada celda.
          </p>
          <Link
            href="/cotizaciones/nuevo"
            className="btn btn-secondary btn-sm mt-3"
          >
            Ir al cotizador
          </Link>
        </Card>
      </section>

      <section className="space-y-4">
        <h2 className="kicker">Fórmulas de cotización</h2>
        <p className="text-sm text-(--color-ink-soft)">
          Historial, borrador y publicación de los parámetros de cálculo
          versionados, por origen (USA / China / Oficina). Cada versión queda
          archivada, nunca se borra.
        </p>
        <FormulasAdmin
          history={{
            usa: usaHistory,
            china: chinaHistory,
            office: officeHistory,
          }}
          rates={rates}
          onSaveDraft={saveFormulaDraft}
          onPublish={publishFormulaDraft}
          onRevert={revertFormulaVersion}
        />
      </section>
    </div>
  )
}
