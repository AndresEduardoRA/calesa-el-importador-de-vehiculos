'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { HelpCircle, Lock, RotateCcw } from 'lucide-react'
import { fmtUsd, cn } from '@/lib/utils'

type XMode = 'view' | 'edit' | 'formula'
type XFormat = 'usd' | 'pct' | 'raw'

/**
 * Núcleo de presentación de la celda numérica editable de los cotizadores:
 * valor, formato, colores, edición, revertir, valor secundario, deshabilitada
 * con motivo y marca de sugerida. No conoce ninguna feature: el Modo Live y el
 * ⚙ de «valor por defecto» llegan por props (`live`, `settingsSlot`), y quien
 * lo usa arma el envoltorio (ver `cotizaciones/components/x-cell.tsx`).
 */
export interface XCellProps {
  value: number
  onChange: (v: number) => void
  defaultValue?: number
  format?: XFormat
  className?: string
  formulaValue?: number
  onFormulaChange?: (v: number) => void
  /** Valor por defecto del valor secundario (fórmula), para el botón revertir. */
  formulaDefaultValue?: number
  formulaHint?: string
  /** Formato del valor secundario (clickeable para editar). */
  formulaFormat?: XFormat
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
   * El valor actual vino de una sugerencia automática (no de un clic ni una
   * edición del asesor). Solo cambia un punto discreto en la esquina — nunca
   * un banner — y desaparece en cuanto el asesor toca la celda.
   */
  suggested?: boolean
  /** El texto del punto «sugerido» (por defecto, el del vehículo vinculado). */
  suggestedHint?: string
  /** Modo Live: los montos en USD se muestran sin el símbolo de moneda. */
  live?: boolean
  /**
   * Decimales de los montos con formato `usd` (el principal y el secundario).
   * Por defecto 0, como siempre: `$24`. Con 2, un 23,5 se ve `$23.50`. No
   * afecta a `pct` ni a `raw`, ni al límite de 3 decimales al teclear.
   */
  decimals?: number
  /**
   * Lo que va en la posición del ⚙ (típicamente un `XCellSettingsButton` más
   * su modal). Se muestra sólo cuando la celda está habilitada y no se está
   * editando; sin él no hay ⚙. La celda no sabe qué abre ni quién puede verlo.
   */
  settingsSlot?: ReactNode
  /**
   * Para una hoja densa en vez de un formulario: la celda baja de `h-11` a `h-8`
   * y la letra de `text-base` a `text-[13px]`. No cambia nada más.
   */
  compact?: boolean
  /**
   * El valor no está cargado (la columna admite «sin valor»): se dibuja `—` en
   * vez de `0`, y al editar el borrador arranca vacío. Con `onClear`, confirmar
   * un borrador vacío llama a `onClear` en lugar de guardar un 0.
   */
  empty?: boolean
  onClear?: () => void
  /**
   * Con `empty`, lo que se dibuja en vez de `—` (por ejemplo «pide el monto»): dice qué
   * falta en lugar de sólo que no hay nada. Se ve en la letra de las notas, no en la de un monto.
   */
  emptyLabel?: string
  /**
   * El texto del botón de revertir (tooltip y nombre accesible). Por defecto «Revertir a
   * los valores por defecto»; una celda cuyo «por defecto» es un valor sugerido lo llama
   * por lo que es («Volver al sugerido»).
   */
  revertTitle?: string
  /**
   * Cómo se escribe el valor principal en vista (por ejemplo, con separador de
   * miles de la región o sin símbolo de moneda). Sustituye a `format`/`decimals`
   * sólo en el texto mostrado; la edición sigue siendo un `type=number`.
   */
  formatDisplay?: (n: number) => string
  /**
   * Una cifra, un punto o un signo tecleados con la celda enfocada (sin editar)
   * abren el editor con ese carácter, como una hoja de cálculo. Sin esto sólo se
   * edita con clic, Enter o F2.
   */
  typeToEdit?: boolean
}

