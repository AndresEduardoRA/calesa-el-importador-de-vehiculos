// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'
import { CardTemplatesAdmin } from './card-templates-admin'

// ─────────────────────────────────────────────────────────────────────────
// `card-templates-admin.test.tsx` (docs/rediseno/plantillas-tarjeta-plan.md,
// commit 6 de §14, §14.a): el editor completo, montado de verdad — no hay
// otro test de componente en `card-templates/`, así que este es el único
// lugar donde "el único camino a una mutación es el reducer del hook" se
// verifica de punta a punta, recorrido por tipo de nodo (§4.b).
//
// jsdom no calcula layout real: `offsetLeft/Top/Width/Height` dan siempre 0.
// La selección no depende de eso — `matchLayoutToTable` (layout.ts) aparea
// por ESTRUCTURA del DOM (cantidad de filas/celdas), no por posición — así
// que el lienzo arma la capa igual, y sus botones del gutter (sin texto,
// sólo posición) se ubican por índice/orden de DOM. Los del inspector sí
// tienen texto: esos se ubican por contenido, siempre acotado a la región
// `aria-live="polite"` del inspector — la regla del lienzo (`ColumnRuler`)
// repite el mismo texto de columna afuera de esa región.
// ─────────────────────────────────────────────────────────────────────────

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))

vi.mock('@/features/share/editor/hooks/use-logo-data-url', () => ({
  useLogoDataUrl: () => ({ dataUrl: null, settled: true }),
}))

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver =
  ResizeObserverStub

// jsdom no implementa `scrollIntoView` ni `scrollTo` en Element (§10 caso
// 2(d)/caso 6: la selección se trae a la vista sola en cada cambio, y
// entrar/salir de "ver una versión" repone el scroll acumulado).
Element.prototype.scrollIntoView =
  Element.prototype.scrollIntoView ?? (() => {})
Element.prototype.scrollTo = Element.prototype.scrollTo ?? (() => {})

// Escritorio por defecto (1280 px): la mayoría de estos tests ejercitan la
// regla/gutter/doble-clic, que sólo se montan con `isDesktop` (§8, commit 12
// de §14). Los tests de teléfono de ESTE commit lo bajan a mano antes de
// montar — `matchMedia` no dispara re-render solo, así que cambiarlo después
// de montado no sirve (no hay verdadero `resize` en jsdom).
let mockViewportWidth = 1280

function setMockViewportWidth(px: number) {
  mockViewportWidth = px
}

window.matchMedia = ((query: string) => {
  const min = /min-width:\s*(\d+)px/.exec(query)
  const matches = min ? mockViewportWidth >= Number(min[1]) : false
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }
}) as typeof window.matchMedia

vi.mock('nuqs', () => ({
  useQueryState: (
    _key: string,
    parser: { defaultValue: string },
  ): [string, (v: string) => void] => useState(parser.defaultValue),
  parseAsStringEnum: <T extends string>(_values: T[]) => ({
    withDefault(defaultValue: T) {
      const parser = { defaultValue, withOptions: () => parser }
      return parser
    },
  }),
}))

function makeDefinition(source: CardTemplateSource): QuoteCardDefinition {
  return {
    schema: 1,
    source,
    width: 960,
    fontFamily: 'Arial, Helvetica, sans-serif',
    grid: 'line',
    palette: { line: '#111111', cream: '#ffffff', ink: '#222222' },
    columns: [
      { id: 'label', label: 'Concepto', width: 480 },
      { id: 'value', label: 'Monto', width: 480 },
    ],
    styles: {
      body: {
        bg: 'cream',
        fg: 'ink',
        fontSize: 14,
        fontWeight: 400,
        align: 'left',
        padding: [5, 10],
      },
    },
    lookups: {},
    header: [
      {
        id: 'titulo',
        cells: [
          {
            span: 'all',
            style: 'body',
            content: { kind: 'text', text: 'GRUA' },
          },
        ],
      },
    ],
    groups: [
      {
        id: 'primer-pago',
        aside: [],
        hideWhenEmpty: true,
        rows: [
          {
            id: 'remate',
            hideWhen: [],
            cells: {
              label: { content: { kind: 'text', text: 'Remate' } },
              value: {
                content: {
                  kind: 'value',
                  variable: 'remate',
                  format: 'usd-suffix',
                },
              },
            },
          },
        ],
      },
    ],
    totals: { rows: [], aside: [] },
    footer: [],
  }
}

