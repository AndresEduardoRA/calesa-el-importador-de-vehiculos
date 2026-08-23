'use client'

import { useState } from 'react'
import { FileCard } from './file-card'
import { FilePreviewModal } from './file-preview-modal'
import type { LogisticsFileRow } from '../types'

const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'

/**
 * Grilla de archivos del explorador. Es el padre dueño del estado —qué archivo
 * está abierto— y `FileCard`/`FilePreviewModal` son de sola presentación, el
 * mismo reparto que usan el resto de los listados de la feature.
 *
 * `groupByType` es la hoja de un vehículo: la query ya devuelve las filas
 * ordenadas por `document_type_id`, así que las de un tipo llegan contiguas y
 * agrupar es solo recorrer. Los grupos se pintan ordenados por nombre (el orden
 * de la query es por id, que no significa nada para quien mira). Un tipo con
 * archivos suficientes para cruzar de página aparece en las dos, con su
 * encabezado — que es lo correcto: la página es la unidad, no el grupo.
 */
export function FilesGridClient({
  items,
  groupByType = false,
}: {
  items: LogisticsFileRow[]
  groupByType?: boolean
}) {
  const [selected, setSelected] = useState<LogisticsFileRow | null>(null)

  return (
    <>
      {groupByType ? (
        <div className="space-y-6">
          {groupByDocumentType(items).map((group) => (
            <section key={group.documentTypeId} className="space-y-3">
              <h3 className="kicker">
                {group.documentTypeName} · {group.files.length}
              </h3>
              <div className={GRID}>
                {group.files.map((f) => (
                  <FileCard key={f.id} file={f} onOpen={() => setSelected(f)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className={GRID}>
          {items.map((f) => (
            <FileCard key={f.id} file={f} onOpen={() => setSelected(f)} />
          ))}
        </div>
      )}

      <FilePreviewModal file={selected} onClose={() => setSelected(null)} />
    </>
  )
}

interface FileGroup {
  documentTypeId: string
  documentTypeName: string
  files: LogisticsFileRow[]
}

function groupByDocumentType(items: LogisticsFileRow[]): FileGroup[] {
  const byType = new Map<string, FileGroup>()
  for (const file of items) {
    const group = byType.get(file.documentTypeId)
    if (group) {
      group.files.push(file)
    } else {
      byType.set(file.documentTypeId, {
        documentTypeId: file.documentTypeId,
        documentTypeName: file.documentTypeName,
        files: [file],
      })
    }
  }
  return [...byType.values()].sort((a, b) =>
    a.documentTypeName.localeCompare(b.documentTypeName, 'es'),
  )
}
