'use client'

import { File, FileText, Image as ImageIcon } from 'lucide-react'
import { fmtDate } from '@/lib/dates'
import type { LogisticsFileRow } from '../types'

const STATUS_LABEL: Record<string, string> = {
  uploaded: 'Por revisar',
  approved: 'Aprobado',
  rejected: 'Rechazado',
}

/**
 * Colores por estado con variables del tema, no con `badge-pine`/`badge-copper`
 * /`badge-rust`: esas clases NO existen en `globals.css` (deuda conocida del
 * proyecto) y hoy no pintan nada. Mismo patrón que `ShipmentCard` y
 * `CustomsCard`.
 */
const STATUS_STYLE: Record<string, React.CSSProperties> = {
  uploaded: {
    color: 'var(--color-copper-dark)',
    background: 'var(--color-copper-soft)',
    borderColor: 'transparent',
  },
  approved: {
    color: 'var(--color-pine)',
    background: 'var(--color-pine-soft)',
    borderColor: 'transparent',
  },
  rejected: {
    color: 'var(--color-rust)',
    background: 'var(--color-rust-soft)',
    borderColor: 'transparent',
  },
}

/**
 * Icono por tipo de archivo. Es un icono y no una miniatura a propósito: una
 * miniatura real obligaría a firmar una URL por tarjeta al renderizar, y una
 * grilla de 24 archivos son 24 firmas que caducan en una hora aunque nadie
 * abra ninguna. La firma ocurre solo al abrir la previsualización.
 */
function FileIcon({ mimeType }: { mimeType: string | null }) {
  if (mimeType?.startsWith('image/')) {
    return <ImageIcon size={18} />
  }
  if (mimeType === 'application/pdf') {
    return <FileText size={18} />
  }
  return <File size={18} />
}

/** `1234567` → `1,2 MB`. No hay un helper de tamaños en `@/lib/utils`. */
export function fmtBytes(bytes: number | null): string {
  if (bytes == null || bytes < 0) {
    return '—'
  }
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const kb = bytes / 1024
  if (kb < 1024) {
    return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`
  }
  const mb = kb / 1024
  return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`
}

/**
 * Tarjeta de un archivo en la grilla del explorador. Presentacional: el estado
 * de "qué archivo está abierto" vive en `FilesGridClient`.
 */
export function FileCard({
  file,
  onOpen,
}: {
  file: LogisticsFileRow
  onOpen: () => void
}) {
  const label = file.filename ?? 'Archivo sin nombre'

  return (
    <button
      type="button"
      onClick={onOpen}
      title={label}
      className="card flex items-start gap-3 p-4 text-left transition-colors hover:border-(--color-copper)"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-(--color-surface-2) text-(--color-ink-faint)">
        <FileIcon mimeType={file.mimeType} />
      </span>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">
            {label}
          </p>
          <span
            className="badge shrink-0"
            style={STATUS_STYLE[file.status] ?? {}}
          >
            {STATUS_LABEL[file.status] ?? file.status}
          </span>
        </div>

        <p className="truncate text-xs text-(--color-ink-soft)">
          {file.documentTypeName}
        </p>

        <p className="text-xs text-(--color-ink-faint)">
          {fmtDate(file.createdAt)} · {fmtBytes(file.sizeBytes)}
        </p>

        {file.vehicle && (
          <p className="truncate text-xs text-(--color-ink-faint)">
            {file.vehicle.lot} — {file.vehicle.name}
          </p>
        )}
      </div>
    </button>
  )
}
