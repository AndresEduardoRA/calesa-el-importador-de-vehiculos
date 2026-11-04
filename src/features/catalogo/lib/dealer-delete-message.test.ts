import { describe, expect, it } from 'vitest'
import { blockedDeleteMessage } from '@/features/catalogo/lib/dealer-delete-message'

describe('blockedDeleteMessage', () => {
  it('cuenta las cotizaciones y propone archivar', () => {
    expect(blockedDeleteMessage(1)).toContain('1 cotización usa')
    expect(blockedDeleteMessage(2)).toContain('2 cotizaciones usan')
    expect(blockedDeleteMessage(2)).toContain('Archivala')
  })
  it('sin número, sigue diciendo que está frenado', () => {
    expect(blockedDeleteMessage(null)).toContain('Hay cotizaciones que usan')
    expect(blockedDeleteMessage(0)).toContain('Hay cotizaciones que usan')
  })
})
