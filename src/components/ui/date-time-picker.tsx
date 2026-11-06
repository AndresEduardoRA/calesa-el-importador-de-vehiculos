'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DayPicker } from 'react-day-picker'
import { es } from 'react-day-picker/locale'
import { format } from 'date-fns'
import { es as esFns } from 'date-fns/locale'
import { CalendarClock, Calendar as CalendarIcon, X } from 'lucide-react'
import 'react-day-picker/style.css'
import { cn } from '@/lib/utils'
import { format12h, serializeDateOnly } from '@/lib/dates'
import { useClickOutside } from '@/hooks/use-click-outside'
import { isTriggerVisible } from './is-trigger-visible'

export interface DateTimePickerProps {
  /** Controlado: si se pasa (aunque sea `null`), el padre es dueño del estado. */
  value?: Date | null
  onChange?: (d: Date | null) => void
  /**
   * No controlado + `FormData`: mantiene el estado internamente y emite un
   * `<input type="hidden" name>` sincronizado, para que `new FormData(form)`
   * capture el valor igual que un `<input type="date">` nativo (mismo
   * patrón que `SegmentedControl`). En `mode="date"` el hidden lleva
   * `"YYYY-MM-DD"` (`serializeDateOnly`); en `mode="datetime"`, el ISO
   * completo.
   */
  name?: string
  /** Semilla del estado no controlado — sólo se lee una vez, al montar. */
  defaultValue?: Date | null
  /** "date" = sólo fecha; "datetime" = fecha + hora (por defecto). */
  mode?: 'date' | 'datetime'
  /** Clases extra para el trigger (p.ej. "picker-error" / "picker-warn"). */
  className?: string
  placeholder?: string
  disabled?: boolean
  /**
   * `true` = calendario siempre visible (sin trigger ni popover), listo para
   * seleccionar. Por defecto es un popover que abre al hacer click.
   */
  inline?: boolean
}

/** Altura estimada del panel (calendario + fila de hora) para decidir si
 *  abrir hacia arriba o hacia abajo del trigger. */
const PANEL_EST_HEIGHT = 420

interface PanelPosition {
  left: number
  top?: number
  bottom?: number
}

const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1)
const MINUTES = Array.from({ length: 60 }, (_, i) => i)
const pad2 = (n: number) => String(n).padStart(2, '0')

function to12h(h24: number): { h12: number; ampm: 'AM' | 'PM' } {
  const ampm = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 || 12
  return { h12, ampm }
}

function to24h(h12: number, ampm: 'AM' | 'PM'): number {
  const base = h12 % 12
  return ampm === 'PM' ? base + 12 : base
}

/**
 * Selector de fecha (+ hora) reutilizable: trigger tipo `.input` con icono,
 * popover con calendario (react-day-picker) y selectores de hora/minuto.
 * Controlado por `value` / `onChange`. Estilo del proyecto (tokens + tema oscuro).
 *
 * Con `inline` el calendario se renderiza siempre visible (sin trigger ni
 * popover), compartiendo la misma lógica de selección de día/hora.
 */
