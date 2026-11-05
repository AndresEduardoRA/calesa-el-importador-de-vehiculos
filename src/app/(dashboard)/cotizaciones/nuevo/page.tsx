import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { Card, PageHeader } from '@/components/ui/ui'
import { NewQuoteSwitcher } from '@/features/cotizaciones/components/new-quote-switcher'
import { isExchangeModeForSource } from '@/features/configuracion/lib/quote-settings'
import type { ChinaPrefill } from '@/features/cotizaciones/china/components/quote'
import type { OfficePrefill } from '@/features/cotizaciones/office/components/quote'
import type { DealerPrefill } from '@/features/cotizaciones/dealer/components/quote'
import { dealerPrefillFromParams } from '@/features/cotizaciones/dealer/lib/dealer-prefill'
import { isImportSource } from '@/lib/import-source'
import {
  CHINA_CONSTANT_KEYS,
  type ChinaConstantField,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import { getNewQuoteData } from '@/features/cotizaciones/queries/new-quote'
import { getDepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import { buildWizardPrefillFromParams } from '@/features/cotizaciones/usa/utils/prefill'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'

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
  // Los controles de admin de esta página (⚙ de valores por defecto, gestor de
  // catálogo China) salen de la perspectiva activa, no del rol real: un dueño
  // simulando asesor tiene que ver lo que ve un asesor. Es fidelidad de
  // simulación, no seguridad — RLS sigue evaluando el rol real.
  const { role } = await getPerspective()
  const sp = await searchParams

  // Sale de la perspectiva, no del rol real: un dueño simulando asesor no ve
  // el disparador del modal de depreciación, igual que `canManageCatalog` más
  // abajo. El gate real es `canEdit` en el propio botón (ver `dpSection` en
  // usa/china `quote/index.tsx`) + `checkAdminOrOwner()` en las actions.
  const canManageDepreciation = role === 'admin' || role === 'owner'

  const [{ settings, formulas, categories, depreciation }, depreciationRows] =
    await Promise.all([
      getNewQuoteData(),
      // Sólo se trae si puede editar: nadie más necesita las filas inactivas.
      canManageDepreciation
        ? getDepreciationFactorRows(true)
        : Promise.resolve({ usa: [], usa_moto: [], china: [], china_moto: [] }),
    ])

  const prefill = buildWizardPrefillFromParams(sp)

  // Directiva de UI (como `source`/`exchange_mode`), no dato de la cotización:
  // pide abrir el drawer "Vehículo" ya en alta manual (deep-link desde
  // `/vehiculos?origen=usa`). Fuerza `source=usa` sin importar `sp.source`:
  // es el único origen donde el vehículo se crea desde el cotizador, así que
  // una combinación tipo `open_vehicle=1&source=china` no tiene lectura
  // válida y USA gana.
  const autoOpenVehicleCreate = sp.open_vehicle === '1'

  const initialSource: ImportSource = autoOpenVehicleCreate
    ? 'usa'
    : isImportSource(sp.source)
      ? sp.source
      : 'usa'

  // Se valida contra los modos del ORIGEN, no contra la lista entera: hoy los
  // tres orígenes ofrecen los cuatro modos (ver `EXCHANGE_MODES_BY_SOURCE`),
  // pero esto sigue vivo por si alguno vuelve a tener menos — un valor que el
  // origen elegido no ofrece se descarta y cae al default, igual que
  // cualquier otro valor inválido del querystring.
  const initialExchangeMode =
    sp.exchange_mode != null &&
    isExchangeModeForSource(initialSource, sp.exchange_mode)
      ? sp.exchange_mode
      : undefined
  const initialShowBob =
    sp.show_bob != null ? sp.show_bob === 'true' : undefined

  // Constantes congeladas que llegan de «Cotizar de nuevo». Se leen por el
  // nombre del campo del motor (`export_docs`, `crane`…), no por la clave del
  // snapshot: `CHINA_CONSTANT_KEYS` traduce entre las dos.
  const chinaConstants: Partial<Record<ChinaConstantField, number>> = {}
  for (const field of Object.keys(
    CHINA_CONSTANT_KEYS,
  ) as ChinaConstantField[]) {
    const v = num(sp[field])
    if (v !== undefined) {
      chinaConstants[field] = v
    }
  }

  const chinaPrefill: ChinaPrefill | undefined =
    sp.source === 'china'
      ? {
          catalog_vehicle_id: sp.catalog_vehicle_id ?? null,
          ...(Object.keys(chinaConstants).length
            ? { constants: chinaConstants }
            : {}),
          title: sp.title ?? sp.vehicle_name ?? undefined,
          purchase_china: num(sp.purchase_china ?? sp.fob_or_msrp),
          msrp: num(sp.msrp),
          transport: num(sp.transport),
          blue_dollar: num(sp.blue_dollar),
          official_dollar: num(sp.official_dollar),
          policy_manual_usd: num(sp.policy_manual_usd),
          lead:
            sp.lead_id && sp.lead_name
              ? { id: sp.lead_id, name: sp.lead_name }
              : null,
        }
      : undefined

  const officePrefill: OfficePrefill | undefined =
    sp.source === 'office'
      ? {
          office_vehicle_id: sp.office_vehicle_id ?? null,
          title: sp.title ?? sp.vehicle_name ?? undefined,
          agreed_price_usd: num(sp.agreed_price_usd),
          discount_usd: num(sp.discount_usd),
          blue_dollar: num(sp.blue_dollar),
          official_dollar: num(sp.official_dollar),
          lead:
            sp.lead_id && sp.lead_name
              ? { id: sp.lead_id, name: sp.lead_name }
              : null,
        }
      : undefined

  // Compra dealer USA: título, cliente, la ficha del catálogo dealer vinculada y
  // —en «Cotizar de nuevo»— los montos de la cotización de origen
  // (`buildDealerPrefillParams`). Montar nunca aplica la ficha: sólo la lee.
  const dealerPrefill: DealerPrefill | undefined =
    sp.source === 'dealer'
      ? dealerPrefillFromParams((k) => sp[k] || undefined)
      : undefined

  return (
    <div className="section space-y-6">
      <PageHeader title="Cotizador de importación" />

      {settings && formulas ? (
        <NewQuoteSwitcher
          settings={settings}
          formulas={formulas}
          asesor={profile.full_name || profile.handle || '—'}
          usaPrefill={prefill}
          categories={categories}
          chinaPrefill={chinaPrefill}
          officePrefill={officePrefill}
          dealerPrefill={dealerPrefill}
          depreciation={depreciation}
          depreciationRows={depreciationRows}
          canManageCatalog={role === 'admin' || role === 'owner'}
          canManageDealerCatalog={role === 'admin' || role === 'owner'}
          initialSource={initialSource}
          currentUserId={profile.id}
          currentUserRole={role}
          initialExchangeMode={initialExchangeMode}
          initialShowBob={initialShowBob}
          autoOpenVehicleCreate={autoOpenVehicleCreate}
        />
      ) : (
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            No se encontró la configuración de costos (los ajustes del sistema o
            la fórmula publicada de algún origen). Pide al dueño que la
            inicialice en Configuración.
          </p>
        </Card>
      )}
    </div>
  )
}