function formatValue(
  n: number,
  format: XFormat | undefined,
  live: boolean,
  decimals: number,
): string {
  if (format === 'usd') {
    return fmtUsd(n, live, decimals)
  }
  if (format === 'pct') {
    return `${(n * 100).toFixed(2)}%`
  }
  return String(n)
}

/** El rótulo nace a `left-3` y deja este aire antes del contenido de la derecha. */
const LABEL_LEFT_PX = 12
const LABEL_GAP_PX = 6
/** Tope del rótulo en reposo: lo lee `max-w-[min(58%,var(--xcell-label-max,58%))]`. */
const LABEL_MAX_VAR = '--xcell-label-max'

/**
 * El rótulo en reposo es un `span` absoluto: no ocupa lugar en la fila, así que a un ancho
 * chico un monto con chip de % y ⚙ se le metía debajo. Acá se mide cuánto espacio queda a su
 * derecha antes del contenido (el texto del monto, el chip, el ⚙, la ayuda, el revertir) y se
 * publica en `--xcell-label-max`; el CSS toma el menor entre eso y el 58 % de siempre, así que
 * donde nunca hubo solape no cambia nada. Si no cabe, se recorta con «…» y el texto completo
 * queda en el `title` del botón. El rótulo flotante (hover/foco) conserva su propio tope.
 */
function fitLabel(cell: HTMLElement, label: HTMLElement, instant: boolean) {
  const cellRect = cell.getBoundingClientRect()
  if (cellRect.width === 0) {
    return
  }
  let contentLeft = Infinity
  let main = true
  for (const child of Array.from(cell.children)) {
    const el = child as HTMLElement
    // El rótulo mismo y el punto de «sugerida» (también absoluto) no son contenido.
    if (el === label || el.classList.contains('absolute')) {
      continue
    }
    const isButton = el.tagName === 'BUTTON'
    // El botón principal ocupa toda la celda: lo que cuenta es su texto, alineado a la derecha.
    const box = isButton && main ? (el.querySelector('span') ?? el) : el
    if (isButton) {
      main = false
    }
    const rect = box.getBoundingClientRect()
    if (rect.width > 0) {
      contentLeft = Math.min(contentLeft, rect.left)
    }
  }
  if (contentLeft === Infinity) {
    cell.style.removeProperty(LABEL_MAX_VAR)
    return
  }
  const room = contentLeft - cellRect.left - LABEL_LEFT_PX - LABEL_GAP_PX
  const max = Math.max(Math.floor(room), 0)
  const next = `${max}px`
  if (cell.style.getPropertyValue(LABEL_MAX_VAR) !== next) {
    if (instant) {
      // La primera medida no se anima: el rótulo no tiene que «encogerse» al cargar.
      label.style.transition = 'none'
      cell.style.setProperty(LABEL_MAX_VAR, next)
      void label.offsetWidth
      label.style.transition = ''
    } else {
      cell.style.setProperty(LABEL_MAX_VAR, next)
    }
  }
  // Con el ratón o el foco encima el rótulo está flotando, más chico: no sirve para medir.
  if (!cell.matches(':hover, :focus-within')) {
    const cap = Math.min(cellRect.width * 0.58, max)
    const truncated = label.scrollWidth > Math.floor(cap) - 1
    const text = label.textContent ?? ''
    const button = cell.querySelector(':scope > button')
    if (button) {
      if (truncated) {
        button.setAttribute('title', text)
      } else if (button.getAttribute('title') === text) {
        button.removeAttribute('title')
      }
    }
  }
}

