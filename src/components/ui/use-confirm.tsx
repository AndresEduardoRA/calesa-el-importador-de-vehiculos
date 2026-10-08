'use client'

import { useCallback, useRef, useState } from 'react'
import { CharCounter } from '@/components/ui/char-counter'
import { Modal } from '@/components/ui/modal'

interface ConfirmOptions {
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Para pedir confirmación desde un modal anidado: debe superar su z-index. */
  zIndex?: number
  /**
   * Líneas de detalle bajo el mensaje (una lista, una por línea): lo que la acción va a
   * tocar. Vacío o sin pasar, el diálogo queda como siempre. Sólo `useConfirm` las pinta.
   */
  details?: string[]
}

export function useConfirm() {
  const [request, setRequest] = useState<{
    message: string
    options: ConfirmOptions | undefined
  } | null>(null)
  const resolveRef = useRef<(value: boolean) => void>(null)

  const confirm = useCallback((message: string, options?: ConfirmOptions) => {
    setRequest({ message, options })
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  function settle(value: boolean) {
    resolveRef.current?.(value)
    setRequest(null)
  }

  const dialog = request ? (
    <Modal
      open
      onClose={() => settle(false)}
      title={request.options?.title ?? 'Confirmar'}
      size="sm"
      {...(request.options?.zIndex != null
        ? { zIndex: request.options.zIndex }
        : {})}
    >
      <p className="text-sm">{request.message}</p>
      {request.options?.details && request.options.details.length > 0 && (
        <ul
          data-testid="confirm-details"
          className="m-0 mt-3 list-disc space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-paper-soft) py-2.5 pr-3 pl-7 marker:text-(--color-copper)"
        >
          {request.options.details.map((line, i) => (
            <li
              key={`${i}-${line}`}
              data-testid="confirm-detail"
              className="text-[12.5px] leading-relaxed text-(--color-ink)"
            >
              {line}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => settle(false)}
        >
          {request.options?.cancelLabel ?? 'Cancelar'}
        </button>
        <button
          type="button"
          className="btn btn-copper btn-sm"
          onClick={() => settle(true)}
        >
          {request.options?.confirmLabel ?? 'Confirmar'}
        </button>
      </div>
    </Modal>
  ) : null

  return { confirm, dialog }
}

interface PromptOptions extends Omit<ConfirmOptions, 'details'> {
  placeholder?: string
  /**
   * Para un texto **opcional**: agrega un botón que sigue adelante sin texto (resuelve `''`).
   * «Cancelar» y cerrar la ventana nunca siguen adelante: resuelven `null`.
   */
  skipLabel?: string
  /**
   * Tope de caracteres del texto: el campo no deja escribir más y se muestra el contador.
   * Sin pasarlo, el campo es como siempre (sin tope ni contador).
   */
  maxLength?: number
}

/**
 * `promptText` resuelve `null` si la persona cancela o cierra la ventana (la acción que
 * preguntaba **no** debe seguir), y un string —vacío si no escribió nada— si confirma.
 * Un texto opcional vacío es `''`, no `null`: confundirlos hizo que «Cancelar» moviera el
 * vehículo igual.
 */
export function usePrompt() {
  const [request, setRequest] = useState<{
    message: string
    options: PromptOptions | undefined
  } | null>(null)
  const [value, setValue] = useState('')
  const resolveRef = useRef<(value: string | null) => void>(null)

  const promptText = useCallback((message: string, options?: PromptOptions) => {
    setRequest({ message, options })
    setValue('')
    return new Promise<string | null>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  function settle(result: string | null) {
    resolveRef.current?.(result)
    setRequest(null)
  }

  const dialog = request ? (
    <Modal
      open
      onClose={() => settle(null)}
      title={request.options?.title ?? 'Confirmar'}
      size="sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          settle(value.trim())
        }}
      >
        <p className="text-sm">{request.message}</p>
        <input
          type="text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={request.options?.placeholder}
          {...(request.options?.maxLength != null
            ? {
                maxLength: request.options.maxLength,
                'aria-describedby': 'prompt-counter',
              }
            : {})}
          className="mt-3 w-full rounded-lg border border-(--color-line) bg-(--color-paper) px-3 py-2 text-sm"
        />
        {request.options?.maxLength != null && (
          <div className="mt-1 text-right">
            <CharCounter
              id="prompt-counter"
              length={value.length}
              max={request.options.maxLength}
            />
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => settle(null)}
          >
            {request.options?.cancelLabel ?? 'Cancelar'}
          </button>
          {request.options?.skipLabel && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => settle('')}
            >
              {request.options.skipLabel}
            </button>
          )}
          <button type="submit" className="btn btn-copper btn-sm">
            {request.options?.confirmLabel ?? 'Confirmar'}
          </button>
        </div>
      </form>
    </Modal>
  ) : null

  return { promptText, dialog }
}
