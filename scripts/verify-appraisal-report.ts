/* eslint-disable no-console */
/**
 * verify-appraisal-report — las tres mediciones que la ronda anterior dejó
 * pendientes sobre `share/components/appraisal-page/` (ver DECISIONES.md
 * "Informe de avalúo: rediseño visual"), ahora automatizadas y permanentes:
 *
 *   1. Suma de anchos de la barra apilada = 100% del track, MEDIDA en el DOM
 *      renderizado (no en el string `width` del código) — incluido el caso
 *      del tramo diminuto (`MIN_SEGMENT_WIDTH_PX` + `flex-shrink` en los
 *      hermanos, ver el fixture `otros` de USA).
 *   2. Piso tipográfico: ningún nodo de texto por debajo de `MIN_FONT_PX`
 *      (computado vía `getComputedStyle`, no el valor que aparece en el JSX).
 *   3. Contraste ≥ 4.5:1 de todo color de texto contra su fondo efectivo
 *      (mismo umbral que ya se midió a mano para `--color-ink-faint` /
 *      `--color-ink-soft` en la ronda anterior — acá queda automatizado).
 *
 * Las tres, en los 3 orígenes (USA/China/Oficina) y en las dos páginas donde
 * aplican (Oficina no tiene página 2 — un solo tramo). La medición #1 se
 * repite además sobre la captura real de exportación (`toCanvas`, mismas
 * opciones que `quote-appraisal-modal.tsx#captureCanvas`): es la única de
 * las tres con antecedente real de divergir entre pantalla y archivo — el
 * pipeline viejo cortaba un canvas alto en franjas de píxeles y podía partir
 * una fila a la mitad. #2 y #3 no se vuelven a medir sobre el raster: estas
 * páginas no tienen hoja de estilos de impresión aparte (decisión explícita,
 * "sin <doc-page>") y todo es `style` inline, así que el DOM que se mide acá
 * es EXACTAMENTE el DOM que `toCanvas` rasteriza — no hay una segunda fuente
 * de verdad tipográfica que pueda divergir.
 *
 * Cero dependencia de `pnpm dev`, login o Supabase: `AppraisalSummaryPage`/
 * `AppraisalDetailPage` son 100% presentacionales (props → JSX, sin queries,
 * sin `var()` — paleta hardcodeada a propósito, ver `appraisal-page-constants.ts`),
 * así que se empaquetan solas con esbuild (`appraisal-verify-entry.tsx`) y se
 * montan en una página en blanco de Chromium headless. Nada de esto pasa por
 * Next.js, por eso el bug de login/hidratación diagnosticado en esta misma
 * ronda (ver DECISIONES.md) no puede afectar a este guardia.
 */
import { chromium } from 'playwright'
import * as esbuild from 'esbuild'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MIN_FONT_PX,
  MIN_LABEL_FONT_PX,
} from '@/features/share/components/appraisal-page/appraisal-page-constants'
import {
  APPRAISAL_ORIGINS,
  hasDetailPage,
  type AppraisalOrigin,
} from './appraisal-verify-fixtures'

const MIN_CONTRAST = 4.5
// Tolerancia de reconciliación DOM vs. redondeo de sub-píxel del navegador.
const WIDTH_SUM_TOLERANCE_PX = 1
// Tolerancia de reconciliación DOM vs. raster (antialiasing en los bordes de
// cada segmento, más el redondeo de `pixelRatio: 2`).
const RASTER_PROPORTION_TOLERANCE_PCT = 3

const __dirname = path.dirname(fileURLToPath(import.meta.url))

type PageKind = 'summary' | 'detail'

declare global {
  interface Window {
    renderAppraisalPage: (origin: string, page: PageKind) => void
    captureAppraisalPageAsCanvas: () => Promise<{
      width: number
      height: number
    }>
  }
}

interface Check {
  ok: boolean
  label: string
  detail: string
}

