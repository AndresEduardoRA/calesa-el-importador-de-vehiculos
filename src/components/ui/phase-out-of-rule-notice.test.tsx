// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { expiredDocHint } from '@/lib/phase-out-of-rule'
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

  it('con sólo faltantes (sin detalles), el HTML es el de antes del aviso de vencidos, byte a byte', () => {
    // Capturado con el componente de antes de `docDetails` (20261008170000): China y repuestos no lo
    // pasan, y la ficha USA sin vencidos tampoco.
    const el = render({
      phaseName: 'Embarcado',
      fields: ['Naviera'],
      docs: ['DUI (0 de 1)', 'SAT (hay 3, máx. 2)'],
    })
    expect(el.outerHTML).toMatchInlineSnapshot(
      `"<section role="status" aria-label="Fuera de regla" data-testid="phase-out-of-rule" class="rounded-xl border border-(--color-rust-ink)/30 bg-(--color-rust-soft) px-4 py-3"><div class="flex items-center gap-2"><svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-triangle-alert flex-none text-(--color-rust-ink)" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path></svg><h3 class="m-0 text-[13px] font-semibold text-(--color-rust-ink)">Fuera de regla en «Embarcado»</h3></div><p class="m-0 mt-1 text-[12.5px] leading-relaxed text-(--color-ink)">Para cumplir «Embarcado» falta Naviera, DUI (0 de 1) y SAT (hay 3, máx. 2).</p><ul class="m-0 mt-1.5 list-none space-y-0.5 p-0"><li class="text-[12.5px] text-(--color-ink)"><span class="font-medium text-(--color-rust-ink)">Naviera</span>: falta, cargalo</li><li class="text-[12.5px] text-(--color-ink)"><span class="font-medium text-(--color-rust-ink)">DUI (0 de 1)</span>: falta, subilo y aprobalo en Documentos</li><li class="text-[12.5px] text-(--color-ink)"><span class="font-medium text-(--color-rust-ink)">SAT (hay 3, máx. 2)</span>: sobran archivos, dejá sólo los que pide la fase</li></ul><p class="m-0 mt-1.5 text-[11.5px] leading-relaxed text-(--color-ink-soft)">Sigue en esta fase y se puede editar con normalidad: nada se frena por esto.</p></section>"`,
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

  it('20261008170000: un documento cuyo aprobado venció dice que venció y cuándo; los demás, lo de siempre', () => {
    act(() =>
      root.render(
        <PhaseOutOfRuleNotice
          outOfRule={{
            phaseName: 'Embarcado',
            fields: [],
            docs: ['DUI', 'Póliza (1 de 2)', 'SAT', 'Título (hay 3, máx. 2)'],
          }}
          docDetails={{
            DUI: expiredDocHint('2026-11-12'),
            'Póliza (1 de 2)': expiredDocHint('2026-10-01'),
          }}
        />,
      ),
    )
    const items = [...container.querySelectorAll('li')].map(
      (li) => li.textContent,
    )
    expect(items).toEqual([
      'DUI: venció el 12/11, subí uno nuevo y aprobalo en Documentos',
      'Póliza (1 de 2): venció el 01/10, subí uno nuevo y aprobalo en Documentos',
      'SAT: falta, subilo y aprobalo en Documentos',
      'Título (hay 3, máx. 2): sobran archivos, dejá sólo los que pide la fase',
    ])
    // La frase y el título no cambian: la etiqueta es la de la base, sin «(vencido)».
    expect(container.textContent).toContain(
      'Para cumplir «Embarcado» falta DUI, Póliza (1 de 2), SAT y Título (hay 3, máx. 2).',
    )
    // No duplica el botón de pedir la renovación (vive en Documentos): sigue sin acciones.
    expect(container.querySelector('button')).toBeNull()
  })
})
