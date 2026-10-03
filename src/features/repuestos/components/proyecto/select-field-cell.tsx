'use client'

import { useRef, useState } from 'react'
import { optionLabel } from '../../lib/item-format'
import type { FieldCellProps } from './cell-props'
import { EDIT_CONTROL, EMPTY_MARK, VIEW_BUTTON } from './cell-styles'

/**
 * Una celda de selector: las opciones salen de los catálogos propios, de los
 * puertos y de los contactos por propósito (`parts_contact_options`), que le
 * llegan por `options`. Es un `<select>` nativo: se escribe la inicial para
 * saltar a una opción y las flechas recorren la lista, sin ratón.
 *
 * Mismo contrato que `TextFieldCell`: Enter, F2 o un clic la abren; Enter o salir
 * de la celda confirman (una sola vez); Esc cancela. Elegir una opción **no
 * guarda por sí solo**: con las flechas se pasaría por tres valores y cada uno
 * sería un guardado.
 *
 * Un campo **requerido** (la moneda) no ofrece «Sin valor»: no se puede vaciar.
 */
export function SelectFieldCell({
  def,
  value,
  options,
  variant,
  onSave,
}: FieldCellProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const settled = useRef(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const current = typeof value === 'string' ? value : ''
  const label = optionLabel(options, value)

  function start() {
    settled.current = false
    setDraft(current)
  }

  function settle() {
    settled.current = true
    setDraft(null)
  }

  function commit() {
    if (settled.current || draft === null) {
      return
    }
    const next = draft
    settle()
    if (next !== current) {
      onSave(next === '' ? null : next)
    }
  }

  if (draft === null) {
    return (
      <button
        ref={buttonRef}
        type="button"
        data-cell-button
        className={VIEW_BUTTON[variant]}
        onClick={start}
        onKeyDown={(e) => {
          if (e.key === 'F2') {
            e.preventDefault()
            start()
          }
        }}
      >
        {label ?? <span className={EMPTY_MARK}>—</span>}
      </button>
    )
  }

  return (
    <select
      autoFocus
      aria-label={def.label}
      value={draft}
      className={EDIT_CONTROL[variant]}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          settle()
          requestAnimationFrame(() => buttonRef.current?.focus())
        } else if (e.key === 'Enter') {
          e.preventDefault()
          commit()
          if (variant === 'field') {
            requestAnimationFrame(() => buttonRef.current?.focus())
          }
        }
      }}
    >
      {!def.required && <option value="">— Sin valor —</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
