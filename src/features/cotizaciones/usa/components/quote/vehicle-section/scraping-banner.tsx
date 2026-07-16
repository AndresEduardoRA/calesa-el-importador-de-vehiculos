'use client'

import { ChevronRight, FileText } from 'lucide-react'

/** Banner "vehículo listo para revisar" tras un scraping exitoso. */
export function ScrapingBanner({ onShow }: { onShow: () => void }) {
  return (
    <button
      type="button"
      onClick={onShow}
      className="flex w-full items-center gap-3 rounded-lg border border-(--color-copper) bg-(--color-copper)/5 px-4 py-3 text-left transition-colors hover:bg-(--color-copper)/10"
    >
      <FileText size={16} className="shrink-0 text-(--color-copper)" />
      <span className="text-sm font-medium text-(--color-copper)">
        Vehículo listo para revisar — clic para confirmar datos
      </span>
      <ChevronRight
        size={14}
        className="ml-auto shrink-0 text-(--color-copper)"
      />
    </button>
  )
}
