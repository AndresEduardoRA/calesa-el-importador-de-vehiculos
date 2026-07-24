'use client'

import { useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'

/**
 * Cascarón presentacional del wizard de cotizaciones.
 *
 * - **Desktop (`xl`+)**: 2 zonas — central (config + formulario + guardar,
 *   fusionadas) y tabs de datos (der).
 * - **Mobile**: el centro es la vista principal (incluye la configuración
 *   fusionada); un botón abre un `Drawer` con los datos (der).
 *
 * No es dueño de ningún estado del formulario: recibe los bloques ya
 * construidos por cada wizard (USA/China) y solo los ubica. Renderiza `data`
 * dos veces (columna desktop + drawer mobile); es seguro porque todo el
 * estado vive levantado en el wizard.
 */
export function QuoteWizardShell({
  center,
  data,
  dataTitle = 'Datos de la cotización',
}: {
  center: React.ReactNode
  data: React.ReactNode
  dataTitle?: string
}) {
  const [dataOpen, setDataOpen] = useState(false)

  return (
    <>
      {/* ── Desktop: 2 zonas ─────────────────────────────────────────────── */}
      <div className="hidden items-start gap-4 xl:grid xl:grid-cols-12">
        <main className="xl:col-span-9 min-w-0 space-y-4">{center}</main>
        <aside className="xl:col-span-3">{data}</aside>
      </div>

      {/* ── Mobile: centro + acceso al drawer de datos ───────────────────── */}
      <div className="xl:hidden">
        <div className="mb-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDataOpen(true)}
            className="btn btn-secondary w-full gap-1.5"
          >
            <ClipboardList size={15} />
            Datos
          </button>
        </div>
        <div className="min-w-0 space-y-4">{center}</div>
      </div>

      <Drawer
        open={dataOpen}
        onClose={() => setDataOpen(false)}
        title={dataTitle}
        side="right"
        size="lg"
      >
        {data}
      </Drawer>
    </>
  )
}
