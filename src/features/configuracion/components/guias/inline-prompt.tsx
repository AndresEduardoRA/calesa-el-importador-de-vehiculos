'use client'

import { Check, X } from 'lucide-react'

/**
 * Formulario inline de una línea (enlace, texto alternativo) en vez de
 * `window.prompt` (prohibido por `no-alert`, y el editor vive dentro de un
 * `<form>`). Las dos formas de `article-body-editor.tsx` compartían el mismo
 * markup dos veces (`:485-526`, `:528-568` en su versión anterior); esto es
 * esa forma, una sola vez.
 */
export function InlinePrompt({
  value,
  onChange,
  onApply,
  onCancel,
  placeholder,
  ariaLabel,
  type = 'text',
}: {
  value: string
  onChange: (value: string) => void
  onApply: () => void
  onCancel: () => void
  placeholder: string
  ariaLabel: string
  type?: 'text' | 'url'
}) {
  return (
    <div className="flex items-center gap-1.5 border-t border-(--color-line) px-1.5 py-1.5">
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Sin esto, Enter enviaría el formulario de la página.
          if (e.key === 'Enter') {
            e.preventDefault()
            onApply()
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="input h-11 py-1 text-xs lg:h-8"
        autoFocus
      />
      <button
        type="button"
        onClick={onApply}
        title="Aplicar"
        aria-label={`Aplicar ${ariaLabel.toLowerCase()}`}
        className="flex size-11 shrink-0 items-center justify-center rounded text-(--color-pine) transition hover:bg-(--color-surface-2) lg:size-8"
      >
        <Check size={14} />
      </button>
      <button
        type="button"
        onClick={onCancel}
        title="Cancelar"
        aria-label={`Cancelar ${ariaLabel.toLowerCase()}`}
        className="flex size-11 shrink-0 items-center justify-center rounded text-(--color-ink-soft) transition hover:bg-(--color-surface-2) lg:size-8"
      >
        <X size={14} />
      </button>
    </div>
  )
}
