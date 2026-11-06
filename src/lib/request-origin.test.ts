import { describe, expect, it } from 'vitest'

import { resolveRequestOrigin } from './request-origin'

describe('resolveRequestOrigin', () => {
  it('prefiere Origin; si falta usa el host reenviado y su protocolo', () => {
    expect(
      resolveRequestOrigin({ origin: 'https://panel.example.com', host: 'x' }),
    ).toBe('https://panel.example.com')
    expect(
      resolveRequestOrigin({
        forwardedHost: 'panel.example.com',
        forwardedProto: 'https',
        host: 'interno:3000',
      }),
    ).toBe('https://panel.example.com')
  })

  it('sin Origin ni protocolo, localhost va por http y lo demás por https', () => {
    expect(resolveRequestOrigin({ host: 'localhost:3000' })).toBe(
      'http://localhost:3000',
    )
    expect(resolveRequestOrigin({ host: 'panel.example.com' })).toBe(
      'https://panel.example.com',
    )
  })

  it('sin nada que mirar devuelve null', () => {
    expect(resolveRequestOrigin({})).toBeNull()
  })
})