function makePublishedRow(
  source: CardTemplateSource,
): CardTemplateVersionHistoryRow {
  return {
    id: `${source}-published`,
    source,
    version: 1,
    status: 'published',
    definition: makeDefinition(source),
    label: null,
    note: null,
    sourceVersionId: null,
    sourceVersion: null,
    createdBy: null,
    createdAt: '2026-01-01T00:00:00Z',
    publishedBy: null,
    publishedAt: '2026-01-01T00:00:00Z',
    supersededAt: null,
  }
}

function makeDraftRow(
  source: CardTemplateSource,
): CardTemplateVersionHistoryRow {
  return {
    id: `${source}-draft`,
    source,
    version: null,
    status: 'draft',
    definition: makeDefinition(source),
    label: null,
    note: null,
    sourceVersionId: null,
    sourceVersion: null,
    createdBy: null,
    createdAt: '2026-01-02T00:00:00Z',
    publishedBy: null,
    publishedAt: null,
    supersededAt: null,
  }
}

const VARIABLES: Record<string, CardVariableMeta> = {
  remate: { label: 'Remate', kind: 'money', description: 'Costo del remate' },
}
const VARIABLES_BY_SOURCE: Record<
  CardTemplateSource,
  Record<string, CardVariableMeta>
> = {
  usa: VARIABLES,
  china: VARIABLES,
  office: VARIABLES,
  dealer: VARIABLES,
}
const CONTEXT: CardContext = { remate: 1234, hide_currency: false }

function baseProps() {
  return {
    history: {
      usa: [makePublishedRow('usa')],
      china: [makePublishedRow('china')],
      office: [makePublishedRow('office')],
      dealer: [makePublishedRow('dealer')],
    },
    previewContexts: {
      usa: CONTEXT,
      china: CONTEXT,
      office: CONTEXT,
      dealer: CONTEXT,
    },
    previewIsSample: { usa: false, china: false, office: false, dealer: false },
    usageBySource: {
      usa: { total: 0, onPublished: 0 },
      china: { total: 0, onPublished: 0 },
      office: { total: 0, onPublished: 0 },
      dealer: { total: 0, onPublished: 0 },
    },
    variablesBySource: VARIABLES_BY_SOURCE,
    onSaveDraft: vi.fn(async () => ({ ok: true as const, draftId: 'd1' })),
    onPublish: vi.fn(async () => ({ ok: true as const, version: 2 })),
    onLoadIntoDraft: vi.fn(async () => ({ ok: true as const, draftId: 'd1' })),
    onDiscardDraft: vi.fn(async () => ({ ok: true as const })),
  }
}

/** El inspector es la única región con `aria-live="polite"` — acotar acá
 *  evita que la regla del lienzo (`ColumnRuler`, siempre visible, con el
 *  mismo texto de columna) ambigüe una búsqueda por texto. */
/** El inspector es la región `aria-live="polite"` — pero no la única:
 *  `[data-drag-announcer]` (§4.f, commit 9 de §14) también lo es, y vive
 *  ANTES en el DOM (columna izquierda), así que un `querySelector` a
 *  secas la encontraría primero. */
function inspectorOf(container: HTMLElement): HTMLElement {
  const el = [...container.querySelectorAll('[aria-live="polite"]')].find(
    (e) => !e.hasAttribute('data-drag-announcer'),
  )
  if (!el) {
    throw new Error('No se encontró el inspector')
  }
  return el as HTMLElement
}

/** La mayoría de los títulos de sección son `<p>` (`Section`,
 *  content-section.tsx); "Avanzado" es un `<span>` porque además es el
 *  disclosure que lo colapsa (`advanced-section.tsx`, commit 7 de §14) —
 *  de ahí el `p, span`. */
function hasSection(scope: HTMLElement, title: string): boolean {
  return [...scope.querySelectorAll('p, span')].some(
    (el) => el.textContent?.trim() === title,
  )
}

/** El label de una fila fija de una sola celda de texto es el mismo texto
 *  que su única celda (`labelOf`, address.ts) — así que la miga y el título
 *  del inspector también dicen "GRUA" cuando esa fila está seleccionada. Se
 *  prefiere un botón FUERA de la miga (`<nav>`) — el que de verdad navega a
 *  la celda —, y sólo se cae a la miga (para "Resumen" y el resto de las
 *  migas) cuando no hay otro candidato. */
