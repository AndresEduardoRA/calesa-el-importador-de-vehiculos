import { describe, expect, it } from 'vitest'
import {
  isTopmostOverlay,
  registerOpenOverlay,
  unregisterOpenOverlay,
} from './overlay-stack'

describe('overlay stack', () => {
  it('entrega Escape únicamente a la última capa abierta', () => {
    registerOpenOverlay('modal')
    registerOpenOverlay('drawer')

    expect(isTopmostOverlay('modal')).toBe(false)
    expect(isTopmostOverlay('drawer')).toBe(true)

    unregisterOpenOverlay('drawer')
    expect(isTopmostOverlay('modal')).toBe(true)

    unregisterOpenOverlay('modal')
  })
})