function useLabelFit(
  cellRef: React.RefObject<HTMLDivElement | null>,
  labelRef: React.RefObject<HTMLSpanElement | null>,
  active: boolean,
) {
  const first = useRef(true)
  // En cada render: el monto, el chip y los botones cambian de ancho con el valor.
  useLayoutEffect(() => {
    const cell = cellRef.current
    const label = labelRef.current
    if (!active || !cell || !label) {
      return
    }
    fitLabel(cell, label, first.current)
    first.current = false
  })
  // Y cuando cambia el ancho de la celda o del rótulo sin que haya render (rotar el celular,
  // abrir el menú lateral, cargar la tipografía).
  useLayoutEffect(() => {
    const cell = cellRef.current
    const label = labelRef.current
    if (!active || !cell || !label || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => fitLabel(cell, label, false))
    observer.observe(cell)
    observer.observe(label)
    return () => observer.disconnect()
  }, [active, cellRef, labelRef])
}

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
  suggested,
  suggestedHint = 'Sugerido según el vehículo vinculado — se puede cambiar',
  live = false,
  decimals = 0,
  settingsSlot,
  compact = false,
  empty = false,
  onClear,
  emptyLabel,
  revertTitle,
  formatDisplay,
  typeToEdit = false,
}: XCellProps) {
  const [mode, setMode] = useState<XMode>('view')
  const [draft, setDraft] = useState<string | null>(null)
  const cellRef = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)
  const disabled = disabledReason != null

  const isModified = defaultValue !== undefined && value !== defaultValue
  const isFormulaModified =
    onFormulaChange !== undefined &&
    formulaDefaultValue !== undefined &&
    (formulaValue ?? 0) !== formulaDefaultValue
  const editing = mode !== 'view' && !disabled
  const isFormula = mode === 'formula'
  useLabelFit(cellRef, labelRef, !!label && !editing)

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

  function enterEdit(m: XMode, seed?: string) {
    setDraft(
      seed ?? (empty && m === 'edit' ? '' : String(valueForMode(m) || '')),
    )
    setMode(m)
  }

  function confirmEdit() {
    if (draft !== null) {
      if (draft.trim() === '' && onClear && mode === 'edit') {
        onClear()
      } else {
        // Límite de 3 decimales en todas las celdas.
        const n = Math.round((Number(draft) || 0) * 1000) / 1000
        commit(n)
      }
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
      ref={cellRef}
      title={disabled ? disabledReason : undefined}
      className={cn(
        'group relative flex w-full items-center rounded-md border transition-colors',
        compact ? 'h-8' : 'h-11',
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
          title={suggestedHint}
          className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-(--color-copper) ring-2 ring-(--color-surface)"
        />
      )}

      {/* Floating label */}
      {label && (
        <span
          ref={labelRef}
          className={cn(
            'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
            'top-1/2 max-w-[min(58%,var(--xcell-label-max,58%))] -translate-y-1/2 text-sm text-(--color-ink-soft)',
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
          className={cn(
            'h-full w-full rounded-md bg-transparent px-3 text-right font-mono font-semibold tabular-nums outline-none',
            compact ? 'text-[13px]' : 'text-base',
          )}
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
                    } else if (
                      typeToEdit &&
                      /^[0-9.,-]$/.test(e.key) &&
                      !e.ctrlKey &&
                      !e.metaKey &&
                      !e.altKey
                    ) {
                      e.preventDefault()
                      enterEdit('edit', e.key === ',' ? '.' : e.key)
                    }
                  }
            }
          >
            <span
              className={cn(
                'font-mono font-semibold tabular-nums',
                compact ? 'text-[13px]' : 'text-base',
                empty && 'font-normal text-(--color-ink-faint)',
                empty && emptyLabel != null && 'font-sans text-xs',
              )}
            >
              {empty
                ? (emptyLabel ?? '—')
                : formatDisplay
                  ? formatDisplay(value)
                  : formatValue(value, format, live, decimals)}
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
              {formatValue(formulaRaw, formulaFormat, live, decimals)}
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

      {/* Editar el VALOR POR DEFECTO global — no esta cotización (lo arma quien usa la celda) */}
      {!disabled && !editing && settingsSlot}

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
          title={revertTitle ?? 'Revertir a los valores por defecto'}
          aria-label={revertTitle}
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
    </div>
  )
}
