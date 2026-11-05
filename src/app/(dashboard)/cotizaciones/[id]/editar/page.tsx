import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { requireProfile, requireRole } from '@/features/auth/lib/auth'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { getPerspective } from '@/lib/layout/perspective'
import { Card, PageHeader } from '@/components/ui/ui'
import { NewQuoteSwitcher } from '@/features/cotizaciones/components/new-quote-switcher'
import { getNewQuoteData } from '@/features/cotizaciones/queries/new-quote'
import { getDepreciationFactorRows } from '@/features/cotizaciones/queries/depreciation'
import { getFormulaVersionById } from '@/features/cotizaciones/queries/formula-versions'
import {
  getDealerPairForEdit,
  getQuoteForEdit,
} from '@/features/cotizaciones/queries/quote-for-edit'
import {
  buildChinaEditPrefill,
  buildDealerEditPrefill,
  buildOfficeEditPrefill,
  buildUsaEditPrefill,
} from '@/features/cotizaciones/lib/quote-edit-prefill'
import { defaultExchangeModeForSource } from '@/features/configuracion/lib/quote-settings'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'

export const dynamic = 'force-dynamic'

/**
 * Editor de una cotización existente.
 *
 * POR QUÉ ES UNA RUTA Y NO UN MODAL SOBRE EL DRAWER
 *
 * Editar una cotización FINAL es privilegio de admin/owner, y ese permiso hay
 * que resolverlo **antes de renderizar** (`requireRole` más abajo), no
 * escondiendo un botón: un modal montado dentro del listado ya habría enviado
 * el formulario al cliente. Es el mismo razonamiento que lleva a
 * `/configuracion/roles` a tener ruta propia — a diferencia de los factores
 * de depreciación, que SÍ se editan desde un modal dentro de este mismo
 * wizard (`DepreciationModal`): ahí alcanza con esconder el botón tras
 * `canEdit`, porque las actions ya validan `checkAdminOrOwner()` en el
 * servidor y no hay nada que "ya se haya enviado" con solo ver el botón.
 *
 * Además el wizard necesita `getNewQuoteData()` —ajustes, fórmulas, categorías
 * y factores de depreciación— igual que `/cotizaciones/nuevo`. En un modal
 * habría que traer todo eso en cada render del listado, o pedirlo por cliente.
 *
 * Y el wizard USA usa `Drawer` para sus propias secciones (Vehículo, Cliente,
 * Invoice): montarlo dentro del drawer de detalle sería `Drawer` dentro de
 * `Drawer`, que la feature no hace en ninguna parte.
 */
