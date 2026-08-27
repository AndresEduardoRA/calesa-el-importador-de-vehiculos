import { requireRole } from '@/features/auth/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { PageHeader } from '@/components/ui/ui'
import { getFormulaVersionHistory } from '@/features/cotizaciones/queries/formula-versions'
import { FormulasAdmin } from '@/features/cotizaciones/components/formulas'
import {
  saveFormulaDraft,
  publishFormulaDraft,
  revertFormulaVersion,
} from '@/features/configuracion/actions/formula-actions'
import { quoteRates } from '@/features/configuracion/lib/quote-formula'
import type { AppSettings } from '@/types/database'

export const dynamic = 'force-dynamic'

/**
 * Historial y edición de la fórmula de cotización versionada, por origen
 * (USA / China / Oficina). **Ruta propia**, mismo criterio que
 * `/cotizaciones/depreciacion` y `/configuracion/roles`
 * (docs/formulas-versionadas.md §7.2): es un editor con borrador propio,
 * modales propios y una lista que se navega, y necesita un gate server-side
 * antes de renderizar — la tabla tiene `select` abierto a cualquier
 * `authenticated` (el wizard la necesita para calcular), así que sin este
 * gate un asesor vería igual el historial completo con sólo escribir la URL.
 *
 * El gate es `requireRole('admin', 'owner')` y NO `getEffectivePermissions()`:
 * el diseño decide a propósito no sembrar una clave nueva del catálogo RBAC
 * (§7.3), reusando admin/owner igual que `update_quote_constants` ya hace.
 */
export default async function FormulasPage() {
  await requireRole('admin', 'owner')

  const supabase = await createClient()
  const [usaHistory, chinaHistory, officeHistory, { data: settings }] =
    await Promise.all([
      getFormulaVersionHistory('usa'),
      getFormulaVersionHistory('china'),
      getFormulaVersionHistory('office'),
      supabase
        .from('app_settings')
        .select('quote_blue_dollar, quote_official_dollar')
        .eq('id', 1)
        .maybeSingle<
          Pick<AppSettings, 'quote_blue_dollar' | 'quote_official_dollar'>
        >(),
    ])

  return (
    <div className="section space-y-6">
      <PageHeader
        kicker="Cotizador"
        title="Fórmulas de cotización"
        subtitle="Historial, borrador y publicación de los parámetros de cálculo, por origen. Cada versión queda archivada, nunca se borra."
      />

      <FormulasAdmin
        history={{
          usa: usaHistory,
          china: chinaHistory,
          office: officeHistory,
        }}
        rates={settings ? quoteRates(settings) : null}
        onSaveDraft={saveFormulaDraft}
        onPublish={publishFormulaDraft}
        onRevert={revertFormulaVersion}
      />
    </div>
  )
}
