'use client'

import { useState } from 'react'
import { XCellSettingsButton } from '@/components/ui/x-cell-settings-button'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { isVersionedQuoteSetting } from '@/features/configuracion/lib/quote-formula'
import { IMPORT_SOURCE_LABEL } from '@/features/cotizaciones/constants'
import {
  QuoteDefaultModal,
  type QuoteDefaultSetting,
} from '@/features/cotizaciones/components/quote-default-modal'

/**
 * El ⚙ de una `XCell` del cotizador: abre el editor del **valor por defecto
 * global** del ajuste que la respalda (admin/owner). Es el `settingsSlot` que
 * arma el envoltorio `XCell` de cotizaciones; el modal vive acá porque el núcleo
 * no sabe nada de `app_settings` ni de las versiones de fórmula.
 */
export function XCellDefaultSetting({
  setting,
  format,
  currentQuoteValue,
  onApplyLocal,
}: {
  setting: QuoteDefaultSetting
  /** Formato del valor que respalda el ajuste (el principal o el de fórmula). */
  format: 'usd' | 'pct' | 'raw'
  /** Valor de esta cotización contra el que el modal contrasta el default. */
  currentQuoteValue: number
  onApplyLocal: (v: number) => void
}) {
  const [open, setOpen] = useState(false)
  const { source } = useQuoteDefaults()

  // Una constante de cálculo afecta sólo al origen del wizard; un tipo de
  // cambio o el modo de presentación siguen siendo globales. El tooltip lo dice
  // antes de abrir el modal, no después de guardar.
  const scope = isVersionedQuoteSetting(setting.key)
    ? `sólo a las cotizaciones de ${IMPORT_SOURCE_LABEL[source] ?? source}`
    : 'a todas las cotizaciones'

  return (
    <>
      <XCellSettingsButton
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        title={`Editar el valor por defecto de ${setting.label} (afecta ${scope})`}
      />
      <QuoteDefaultModal
        open={open}
        onClose={() => setOpen(false)}
        setting={setting}
        format={format}
        currentQuoteValue={currentQuoteValue}
        onApplyLocal={onApplyLocal}
      />
    </>
  )
}
