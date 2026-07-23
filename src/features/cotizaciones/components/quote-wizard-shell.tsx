'use client'

import { useState } from 'react'
import { ClipboardList, SlidersHorizontal } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'

/**
 * Cascarón presentacional del wizard de cotizaciones.
 *
 * - **Desktop (`lg`+)**: 3 zonas — configuración (izq) · formulario + guardar
 *   (centro) · tabs de datos (der).
 * - **Mobile**: el centro es la vista principal; dos botones abren sendos
 *   `Drawer` con la configuración (izq) y los datos (der).
 *
 * No es dueño de ningún estado del formulario: recibe los tres bloques ya
 * construidos por cada wizard (USA/China) y solo los ubica. Renderiza `config`
 * y `data` dos veces (columna desktop + drawer mobile); es seguro porque todo
 * el estado vive levantado en el wizard.
 */
export function QuoteWizardShell({
  config,
  center,
  data,
  configTitle = 'Configuración de la cotización',
  dataTitle = 'Datos de la cotización',
}: {
  config: React.ReactNode
  center: React.ReactNode
  data: React.ReactNode
  configTitle?: string
  dataTitle?: string
}) {
  const [configOpen, setConfigOpen] = useState(false)
  const [dataOpen, setDataOpen] = useState(false)

  return (
    <>
      {/* ── Desktop: 3 zonas ─────────────────────────────────────────────── */}
      <div className="hidden items-start gap-6 lg:grid lg:grid-cols-12">
        <aside className="xl:col-span-2">{config}</aside>
        <main className="min-w-0 space-y-4 xl:col-span-7">{center}</main>
        <aside className="xl:col-span-3">{data}</aside>
      </div>

      {/* ── Mobile: centro + accesos a los drawers ───────────────────────── */}
      <div className="lg:hidden">
        <div className="mb-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="btn btn-secondary flex-1 gap-1.5"
          >
            <SlidersHorizontal size={15} />
            Configuración
          </button>
          <button
            type="button"
            onClick={() => setDataOpen(true)}
            className="btn btn-secondary flex-1 gap-1.5"
          >
            <ClipboardList size={15} />
            Datos
          </button>
        </div>
        <div className="min-w-0 space-y-4">{center}</div>
      </div>

      <Drawer
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        title={configTitle}
        side="left"
        size="lg"
      >
        {config}
      </Drawer>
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
