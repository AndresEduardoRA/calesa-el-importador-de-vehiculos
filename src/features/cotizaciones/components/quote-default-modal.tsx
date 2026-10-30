'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import { fmtUsd } from '@/lib/utils'
import { updateQuoteSetting } from '@/features/configuracion/actions/settings-actions'
import type { QuoteSettingKey } from '@/features/configuracion/lib/quote-settings'
import {
  isVersionedQuoteSetting,
  type UnversionedQuoteSettingKey,
} from '@/features/configuracion/lib/quote-formula'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { IMPORT_SOURCE_LABEL } from '@/features/cotizaciones/constants'
import { IMPORT_SOURCES } from '@/lib/import-source'

export type QuoteValueFormat = 'usd' | 'pct' | 'raw'

/**
 * Identifica qué ajuste del cotizador respalda una celda. El ORIGEN no viaja
 * acá: llega por contexto (`useQuoteDefaults().source`), porque es del wizard
 * entero y sumarlo a las ~40 props `defaultSetting` serían 40 oportunidades de
 * escribir el origen equivocado.
 */
export interface QuoteDefaultSetting {
  key: QuoteSettingKey
  /** Nombre legible del ajuste, p. ej. «GA». */
  label: string
}

function fmt(n: number, format: QuoteValueFormat): string {
  if (format === 'usd') {
    return fmtUsd(n)
  }
  if (format === 'pct') {
    return `${(n * 100).toFixed(2)}%`
  }
  return String(n)
}

/**
 * Edita el **valor por defecto global** de un ajuste del cotizador, no el valor
 * de la cotización en curso. La distinción es la razón de ser de este modal: la
 * celda de la que se abre sigue editando sólo la cotización actual, y aquí se
 * avisa de que el cambio afecta a todas las futuras. La casilla «Aplicar
 * también a esta cotización» es el único puente entre ambos, y es explícita.
 *
 * A QUÉ ORIGEN AFECTA, DICHO EN PANTALLA. Desde 20260827000000 una constante de
 * cálculo se guarda publicando una versión nueva de la fórmula **del origen del
 * wizard**: mover `quote_flete` desde el cotizador USA ya NO mueve el flete de
 * China, que hasta ahora salía de la misma columna de `app_settings`. Es la
 * capacidad que el versionado compra, y el usuario no puede enterarse por el
 * total de una cotización — por eso el aviso nombra el origen. Los tipos de
 * cambio y el modo de presentación no se versionan y siguen siendo globales,
 * así que ahí el aviso se mantiene como estaba.
 *
 * Los porcentajes se escriben en entero (12 = 12%); la conversión a la
 * representación interna (0.12) es transparente.
 */
export function QuoteDefaultModal({
  open,
  onClose,
  setting,
  format,
  currentQuoteValue,
  onApplyLocal,
}: {
  open: boolean
  onClose: () => void
  setting: QuoteDefaultSetting
  format: QuoteValueFormat
  /** Valor que tiene ahora mismo la cotización, para contrastarlo. */
  currentQuoteValue: number
  /** Aplica el nuevo valor a la cotización en curso (casilla opcional). */
  onApplyLocal: (v: number) => void
}) {
  const router = useRouter()
  const { settings, source, published } = useQuoteDefaults()
  const versioned = isVersionedQuoteSetting(setting.key)
  const sourceLabel = IMPORT_SOURCE_LABEL[source] ?? source
  const otherLabels = IMPORT_SOURCES.filter((s) => s !== source).map(
    (s) => IMPORT_SOURCE_LABEL[s] ?? s,
  )
  const otherSources =
    otherLabels.length <= 1
      ? (otherLabels[0] ?? '')
      : `${otherLabels.slice(0, -1).join(', ')} y ${otherLabels.at(-1)}`

  // El «actual por defecto» de una clave versionada sale de la versión
  // PUBLICADA de este origen, que es la que el ⚙ va a reemplazar — y no de la
  // fórmula con la que está calculando el wizard, que al editar una cotización
  // vieja es la suya, archivada.
  const raw = versioned
    ? (published?.[source]?.params as Record<string, number> | undefined)?.[
        setting.key
      ]
    : settings?.[setting.key as UnversionedQuoteSettingKey]
  const currentDefault = typeof raw === 'number' ? raw : 0

  // El input trabaja en unidades "de usuario": entero para %, crudo para el
  // resto. `toStored` deshace la conversión.
  const toInput = (n: number) => (format === 'pct' ? n * 100 : n)
  const toStored = (n: number) => (format === 'pct' ? n / 100 : n)

  const [draft, setDraft] = useState(String(toInput(currentDefault)))
  const [applyHere, setApplyHere] = useState(true)
  const [saving, setSaving] = useState(false)

  // Al reabrir el modal, vuelve a partir del default vigente.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setDraft(String(toInput(currentDefault)))
      setApplyHere(true)
    }
  }

  const parsed = Number(draft)
  const valid = draft.trim() !== '' && Number.isFinite(parsed)
  const nextValue = valid ? toStored(Math.round(parsed * 100000) / 100000) : 0
  const changed = valid && nextValue !== currentDefault

  async function save() {
    if (!valid) {
      return
    }
    setSaving(true)
    const res = await updateQuoteSetting(setting.key, nextValue, source)
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    if (applyHere) {
      onApplyLocal(nextValue)
    }
    toast.success(
      versioned
        ? `Valor por defecto de ${setting.label} actualizado en ${sourceLabel}`
        : `Valor por defecto de ${setting.label} actualizado`,
    )
    router.refresh()
    onClose()
  }

  const suffix = format === 'pct' ? '%' : format === 'usd' ? 'USD' : null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        versioned
          ? `Valor por defecto — ${setting.label} · ${sourceLabel}`
          : `Valor por defecto — ${setting.label}`
      }
      size="sm"
    >
      <div className="space-y-4">
        <div className="flex gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/25 dark:text-amber-100">
          <AlertTriangle size={14} className="mt-px shrink-0" />
          {versioned ? (
            <span>
              Afecta a{' '}
              <strong>todas las cotizaciones futuras de {sourceLabel}</strong>.
              Publica una versión nueva de la fórmula de {sourceLabel};{' '}
              {otherSources} no cambian.
            </span>
          ) : (
            <span>
              Afecta a <strong>todas las cotizaciones futuras</strong>, de todos
              los orígenes. Se guarda en la configuración del sistema.
            </span>
          )}
        </div>

        <div>
          <label
            htmlFor="quote-default-input"
            className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)"
          >
            Nuevo valor por defecto
          </label>
          <div className="flex items-center gap-2">
            <input
              id="quote-default-input"
              autoFocus
              type="number"
              step={0.01}
              className="input tabular flex-1"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && changed && !saving) {
                  void save()
                }
              }}
            />
            {suffix && (
              <span className="text-sm text-(--color-ink-soft)">{suffix}</span>
            )}
          </div>
          {format === 'pct' && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              En porcentaje: escribe 12 para 12%.
            </p>
          )}
        </div>

        <dl className="space-y-1 rounded-lg bg-(--color-surface-2) px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-(--color-ink-soft)">Actual por defecto</dt>
            <dd className="font-mono tabular-nums">
              {fmt(currentDefault, format)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-(--color-ink-soft)">En esta cotización</dt>
            <dd className="font-mono tabular-nums">
              {fmt(currentQuoteValue, format)}
            </dd>
          </div>
        </dl>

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
              Si lo desmarcas, la cotización abierta conserva{' '}
              {fmt(currentQuoteValue, format)}.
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
