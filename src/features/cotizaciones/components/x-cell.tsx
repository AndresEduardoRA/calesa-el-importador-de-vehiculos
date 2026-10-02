'use client'

import { XCell as XCellCore, type XCellProps } from '@/components/ui/x-cell'
import { useLive } from '@/features/live/components/live-provider'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { XCellDefaultSetting } from '@/features/cotizaciones/components/x-cell-default-setting'
import type { QuoteDefaultSetting } from '@/features/cotizaciones/components/quote-default-modal'

interface QuoteXCellProps extends Omit<
  XCellProps,
  'live' | 'decimals' | 'settingsSlot'
> {
  /**
   * Ajuste del cotizador que respalda el valor principal de la celda. Con él,
   * admin/owner ven un ⚙ que abre el editor del **valor por defecto global** —
   * una acción distinta de editar la celda, que sigue afectando sólo a esta
   * cotización. Si el ajuste es una constante de cálculo, «global» quiere decir
   * «de este origen»: se publica una versión nueva de su fórmula.
   */
  defaultSetting?: QuoteDefaultSetting
  /** Igual que `defaultSetting`, pero para el valor secundario (fórmula). */
  formulaDefaultSetting?: QuoteDefaultSetting
}

/**
 * La `XCell` del cotizador: el núcleo de `@/components/ui/x-cell` más lo que
 * sólo existe acá — el Modo Live (`useLive`) y el ⚙ del valor por defecto, que
 * escribe `app_settings` y `quote_formula_versions` (`useQuoteDefaults`).
 */
export function XCell({
  defaultSetting,
  formulaDefaultSetting,
  ...cell
}: QuoteXCellProps) {
  const live = useLive()
  const { canEdit: canEditDefaults } = useQuoteDefaults()

  // El ajuste global puede respaldar el valor principal o el de fórmula; en el
  // segundo caso el modal contrasta contra el valor de fórmula.
  const setting = defaultSetting ?? formulaDefaultSetting
  const settingIsFormula =
    defaultSetting == null && formulaDefaultSetting != null

  return (
    <XCellCore
      {...cell}
      live={live}
      settingsSlot={
        canEditDefaults && setting ? (
          <XCellDefaultSetting
            setting={setting}
            format={
              settingIsFormula
                ? (cell.formulaFormat ?? 'raw')
                : (cell.format ?? 'usd')
            }
            currentQuoteValue={
              settingIsFormula ? (cell.formulaValue ?? 0) : cell.value
            }
            onApplyLocal={
              settingIsFormula
                ? (cell.onFormulaChange ?? cell.onChange)
                : cell.onChange
            }
          />
        ) : undefined
      }
    />
  )
}
