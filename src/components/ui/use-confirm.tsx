'use client'

import { useCallback, useRef, useState } from 'react'
import { Modal } from '@/components/ui/modal'

interface ConfirmOptions {
  title?: string
  confirmLabel?: string
  cancelLabel?: string
  /** Para pedir confirmación desde un modal anidado: debe superar su z-index. */
  zIndex?: number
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

interface PromptOptions extends ConfirmOptions {
  placeholder?: string
}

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
          settle(value.trim() || null)
        }}
      >
        <p className="text-sm">{request.message}</p>
        <input
          type="text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={request.options?.placeholder}
          className="mt-3 w-full rounded-lg border border-(--color-line) bg-(--color-paper) px-3 py-2 text-sm"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => settle(null)}
          >
            {request.options?.cancelLabel ?? 'Cancelar'}
          </button>
          <button type="submit" className="btn btn-copper btn-sm">
            {request.options?.confirmLabel ?? 'Confirmar'}
          </button>
        </div>
      </form>
    </Modal>
  ) : null

  return { promptText, dialog }
}