export function DateTimePicker({
  value,
  onChange,
  name,
  defaultValue,
  mode = 'datetime',
  className,
  placeholder = 'Selecciona una fecha',
  disabled = false,
  inline = false,
}: DateTimePickerProps) {
  const isControlled = value !== undefined
  const [internal, setInternal] = useState<Date | null>(defaultValue ?? null)
  const current = isControlled ? value : internal

  function commit(next: Date | null) {
    if (!isControlled) {
      setInternal(next)
    }
    onChange?.(next)
  }

  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<PanelPosition | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const labelId = useId()

  // Posiciona el panel (portado a document.body) contra el botón trigger, en
  // vez de `absolute` dentro del árbol: así no queda recortado por el
  // `overflow` de un Modal contenedor (ver country-dial-code-select.tsx,
  // mismo patrón).
  function updatePosition() {
    const btn = buttonRef.current
    if (!btn) {
      return
    }
    const rect = btn.getBoundingClientRect()
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - 8))
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    if (spaceBelow < PANEL_EST_HEIGHT && spaceAbove > spaceBelow) {
      setPosition({ left, bottom: window.innerHeight - rect.top + 4 })
    } else {
      setPosition({ left, top: rect.bottom + 4 })
    }
  }

  useLayoutEffect(() => {
    if (!open || inline) {
      return
    }
    updatePosition()
  }, [open, inline])

  // Con scroll (en captura, así que llega el de cualquier contenedor) o resize,
  // reposiciona el panel contra el botón; sólo lo cierra si el botón quedó fuera
  // de vista. Cerrarlo con cualquier scroll lo hacía desaparecer por un
  // desplazamiento de unos píxeles —el que fuerza el clic de Playwright al
  // llevar el campo a la vista, o la inercia de un trackpad— que llega un frame
  // DESPUÉS de abrirlo. El scroll de dentro del propio panel se ignora. Misma
  // lógica que `country-dial-code-select.tsx`.
  useLayoutEffect(() => {
    if (!open || inline) {
      return
    }
    function onReposition(e: Event) {
      if (e.target instanceof Node && panelRef.current?.contains(e.target)) {
        return
      }
      const btn = buttonRef.current
      if (!btn || !isTriggerVisible(btn)) {
        setOpen(false)
        return
      }
      updatePosition()
    }
    window.addEventListener('scroll', onReposition, true)
    window.addEventListener('resize', onReposition)
    return () => {
      window.removeEventListener('scroll', onReposition, true)
      window.removeEventListener('resize', onReposition)
    }
  }, [open, inline])

  // Cerrar al hacer click fuera (del botón O del panel portado, que ya no es
  // descendiente de rootRef en el DOM) o con Escape (solo mientras está
  // abierto).
  useClickOutside([rootRef, panelRef], () => setOpen(false), {
    enabled: open,
    escape: true,
  })

  const withTime = mode === 'datetime'

  const label = current
    ? withTime
      ? `${format(current, 'd MMM yyyy', { locale: esFns })} · ${format12h(current)}`
      : format(current, 'd MMM yyyy', { locale: esFns })
    : placeholder

  function handleDaySelect(day: Date | undefined) {
    if (!day) {
      commit(null)
      return
    }
    // Preserva la hora actual (o 00:00 si aún no hay valor).
    const next = new Date(day)
    if (current) {
      next.setHours(current.getHours(), current.getMinutes(), 0, 0)
    } else {
      next.setHours(0, 0, 0, 0)
    }
    commit(next)
    if (!withTime) {
      setOpen(false)
    }
  }

  function handleMinuteChange(raw: string) {
    const base = current
      ? new Date(current)
      : new Date(new Date().setSeconds(0, 0))
    if (!current) {
      base.setHours(0, 0, 0, 0)
    }
    base.setMinutes(Number(raw))
    commit(base)
  }

  function handleHourChange(raw: string) {
    const base = current
      ? new Date(current)
      : new Date(new Date().setSeconds(0, 0))
    if (!current) {
      base.setHours(0, 0, 0, 0)
    }
    const { ampm } = to12h(base.getHours())
    base.setHours(to24h(Number(raw), ampm))
    commit(base)
  }

  function handleAmPmChange(ampm: 'AM' | 'PM') {
    const base = current
      ? new Date(current)
      : new Date(new Date().setSeconds(0, 0))
    if (!current) {
      base.setHours(0, 0, 0, 0)
    }
    const { h12 } = to12h(base.getHours())
    base.setHours(to24h(h12, ampm))
    commit(base)
  }

  const Icon = withTime ? CalendarClock : CalendarIcon

  const hiddenInput = name && (
    <input
      type="hidden"
      name={name}
      value={
        current
          ? mode === 'date'
            ? serializeDateOnly(current)
            : current.toISOString()
          : ''
      }
    />
  )

  // Contenido del calendario: idéntico en modo popover e inline (sólo cambia el
  // contenedor y el botón "Listo", que sólo tiene sentido si hay algo que cerrar).
  const panel = (
    <>
      <DayPicker
        mode="single"
        locale={es}
        selected={current ?? undefined}
        {...(current ? { defaultMonth: current } : {})}
        onSelect={handleDaySelect}
        showOutsideDays
      />

      {withTime && (
        <div className="mt-2 flex items-center gap-2 border-t border-(--color-line) pt-3">
          <span
            id={labelId}
            className="text-xs font-medium text-(--color-ink-faint)"
          >
            Hora
          </span>
          <select
            aria-label="Hora"
            className="select w-auto"
            value={current ? to12h(current.getHours()).h12 : 12}
            onChange={(e) => handleHourChange(e.target.value)}
          >
            {HOURS_12.map((h) => (
              <option key={h} value={h}>
                {pad2(h)}
              </option>
            ))}
          </select>
          <span className="text-(--color-ink-faint)">:</span>
          <select
            aria-label="Minutos"
            className="select w-auto"
            value={current ? current.getMinutes() : 0}
            onChange={(e) => handleMinuteChange(e.target.value)}
          >
            {MINUTES.map((m) => (
              <option key={m} value={m}>
                {pad2(m)}
              </option>
            ))}
          </select>
          <select
            aria-label="AM/PM"
            className="select w-auto"
            value={current ? to12h(current.getHours()).ampm : 'AM'}
            onChange={(e) => handleAmPmChange(e.target.value as 'AM' | 'PM')}
          >
            <option value="AM">AM</option>
            <option value="PM">PM</option>
          </select>
          {!inline && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn btn-sm btn-secondary ml-auto"
            >
              Listo
            </button>
          )}
        </div>
      )}

      {current && (
        <button
          type="button"
          onClick={() => {
            commit(null)
            setOpen(false)
          }}
          className="mt-2 w-full text-center text-xs text-(--color-ink-faint) transition-colors hover:text-(--color-rust)"
        >
          Limpiar
        </button>
      )}
    </>
  )

  if (inline) {
    return (
      <div
        className={cn(
          'w-max rounded-xl border border-(--color-line) bg-(--color-paper) p-3',
          disabled && 'pointer-events-none opacity-60',
          className,
        )}
      >
        {hiddenInput}
        {panel}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'input flex w-full items-center gap-2 text-left',
          !current && 'text-(--color-ink-faint)',
          disabled && 'cursor-not-allowed opacity-60',
          className,
        )}
      >
        <Icon size={16} className="shrink-0 text-(--color-ink-faint)" />
        <span className="flex-1 truncate">{label}</span>
        {current && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Limpiar"
            onClick={(e) => {
              e.stopPropagation()
              commit(null)
            }}
            className="shrink-0 rounded p-0.5 text-(--color-ink-faint) transition-colors hover:text-(--color-rust)"
          >
            <X size={14} />
          </span>
        )}
      </button>

      {hiddenInput}

      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-labelledby={labelId}
            style={{
              position: 'fixed',
              left: position.left,
              top: position.top,
              bottom: position.bottom,
              maxWidth: 'calc(100vw - 16px)',
            }}
            className="z-10000 w-max rounded-xl border border-(--color-line) bg-(--color-paper) p-3 shadow-lg"
          >
            {panel}
          </div>,
          document.body,
        )}
    </div>
  )
}
