'use client'

import { useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import type { ExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import { rateForMode } from '@/features/configuracion/lib/quote-settings'
import { fmtDateTime, relativeTime } from '@/lib/dates'

/** Bs por dólar: dos decimales siempre, para que el ancho no baile al guardar. */
const RATE = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function RateModalSkeleton() {
  return (
    <div className="flex h-40 items-center justify-center">
      <Loader2 className="animate-spin text-(--color-ink-faint)" size={20} />
    </div>
  )
}

/**
 * El formulario de edición (y, adentro, la vista de compartir + el dibujo a
 * canvas de `rate-card-image.ts`) pesa y solo hace falta al abrir el modal —
 * afuera del bundle inicial del topbar, que se descarga en cada ruta de
 * `(dashboard)` para todos los roles. Dos `dynamic()` separados en vez de un
 * wrapper: ambos módulos comparten el mismo chunk async de
 * `rate-card-share-view` (que `DollarInputs` también importa por su cuenta),
 * así que el bundler lo deduplica sin descargarlo dos veces.
 */
const DollarInputsLazy = dynamic(
  () =>
    import('@/features/configuracion/components/subs/dollar-inputs').then(
      (m) => m.DollarInputs,
    ),
  { ssr: false, loading: () => <RateModalSkeleton /> },
)

const RateCardShareViewLazy = dynamic(
  () =>
    import('@/features/configuracion/components/subs/rate-card-share-view').then(
      (m) => m.RateCardShareView,
    ),
  { ssr: false, loading: () => <RateModalSkeleton /> },
)

/**
 * El tipo de cambio en el topbar: visible en todas las rutas de `(dashboard)`
 * porque es un dato que se consulta desde cualquier pantalla, no una tarjeta del
 * panel de inicio.
 *
 * El widget es clickeable para cualquier rol: owner/admin abren el
 * formulario de edición (con acceso a "Compartir con clientes" adentro); el
 * resto (asesor) va directo a la vista de compartir, sin que el formulario
 * de edición llegue a montarse. `canEdit` decide justo eso — qué se monta
 * dentro del modal — y es gating de UI, nada más: `updateDollarRates` valida
 * el rol en el servidor y el RPC `update_quote_constants` lo valida otra vez
 * en la base, así que un asesor que arme el POST a mano es rechazado igual.
 *
 * El estado del modal vive acá — a diferencia de `HelpDrawer`, cuyo trigger está
 * dentro del menú de perfil y por eso lo tiene elevado al topbar.
 */
export function ExchangeRateWidget({
  rates,
  canEdit,
}: {
  rates: ExchangeRates | null
  canEdit: boolean
}) {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  // Gate client-only (false en server, true en cliente) sin setState-en-efecto,
  // igual que `live-camera-overlay.tsx`: evita mostrar `relativeTime()` en la
  // pasada de hidratación, donde server y cliente pueden calcular textos
  // distintos (ver docblock de `visited.tsx`).
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )

  if (!rates) {
    return null
  }

  const ratesRelative =
    mounted && rates.ratesUpdatedAt ? relativeTime(rates.ratesUpdatedAt) : null

  const blueAbbrev =
    rateForMode(
      rates.mode,
      {
        official: rates.official,
        parallel: rates.blue,
      },
      rates.labels,
    ).parallelFieldLabel === rates.labels.unified
      ? 'Uni'
      : 'Par'

  // En celular los dos valores van apilados (uno sobre otro) para que el
  // botón quepa en el topbar; desde `sm` vuelven a una fila con «·».
  const values = (
    <span className="flex flex-col text-xs leading-tight sm:flex-row sm:items-center sm:gap-1.5 sm:text-sm sm:leading-normal">
      <span className="tabular">
        <span className="hidden text-(--color-ink-faint) sm:inline">Of </span>
        {RATE.format(rates.official)}
      </span>
      <span className="hidden text-(--color-ink-faint) sm:inline">·</span>
      <span className="tabular">
        <span className="hidden text-(--color-ink-faint) sm:inline">
          {blueAbbrev}{' '}
        </span>
        {RATE.format(rates.blue)}
      </span>
    </span>
  )

  const shared = 'flex items-center gap-1.5 text-sm font-medium'

  const lastUpdated = rates.ratesUpdatedAt && ratesRelative && (
    <span
      className="hidden text-xs text-(--color-ink-faint) md:inline"
      title={fmtDateTime(rates.ratesUpdatedAt)}
    >
      Actualizado {ratesRelative}
    </span>
  )

  return (
    <>
      <span className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={canEdit ? 'Editar tipo de cambio' : 'Compartir tipo de cambio'}
          className={`${shared} btn btn-secondary min-h-11 rounded-lg px-1.5 py-1 sm:px-2 transition-colors hover:bg-(--color-surface-2) sm:min-h-0`}
        >
          {values}
        </button>
        {lastUpdated}
      </span>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tipo de cambio"
        size="md"
      >
        {canEdit ? (
          <DollarInputsLazy
            hideHeading
            initialOfficial={rates.official}
            initialBlue={rates.blue}
            exchangeMode={rates.mode}
            labels={rates.labels}
            onSaved={() => {
              setOpen(false)
              router.refresh()
            }}
          />
        ) : (
          <RateCardShareViewLazy
            oficial={rates.official}
            paralelo={rates.blue}
            labels={rates.labels}
          />
        )}
      </Modal>
    </>
  )
}