const results: Check[] = []
function record(ok: boolean, label: string, detail: string) {
  results.push({ ok, label, detail })
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${label} — ${detail}`)
}

async function bundleEntry(): Promise<string> {
  const out = await esbuild.build({
    entryPoints: [path.join(__dirname, 'appraisal-verify-entry.tsx')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    alias: { '@': path.join(__dirname, '..', 'src') },
    logLevel: 'silent',
  })
  const file = out.outputFiles?.[0]
  if (!file) {
    throw new Error(
      'esbuild no produjo output — revisar appraisal-verify-entry.tsx',
    )
  }
  return file.text
}

// ── Funciones que corren DENTRO del navegador (page.evaluate) ─────────────
// Se pasan como funciones reales (no strings) para tener chequeo de tipos y
// que Playwright las serialice; no pueden cerrar sobre nada del scope de Node.

function evalTextMetrics({
  minFontPx,
  minLabelFontPx,
  minContrast,
}: {
  minFontPx: number
  minLabelFontPx: number
  minContrast: number
}) {
  // Piso aplicable a un nodo: `minLabelFontPx` si el nodo (o algún ancestro)
  // está marcado `data-text-role="label"` (filas de tabla, meta-fila, footer,
  // kickers), `minFontPx` por default (texto "de valor" — titulares, el
  // monto grande). El marcador es opt-in: un nodo nuevo sin marcar cae en el
  // piso alto, nunca al revés.
  function applicableFloor(
    el: Element,
    base: number,
    labelFloor: number,
  ): number {
    let cur: Element | null = el
    while (cur) {
      if (cur.getAttribute('data-text-role') === 'label') {
        return labelFloor
      }
      cur = cur.parentElement
    }
    return base
  }
  function parseRgb(str: string): [number, number, number, number] | null {
    const m = /rgba?\(([^)]+)\)/.exec(str)
    if (!m) {
      return null
    }
    const parts = m[1]!.split(',').map((s) => parseFloat(s.trim()))
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1]
  }
  function relLuminance([r, g, b]: [number, number, number, number]): number {
    const [R, G, B] = [r, g, b].map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    }) as [number, number, number]
    return 0.2126 * R + 0.7152 * G + 0.0722 * B
  }
  function contrastRatio(
    fg: [number, number, number, number],
    bg: [number, number, number, number],
  ): number {
    const L1 = relLuminance(fg)
    const L2 = relLuminance(bg)
    const lighter = Math.max(L1, L2)
    const darker = Math.min(L1, L2)
    return (lighter + 0.05) / (darker + 0.05)
  }
  function effectiveBackground(el: Element): [number, number, number, number] {
    let cur: Element | null = el
    while (cur) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor)
      if (bg && bg[3] > 0) {
        return bg
      }
      cur = cur.parentElement
    }
    return [255, 255, 255, 1]
  }

  const root = document.getElementById('root')
  if (!root) {
    throw new Error('#root no encontrado')
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return (node.textContent ?? '').trim().length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT
    },
  })

  const fontViolations: {
    text: string
    fontSizePx: number
    floorApplied: number
  }[] = []
  const contrastViolations: { text: string; ratio: number }[] = []
  let minFontSeen = Infinity
  let minContrastSeen = Infinity
  let nodeCount = 0

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement
    if (!el) {
      continue
    }
    nodeCount++
    const text = (node.textContent ?? '').trim().slice(0, 60)
    const cs = getComputedStyle(el)
    const fontSizePx = parseFloat(cs.fontSize)
    minFontSeen = Math.min(minFontSeen, fontSizePx)
    const floor = applicableFloor(el, minFontPx, minLabelFontPx)
    if (fontSizePx < floor - 0.01) {
      fontViolations.push({ text, fontSizePx, floorApplied: floor })
    }

    const fg = parseRgb(cs.color) ?? [0, 0, 0, 1]
    const bg = effectiveBackground(el)
    const ratio = contrastRatio(fg, bg)
    minContrastSeen = Math.min(minContrastSeen, ratio)
    if (ratio < minContrast - 0.01) {
      contrastViolations.push({ text, ratio: Math.round(ratio * 100) / 100 })
    }
  }

  return {
    nodeCount,
    minFontSeen,
    minContrastSeen,
    fontViolations,
    contrastViolations,
  }
}

// El track dibuja un `border: 1px solid` alrededor de los segmentos (el marco
// de la barra) — los hijos flex llenan su CONTENT box, que es 1px más angosto
// de cada lado que el border-box que devuelve `getBoundingClientRect()`. Sin
// restar el borde, la comparación queda descalibrada por 2px sistemáticos en
// TODOS los orígenes (incluida Oficina, un solo segmento al 100%) — no es un
// bug del componente, es medir el borde como si fuera parte del relleno.
// El cálculo se repite inline dentro de cada función de abajo (no factorizado
// en un helper aparte) porque `page.evaluate` serializa cada función a texto
// y la re-evalúa aislada en el navegador: un helper externo no viajaría.

function evalBarWidths() {
  function trackContentBox(track: Element) {
    const rect = track.getBoundingClientRect()
    const cs = getComputedStyle(track)
    const bl = parseFloat(cs.borderLeftWidth) || 0
    const br = parseFloat(cs.borderRightWidth) || 0
    return { width: rect.width - bl - br }
  }
  const track = document.querySelector('[data-testid="appraisal-bar-track"]')
  if (!track) {
    return null
  }
  const trackWidth = trackContentBox(track).width
  const segments = Array.from(
    track.querySelectorAll('[data-testid="appraisal-bar-segment"]'),
  )
  const segmentWidths = segments.map((s) => s.getBoundingClientRect().width)
  const sum = segmentWidths.reduce((a, b) => a + b, 0)
  return { trackWidth, segmentWidths, sum }
}

async function evalCaptureAndScanBar() {
  function trackContentBox(track: Element) {
    const rect = track.getBoundingClientRect()
    const cs = getComputedStyle(track)
    const bl = parseFloat(cs.borderLeftWidth) || 0
    const br = parseFloat(cs.borderRightWidth) || 0
    const bt = parseFloat(cs.borderTopWidth) || 0
    const bb = parseFloat(cs.borderBottomWidth) || 0
    return {
      left: rect.left + bl,
      top: rect.top + bt,
      width: rect.width - bl - br,
      height: rect.height - bt - bb,
    }
  }
  const dims = await window.captureAppraisalPageAsCanvas()
  const canvas = document.getElementById(
    '__appraisal_capture_canvas__',
  ) as HTMLCanvasElement | null
  const track = document.querySelector('[data-testid="appraisal-bar-track"]')
  const pageEl = document.getElementById('root')?.firstElementChild
  if (!canvas || !track || !(pageEl instanceof HTMLElement)) {
    return null
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return null
  }
  const pageRect = pageEl.getBoundingClientRect()
  const content = trackContentBox(track)
  const scaleX = canvas.width / pageRect.width
  const scaleY = canvas.height / pageRect.height
  const relX = content.left - pageRect.left
  const relY = content.top - pageRect.top
  const startX = Math.round(relX * scaleX)
  const width = Math.round(content.width * scaleX)
  const midY = Math.round((relY + content.height / 2) * scaleY)

  const row = ctx.getImageData(startX, midY, width, 1).data
  const runs: { widthPx: number }[] = []
  let curColor: [number, number, number] | null = null
  let runStart = 0
  for (let x = 0; x < width; x++) {
    const i = x * 4
    const r = row[i] ?? 0
    const g = row[i + 1] ?? 0
    const b = row[i + 2] ?? 0
    if (curColor === null) {
      curColor = [r, g, b]
      runStart = x
      continue
    }
    const dist =
      Math.abs(r - curColor[0]) +
      Math.abs(g - curColor[1]) +
      Math.abs(b - curColor[2])
    if (dist > 60) {
      runs.push({ widthPx: x - runStart })
      curColor = [r, g, b]
      runStart = x
    }
  }
  runs.push({ widthPx: width - runStart })

  // Fusiona runs angostos (transición de antialiasing, típicamente 1-2px)
  // con el run siguiente para no contarlos como un segmento propio.
  const merged: { widthPx: number }[] = []
  for (const run of runs) {
    if (run.widthPx <= 2 && merged.length > 0) {
      merged[merged.length - 1]!.widthPx += run.widthPx
    } else {
      merged.push({ ...run })
    }
  }

  return { canvasDims: dims, totalWidthPx: width, runs: merged }
}

// ── Orquestación ────────────────────────────────────────────────────────

async function verifyOriginPage(
  bundledJs: string,
  origin: AppraisalOrigin,
  pageKind: PageKind,
) {
  const label = `${origin}/${pageKind}`
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage()
    const pageErrors: string[] = []
    page.on('pageerror', (e) => pageErrors.push(String(e)))
    await page.setContent(
      '<!doctype html><html><body><div id="root"></div></body></html>',
    )
    await page.addScriptTag({ content: bundledJs })
    await page.evaluate(([o, p]) => window.renderAppraisalPage(o, p), [
      origin,
      pageKind,
    ] as [string, PageKind])
    await page.waitForFunction(
      () => (document.getElementById('root')?.textContent ?? '').length > 20,
    )

    if (pageErrors.length > 0) {
      throw new Error(`pageerror en ${label}: ${pageErrors.join('; ')}`)
    }

    // 1) Tipografía + contraste (DOM real, mismo que se rasteriza al PDF).
    const metrics = await page.evaluate(evalTextMetrics, {
      minFontPx: MIN_FONT_PX,
      minLabelFontPx: MIN_LABEL_FONT_PX,
      minContrast: MIN_CONTRAST,
    })
    record(
      metrics.fontViolations.length === 0,
      `${label}: piso tipográfico (≥${MIN_FONT_PX}px valor / ≥${MIN_LABEL_FONT_PX}px [data-text-role=label])`,
      metrics.fontViolations.length === 0
        ? `${metrics.nodeCount} nodos de texto, mínimo encontrado ${metrics.minFontSeen.toFixed(2)}px`
        : `${metrics.fontViolations.length} nodo(s) debajo de su piso: ${JSON.stringify(metrics.fontViolations.slice(0, 5))}`,
    )
    record(
      metrics.contrastViolations.length === 0,
      `${label}: contraste (≥${MIN_CONTRAST}:1)`,
      metrics.contrastViolations.length === 0
        ? `${metrics.nodeCount} nodos de texto, mínimo encontrado ${metrics.minContrastSeen.toFixed(2)}:1`
        : `${metrics.contrastViolations.length} nodo(s) debajo del piso: ${JSON.stringify(metrics.contrastViolations.slice(0, 5))}`,
    )

    // 2) Barra apilada = 100% del track, en pantalla.
    if (pageKind === 'summary') {
      const bar = await page.evaluate(evalBarWidths)
      if (!bar) {
        record(
          false,
          `${label}: barra apilada`,
          'no se encontró appraisal-bar-track',
        )
      } else {
        const diff = Math.abs(bar.sum - bar.trackWidth)
        record(
          diff <= WIDTH_SUM_TOLERANCE_PX,
          `${label}: Σ anchos de segmento = ancho del track (pantalla)`,
          `track=${bar.trackWidth.toFixed(2)}px, Σsegmentos=${bar.sum.toFixed(2)}px, diff=${diff.toFixed(2)}px, segmentos=${bar.segmentWidths.map((w) => w.toFixed(1)).join(',')}`,
        )

        // 3) Misma medición sobre la captura real de exportación (PDF/PNG).
        const capture = await page.evaluate(evalCaptureAndScanBar)
        if (!capture) {
          record(
            false,
            `${label}: barra apilada (captura toCanvas)`,
            'captura falló',
          )
        } else {
          const expectedSegments = bar.segmentWidths.length
          const gotSegments = capture.runs.length
          const proportionsOk =
            gotSegments === expectedSegments &&
            capture.runs.every((run, i) => {
              const expectedPct = (bar.segmentWidths[i]! / bar.trackWidth) * 100
              const gotPct = (run.widthPx / capture.totalWidthPx) * 100
              return (
                Math.abs(expectedPct - gotPct) <=
                RASTER_PROPORTION_TOLERANCE_PCT
              )
            })
          record(
            proportionsOk,
            `${label}: Σ anchos de segmento = ancho del track (captura toCanvas)`,
            `canvas=${capture.canvasDims.width}x${capture.canvasDims.height}, segmentos esperados=${expectedSegments}, detectados=${gotSegments}, runs(px)=${capture.runs.map((r) => r.widthPx).join(',')}`,
          )
        }
      }
    }
  } finally {
    await browser.close()
  }
}

async function main() {
  console.log(
    'verify-appraisal-report: empaquetando appraisal-verify-entry.tsx con esbuild...',
  )
  const bundledJs = await bundleEntry()
  console.log(
    `bundle listo (${(bundledJs.length / 1024).toFixed(0)} KB), verificando...\n`,
  )

  for (const origin of APPRAISAL_ORIGINS) {
    console.log(`— ${origin} —`)
    await verifyOriginPage(bundledJs, origin, 'summary')
    if (hasDetailPage(origin)) {
      await verifyOriginPage(bundledJs, origin, 'detail')
    } else {
      console.log(`  (sin página 2 — ${origin} tiene un solo tramo)`)
    }
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length} OK · ${failed.length} FAIL`)
  if (failed.length > 0) {
    console.error(
      '\nFALLÓ verify-appraisal-report: alguna de las tres invariantes visuales del informe de avalúo se rompió (ver detalle arriba).',
    )
    process.exit(1)
  }
  console.log(
    'OK — la barra apilada suma 100% (en pantalla y en la captura real de exportación), ningún texto está debajo del piso tipográfico, y todo el texto cumple contraste ≥ 4.5:1, en los 3 orígenes.',
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
