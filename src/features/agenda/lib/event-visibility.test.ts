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
  it('"selected" tiene una etiqueta corta (badges/meta lines) y una larga (tarjeta del formulario) distintas', () => {
    expect(EVENT_VISIBILITY_TREATMENT.selected.label).toBe('Seleccionados')
    expect(EVENT_VISIBILITY_TREATMENT.selected.formLabel).toBe(
      'Asesores seleccionados',
    )
  })

  it('"private"/"public" no distinguen label de formLabel — solo "selected" lo necesita', () => {
    expect(EVENT_VISIBILITY_TREATMENT.private.label).toBe(
      EVENT_VISIBILITY_TREATMENT.private.formLabel,
    )
    expect(EVENT_VISIBILITY_TREATMENT.public.label).toBe(
      EVENT_VISIBILITY_TREATMENT.public.formLabel,
    )
  })
})
