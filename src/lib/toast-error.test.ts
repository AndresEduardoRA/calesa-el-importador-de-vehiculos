import { beforeEach, describe, expect, it, vi } from 'vitest'

const error = vi.fn()
vi.mock('sonner', () => ({
  toast: { error: (...a: unknown[]) => error(...a) },
}))

import { toastError } from './toast-error'

describe('toastError', () => {
  beforeEach(() => error.mockClear())

  it('un mensaje corto se muestra como con toast.error(message): sin opciones', () => {
    toastError('Listo no')
    expect(error).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledWith('Listo no')
  })

  it('un mensaje largo dura más, con tope de 15 s', () => {
    toastError('x'.repeat(100))
    expect(error).toHaveBeenLastCalledWith('x'.repeat(100), { duration: 6_000 })
    toastError('x'.repeat(1000))
    expect(error).toHaveBeenLastCalledWith('x'.repeat(1000), {
      duration: 15_000,
    })
  })
})
