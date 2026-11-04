'use client'

import type { RefObject } from 'react'
import { Loader2, Image as ImageIcon, Download, Plus } from 'lucide-react'
import type { QuoteExportData } from '../../quote-export'
import { ExportCards } from './export-cards'

export function ImageQuoteTab({
  imageRef,
  ExportTemplate,
  exports,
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
  /** Las tarjetas de la imagen: una, o las dos de una pareja (la primera arriba). */
  exports: readonly QuoteExportData[]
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
          <ExportCards
            ExportTemplate={ExportTemplate}
            exports={exports}
            logoUrl={logoBase64}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={copyImg}
          disabled={copying}
          className="btn btn-primary flex-1"
          title="Copiar al portapapeles"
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
          className="btn btn-ghost"
          title="Descargar imagen"
        >
          {downloading ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <Download size={13} />
          )}
        </button>
        {vehicleId && (
          <a
            href={`/cotizaciones/nuevo?vehicle_id=${vehicleId}`}
            className="btn btn-ghost justify-center gap-1"
            onClick={onClose}
            title="Nueva cotización"
          >
            <Plus size={13} />
          </a>
        )}
      </div>
    </>
  )
}
