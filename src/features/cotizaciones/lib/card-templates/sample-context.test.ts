import { describe, expect, it } from 'vitest'
import { buildSampleCardContext } from './sample-context'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

describe('buildSampleCardContext', () => {
  it('da un valor a cada kind del catálogo, ninguno en 0/false/ausente', () => {
    const variables: Record<string, CardVariableMeta> = {
      remate: { label: 'Remate', kind: 'money', description: '' },
      tc: { label: 'Tipo de cambio', kind: 'rate', description: '' },
      comision: { label: 'Comisión %', kind: 'percent', description: '' },
      titulo: { label: 'Título', kind: 'text', description: '' },
      habilitado: { label: 'Habilitado', kind: 'flag', description: '' },
    }

    const context = buildSampleCardContext(variables)

    expect(context.remate).toBe(1234)
    expect(context.tc).toBe(9.6)
    expect(context.comision).toBe(4)
    expect(context.titulo).toBe('Título')
    expect(context.habilitado).toBe(true)
  })

  it('una variable por kind: ninguna cae en un valor que oculte una fila (0/false)', () => {
    const variables: Record<string, CardVariableMeta> = {
      a: { label: 'A', kind: 'money', description: '' },
      b: { label: 'B', kind: 'flag', description: '' },
    }
    const context = buildSampleCardContext(variables)
    expect(context.a).not.toBe(0)
    expect(context.b).not.toBe(false)
  })

  it('catálogo vacío: contexto vacío, no rompe', () => {
    expect(buildSampleCardContext({})).toEqual({})
  })
})
