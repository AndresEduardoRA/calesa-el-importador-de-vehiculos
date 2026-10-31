import { expect, test, type Page } from '@playwright/test'

/**
 * `XCell`: el rótulo nunca pisa el monto, el chip de % ni el ⚙.
 *
 * El rótulo de una celda es un `span` flotante, absoluto: no ocupa lugar en la fila. A 390 px,
 * una celda de media pantalla con monto + chip + ⚙ («Fee / tax del dealer», «Desconsolidación»…)
 * dejaba al rótulo montado sobre el monto. Esta medición recorre TODAS las celdas con rótulo de
 * los cuatro cotizadores y calcula, para cada una, cuánto se mete el rótulo en el contenido
 * (`overlapPx`: borde derecho del rótulo − borde izquierdo del contenido más a la izquierda;
 * > 0 es solape). La tabla tiene que quedar en 0.
 *
 * Lo que no se toca (y también se mide): el estado con hover/foco, con el rótulo flotando sobre
 * el borde, y el aria-label, que sigue siendo el rótulo completo. Si el rótulo se recorta con
 * «…», el texto completo queda en el `title` del botón de la celda.
 */

interface Celda {
  label: string
  cellW: number
  labelW: number
  /** El rótulo se recorta con «…» en reposo. */
  truncated: boolean
  /** > 0: el rótulo se mete en el contenido. */
  overlapPx: number
  /** Ancho de la primera palabra del rótulo, y lo que se ve del rótulo. */
  firstWordW: number
  visibleW: number
  /** `title` del botón principal de la celda. */
  title: string | null
}

/**
 * Pendientes conocidos, sin tocar: la grilla de USA sigue en dos columnas a 390 px y «Transporte»
 * (132 px de celda) se ve en 56 px con una palabra de 70. Cuando USA apile esa grilla, se quita.
 */
const PENDIENTES = new Set(['usa:Transporte'])

type Origen = 'dealer' | 'usa' | 'china' | 'office'

const ORIGENES: { source: Origen; min: number }[] = [
  { source: 'dealer', min: 15 },
  { source: 'usa', min: 15 },
  { source: 'china', min: 15 },
  { source: 'office', min: 4 },
]

/** Montos realistas donde el cotizador los necesita (China y Oficina, por defecto). */
const MONTOS: Partial<Record<Origen, [string, number][]>> = {
  dealer: [
    ['Precio del dealer', 650000],
    ['Valor tabla', 45000],
  ],
  usa: [
    ['Remate Aproximado', 20000],
    ['VALOR TABLA (FOB o MSRP)', 45000],
  ],
}

async function setCell(page: Page, label: string, value: number) {
  await page.getByRole('button', { name: label, exact: true }).click()
  const input = page.getByRole('spinbutton', { name: label, exact: true })
  await input.fill(String(value))
  await input.press('Enter')
}

async function abrir(page: Page, source: Origen) {
  await page.goto(`/cotizaciones/nuevo?source=${source}`)
  await page.getByRole('button', { name: 'Guardar cotización' }).waitFor()
  // Sin transiciones: se mide el estado final, no el de mitad de animación.
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important }',
  })
  for (const [label, value] of MONTOS[source] ?? []) {
    await setCell(page, label, value)
  }
  // Ratón fuera de toda celda: se mide el rótulo en reposo, no el flotante del hover.
  await page.mouse.move(0, 0)
  // Dos frames completos: al confirmar una edición React recrea el botón sin `title`, y como el
  // puntero sigue encima `fitLabel` no lo pone; lo repone el ResizeObserver en el frame que
  // sigue a soltar el hover (corre DESPUÉS del rAF de ese frame, por eso uno solo no alcanza).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
}

