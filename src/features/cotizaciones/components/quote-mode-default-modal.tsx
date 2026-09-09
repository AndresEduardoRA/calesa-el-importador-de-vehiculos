'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import { EXCHANGE_MODE_VALUES } from '@/features/configuracion/lib/quote-settings'
import { EXCHANGE_MODE_LABEL } from '@/features/cotizaciones/constants'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import type { ExchangeMode } from '@/features/cotizaciones/types'

// Los cuatro, y no `exchangeModeOptions(source)`: hasta el paso 6 este modal
// escribe el default GLOBAL, así que abrirlo desde China tiene que poder fijar
// el modo con el que arranca USA.
const MODES: { value: ExchangeMode; label: string }[] =
  EXCHANGE_MODE_VALUES.map((value) => ({
    value,
    label: EXCHANGE_MODE_LABEL[value] ?? value,
  }))

/**
 * Edita el **modo de cotización por defecto** (`quote_exchange_mode` y
 * `quote_show_bob`) con el que arrancan las cotizaciones nuevas. Los
 * controles del encabezado siguen afectando sólo a la sesión actual.
 */
export function QuoteModeDefaultModal({
  open,
  onClose,
  currentMode,
  currentShowBob,
  onApplyLocal,
}: {
  open: boolean
  onClose: () => void
  /** Modo con el que se está trabajando ahora mismo. */
  currentMode: ExchangeMode
  currentShowBob: boolean
  onApplyLocal: (mode: ExchangeMode, showBob: boolean) => void
}) {
  const router = useRouter()
  const { settings, source } = useQuoteDefaults()
  const defaultMode = (settings?.quote_exchange_mode as ExchangeMode) ?? 'both'
  const defaultShowBob = settings?.quote_show_bob ?? false

  const [mode, setMode] = useState<ExchangeMode>(defaultMode)
  const [showBob, setShowBob] = useState(defaultShowBob)
  const [applyHere, setApplyHere] = useState(true)
  const [saving, setSaving] = useState(false)

  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setMode(defaultMode)
      setShowBob(defaultShowBob)
      setApplyHere(true)
    }
  }

  const changed = mode !== defaultMode || showBob !== defaultShowBob

  async function save() {
    setSaving(true)
    // `source` va porque la firma lo pide, pero estas dos claves NO se
    // versionan (son de presentación): la action las enruta igual a
    // `update_quote_constants` y el origen no interviene.
    const res = await updateQuoteSetting('quote_exchange_mode', mode, source)
    const res2 = res.error
      ? res
      : await updateQuoteSetting('quote_show_bob', showBob, source)
    setSaving(false)
    if (res2.error) {
      toast.error(res2.error)
      return
    }
    if (applyHere) {
      onApplyLocal(mode, showBob)
    }
    toast.success('Modo de cotización por defecto actualizado')
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Modo de cotización por defecto"
      size="sm"
    >
      <div className="space-y-4">
        <div className="flex gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/25 dark:text-amber-100">
          <AlertTriangle size={14} className="mt-px shrink-0" />
          <span>
            Con esto arrancan <strong>todas las cotizaciones nuevas</strong>. El
            selector del encabezado sigue cambiando sólo la cotización abierta.
          </span>
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
            Tipo de cambio por defecto
          </p>
          <div className="flex flex-wrap gap-4">
            {MODES.map((m) => (
              <label
                key={m.value}
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name="quote-default-exchange-mode"
                  checked={mode === m.value}
                  onChange={() => setMode(m.value)}
                />
                {m.label}
              </label>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
          <input
            type="checkbox"
            checked={showBob}
            onChange={(e) => setShowBob(e.target.checked)}
          />
          Mostrar el total en bolivianos
        </label>

        <label className="flex cursor-pointer items-start gap-2 text-sm select-none">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={applyHere}
            onChange={(e) => setApplyHere(e.target.checked)}
          />
          <span>
            Aplicar también a esta cotización
            <span className="block text-xs text-(--color-ink-faint)">
              Si lo desmarcas, la cotización abierta se queda en{' '}
              {currentMode === 'official'
                ? 'oficial'
                : currentMode === 'blue'
                  ? 'paralelo'
                  : currentMode === 'unified'
                    ? 'unificado'
                    : 'oficial y paralelo'}
              , {currentShowBob ? 'con' : 'sin'} bolivianos.
            </span>
          </span>
        </label>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!changed || saving}
            className="btn btn-copper"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar por defecto
          </button>
        </div>
      </div>
    </Modal>
  )
}
