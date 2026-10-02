'use client'

import type { MouseEventHandler } from 'react'
import { Settings2 } from 'lucide-react'

/**
 * El botón ⚙ de la `XCell`: edita el valor por defecto de lo que respalda la
 * celda, no el de esta cotización o este ítem. Va dentro de su `settingsSlot`;
 * lo que abre lo decide quien lo monta.
 */
export function XCellSettingsButton({
  onClick,
  title,
}: {
  onClick: MouseEventHandler<HTMLButtonElement>
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
    >
      <Settings2 size={13} />
    </button>
  )
}