/** Mide cada celda con rótulo visible de la página. */
function medir(page: Page): Promise<Celda[]> {
  return page.evaluate(() => {
    const out: Celda[] = []
    document.querySelectorAll('div.group.relative.flex').forEach((cell) => {
      const label = cell.querySelector<HTMLElement>(
        ':scope > span.pointer-events-none.absolute',
      )
      if (!label || !label.textContent?.trim()) {
        return
      }
      const cr = cell.getBoundingClientRect()
      // Un campo de texto (p. ej. el título) no es una celda numérica: lleva un <input>.
      if (cr.width === 0 || cell.querySelector(':scope > input')) {
        return
      }
      const l = label.getBoundingClientRect()
      const lefts: number[] = []
      let first = true
      for (const child of Array.from(cell.children)) {
        if (child === label) {
          continue
        }
        const el = child as HTMLElement
        if (el.tagName === 'SPAN' && el.className.includes('absolute')) {
          continue
        }
        const target =
          first && el.tagName === 'BUTTON'
            ? (el.querySelector('span') ?? el)
            : el
        if (el.tagName === 'BUTTON') {
          first = false
        }
        const r = target.getBoundingClientRect()
        if (r.width > 0) {
          lefts.push(r.left)
        }
      }
      const text = label.firstChild
      let firstWordW = 0
      if (text && text.nodeType === Node.TEXT_NODE) {
        const value = text.textContent ?? ''
        const end = value.search(/\s/)
        const range = document.createRange()
        range.setStart(text, 0)
        range.setEnd(text, end === -1 ? value.length : end)
        firstWordW = range.getBoundingClientRect().width
      }
      out.push({
        firstWordW: Math.round(firstWordW),
        visibleW: label.clientWidth,
        label: label.textContent.trim(),
        cellW: Math.round(cr.width),
        labelW: Math.round(l.width),
        truncated: label.scrollWidth > label.clientWidth,
        overlapPx: Math.round(l.right - Math.min(...lefts)),
        title:
          cell.querySelector(':scope > button')?.getAttribute('title') ?? null,
      })
    })
    return out
  })
}

function tabla(source: Origen, celdas: Celda[]): string {
  const filas = celdas.map(
    (c) =>
      `${c.overlapPx > 0 ? '✗' : '✓'} ${c.label.padEnd(36)} celda ${String(c.cellW).padStart(3)} · rótulo ${String(c.labelW).padStart(3)} · solape ${String(c.overlapPx).padStart(4)} px${c.truncated ? ' · recortado «…»' : ''}`,
  )
  return [`── ${source} (${celdas.length} celdas)`, ...filas].join('\n')
}

for (const ancho of [390, 1440]) {
  test(`a ${ancho} px ninguna celda de los cotizadores tiene el rótulo sobre el monto`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 })
    for (const { source, min } of ORIGENES) {
      await abrir(page, source)
      const celdas = await medir(page)
      const salida = tabla(source, celdas)
      await test.info().attach(`${source}-${ancho}px`, {
        body: salida,
        contentType: 'text/plain',
      })

      expect(
        celdas.length,
        `${source}: se midieron pocas celdas`,
      ).toBeGreaterThanOrEqual(min)
      const solapes = celdas.filter((c) => c.overlapPx > 0)
      expect
        .soft(
          solapes,
          `${source}: celdas con el rótulo sobre el contenido\n${salida}`,
        )
        .toEqual([])

      // Nunca recortado a menos de su primera palabra completa.
      for (const c of celdas.filter(
        (x) => x.truncated && !PENDIENTES.has(`${source}:${x.label}`),
      )) {
        expect
          .soft(
            c.firstWordW,
            `${source}: «${c.label}» se ve ${c.visibleW} px y su primera palabra mide ${c.firstWordW}`,
          )
          .toBeLessThanOrEqual(c.visibleW)
      }

      // Recortado con «…» ⇒ el texto completo queda en el title del botón.
      for (const c of celdas.filter((x) => x.truncated)) {
        expect
          .soft(c.title, `${source}: «${c.label}» recortado sin title`)
          .toBe(c.label)
      }
    }
  })
}

test('hover: el rótulo flota sobre el borde, completo, y el aria-label no cambia', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await abrir(page, 'dealer')
  const label = 'Fee / tax del dealer'
  const boton = page.getByRole('button', { name: label, exact: true })
  const celda = boton.locator('..')
  await boton.hover()
  const flotante = celda.locator(':scope > span.pointer-events-none.absolute')
  const c = await celda.boundingBox()
  const l = await flotante.boundingBox()
  expect(c).not.toBeNull()
  expect(l).not.toBeNull()
  // Centrado sobre el borde superior de la celda.
  expect(Math.abs(l!.y + l!.height / 2 - c!.y)).toBeLessThanOrEqual(2)
  expect(await flotante.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
    '11px',
  )
  // Completo: sin recorte.
  expect(
    await flotante.evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  await expect(flotante).toHaveText(label)
  await expect(boton).toHaveAttribute('aria-label', label)
})