function clickButtonWithText(scope: HTMLElement, text: string): void {
  const candidates = [...scope.querySelectorAll('button')].filter((b) =>
    (b.textContent ?? '').includes(text),
  )
  const found = candidates.find((b) => !b.closest('nav')) ?? candidates[0]
  if (!found) {
    throw new Error(
      `No hay botón con "${text}" en el alcance. Hay: ${[
        ...scope.querySelectorAll('button'),
      ]
        .map((b) => b.textContent)
        .join(' | ')}`,
    )
  }
  found.click()
}

/** React sobrescribe el setter nativo de `.value` para llevar su propia
 *  cuenta del último valor: asignar `.value = x` a secas no dispara el
 *  `onChange` del componente controlado. Hay que pasar por el setter nativo
 *  (el mismo truco de `@testing-library/user-event`) y recién ahí despachar
 *  `input`. */
function setInputValue(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function blockSelectButtons(container: HTMLElement): HTMLButtonElement[] {
  return [
    ...container.querySelectorAll('button[title="Seleccionar bloque"]'),
  ] as HTMLButtonElement[]
}

function rowSelectButtons(container: HTMLElement): HTMLButtonElement[] {
  return [
    ...container.querySelectorAll('button[title="Seleccionar fila"]'),
  ] as HTMLButtonElement[]
}

describe('CardTemplatesAdmin', () => {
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
    vi.clearAllMocks()
  })

  it('el Resumen muestra columnas/paleta/roles/validación/versiones, y cada tipo de nodo de §4.b cambia las secciones del inspector', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })

    // card (Resumen)
    const inspector = () => inspectorOf(container)
    expect(hasSection(inspector(), 'Columnas')).toBe(true)
    expect(hasSection(inspector(), 'Paleta')).toBe(true)
    expect(hasSection(inspector(), 'Roles')).toBe(true)
    expect(hasSection(inspector(), 'Validación')).toBe(true)
    expect(hasSection(inspector(), 'Versiones')).toBe(true)

    // column, desde la lista de Columnas del resumen
    act(() => clickButtonWithText(inspector(), 'Concepto'))
    expect(hasSection(inspector(), 'Columna')).toBe(true)
    expect(inspector().querySelector('h3')?.textContent).toContain('Concepto')

    // role, volviendo primero al resumen por la miga
    act(() => clickButtonWithText(inspector(), 'Resumen'))
    act(() => clickButtonWithText(inspector(), 'body'))
    expect(hasSection(inspector(), 'Estilo')).toBe(true)

    // section (bloque de encabezado) + fixed-row + fixed-cell, por el gutter
    act(() => clickButtonWithText(inspector(), 'Resumen'))
    const blocks = blockSelectButtons(container)
    expect(blocks.length).toBe(2) // encabezado + "primer-pago" (totales/pie vacíos no aparecen)
    act(() => blocks[0]!.click()) // section: header
    expect(hasSection(inspector(), 'Filas')).toBe(true)

    const rows = rowSelectButtons(container)
    expect(rows.length).toBe(2) // la fila del encabezado + la del grupo
    act(() => rows[0]!.click()) // fixed-row: header/titulo
    expect(hasSection(inspector(), 'Cuándo se muestra')).toBe(true)
    expect(hasSection(inspector(), 'Celdas')).toBe(true)

    act(() => clickButtonWithText(inspector(), 'GRUA')) // fixed-cell: su única celda
    expect(hasSection(inspector(), 'Contenido')).toBe(true)
    expect(hasSection(inspector(), 'Color')).toBe(true)

    // group + item-row + item-cell
    act(() => clickButtonWithText(inspector(), 'Resumen'))
    act(() => blockSelectButtons(container)[1]!.click()) // group: primer-pago
    expect(hasSection(inspector(), 'Banda')).toBe(true)
    expect(hasSection(inspector(), 'Cambio y plazo')).toBe(true)

    act(() => rowSelectButtons(container)[1]!.click()) // item-row: primer-pago/remate
    expect(hasSection(inspector(), 'Cuándo se muestra')).toBe(true)

    act(() => clickButtonWithText(inspector(), 'Concepto')) // item-cell de esa fila (columna "label")
    expect(hasSection(inspector(), 'Avanzado')).toBe(true)
  })

  it('deshacer restaura tanto el valor editado como la selección de antes de editar', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    const inspector = () => inspectorOf(container)

    act(() => clickButtonWithText(inspector(), 'Concepto'))
    const labelInput = () =>
      inspector().querySelector('input') as HTMLInputElement

    expect(labelInput().value).toBe('Concepto')

    act(() => setInputValue(labelInput(), 'Concepto nuevo'))
    expect(labelInput().value).toBe('Concepto nuevo')
    // la selección sigue en esa columna: el título del inspector la nombra
    expect(inspector().querySelector('h3')?.textContent).toContain(
      'Concepto nuevo',
    )

    act(() => {
      const undoButton = container.querySelector(
        'button[title^="Deshacer"]',
      ) as HTMLButtonElement
      undoButton.click()
    })

    expect(labelInput().value).toBe('Concepto')
    expect(inspector().querySelector('h3')?.textContent).toContain('Concepto')
    expect(inspector().querySelector('h3')?.textContent).not.toContain('nuevo')
  })

  it('cambiar de pestaña de origen y volver conserva los cambios sin guardar', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    const inspector = () => inspectorOf(container)

    act(() => clickButtonWithText(inspector(), 'Concepto'))
    const labelInput = () =>
      inspector().querySelector('input') as HTMLInputElement

    act(() => setInputValue(labelInput(), 'Concepto USA'))
    expect(labelInput().value).toBe('Concepto USA')

    act(() => clickButtonWithText(container, 'China'))
    act(() => clickButtonWithText(container, 'USA'))

    // La memoria es por origen (§4.g): tanto la definición como la
    // selección de USA siguen exactamente donde se dejaron, sin volver a
    // seleccionar la columna a mano.
    expect(labelInput().value).toBe('Concepto USA')
  })

  it('viendo una versión que no es el borrador, el inspector no ofrece ningún input de edición', () => {
    const props = baseProps()
    // Con sólo la publicada, "editar" YA es la publicada (no hay nada más
    // que ver): hace falta un borrador para que la publicada aparezca como
    // una versión histórica seleccionable con "Ver esta versión".
    props.history.usa = [makePublishedRow('usa'), makeDraftRow('usa')]
    act(() => {
      root.render(<CardTemplatesAdmin {...props} />)
    })
    const inspector = () => inspectorOf(container)

    act(() => clickButtonWithText(inspector(), 'Ver esta versión'))
    act(() => clickButtonWithText(inspector(), 'Concepto'))

    expect(inspector().querySelectorAll('input').length).toBe(0)
    expect(inspector().querySelectorAll('select').length).toBe(0)
  })
})

