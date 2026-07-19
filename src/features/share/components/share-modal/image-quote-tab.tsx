'use client'

import type { RefObject } from 'react'
import { Loader2, Image as ImageIcon, Download, Plus } from 'lucide-react'
import type { QuoteExportData } from '../../quote-export'

export function ImageQuoteTab({
  imageRef,
  ExportTemplate,
  exportData,
  logoBase64,
  copyImg,
  copying,
  handleDownloadImage,
  downloading,
  vehicleId,
  onClose,
}: {
  imageRef: RefObject<HTMLDivElement | null>
  ExportTemplate: React.ComponentType<{ data: QuoteExportData }>
  exportData: QuoteExportData
  logoBase64: string | null
  copyImg: () => void
  copying: boolean
  handleDownloadImage: () => void
  downloading: boolean
  vehicleId: string | undefined
  onClose: () => void
}) {
  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-(--color-line)">
        <div ref={imageRef} className="inline-block">
          <ExportTemplate data={{ ...exportData, logoUrl: logoBase64 }} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copyImg}
          disabled={copying}
          className="btn btn-primary btn-sm flex-1"
        >
          {copying ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <ImageIcon size={13} />
          )}
          Copiar al portapapeles
        </button>
        <button
          type="button"
          onClick={handleDownloadImage}
          disabled={downloading}
          className="btn btn-ghost btn-sm flex-1"
        >
          {downloading ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Download size={13} />
          )}
          Descargar imagen
        </button>
      </div>
      {vehicleId && (
        <a
          href={`/cotizaciones/nuevo?vehicle_id=${vehicleId}`}
          className="btn btn-ghost btn-sm w-full justify-center gap-1"
          onClick={onClose}
        >
          <Plus size={13} /> Nueva cotización
        </a>
      )}
    </>
  )
}
