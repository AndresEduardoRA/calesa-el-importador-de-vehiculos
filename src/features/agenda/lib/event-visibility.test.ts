import { describe, expect, it } from 'vitest'
import {
  EVENT_VISIBILITY_ORDER,
  EVENT_VISIBILITY_TREATMENT,
} from './event-visibility'

describe('EVENT_VISIBILITY_ORDER', () => {
  it('tiene exactamente las mismas claves que EVENT_VISIBILITY_TREATMENT', () => {
    expect(new Set(EVENT_VISIBILITY_ORDER)).toEqual(
      new Set(Object.keys(EVENT_VISIBILITY_TREATMENT)),
    )
    expect(EVENT_VISIBILITY_ORDER).toHaveLength(3)
  })
})

describe('EVENT_VISIBILITY_TREATMENT', () => {
  it('etiqueta corta única — "selected" no vuelve a decir "Asesores seleccionados"', () => {
    expect(EVENT_VISIBILITY_TREATMENT.selected.label).toBe('Seleccionados')
  })
})