// ─────────────────────────────────────────────────────────────────────────
// Escribir en el lugar, menú contextual y atajos (docs/rediseno/
// plantillas-tarjeta-plan.md, commit 8 de §14). La celda de encabezado
// "GRUA" (`fixed-cell:header/titulo/0`) es de texto plano: `labelOf` de una
// `fixed-cell` es el texto de su propio contenido, así que el `<h3>` del
// inspector confirma el valor sin tener que inspeccionar el historial a
// mano.
// ─────────────────────────────────────────────────────────────────────────

const HEADER_CELL_KEY = 'fixed-cell:header/titulo/0'

function overlayButton(
  container: HTMLElement,
  addressKey: string,
): HTMLElement {
  const el = container.querySelector(`[data-address-key="${addressKey}"]`)
  if (!el) {
    throw new Error(
      `No hay ningún elemento con data-address-key="${addressKey}"`,
    )
  }
  return el as HTMLElement
}

function writingTextarea(container: HTMLElement): HTMLTextAreaElement {
  const el = container.querySelector('textarea[aria-label^="Escribiendo"]')
  if (!el) {
    throw new Error('No se abrió el editor en el lugar')
  }
  return el as HTMLTextAreaElement
}

function keydownOn(target: HTMLElement, init: KeyboardEventInit): void {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
  )
}

function undoButton(container: HTMLElement): HTMLButtonElement {
  return container.querySelector(
    'button[title^="Deshacer"]',
  ) as HTMLButtonElement
}

