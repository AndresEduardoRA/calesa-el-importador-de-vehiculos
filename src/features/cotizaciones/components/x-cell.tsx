'use client'

import { useState } from 'react'
import { HelpCircle, Lock, RotateCcw, Settings2 } from 'lucide-react'
import { fmtUsd, cn } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { isVersionedQuoteSetting } from '@/features/configuracion/lib/quote-formula'
import { IMPORT_SOURCE_LABEL } from '@/features/cotizaciones/constants'
import {
  QuoteDefaultModal,
  type QuoteDefaultSetting,
} from '@/features/cotizaciones/components/quote-default-modal'

type XMode = 'view' | 'edit' | 'formula'

export function XCell({
  value,
  onChange,
  defaultValue,
  format = 'usd',
  className,
  formulaValue,
  onFormulaChange,
  formulaDefaultValue,
  formulaHint,
  formulaFormat,
  inputStep,
  color,
  label,
  onHelp,
  onRevert,
  onRevertFormula,
  disabledReason,
  defaultSetting,
  formulaDefaultSetting,
  suggested,
}: {
  value: number
  onChange: (v: number) => void
  defaultValue?: number
  format?: 'usd' | 'pct' | 'raw'
  className?: string
  formulaValue?: number
  onFormulaChange?: (v: number) => void
  /** Valor por defecto del valor secundario (fórmula), para el botón revertir. */
  formulaDefaultValue?: number
  formulaHint?: string
  /** Formato del valor secundario (clickeable para editar). */
  formulaFormat?: 'usd' | 'pct' | 'raw'
  inputStep?: number
  color?: 'yellow' | 'green' | 'orange'
  label?: string
  onHelp?: () => void
  /** Revierte todos los inputs base de la celda (fórmula + total) a sus defaults. */
  onRevert?: () => void
  /** Revierte solo la fórmula a su default (usado al editar la fórmula). */
  onRevertFormula?: () => void
  /**
   * Cuando está presente, la celda se muestra siempre (sin desmontarse) pero
   * deshabilitada: no editable por clic, teclado ni foco. El texto se usa
   * como tooltip explicando qué la habilita.
   */
  disabledReason?: string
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
  /**
   * El valor actual vino de una sugerencia automática (no de un clic ni una
   * edición del asesor). Solo cambia un punto discreto en la esquina — nunca
   * un banner — y desaparece en cuanto el asesor toca la celda.
   */
  suggested?: boolean
}) {
  const [mode, setMode] = useState<XMode>('view')
  const [draft, setDraft] = useState<string | null>(null)
  const [showDefaultModal, setShowDefaultModal] = useState(false)
  const live = useLive()
  const { canEdit: canEditDefaults, source } = useQuoteDefaults()
  const disabled = disabledReason != null

  // El ajuste global puede respaldar el valor principal o el de fórmula; en el
  // segundo caso el modal contrasta contra el valor de fórmula.
  const setting = defaultSetting ?? formulaDefaultSetting
  const settingIsFormula =
    defaultSetting == null && formulaDefaultSetting != null

  // Una constante de cálculo afecta sólo al origen del wizard; un tipo de
  // cambio o el modo de presentación siguen siendo globales. El tooltip lo dice
  // antes de abrir el modal, no después de guardar.
  const settingScope =
    setting && isVersionedQuoteSetting(setting.key)
      ? `sólo a las cotizaciones de ${IMPORT_SOURCE_LABEL[source] ?? source}`
      : 'a todas las cotizaciones'

  function fmt(n: number) {
    if (format === 'usd') {
      return fmtUsd(n, live)
    }
    if (format === 'pct') {
      return `${(n * 100).toFixed(2)}%`
    }
    return String(n)
  }

  function fmtF(n: number) {
    if (formulaFormat === 'usd') {
      return fmtUsd(n, live)
    }
    if (formulaFormat === 'pct') {
      return `${(n * 100).toFixed(2)}%`
    }
    return String(n)
  }

  const isModified = defaultValue !== undefined && value !== defaultValue
  const isFormulaModified =
    onFormulaChange !== undefined &&
    formulaDefaultValue !== undefined &&
    (formulaValue ?? 0) !== formulaDefaultValue
  const editing = mode !== 'view' && !disabled
  const isFormula = mode === 'formula'

  // En modo formula con formato pct, mostramos y editamos el valor ×100
  const formulaRaw = formulaValue ?? 0
  const commit = isFormula
    ? (v: number) =>
        (onFormulaChange ?? onChange)(formulaFormat === 'pct' ? v / 100 : v)
    : format === 'pct'
      ? (v: number) => onChange(v / 100)
      : onChange

  const step = isFormula
    ? formulaFormat === 'pct'
      ? 0.1
      : 1
    : format === 'pct'
      ? (inputStep ?? 1) * 100
      : (inputStep ?? 1)

  // El draft inicial debe corresponder al modo destino `m`, no al `mode` del
  // render actual (que sigue siendo "view" al hacer clic). Sin esto, editar la
  // fórmula se prellenaría con el total calculado en vez del valor base.
  function valueForMode(m: XMode): number {
    if (m === 'formula') {
      return formulaFormat === 'pct' ? formulaRaw * 100 : formulaRaw
    }
    return format === 'pct' ? value * 100 : value
  }

  function enterEdit(m: XMode) {
    setDraft(String(valueForMode(m) || ''))
    setMode(m)
  }

  function confirmEdit() {
    if (draft !== null) {
      // Límite de 3 decimales en todas las celdas.
      const n = Math.round((Number(draft) || 0) * 1000) / 1000
      commit(n)
    }
    setDraft(null)
    setMode('view')
  }

  function cancelEdit() {
    setDraft(null)
    setMode('view')
  }

  return (
    <div
      title={disabled ? disabledReason : undefined}
      className={cn(
        'group relative flex h-11 w-full items-center rounded-md border transition-colors',
        color === 'yellow'
          ? 'border-amber-300/70 bg-amber-50 hover:bg-amber-100 dark:border-amber-700/50 dark:bg-amber-900/25 dark:hover:bg-amber-900/35'
          : color === 'green'
            ? 'border-emerald-300/70 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-700/50 dark:bg-emerald-900/25 dark:hover:bg-emerald-900/35'
            : color === 'orange'
              ? 'border-orange-400/70 bg-orange-50 hover:bg-orange-100 dark:border-orange-600/50 dark:bg-orange-900/25 dark:hover:bg-orange-900/35'
              : 'border-(--color-line) bg-(--color-surface) hover:bg-(--color-surface-2)',
        !disabled &&
          'hover:border-(--color-copper) focus-within:border-(--color-copper) focus-within:ring-1 focus-within:ring-(--color-copper)',
        isModified && !disabled && 'ring-1 ring-(--color-copper)/30',
        disabled && 'cursor-not-allowed opacity-45 grayscale-[0.4]',
        className,
      )}
    >
      {/* Punto discreto: el valor vino de una sugerencia, no de un clic. */}
      {suggested && !editing && (
        <span
          title="Sugerido según el vehículo vinculado — se puede cambiar"
          className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-(--color-copper) ring-2 ring-(--color-surface)"
        />
      )}

      {/* Floating label */}
      {label && (
        <span
          className={cn(
            'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
            'top-1/2 max-w-[58%] -translate-y-1/2 text-sm text-(--color-ink-soft)',
            'group-hover:top-0 group-hover:max-w-[88%] group-hover:-translate-y-1/2 group-hover:bg-(--color-surface) group-hover:px-1 group-hover:text-[11px] group-hover:font-medium group-hover:text-(--color-copper)',
            'group-focus-within:top-0 group-focus-within:max-w-[88%] group-focus-within:-translate-y-1/2 group-focus-within:bg-(--color-surface) group-focus-within:px-1 group-focus-within:text-[11px] group-focus-within:font-medium group-focus-within:text-(--color-copper)',
          )}
        >
          {label}
        </span>
      )}

      {editing ? (
        <input
          autoFocus
          type="number"
          aria-label={label}
          className="h-full w-full rounded-md bg-transparent px-3 text-right font-mono text-base font-semibold tabular-nums outline-none"
          value={draft ?? ''}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={confirmEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              confirmEdit()
            }
            if (e.key === 'Escape') {
              cancelEdit()
            }
          }}
          step={step}
        />
      ) : (
        <>
          <button
            type="button"
            aria-label={label}
            disabled={disabled}
            className={cn(
              'flex h-full flex-1 select-none items-center justify-end gap-1.5 rounded-md px-3 outline-none',
              disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            )}
            onClick={disabled ? undefined : () => enterEdit('edit')}
            onKeyDown={
              disabled
                ? undefined
                : (e) => {
                    if (e.key === 'F2') {
                      enterEdit('edit')
                    }
                  }
            }
          >
            <span className="font-mono text-base font-semibold tabular-nums">
              {fmt(value)}
            </span>
          </button>

          {/* Indicador secundario clickeable para editar el valor alternativo */}
          {!disabled && formulaValue !== undefined && onFormulaChange && (
            <button
              type="button"
              onClick={() => enterEdit('formula')}
              title={formulaHint ?? 'Editar este valor'}
              className="mr-1.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
            >
              {fmtF(formulaRaw)}
            </button>
          )}
        </>
      )}

      {/* Motivo de deshabilitado: qué la habilitaría. */}
      {disabled && (
        <span
          title={disabledReason}
          className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint)"
        >
          <Lock size={12} />
        </span>
      )}

      {/* Editar el VALOR POR DEFECTO global (admin/owner) — no esta cotización */}
      {!disabled && !editing && canEditDefaults && setting && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setShowDefaultModal(true)
          }}
          title={`Editar el valor por defecto de ${setting.label} (afecta ${settingScope})`}
          className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
        >
          <Settings2 size={13} />
        </button>
      )}

      {/* Botón de ayuda */}
      {!disabled && onHelp && !editing && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onHelp()
          }}
          title="Ver tabla de referencia"
          className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
        >
          <HelpCircle size={13} />
        </button>
      )}

      {/* Botón de reset (vista): revierte ambos — fórmula + total. */}
      {!disabled && !editing && (isModified || isFormulaModified) && (
        <button
          type="button"
          onClick={() => (onRevert ? onRevert() : onChange(defaultValue!))}
          title="Revertir a los valores por defecto"
          className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
        >
          <RotateCcw size={11} />
        </button>
      )}

      {/* Botón de reset (editando fórmula): revierte solo la fórmula. */}
      {!disabled && isFormula && isFormulaModified && (
        <button
          type="button"
          // Evita que el blur del input confirme antes de revertir.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onRevertFormula?.()
            const dv =
              formulaFormat === 'pct'
                ? formulaDefaultValue! * 100
                : formulaDefaultValue!
            setDraft(String(dv))
          }}
          title="Revertir solo la fórmula"
          className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
        >
          <RotateCcw size={11} />
        </button>
      )}

      {canEditDefaults && setting && (
        <QuoteDefaultModal
          open={showDefaultModal}
          onClose={() => setShowDefaultModal(false)}
          setting={setting}
          format={settingIsFormula ? (formulaFormat ?? 'raw') : format}
          currentQuoteValue={settingIsFormula ? formulaRaw : value}
          onApplyLocal={
            settingIsFormula ? (onFormulaChange ?? onChange) : onChange
          }
        />
      )}
    </div>
  )
}
