// Entry point empaquetado por esbuild para `verify-appraisal-report.ts`.
// Se ejecuta DENTRO del navegador (Playwright), nunca en Node: monta
// `AppraisalSummaryPage`/`AppraisalDetailPage` reales (los mismos archivos
// que usa `quote-appraisal-modal.tsx`, sin ningún doble) con los fixtures de
// `appraisal-verify-fixtures.ts`, y expone en `window` lo que el script
// necesita para medir — nada de esto corre en producción.
import { createRoot } from 'react-dom/client'
import { createElement } from 'react'
import { toCanvas } from 'html-to-image'
import { AppraisalSummaryPage } from '@/features/share/components/appraisal-page/appraisal-summary-page'
import { AppraisalDetailPage } from '@/features/share/components/appraisal-page/appraisal-detail-page'
import {
  PAGE_HEIGHT_PX,
  PAGE_WIDTH_PX,
} from '@/features/share/components/appraisal-page/appraisal-page-constants'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'
import { APPRAISAL_FIXTURES } from './appraisal-verify-fixtures'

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

let root: ReturnType<typeof createRoot> | null = null

window.renderAppraisalPage = (origin, page) => {
  const container = document.getElementById('root')
  if (!container) {
    throw new Error('#root no existe')
  }
  const data = (APPRAISAL_FIXTURES as Record<string, QuoteAppraisalData>)[
    origin
  ]
  if (!data) {
    throw new Error(`origen desconocido: ${origin}`)
  }
  const Component =
    page === 'detail' ? AppraisalDetailPage : AppraisalSummaryPage
  root ??= createRoot(container)
  root.render(createElement(Component, { data }))
}

// Misma llamada exacta que `captureCanvas()` en `quote-appraisal-modal.tsx`
// (mismas opciones de `toCanvas`): así la verificación corre el pipeline de
// exportación real, no una reimplementación aparte que podría no reflejar un
// bug real de captura (el incidente histórico de este documento fue
// justamente ahí — cortar un canvas en franjas de píxeles podía partir una
// fila a la mitad).
window.captureAppraisalPageAsCanvas = async () => {
  const node = document.getElementById('root')?.firstElementChild
  if (!(node instanceof HTMLElement)) {
    throw new Error('nodo de página no encontrado para capturar')
  }
  const canvas = await toCanvas(node, {
    cacheBust: true,
    pixelRatio: 2,
    width: PAGE_WIDTH_PX,
    height: PAGE_HEIGHT_PX,
  })
  // El canvas capturado queda con id fijo para que el script lo ubique desde
  // `page.evaluate` sin tener que hacer un segundo viaje con el dataURL
  // entero (pesado) — se escanea en el propio navegador.
  canvas.id = '__appraisal_capture_canvas__'
  canvas.style.position = 'fixed'
  canvas.style.left = '-99999px'
  document.body.appendChild(canvas)
  return { width: canvas.width, height: canvas.height }
}
