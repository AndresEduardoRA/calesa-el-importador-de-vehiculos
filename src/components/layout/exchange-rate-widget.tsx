'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui/modal'
import { DollarInputs } from '@/features/configuracion/components/subs/dollar-inputs'
import type { ExchangeRates } from '@/features/configuracion/queries/exchange-rates'

/** Bs por dólar: dos decimales siempre, para que el ancho no baile al guardar. */
const RATE = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * El tipo de cambio en el topbar: visible en todas las rutas de `(dashboard)`
 * porque es un dato que se consulta desde cualquier pantalla, no una tarjeta del
 * panel de inicio.
 *
 * `canEdit` decide si los valores son un botón que abre el formulario o texto
 * plano. Es gating de UI, nada más: `updateDollarRates` valida el rol en el
 * servidor y el RPC `update_quote_constants` lo valida otra vez en la base, así
 * que un asesor que arme el POST a mano es rechazado igual.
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

  if (!rates) {
    return null
  }

  const showOfficial = rates.mode === 'official' || rates.mode === 'both'
  const showBlue = rates.mode === 'blue' || rates.mode === 'both'

  const values = (
    <>
      {showOfficial && (
        <span className="tabular">
          <span className="hidden text-(--color-ink-faint) sm:inline">Of </span>
          {RATE.format(rates.official)}
        </span>
      )}
      {showOfficial && showBlue && (
        <span className="text-(--color-ink-faint)">·</span>
      )}
      {showBlue && (
        <span className="tabular">
          <span className="hidden text-(--color-ink-faint) sm:inline">
            Par{' '}
          </span>
          {RATE.format(rates.blue)}
        </span>
      )}
    </>
  )

  const shared = 'flex items-center gap-1.5 text-sm font-medium'

  if (!canEdit) {
    return (
      <span
        className={`${shared} text-(--color-ink-soft)`}
        title="Tipo de cambio"
      >
        {values}
      </span>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Editar tipo de cambio"
        className={`${shared} btn btn-secondary rounded-lg px-2 py-1 transition-colors hover:bg-(--color-surface-2)`}
      >
        {values}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Tipo de cambio"
        size="sm"
      >
        <DollarInputs
          hideHeading
          initialOfficial={rates.official}
          initialBlue={rates.blue}
          exchangeMode={rates.mode}
          onSaved={() => {
            setOpen(false)
            router.refresh()
          }}
        />
      </Modal>
    </>
  )
}
