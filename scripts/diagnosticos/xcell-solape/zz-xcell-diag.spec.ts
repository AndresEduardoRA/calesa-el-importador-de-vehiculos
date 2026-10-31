/* eslint-disable */
// DIAGNÓSTICO del flake de e2e/xcell-solape.spec.ts a 390 px (docs/DECISIONES.md, 2026-10-31).
// Copia de los pasos del spec con instrumentación que sólo observa: el producto no cambia.
// Vive fuera de e2e/ para que la suite no lo corra; ver README.md de esta carpeta.
import { expect, test, type Page } from '@playwright/test'
import { appendFileSync } from 'node:fs'

const OUT = process.env['DIAG_OUT'] ?? '/tmp/zz-xcell-diag.jsonl'
const CPU = Number(process.env['DIAG_CPU'] ?? 0)
const FONT_DELAY = Number(process.env['DIAG_FONT_DELAY'] ?? 0)
const TARGET = 'VALOR TABLA (FOB o MSRP)'

interface Celda {
  label: string
  cellW: number
  labelW: number
  truncated: boolean
  overlapPx: number
  firstWordW: number
  visibleW: number
  title: string | null
}

const PENDIENTES = new Set(['usa:Transporte'])
type Origen = 'dealer' | 'usa' | 'china' | 'office'
const ORIGENES: { source: Origen; min: number }[] = [
  { source: 'dealer', min: 15 },
  { source: 'usa', min: 15 },
  { source: 'china', min: 15 },
  { source: 'office', min: 4 },
]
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

/** Sólo observa: registra en window.__xlog lo que le pasa a la celda TARGET. */
function instrument(target: string) {
  const w = window as any
  const log: any[] = []
  w.__xlog = log
  w.__inRO = false
  const now = () => Math.round(performance.now() * 10) / 10
  const isTarget = (cell: Element | null) =>
    !!cell &&
    (cell as HTMLElement).matches?.('div.group.relative.flex') &&
    cell.querySelector(':scope > span.pointer-events-none.absolute')
      ?.textContent === target
  const findCell = () => {
    for (const c of Array.from(
      document.querySelectorAll('div.group.relative.flex'),
    )) {
      if (isTarget(c)) return c as HTMLElement
    }
    return null
  }
  const snap = (cell: HTMLElement) => {
    const label = cell.querySelector<HTMLElement>(
      ':scope > span.pointer-events-none.absolute',
    )!
    const btn = cell.querySelector(':scope > button')
    return {
      hover: cell.matches(':hover'),
      fw: cell.matches(':focus-within'),
      title: btn ? btn.getAttribute('title') : '(sin botón)',
      trunc: label.scrollWidth > label.clientWidth,
      lw: label.clientWidth,
      sw: label.scrollWidth,
      v: cell.style.getPropertyValue('--xcell-label-max'),
      ae: document.activeElement?.tagName,
    }
  }
  w.__xsnap = () => {
    const c = findCell()
    return c ? snap(c) : null
  }

  const RO = w.ResizeObserver
  w.ResizeObserver = class extends RO {
    constructor(cb: any) {
      super((entries: any[], obs: any) => {
        const cell = entries
          .map((e) => (e.target as Element).closest('div.group.relative.flex'))
          .find((c) => isTarget(c)) as HTMLElement | undefined
        if (cell)
          log.push({ t: now(), ev: 'ro', n: entries.length, ...snap(cell) })
        w.__inRO = true
        try {
          cb(entries, obs)
        } finally {
          w.__inRO = false
        }
        if (cell) log.push({ t: now(), ev: 'ro-end', ...snap(cell) })
      })
    }
  }

  const sa = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (n: string, v: string) {
    if (
      n === 'title' &&
      this.tagName === 'BUTTON' &&
      this.getAttribute('aria-label') === target
    ) {
      log.push({ t: now(), ev: 'title-set', inRO: w.__inRO })
    }
    return sa.call(this, n, v)
  }
  const ra = Element.prototype.removeAttribute
  Element.prototype.removeAttribute = function (n: string) {
    if (
      n === 'title' &&
      this.tagName === 'BUTTON' &&
      this.getAttribute('aria-label') === target
    ) {
      log.push({ t: now(), ev: 'title-removed', inRO: w.__inRO })
    }
    return ra.call(this, n)
  }

  new MutationObserver((muts) => {
    for (const m of muts) {
      const cell = m.target as HTMLElement
      if (!isTarget(cell)) continue
      if (m.type === 'childList') {
        const tag = (n: Node) =>
          n.nodeType === 1
            ? `${(n as Element).tagName}${(n as Element).getAttribute('title') ? '[title]' : ''}`
            : '#'
        const added = Array.from(m.addedNodes)
          .map(tag)
          .filter((x) => x !== '#')
        const removed = Array.from(m.removedNodes)
          .map(tag)
          .filter((x) => x !== '#')
        if (added.length || removed.length)
          log.push({ t: now(), ev: 'children', added, removed, ...snap(cell) })
      } else if (m.attributeName === 'style') {
        log.push({ t: now(), ev: 'var', ...snap(cell) })
      }
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['style'],
  })

  addEventListener(
    'mousemove',
    (e) => {
      const cell = findCell()
      if (!cell) return
      const rect = cell.getBoundingClientRect()
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      log.push({
        t: now(),
        ev: 'mousemove',
        x: e.clientX,
        y: e.clientY,
        inside,
      })
      queueMicrotask(() =>
        log.push({ t: now(), ev: 'mm-micro', ...snap(cell) }),
      )
      requestAnimationFrame(() =>
        log.push({ t: now(), ev: 'raf-after-mm', ...snap(cell) }),
      )
    },
    true,
  )
  addEventListener(
    'keydown',
    (e) => {
      const cell = findCell()
      if (cell && e.key === 'Enter' && cell.contains(e.target as Node))
        log.push({ t: now(), ev: 'enter' })
    },
    true,
  )
  addEventListener(
    'click',
    (e) => {
      const cell = findCell()
      if (cell && cell.contains(e.target as Node))
        log.push({ t: now(), ev: 'click' })
    },
    true,
  )
  document.fonts?.addEventListener('loadingdone', (e: any) =>
    log.push({ t: now(), ev: 'fonts-done', n: e.fontfaces?.length }),
  )
  addEventListener('DOMContentLoaded', () => {
    const c = findCell()
    log.push({
      t: now(),
      ev: 'dcl',
      fonts: document.fonts?.status,
      ...(c ? snap(c) : {}),
    })
  })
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
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important }',
  })
  await page.evaluate(() => {
    const w = window as any
    w.__xlog.push({
      t: Math.round(performance.now() * 10) / 10,
      ev: 'listo',
      fonts: document.fonts?.status,
      s: w.__xsnap(),
    })
  })
  for (const [label, value] of MONTOS[source] ?? []) {
    await setCell(page, label, value)
  }
  await page.mouse.move(0, 0)
}

