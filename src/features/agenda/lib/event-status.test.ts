import { describe, expect, it } from 'vitest'
import {
  EVENT_STATUS_ORDER,
  EVENT_STATUS_TREATMENT,
  eventChipDimOpacity,
} from './event-status'

describe('EVENT_STATUS_ORDER', () => {
  it('tiene exactamente las mismas claves que EVENT_STATUS_TREATMENT', () => {
    expect(new Set(EVENT_STATUS_ORDER)).toEqual(
      new Set(Object.keys(EVENT_STATUS_TREATMENT)),
    )
    expect(EVENT_STATUS_ORDER).toHaveLength(3)
  })
})

describe('EVENT_STATUS_TREATMENT', () => {
  it('pendiente y cancelado comparten el mismo `dot` pero no la misma dotOpacity — es la única señal en mobile (sin tachado ni título)', () => {
    expect(EVENT_STATUS_TREATMENT.pending.dot).toBe(
      EVENT_STATUS_TREATMENT.cancelled.dot,
    )
    expect(EVENT_STATUS_TREATMENT.pending.dotOpacity).not.toBe(
      EVENT_STATUS_TREATMENT.cancelled.dotOpacity,
    )
  })
})

describe('eventChipDimOpacity', () => {
  it('sin arrastre (dim=false), opacidad plena sin importar el estado', () => {
    expect(eventChipDimOpacity('pending', false)).toBe(1)
    expect(eventChipDimOpacity('completed', false)).toBe(1)
    expect(eventChipDimOpacity('cancelled', false)).toBe(1)
  })

  it('con arrastre (dim=true), pendiente y completado se atenúan', () => {
    expect(eventChipDimOpacity('pending', true)).toBe(0.6)
    expect(eventChipDimOpacity('completed', true)).toBe(0.6)
  })

  it('con arrastre, cancelado NO suma una segunda atenuación (ya viene apagado)', () => {
    expect(eventChipDimOpacity('cancelled', true)).toBe(1)
  })
})