describe('CardTemplatesAdmin — escribir en el lugar (commit 8)', () => {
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
    vi.clearAllMocks()
  })

  it('doble clic sobre una celda de texto abre el editor en el lugar; Enter confirma', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    const inspector = () => inspectorOf(container)

    act(() => {
      overlayButton(container, HEADER_CELL_KEY).dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true }),
      )
    })
    const textarea = writingTextarea(container)
    expect(textarea.value).toBe('GRUA')

    act(() => setInputValue(textarea, 'GRUA nueva'))
    act(() => keydownOn(textarea, { key: 'Enter' }))

    expect(container.querySelector('textarea[aria-label^="Escribiendo"]')).toBe(
      null,
    )
    expect(inspector().querySelector('h3')?.textContent).toContain('GRUA nueva')
  })

  it('escribir en el lugar y escribir por el inspector producen la misma definición', () => {
    // Camino A: en el lugar.
    const containerA = document.createElement('div')
    document.body.appendChild(containerA)
    const rootA = createRoot(containerA)
    act(() => {
      rootA.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    act(() => {
      overlayButton(containerA, HEADER_CELL_KEY).dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true }),
      )
    })
    act(() => setInputValue(writingTextarea(containerA), 'Grúa (verif)'))
    act(() => keydownOn(writingTextarea(containerA), { key: 'Enter' }))
    const tableTextA = containerA.querySelector('table')?.textContent

    // Camino B: por el inspector.
    const containerB = document.createElement('div')
    document.body.appendChild(containerB)
    const rootB = createRoot(containerB)
    act(() => {
      rootB.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    act(() => overlayButton(containerB, HEADER_CELL_KEY).click())
    const inspectorTextarea = () =>
      inspectorOf(containerB).querySelector('textarea') as HTMLTextAreaElement
    act(() => setInputValue(inspectorTextarea(), 'Grúa (verif)'))
    const tableTextB = containerB.querySelector('table')?.textContent

    expect(tableTextA).toBe(tableTextB)

    act(() => rootA.unmount())
    containerA.remove()
    act(() => rootB.unmount())
    containerB.remove()
  })

  it('deshacer después de escribir en el lugar devuelve el valor y la selección', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    const inspector = () => inspectorOf(container)

    act(() => {
      overlayButton(container, HEADER_CELL_KEY).dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true }),
      )
    })
    act(() => setInputValue(writingTextarea(container), 'GRUA nueva'))
    act(() => keydownOn(writingTextarea(container), { key: 'Enter' }))
    expect(inspector().querySelector('h3')?.textContent).toContain('GRUA nueva')

    act(() => undoButton(container).click())

    expect(inspector().querySelector('h3')?.textContent).toContain('GRUA')
    expect(inspector().querySelector('h3')?.textContent).not.toContain('nueva')
    // Toda la sesión de tecleo coalesció en un solo paso: un único deshacer
    // alcanza y no deja nada más para deshacer.
    expect(undoButton(container).disabled).toBe(true)
  })

  it('Escape cancela la escritura sin dejar rastro en el historial', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    expect(undoButton(container).disabled).toBe(true)

    act(() => {
      overlayButton(container, HEADER_CELL_KEY).dispatchEvent(
        new MouseEvent('dblclick', { bubbles: true }),
      )
    })
    act(() => setInputValue(writingTextarea(container), 'GRUA nueva'))
    act(() => keydownOn(writingTextarea(container), { key: 'Escape' }))

    expect(container.querySelector('textarea[aria-label^="Escribiendo"]')).toBe(
      null,
    )
    expect(inspectorOf(container).querySelector('h3')?.textContent).toContain(
      'GRUA',
    )
    // Ni un paso quedó en el historial (§5: "sin dejar rastro").
    expect(undoButton(container).disabled).toBe(true)
  })

  it('Ctrl/⌘+D duplica la fila seleccionada', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    const app = container.querySelector('[role="application"]') as HTMLElement

    act(() => overlayButton(container, HEADER_CELL_KEY).click())
    const rowsBefore = container.querySelectorAll('table tr').length
    act(() => keydownOn(app, { key: 'd', ctrlKey: true }))
    const rowsAfter = container.querySelectorAll('table tr').length

    expect(rowsAfter).toBe(rowsBefore + 1)
    expect(undoButton(container).disabled).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────
// Teléfono a 390 px (docs/rediseno/plantillas-tarjeta-plan.md §8, commit 12
// de §14): `setMockViewportWidth(390)` baja `isDesktop` a `false` ANTES de
// montar — el layout no reacciona solo a un resize en jsdom, así que cada
// `it` que necesita mobile arranca así y el `afterEach` global lo repone.
// La regla y el gutter viven DENTRO del lienzo compacto (`CardCanvas
// compact`, `card-canvas.tsx`) y no se montan; Estructura es la única forma
// de navegar, y el Drawer (portado a `document.body`, no a `container`) es
// la única forma de ver el inspector.
// ─────────────────────────────────────────────────────────────────────────

function mobileDrawerInspector(): HTMLElement | null {
  const dialog = document.querySelector('[role="dialog"]')
  if (!dialog) {
    return null
  }
  return (
    ([...dialog.querySelectorAll('[aria-live="polite"]')][0] as
      HTMLElement | undefined) ?? null
  )
}

describe('CardTemplatesAdmin — teléfono (commit 12 de §14)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    setMockViewportWidth(390)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    setMockViewportWidth(1280)
    vi.clearAllMocks()
  })

  it('por debajo de `lg` no hay regla ni gutter: Estructura es la única navegación', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })

    expect(blockSelectButtons(container).length).toBe(0)
    expect(rowSelectButtons(container).length).toBe(0)
    expect(container.textContent).toContain('Estructura')
    // El inspector de escritorio (`hidden lg:block`) sigue en el DOM —
    // jsdom no aplica CSS—, pero la hoja todavía no se abrió sola.
    expect(document.querySelector('[role="dialog"]')).toBe(null)
  })

  it('tocar una fila en Estructura abre la hoja con el inspector de esa fila', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })

    // "Primer pago" arranca colapsado (nada seleccionado adentro todavía):
    // tocarlo lo selecciona a ÉL primero (abre la hoja con el grupo) y lo
    // expande; recién ahí aparece "Remate" en la lista.
    act(() => clickButtonWithText(container, 'Primer pago'))
    act(() => clickButtonWithText(container, 'Remate'))

    const sheetInspector = mobileDrawerInspector()
    expect(sheetInspector).not.toBe(null)
    expect(sheetInspector!.querySelector('h3')?.textContent).toBe('Remate')
  })

  it('"Resumen" en Estructura selecciona la tarjeta y abre la hoja con Columnas/Paleta/Roles', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })

    act(() => clickButtonWithText(container, 'Resumen'))

    const sheetInspector = mobileDrawerInspector()
    expect(sheetInspector).not.toBe(null)
    expect(hasSection(sheetInspector!, 'Columnas')).toBe(true)
    expect(hasSection(sheetInspector!, 'Paleta')).toBe(true)
    expect(hasSection(sheetInspector!, 'Roles')).toBe(true)
  })

  it('"Listo" cierra la hoja', () => {
    act(() => {
      root.render(<CardTemplatesAdmin {...baseProps()} />)
    })
    act(() => clickButtonWithText(container, 'Primer pago'))
    expect(document.querySelector('[role="dialog"]')).not.toBe(null)

    act(() =>
      clickButtonWithText(document.body as unknown as HTMLElement, 'Listo'),
    )

    // El `Drawer` desmonta recién 300ms después de cerrar (la transición de
    // salida, `drawer.tsx`): lo que cambia YA, en el mismo tick, es que deja
    // de aceptar puntero — la prueba de "cerrado" que no depende de un timer.
    const overlay = document.querySelector('[role="dialog"]')
      ?.parentElement as HTMLElement
    expect(overlay.style.pointerEvents).toBe('none')
  })

  it('una fila oculta con esta referencia aparece en Estructura con el motivo', () => {
    const props = baseProps()
    const hiddenDefinition = props.history.usa[0]!
      .definition as QuoteCardDefinition
    hiddenDefinition.groups[0]!.rows[0]!.hideWhen = [
      { kind: 'zero', variable: 'remate' },
    ]
    act(() => {
      root.render(
        <CardTemplatesAdmin
          {...props}
          previewContexts={{
            usa: { remate: 0, hide_currency: false },
            china: CONTEXT,
            office: CONTEXT,
            dealer: CONTEXT,
          }}
        />,
      )
    })

    expect(container.textContent).toContain('«remate» vale 0')
  })
})
