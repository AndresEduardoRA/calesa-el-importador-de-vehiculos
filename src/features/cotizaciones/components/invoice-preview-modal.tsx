'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { toCanvas } from 'html-to-image'
import { jsPDF } from 'jspdf'
import { Download, Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { InvoiceDocument } from '@/features/cotizaciones/components/invoice-document'
import {
  fetchCompanyInfo,
  type CompanyInfo,
} from '@/features/cotizaciones/queries/company-info.client'
import type { QuoteInvoiceRow } from '@/features/cotizaciones/queries/quote-invoices.client'
import type { QuoteDetail } from '@/features/cotizaciones/types'

const EMPTY_COMPANY: CompanyInfo = {
  legalName: null,
  taxId: null,
  address: null,
  phone: null,
}

/**
 * Vista previa del comprobante y descarga en PDF.
 *
 * Calca `share/components/quote-appraisal-modal.tsx`: `toCanvas` →
 * `jsPDF` A4, cortando en franjas del alto de página si el documento no entra
 * en una sola.
 *
 * El PDF **se regenera cada vez**, no se archiva. Consecuencia asumida: si la
 * plantilla cambia, un comprobante viejo se descarga distinto a como se
 * entregó. `quote_invoices.storage_path`/`url` existen por si algún día se
 * quiere archivar — el cambio sería aditivo.
 */
export function InvoicePreviewModal({
  invoice,
  quote,
  onClose,
}: {
  invoice: QuoteInvoiceRow
  quote: QuoteDetail
  onClose: () => void
}) {
  const [company, setCompany] = useState<CompanyInfo | null>(null)
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const docRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    fetchCompanyInfo()
      .then((c) => {
        if (alive) {
          setCompany(c)
        }
      })
      .catch(() => {
        if (alive) {
          setCompany(EMPTY_COMPANY)
        }
      })
    return () => {
      alive = false
    }
  }, [])

  // El logo va en base64: `html-to-image` no resuelve imágenes por URL, así que
  // una `<img src="/img/…">` saldría vacía en la captura. Mismo truco que el
  // modal de avalúo.
  useEffect(() => {
    let alive = true
    fetch('/img/logo-text-dark.png')
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader()
        reader.onloadend = () => {
          if (alive) {
            setLogoBase64(reader.result as string)
          }
        }
        reader.readAsDataURL(blob)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  async function handleDownload() {
    const node = docRef.current
    if (!node || downloading) {
      return
    }
    setDownloading(true)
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
        // Franjas del alto de una página, una página por franja.
        const sliceHeightPx = Math.floor(pageH / ratio)
        let rendered = 0
        let first = true
        while (rendered < canvas.height) {
          const sliceHeight = Math.min(sliceHeightPx, canvas.height - rendered)
          const slice = document.createElement('canvas')
          slice.width = canvas.width
          slice.height = sliceHeight
          const ctx = slice.getContext('2d')
          if (!ctx) {
            break
          }
          ctx.drawImage(
            canvas,
            0,
            rendered,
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
            slice.toDataURL('image/png'),
            'PNG',
            0,
            0,
            pageW,
            sliceHeight * ratio,
          )
          rendered += sliceHeight
          first = false
        }
      }
      pdf.save(`comprobante-${invoice.series}-${invoice.number}.pdf`)
    } catch {
      toast.error('No se pudo generar el PDF')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Comprobante ${invoice.series}-${invoice.number}`}
      size="full"
      noPadding
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-(--color-line) p-3">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading || company === null}
            className="btn btn-copper btn-sm gap-1.5"
          >
            {downloading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            Descargar PDF
          </button>

          {company !== null &&
            company.legalName === null &&
            company.taxId === null && (
              <span className="text-xs text-(--color-rust)">
                Faltan los datos del negocio — cargalos en Configuración.
              </span>
            )}
        </div>

        <div className="min-h-0 flex-1 overflow-auto bg-(--color-surface-2) p-4">
          {company === null ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-(--color-ink-soft)">
              <Loader2 size={14} className="animate-spin" /> Cargando…
            </div>
          ) : (
            <div className="mx-auto w-fit" ref={docRef}>
              <InvoiceDocument
                invoice={invoice}
                quote={quote}
                company={company}
                logoBase64={logoBase64}
              />
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
