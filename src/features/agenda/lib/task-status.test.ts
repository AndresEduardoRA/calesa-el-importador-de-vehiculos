import { describe, expect, it } from 'vitest'
import {
  resolveTaskVisualStatus,
  taskChipDimOpacity,
  TASK_STATUS_ORDER,
  TASK_STATUS_TREATMENT,
} from './task-status'

describe('TASK_STATUS_ORDER', () => {
  it('tiene exactamente las mismas claves que TASK_STATUS_TREATMENT', () => {
    expect(new Set(TASK_STATUS_ORDER)).toEqual(
      new Set(Object.keys(TASK_STATUS_TREATMENT)),
    )
  })

  it('tiene longitud 4 — el estado extra sobre eventos (overdue)', () => {
    expect(TASK_STATUS_ORDER).toHaveLength(4)
  })
})

describe('TASK_STATUS_TREATMENT', () => {
  it('overdue es el único estado con tratamiento rust (el único realmente de alerta)', () => {
    const others = TASK_STATUS_ORDER.filter((s) => s !== 'overdue')
    for (const status of others) {
      expect(TASK_STATUS_TREATMENT[status].dot).not.toBe(
        TASK_STATUS_TREATMENT.overdue.dot,
      )
      expect(TASK_STATUS_TREATMENT[status].fg).not.toBe(
        TASK_STATUS_TREATMENT.overdue.fg,
      )
    }
  })

  it('pending y cancelled comparten `dot` pero difieren en `dotOpacity` — mismo matiz que eventos', () => {
    expect(TASK_STATUS_TREATMENT.pending.dot).toBe(
      TASK_STATUS_TREATMENT.cancelled.dot,
    )
    expect(TASK_STATUS_TREATMENT.pending.dotOpacity).not.toBe(
      TASK_STATUS_TREATMENT.cancelled.dotOpacity,
    )
  })
})

describe('resolveTaskVisualStatus', () => {
  const NOW = '2026-09-05T12:00:00.000Z'

  it('pending con due_at pasado da overdue', () => {
    expect(
      resolveTaskVisualStatus(
        { status: 'pending', due_at: '2026-09-05T10:00:00.000Z' },
        NOW,
      ),
    ).toBe('overdue')
  })

  it('pending con due_at futuro da pending', () => {
    expect(
      resolveTaskVisualStatus(
        { status: 'pending', due_at: '2026-09-05T14:00:00.000Z' },
        NOW,
      ),
    ).toBe('pending')
  })

  it('pending con due_at exactamente igual a nowISO NO es overdue (comparación estricta)', () => {
    expect(
      resolveTaskVisualStatus({ status: 'pending', due_at: NOW }, NOW),
    ).toBe('pending')
  })

  it('completed con due_at pasado sigue dando completed, nunca overdue — vencido describe una tarea SIN HACER', () => {
    expect(
      resolveTaskVisualStatus(
        { status: 'completed', due_at: '2026-09-05T10:00:00.000Z' },
        NOW,
      ),
    ).toBe('completed')
  })

  it('cancelled con due_at pasado sigue dando cancelled, nunca overdue', () => {
    expect(
      resolveTaskVisualStatus(
        { status: 'cancelled', due_at: '2026-09-05T10:00:00.000Z' },
        NOW,
      ),
    ).toBe('cancelled')
  })

  it('pending sin due_at (null) da pending, nunca overdue — defensivo: esta pantalla ya filtra tareas sin fecha antes de llegar acá', () => {
    expect(
      resolveTaskVisualStatus({ status: 'pending', due_at: null }, NOW),
    ).toBe('pending')
  })
})

describe('taskChipDimOpacity', () => {
  it('sin arrastre, opacidad plena sin importar el estado', () => {
    for (const status of TASK_STATUS_ORDER) {
      expect(taskChipDimOpacity(status, false)).toBe(1)
    }
  })

  it('con arrastre, overdue/pending/completed se atenúan a 0.6', () => {
    expect(taskChipDimOpacity('overdue', true)).toBe(0.6)
    expect(taskChipDimOpacity('pending', true)).toBe(0.6)
    expect(taskChipDimOpacity('completed', true)).toBe(0.6)
  })

  it('con arrastre, cancelled NO suma una segunda atenuación (ya viene apagado)', () => {
    expect(taskChipDimOpacity('cancelled', true)).toBe(1)
  })
})
