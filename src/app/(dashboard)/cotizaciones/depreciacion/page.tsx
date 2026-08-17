import { requireRole } from '@/features/auth/lib/auth'
import { Card, PageHeader } from '@/components/ui/ui'
import { getDepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import { DepreciationTableEditor } from '@/features/cotizaciones/components/depreciation-table-editor'
import {
  createDepreciationFactor,
  updateDepreciationFactor,
  deleteDepreciationFactor,
} from '@/features/configuracion/actions/depreciation-actions'

export const dynamic = 'force-dynamic'

/**
 * Factores de depreciación del cotizador (`quote_depreciation_factors`):
 * los años y factores que se ofrecen como pills bajo «Factor DP gasolina», en
 * las tres variantes (USA, USA moto, China).
 *
 * **Ruta propia**, no una sección del cotizador: mismo criterio que
 * `/configuracion/roles` (editor con alta/edición/baja propios, mejor con URL
 * a la que volver). El gate es `requireRole('admin', 'owner')` — el único
 * candado real es la RLS de la tabla; esto solo evita el viaje redondo.
 */
export default async function DepreciacionPage() {
  await requireRole('admin', 'owner')

  const tables = await getDepreciationFactorRows(true)

  return (
    <div className="section space-y-6">
      <PageHeader
        kicker="Cotizador"
        title="Factores de depreciación"
        subtitle="Los años y factores que se ofrecen como pill bajo «Factor DP gasolina», en las variantes USA, USA moto y China."
      />

      <Card className="p-4">
        <p className="text-sm text-(--color-ink-soft)">
          Editar estos factores{' '}
          <strong>no altera ninguna cotización guardada</strong>: el factor
          usado al cotizar queda congelado en esa cotización y nunca se
          recalcula. Esto solo cambia qué se ofrece en el cotizador de acá en
          adelante.
        </p>
      </Card>

      <DepreciationTableEditor
        tables={tables}
        onCreate={createDepreciationFactor}
        onUpdate={updateDepreciationFactor}
        onDelete={deleteDepreciationFactor}
      />
    </div>
  )
}