export default async function EditarCotizacionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  // De dónde vino el usuario (la ficha de un lead, el detalle de un vehículo).
  // Sin contexto se cae al detalle de la cotización, como siempre.
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])

  const profile = await requireProfile()
  const quote = await getQuoteForEdit(id)
  if (!quote) {
    notFound()
  }

  const isFinal = quote.kind === 'final'

  // El gate real es el trigger `trg_quotes_enforce_final` + la RLS; esto evita
  // el viaje redondo y que el asesor vea un formulario que no va a poder
  // guardar. Ojo: una preventa la edita su autor o admin/owner, y de eso se
  // encarga la policy "quotes: editar" (un UPDATE ajeno afecta 0 filas).
  if (isFinal) {
    await requireRole('admin', 'owner')
  }

  // Rol real, no perspectiva: esta página no simula, ya se ve en
  // `currentUserRole={profile.role}` más abajo.
  const canManageDepreciation =
    profile.role === 'admin' || profile.role === 'owner'

  // Crear y editar fichas del catálogo dealer desde el cotizador: dueño y admin,
  // según la perspectiva (igual que `/nuevo`: un dueño simulando asesor ve lo que
  // ve un asesor; el gate real es la RLS). `/editar` no pasaba `canManageCatalog`
  // —llegaba `false`—, así que ni un admin veía el «+» al editar; China no se toca.
  const { role: perspectiveRole } = await getPerspective()
  const canManageDealerCatalog =
    perspectiveRole === 'admin' || perspectiveRole === 'owner'

  // Una dealer en pareja se edita ENTERA, la abra por la de 20 o por la de 40
  // (docs/dealer-pareja.md §3.4): se leen sus dos filas (acotado por diseño) para
  // traer el otro transporte, el otro export y el `updated_at` del bloqueo
  // optimista. Corre junto a lo demás; es la única lectura que se suma.
  const dealerPairId =
    quote.import_source === 'dealer' ? quote.dealer_pair_id : null

  const [
    { settings, formulas, categories, depreciation },
    depreciationRows,
    dealerPair,
  ] = await Promise.all([
    getNewQuoteData(),
    canManageDepreciation
      ? getDepreciationFactorRows(true)
      : Promise.resolve({ usa: [], usa_moto: [], china: [], china_moto: [] }),
    dealerPairId ? getDealerPairForEdit(dealerPairId) : Promise.resolve(null),
  ])
  // Una pareja que no son exactamente un 20 y un 40 no existe para el editor
  // (el trigger diferido lo impide; sería un dato corrupto).
  if (dealerPairId && !dealerPair) {
    notFound()
  }
  // La cotización se recalcula con SU versión, no con la vigente:
  // corregir un título no puede mover un
  // total. Suele estar `archived`, así que `getFormulaVersionById` no filtra por
  // estado. `formula_version_id IS NULL` —toda cotización anterior a la
  // migración— deja esto en `null` y el wizard cae en la publicada, que da los
  // mismos números que daba `app_settings`; la fila se queda en NULL (§5.4).
  const editFormula = quote.formula_version_id
    ? await getFormulaVersionById(quote.formula_version_id)
    : null

  // `import_source` no se cambia al editar, así que el origen guardado manda:
  // cada rama monta su wizard con su prefill.
  const editSource: ImportSource =
    quote.import_source === 'china' ||
    quote.import_source === 'office' ||
    quote.import_source === 'dealer'
      ? quote.import_source
      : 'usa'

  // El valor PROPIO de la cotización se muestra tal cual, sin reescribirlo —
  // incluida una China vieja guardada en 'official'/'both' (deep-link previo
  // a que `EXCHANGE_MODES_BY_SOURCE` existiera, o de antes de
  // 20260914130000, cuando China sólo admitía blue/unified): es historia, no
  // default. Desde 20260914130000 el segmentado de China SÍ la resalta como
  // cualquier otro modo válido (dejó de ser un valor fuera de su set de
  // `options`) y además ahora tiene un total oficial real que mostrar (ver
  // `chinaNominalTotalUsd`). Sólo cuando NUNCA se guardó un modo propio
  // (`NULL`) cae al default DE ESE ORIGEN.
  const exchangeMode = settings
    ? (quote.exchange_mode ??
      defaultExchangeModeForSource(editSource, settings))
    : (quote.exchange_mode ?? 'both')

  return (
    <div className="section space-y-6">
      <PageHeader
        kicker="Cotización"
        title={quote.title ?? quote.vehicle?.name ?? 'Editar cotización'}
        action={
          <Link
            href={returnTo ?? `/cotizaciones?quote=${quote.id}`}
            className="btn btn-secondary btn-sm"
          >
            <ArrowLeft size={14} /> {returnTo ? 'Volver' : 'Volver al detalle'}
          </Link>
        }
      />

      {isFinal && (
        <Card className="border-copper/40 bg-copper/5 text-sm">
          Esta cotización es <strong>final</strong>: corresponde a una venta
          cerrada. Los cambios quedan registrados en el historial con tu nombre
          y la fecha.
        </Card>
      )}

      {settings && formulas ? (
        <NewQuoteSwitcher
          editQuoteId={quote.id}
          settings={settings}
          formulas={formulas}
          editFormula={editFormula}
          categories={categories}
          depreciation={depreciation}
          depreciationRows={depreciationRows}
          asesor={profile.full_name ?? '—'}
          currentUserId={profile.id}
          currentUserRole={profile.role}
          canManageDealerCatalog={canManageDealerCatalog}
          initialSource={editSource}
          initialExchangeMode={exchangeMode}
          initialShowBob={quote.show_bob}
          {...(editSource === 'china'
            ? { chinaPrefill: buildChinaEditPrefill(quote, exchangeMode) }
            : editSource === 'office'
              ? { officePrefill: buildOfficeEditPrefill(quote, exchangeMode) }
              : editSource === 'dealer'
                ? {
                    dealerPrefill: buildDealerEditPrefill(
                      quote,
                      exchangeMode,
                      dealerPair,
                    ),
                  }
                : { usaPrefill: buildUsaEditPrefill(quote, exchangeMode) })}
        />
      ) : (
        <Card>No se pudieron cargar los ajustes del cotizador.</Card>
      )}
    </div>
  )
}
