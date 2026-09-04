import { describe, expect, it } from 'vitest'
import { validateTemplateName } from '@/features/share/editor/lib/template-name'

describe('validateTemplateName', () => {
  it('acepta un nombre con contenido', () => {
    expect(validateTemplateName('Story vertical')).toBeNull()
  })

  it('rechaza una cadena vacía', () => {
    expect(validateTemplateName('')).toBe('El nombre es obligatorio')
  })

  it('rechaza solo espacios', () => {
    expect(validateTemplateName('   ')).toBe('El nombre es obligatorio')
  })

  it('acepta un nombre con espacios alrededor de contenido real', () => {
    expect(validateTemplateName('  Plantilla  ')).toBeNull()
  })
})
