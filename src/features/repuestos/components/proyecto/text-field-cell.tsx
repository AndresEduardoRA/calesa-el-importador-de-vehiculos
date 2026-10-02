'use client'

import { useRef, useState } from 'react'
import { formatDateInput, parseDateInput } from '../../lib/date-input'
import {
  coerceItemFieldValue,
  type ItemFieldValue,
} from '../../lib/item-fields'
import { formatFieldValue } from '../../lib/item-format'
import type { FieldCellProps } from './cell-props'
import { EDIT_CONTROL, EMPTY_MARK, VIEW_BUTTON } from './cell-styles'

/**
 * Una celda de texto o de fecha, editable como en el Excel:
 *
 *  · **Enter**, **F2** o un clic la abren; **teclear un carácter** la abre con
 *    ese carácter (la hoja se carga sin soltar el teclado).
 *  · **Enter** confirma; **Esc** cancela y deja el valor como estaba; **salir de
 *    la celda** (Tab, un clic afuera) también confirma. Se guarda **una vez**
 *    (`settled`): Enter y el blur que le sigue no duplican el guardado.
 *  · Una fecha se teclea `dd/mm/aaaa` (`lib/date-input`): una `<input
 *    type="date">` parte la fecha en segmentos que Tab recorre uno a uno y
 *    rompería el «Tab pasa a la celda de al lado».
 *
 * No sabe adónde va el foco al confirmar: en la hoja lo mueve el contenedor
 * (Tab/Enter avanzan); en el drawer, el campo se queda.
 */
export function TextFieldCell({
  def,
  value,
  variant,
  onSave,
  onInvalid,
}: FieldCellProps) {
  const isDate = def.kind === 'date'
  // Las observaciones del drawer son un párrafo; en la hoja, una línea.
  const multiline = variant === 'field' && def.key === 'notes'

  const [draft, setDraft] = useState<string | null>(null)
  const settled = useRef(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const display = formatFieldValue(def, value, [])

  function start(seed?: string) {
    settled.current = false
    setDraft(
      seed ??
        (isDate ? formatDateInput(String(value ?? '')) : String(value ?? '')),
    )
  }

  function settle() {
    settled.current = true
    setDraft(null)
  }

  function commit() {
    if (settled.current || draft === null) {
      return
    }
    const text = draft
    settle()

    let raw: ItemFieldValue = text
    if (isDate) {
      const parsed = parseDateInput(text)
      if (!parsed.ok) {
        onInvalid(`${def.label}: ${parsed.error}`)
        return
      }
      raw = parsed.iso
    }
    const result = coerceItemFieldValue(def, raw)
    if (!result.ok) {
      onInvalid(result.error)
      return
    }
    if (result.value !== (value ?? null)) {
      onSave(result.value)
    }
  }

  if (draft === null) {
    return (
      <button
        ref={buttonRef}
        type="button"
        data-cell-button
        className={VIEW_BUTTON[variant]}
        onClick={() => start()}
        onKeyDown={(e) => {
          if (e.key === 'F2') {
            e.preventDefault()
            start()
          } else if (
            e.key.length === 1 &&
            e.key !== ' ' &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            e.preventDefault()
            start(e.key)
          }
        }}
      >
        {display ?? <span className={EMPTY_MARK}>—</span>}
      </button>
    )
  }

  const shared = {
    autoFocus: true,
    'aria-label': def.label,
    value: draft,
    className: EDIT_CONTROL[variant],
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        // El drawer también cierra con Esc: lo que se cancela es la celda.
        e.stopPropagation()
        settle()
        requestAnimationFrame(() => buttonRef.current?.focus())
      } else if (e.key === 'Enter' && !(multiline && !e.ctrlKey)) {
        e.preventDefault()
        commit()
        if (variant === 'field') {
          requestAnimationFrame(() => buttonRef.current?.focus())
        }
      }
    },
  }

  return multiline ? (
    <textarea {...shared} rows={3} onChange={(e) => setDraft(e.target.value)} />
  ) : (
    <input
      {...shared}
      type="text"
      inputMode={isDate ? 'numeric' : undefined}
      placeholder={isDate ? 'dd/mm/aaaa' : undefined}
      onChange={(e) => setDraft(e.target.value)}
    />
  )
}
