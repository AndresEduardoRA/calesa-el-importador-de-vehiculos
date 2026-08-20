import { notFound } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { requireProfile, requireRole } from '@/features/auth/lib/auth'
import { Card, PageHeader } from '@/components/ui/ui'
import { NewQuoteSwitcher } from '@/features/cotizaciones/components/new-quote-switcher'
import { getNewQuoteData } from '@/features/cotizaciones/queries/new-quote'
import { getQuoteForEdit } from '@/features/cotizaciones/queries/quote-for-edit'
import {
  buildChinaEditPrefill,
  buildUsaEditPrefill,
} from '@/features/cotizaciones/lib/quote-edit-prefill'
import type { ExchangeMode } from '@/features/cotizaciones/types'

export const dynamic = 'force-dynamic'

/**
 * Editor de una cotización existente.
 *
 * POR QUÉ ES UNA RUTA Y NO UN MODAL SOBRE EL DRAWER
 *
 * Editar una cotización FINAL es privilegio de admin/owner, y ese permiso hay
 * que resolverlo **antes de renderizar** (`requireRole` más abajo), no
 * escondiendo un botón: un modal montado dentro del listado ya habría enviado
 * el formulario al cliente. Es el mismo razonamiento que llevó a
 * `/cotizaciones/depreciacion` y a `/configuracion/roles` a tener ruta propia.
 *
 * Además el wizard necesita `getNewQuoteData()` —ajustes, vehículos, categorías
 * y factores de depreciación— igual que `/cotizaciones/nuevo`. En un modal
 * habría que traer todo eso en cada render del listado, o pedirlo por cliente.
 *
 * Y el wizard USA usa `Drawer` para sus propias secciones (Vehículo, Cliente,
 * Invoice): montarlo dentro del drawer de detalle sería `Drawer` dentro de
 * `Drawer`, que la feature no hace en ninguna parte.
 */
export default async function EditarCotizacionPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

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

  const { settings, vehicles, categories, depreciation } =
    await getNewQuoteData()

  const exchangeMode = (quote.exchange_mode ?? 'both') as ExchangeMode
  const isChina = quote.import_source === 'china'

  return (
    <div className="section space-y-6">
      <PageHeader
        kicker="Cotización"
        title={quote.title ?? quote.vehicle?.name ?? 'Editar cotización'}
        action={
          <Link
            href={`/cotizaciones?quote=${quote.id}`}
            className="btn btn-secondary btn-sm"
          >
            <ArrowLeft size={14} /> Volver al detalle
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

      {settings ? (
        <NewQuoteSwitcher
          editQuoteId={quote.id}
          settings={settings}
          vehicles={vehicles}
          categories={categories}
          depreciation={depreciation}
          asesor={profile.full_name ?? '—'}
          currentUserId={profile.id}
          currentUserRole={profile.role}
          initialSource={isChina ? 'china' : 'usa'}
          initialExchangeMode={exchangeMode}
          initialShowBob={quote.show_bob}
          {...(isChina
            ? { chinaPrefill: buildChinaEditPrefill(quote, exchangeMode) }
            : { usaPrefill: buildUsaEditPrefill(quote, exchangeMode) })}
        />
      ) : (
        <Card>No se pudieron cargar los ajustes del cotizador.</Card>
      )}
    </div>
  )
}