/** Igual que medir() del spec, más una marca con la foto de TARGET en el mismo evaluate. */
function medir(page: Page): Promise<{ celdas: Celda[]; mark: any }> {
  return page.evaluate(() => {
    const w = window as any
    const mark = {
      t: Math.round(performance.now() * 10) / 10,
      ev: 'medir',
      s: w.__xsnap(),
    }
    w.__xlog.push(mark)
    const out: Celda[] = []
    document.querySelectorAll('div.group.relative.flex').forEach((cell) => {
      const label = cell.querySelector<HTMLElement>(
        ':scope > span.pointer-events-none.absolute',
      )
      if (!label || !label.textContent?.trim()) return
      const cr = cell.getBoundingClientRect()
      if (cr.width === 0 || cell.querySelector(':scope > input')) return
      const l = label.getBoundingClientRect()
      const lefts: number[] = []
      let first = true
      for (const child of Array.from(cell.children)) {
        if (child === label) continue
        const el = child as HTMLElement
        if (el.tagName === 'SPAN' && el.className.includes('absolute')) continue
        const target =
          first && el.tagName === 'BUTTON'
            ? (el.querySelector('span') ?? el)
            : el
        if (el.tagName === 'BUTTON') first = false
        const r = target.getBoundingClientRect()
        if (r.width > 0) lefts.push(r.left)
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
    return { celdas: out, mark }
  })
}

test('diag a 390 px', async ({ page }) => {
  await page.addInitScript(instrument, TARGET)
  if (CPU > 1) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  }
  if (FONT_DELAY > 0) {
    await page.route('**/_next/static/media/**', async (route) => {
      await new Promise((r) => setTimeout(r, FONT_DELAY))
      await route.continue()
    })
  }
  await page.setViewportSize({ width: 390, height: 900 })
  for (const { source, min } of ORIGENES) {
    await abrir(page, source)
    const { celdas, mark } = await medir(page)
    // Estado estable: dos frames completos después de medir.
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    )
    const despues = await page.evaluate(() => (window as any).__xsnap())
    const log = await page.evaluate(() => (window as any).__xlog)
    const sinTitle = celdas
      .filter((c) => c.truncated && c.title !== c.label)
      .map((c) => c.label)
    const solapes = celdas
      .filter((c) => c.overlapPx > 0)
      .map((c) => `${c.label}:${c.overlapPx}`)
    const cortas = celdas
      .filter(
        (x) =>
          x.truncated &&
          !PENDIENTES.has(`${source}:${x.label}`) &&
          x.firstWordW > x.visibleW,
      )
      .map((c) => c.label)
    appendFileSync(
      OUT,
      `${JSON.stringify({
        rep: test.info().repeatEachIndex,
        cpu: CPU,
        fontDelay: FONT_DELAY,
        source,
        n: celdas.length,
        sinTitle,
        solapes,
        cortas,
        medir: mark,
        despues,
        log:
          source === 'usa'
            ? log
            : log.filter(
                (e: any) =>
                  e.ev === 'fonts-done' || e.ev === 'listo' || e.ev === 'dcl',
              ),
      })}\n`,
    )
    expect(
      celdas.length,
      `${source}: se midieron pocas celdas`,
    ).toBeGreaterThanOrEqual(min)
    expect.soft(solapes, `${source}: solapes`).toEqual([])
    expect
      .soft(cortas, `${source}: recortadas bajo su primera palabra`)
      .toEqual([])
    expect.soft(sinTitle, `${source}: recortado sin title`).toEqual([])
  }
})
