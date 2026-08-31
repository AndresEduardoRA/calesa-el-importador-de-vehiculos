'use client'

import { useId, useRef, useState } from 'react'
import { DayPicker } from 'react-day-picker'
import { es } from 'react-day-picker/locale'
import { format } from 'date-fns'
import { es as esFns } from 'date-fns/locale'
import { CalendarClock, Calendar as CalendarIcon, X } from 'lucide-react'
import 'react-day-picker/style.css'
import { cn } from '@/lib/utils'
import { format12h } from '@/lib/dates'
import { useClickOutside } from '@/hooks/use-click-outside'

export interface DateTimePickerProps {
  value: Date | null
  onChange: (d: Date | null) => void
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
  mode = 'datetime',
  className,
  placeholder = 'Selecciona una fecha',
  disabled = false,
  inline = false,
}: DateTimePickerProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const labelId = useId()

  // Cerrar al hacer click fuera o con Escape (solo mientras está abierto).
  useClickOutside(rootRef, () => setOpen(false), {
    enabled: open,
    escape: true,
  })

  const withTime = mode === 'datetime'

  const label = value
    ? withTime
      ? `${format(value, 'd MMM yyyy', { locale: esFns })} · ${format12h(value)}`
      : format(value, 'd MMM yyyy', { locale: esFns })
    : placeholder

  function handleDaySelect(day: Date | undefined) {
    if (!day) {
      onChange(null)
      return
    }
    // Preserva la hora actual (o 00:00 si aún no hay valor).
    const next = new Date(day)
    if (value) {
      next.setHours(value.getHours(), value.getMinutes(), 0, 0)
    } else {
      next.setHours(0, 0, 0, 0)
    }
    onChange(next)
    if (!withTime) {
      setOpen(false)
    }
  }

  function handleMinuteChange(raw: string) {
    const base = value ? new Date(value) : new Date(new Date().setSeconds(0, 0))
    if (!value) {
      base.setHours(0, 0, 0, 0)
    }
    base.setMinutes(Number(raw))
    onChange(base)
  }

  function handleHourChange(raw: string) {
    const base = value ? new Date(value) : new Date(new Date().setSeconds(0, 0))
    if (!value) {
      base.setHours(0, 0, 0, 0)
    }
    const { ampm } = to12h(base.getHours())
    base.setHours(to24h(Number(raw), ampm))
    onChange(base)
  }

  function handleAmPmChange(ampm: 'AM' | 'PM') {
    const base = value ? new Date(value) : new Date(new Date().setSeconds(0, 0))
    if (!value) {
      base.setHours(0, 0, 0, 0)
    }
    const { h12 } = to12h(base.getHours())
    base.setHours(to24h(h12, ampm))
    onChange(base)
  }

  const Icon = withTime ? CalendarClock : CalendarIcon

  // Contenido del calendario: idéntico en modo popover e inline (sólo cambia el
  // contenedor y el botón "Listo", que sólo tiene sentido si hay algo que cerrar).
  const panel = (
    <>
      <DayPicker
        mode="single"
        locale={es}
        selected={value ?? undefined}
        {...(value ? { defaultMonth: value } : {})}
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
            value={value ? to12h(value.getHours()).h12 : 12}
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
            value={value ? value.getMinutes() : 0}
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
            value={value ? to12h(value.getHours()).ampm : 'AM'}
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

      {value && (
        <button
          type="button"
          onClick={() => {
            onChange(null)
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
        {panel}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'input flex w-full items-center gap-2 text-left',
          !value && 'text-(--color-ink-faint)',
          disabled && 'cursor-not-allowed opacity-60',
          className,
        )}
      >
        <Icon size={16} className="shrink-0 text-(--color-ink-faint)" />
        <span className="flex-1 truncate">{label}</span>
        {value && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Limpiar"
            onClick={(e) => {
              e.stopPropagation()
              onChange(null)
            }}
            className="shrink-0 rounded p-0.5 text-(--color-ink-faint) transition-colors hover:text-(--color-rust)"
          >
            <X size={14} />
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-labelledby={labelId}
          className="absolute left-0 z-50 mt-1 w-max rounded-xl border border-(--color-line) bg-(--color-paper) p-3 shadow-lg"
        >
          {panel}
        </div>
      )}
    </div>
  )
}
