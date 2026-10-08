// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PhaseOutOfRuleNotice } from './phase-out-of-rule-notice'

/**
 * El aviso de la ficha (H3): dice qué le falta a la entidad para cumplir su fase actual, en el
 * lenguaje de «Para pasar a…», sin bloquear nada.
 */

describe('PhaseOutOfRuleNotice', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(outOfRule: {
    phaseName: string
    fields: string[]
    docs: string[]
  }) {
    act(() => root.render(<PhaseOutOfRuleNotice outOfRule={outOfRule} />))
    return container.querySelector<HTMLElement>(
      '[data-testid="phase-out-of-rule"]',
    )!
  }

  it('titula con la fase, dice «Para cumplir… falta A y B» y explica cómo se arregla cada cosa', () => {
    const el = render({
      phaseName: 'Embarcado',
      fields: ['Naviera'],
      docs: ['DUI (0 de 1)'],
    })
    expect(el.getAttribute('role')).toBe('status')
    expect(el.textContent).toContain('Fuera de regla en «Embarcado»')
    expect(el.textContent).toContain(
      'Para cumplir «Embarcado» falta Naviera y DUI (0 de 1).',
    )
    expect(el.textContent).toContain('Naviera: falta, cargalo')
    expect(el.textContent).toContain(
      'DUI (0 de 1): falta, subilo y aprobalo en Documentos',
    )
  })

  it('un documento que sobra se dice distinto', () => {
    const el = render({
      phaseName: 'Nacionalización',
      fields: [],
      docs: ['DUI (hay 3, máx. 2)'],
    })
    expect(el.textContent).toContain(
      'DUI (hay 3, máx. 2): sobran archivos, dejá sólo los que pide la fase',
    )
  })

  it('no frena nada: lo dice', () => {
    const el = render({ phaseName: 'X', fields: ['Naviera'], docs: [] })
    expect(el.textContent).toContain('se puede editar con normalidad')
    expect(el.querySelector('button')).toBeNull()
  })

  it('paso 3b: un dato con detalle (el umbral de chapería) lo dice en vez de «falta, cargalo»', () => {
    act(() =>
      root.render(
        <PhaseOutOfRuleNotice
          outOfRule={{
            phaseName: 'Chaperio',
            fields: ['Chapería pagada (umbral)', 'Naviera'],
            docs: [],
          }}
          fieldDetails={{
            'Chapería pagada (umbral)':
              'Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)',
          }}
        />,
      ),
    )
    const text = container.textContent ?? ''
    expect(text).toContain(
      'Chapería pagada (umbral): Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)',
    )
    expect(text).toContain('Naviera: falta, cargalo')
  })
})
