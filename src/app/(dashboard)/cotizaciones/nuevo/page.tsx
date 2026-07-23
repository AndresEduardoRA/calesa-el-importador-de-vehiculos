import { requireProfile } from '@/features/auth/lib/auth'
import { PageHeader, Card } from '@/components/ui/ui'
import { NewQuoteSwitcher } from '@/features/cotizaciones/components/new-quote-switcher'
import type { ChinaPrefill } from '@/features/cotizaciones/china/components/quote'
import { getNewQuoteData } from '@/features/cotizaciones/queries/new-quote'
import { buildWizardPrefillFromParams } from '@/features/cotizaciones/usa/utils/prefill'

export const dynamic = 'force-dynamic'

function num(v: string | undefined): number | undefined {
  if (!v) {
    return undefined
  }
  const n = Number(v)
  return isNaN(n) ? undefined : n
}

export default async function NuevoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const profile = await requireProfile()
  const sp = await searchParams

  const { settings, vehicles, leads, categories, catalogVehicles } =
    await getNewQuoteData()

  const prefill = buildWizardPrefillFromParams(sp)

  const initialSource = sp.source === 'china' ? 'china' : 'usa'

  const EXCHANGE_MODES = ['official', 'blue', 'both'] as const
  const initialExchangeMode = EXCHANGE_MODES.includes(
    sp.exchange_mode as (typeof EXCHANGE_MODES)[number],
  )
    ? (sp.exchange_mode as (typeof EXCHANGE_MODES)[number])
    : undefined
  const initialShowBob =
    sp.show_bob != null ? sp.show_bob === 'true' : undefined

  const chinaPrefill: ChinaPrefill | undefined =
    sp.source === 'china'
      ? {
          catalog_vehicle_id: sp.catalog_vehicle_id ?? null,
          title: sp.title ?? sp.vehicle_name ?? undefined,
          purchase_china: num(sp.purchase_china ?? sp.fob_or_msrp),
          transport: num(sp.transport),
          blue_dollar: num(sp.blue_dollar),
          official_dollar: num(sp.official_dollar),
          lead:
            sp.lead_id && sp.lead_name
              ? { id: sp.lead_id, name: sp.lead_name }
              : null,
        }
      : undefined

  return (
    <div className="section space-y-6">
      <PageHeader
        // kicker="Nueva cotización"
        title="Cotizador de importación"
        // subtitle="Calcula el costo total de importar un vehículo. Todos los valores son editables antes de guardar."
      />
      {settings ? (
        <NewQuoteSwitcher
          settings={settings}
          vehicles={vehicles}
          leads={leads}
          asesor={profile.full_name || profile.handle || '—'}
          usaPrefill={prefill}
          categories={categories}
          catalogVehicles={catalogVehicles}
          chinaPrefill={chinaPrefill}
          canManageCatalog={
            profile.role === 'admin' || profile.role === 'owner'
          }
          initialSource={initialSource}
          currentUserId={profile.id}
          currentUserRole={profile.role}
          initialExchangeMode={initialExchangeMode}
          initialShowBob={initialShowBob}
        />
      ) : (
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            No se encontró la configuración de costos. Pide al dueño que la
            inicialice en Configuración.
          </p>
        </Card>
      )}
    </div>
  )
}
