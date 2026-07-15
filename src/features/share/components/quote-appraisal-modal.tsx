'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { toCanvas, toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'
import { Download, FileText, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { QuoteAppraisalCard } from '@/features/share/components/quote-appraisal-card'
import type { QuoteAppraisalData } from '@/features/share/lib/quote-appraisal'

export function QuoteAppraisalButton({ data }: { data: QuoteAppraisalData }) {
  const [open, setOpen] = useState(false)
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [downloadingImg, setDownloadingImg] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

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

  async function handleDownloadPdf() {
    const node = cardRef.current
    if (!node || downloadingPdf) {
      return
    }
    setDownloadingPdf(true)
    try {
      const canvas = await toCanvas(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: node.scrollWidth,
        height: node.scrollHeight,
      })
      const pdf = new jsPDF({ unit: 'px', format: 'a4' })
      const pageW = pdf.internal.pageSize.getWidth()
      const pageH = pdf.internal.pageSize.getHeight()
      const ratio = pageW / canvas.width
      const scaledH = canvas.height * ratio

      if (scaledH <= pageH) {
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pageW, scaledH)
      } else {
        // Recorta el canvas en franjas de alto de página y agrega una página por franja.
        const sliceHeightPx = Math.floor(pageH / ratio)
        let renderedHeightPx = 0
        let first = true
        while (renderedHeightPx < canvas.height) {
          const sliceHeight = Math.min(
            sliceHeightPx,
            canvas.height - renderedHeightPx,
          )
          const sliceCanvas = document.createElement('canvas')
          sliceCanvas.width = canvas.width
          sliceCanvas.height = sliceHeight
          const ctx = sliceCanvas.getContext('2d')
          if (!ctx) {
            break
          }
          ctx.drawImage(
            canvas,
            0,
            renderedHeightPx,
            canvas.width,
            sliceHeight,
            0,
            0,
            canvas.width,
            sliceHeight,
          )
          if (!first) {
            pdf.addPage()
          }
          pdf.addImage(
            sliceCanvas.toDataURL('image/png'),
            'PNG',
            0,
            0,
            pageW,
            sliceHeight * ratio,
          )
          renderedHeightPx += sliceHeight
          first = false
        }
      }
      pdf.save(`avaluo-${data.quoteId.slice(0, 8)}.pdf`)
    } catch {
      toast.error('No se pudo generar el PDF')
    } finally {
      setDownloadingPdf(false)
    }
  }

  async function handleDownloadImage() {
    const node = cardRef.current
    if (!node || downloadingImg) {
      return
    }
    setDownloadingImg(true)
    try {
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 2,
        width: node.scrollWidth,
        height: node.scrollHeight,
      })
      const link = document.createElement('a')
      link.download = `avaluo-${data.quoteId.slice(0, 8)}.png`
      link.href = dataUrl
      link.click()
    } catch {
      toast.error('No se pudo descargar la imagen')
    } finally {
      setDownloadingImg(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-copper btn-sm"
      >
        <FileText size={15} />
        Vista previa / Descargar PDF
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
              onClick={handleDownloadImage}
              disabled={downloadingImg}
              className="btn btn-ghost btn-sm"
            >
              {downloadingImg ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              Descargar imagen
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-(--color-surface-2) p-4">
            <div className="mx-auto w-fit" ref={cardRef}>
              <QuoteAppraisalCard data={{ ...data, logoUrl: logoBase64 }} />
            </div>
          </div>
        </div>
      </Modal>
    </>
  )
}
