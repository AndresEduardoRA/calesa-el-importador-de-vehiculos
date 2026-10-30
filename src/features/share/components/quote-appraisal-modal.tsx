'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { toCanvas, toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import { Download, FileText, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { AppraisalSummaryPage } from '@/features/share/components/appraisal-page/appraisal-summary-page'
import { AppraisalDetailPage } from '@/features/share/components/appraisal-page/appraisal-detail-page'
import {
  PAGE_HEIGHT_PX,
  PAGE_WIDTH_PX,
} from '@/features/share/components/appraisal-page/appraisal-page-constants'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'

async function captureCanvas(node: HTMLDivElement) {
  return toCanvas(node, {
    cacheBust: true,
    pixelRatio: 2,
    width: PAGE_WIDTH_PX,
    height: PAGE_HEIGHT_PX,
  })
}

export function QuoteAppraisalButton({
  data,
  disabledReason,
}: {
  data: QuoteAppraisalData
  /** Visible pero no se abre; el texto dice por qué (tooltip). */
  disabledReason?: string | undefined
}) {
  const [open, setOpen] = useState(false)
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [downloadingImg, setDownloadingImg] = useState<
    'summary' | 'detail' | null
  >(null)
  const page1Ref = useRef<HTMLDivElement>(null)
  const page2Ref = useRef<HTMLDivElement>(null)
  // Oficina tiene un único tramo: ya se ve completo en la página 1, así que
  // el informe no lleva una página 2 redundante.
  const hasDetailPage = data.amounts.tramos.length > 1

  useEffect(() => {
    fetch('/img/logo-text-dark.png')
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader()
        reader.onloadend = () => setLogoBase64(reader.result as string)
        reader.readAsDataURL(blob)
      })
      .catch(() => {})
  }, [])

  const dataWithLogo = { ...data, logoUrl: logoBase64 }

  async function handleDownloadPdf() {
    const n1 = page1Ref.current
    const n2 = hasDetailPage ? page2Ref.current : null
    if (!n1 || (hasDetailPage && !n2) || downloadingPdf) {
      return
    }
    setDownloadingPdf(true)
    try {
      const pdf = new jsPDF({ unit: 'px', format: 'letter' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()

      const c1 = await captureCanvas(n1)
      pdf.addImage(c1.toDataURL('image/png'), 'PNG', 0, 0, pageW, pageH)

      if (n2) {
        const c2 = await captureCanvas(n2)
        pdf.addPage()
        pdf.addImage(c2.toDataURL('image/png'), 'PNG', 0, 0, pageW, pageH)
      }

      pdf.save(`avaluo-${data.quoteId.slice(0, 8)}.pdf`)
    } catch {
      toast.error('No se pudo generar el PDF')
    } finally {
      setDownloadingPdf(false)
    }
  }

  async function handleDownloadImage(page: 'summary' | 'detail') {
    const node = page === 'summary' ? page1Ref.current : page2Ref.current
    if (!node || downloadingImg) {
      return
    }
    setDownloadingImg(page)
    try {
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: PAGE_WIDTH_PX,
        height: PAGE_HEIGHT_PX,
      })
      const link = document.createElement('a')
      const suffix = page === 'summary' ? 'p1' : 'p2'
      link.download = `avaluo-${data.quoteId.slice(0, 8)}-${suffix}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo descargar la imagen')
    } finally {
      setDownloadingImg(null)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabledReason != null}
        {...(disabledReason != null ? { title: disabledReason } : {})}
        className="btn btn-secondary gap-1 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <FileText size={14} />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Informe de avalúo"
        size="full"
        noPadding
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap gap-2 border-b border-(--color-line) p-3">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="btn btn-copper btn-sm"
            >
              {downloadingPdf ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Descargar PDF
            </button>
            <button
              type="button"
              onClick={() => handleDownloadImage('summary')}
              disabled={downloadingImg != null}
              className="btn btn-ghost btn-sm"
            >
              {downloadingImg === 'summary' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Descargar imagen (resumen)
            </button>
            {hasDetailPage && (
              <button
                type="button"
                onClick={() => handleDownloadImage('detail')}
                disabled={downloadingImg != null}
                className="btn btn-ghost btn-sm"
              >
                {downloadingImg === 'detail' ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                Descargar imagen (desglose)
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-(--color-surface-2) p-4">
            <div className="mx-auto flex w-fit flex-col gap-6">
              <div
                ref={page1Ref}
                data-testid="appraisal-page-1"
                style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.15)' }}
              >
                <AppraisalSummaryPage data={dataWithLogo} />
              </div>
              {hasDetailPage && (
                <div
                  ref={page2Ref}
                  data-testid="appraisal-page-2"
                  style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.15)' }}
                >
                  <AppraisalDetailPage data={dataWithLogo} />
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </>
  )
}
