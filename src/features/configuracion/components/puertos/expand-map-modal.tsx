'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, ChevronLeft, Loader2, Pentagon, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { updatePort } from '@/features/configuracion/actions/port-actions'
import {
  parseArea,
  type PortFeature,
} from '@/features/configuracion/lib/port-area'
import type { CountryGeography } from '@/features/configuracion/lib/map-geography'
import {
  AreaEditor,
  type AreaEditorHandle,
} from '@/features/configuracion/components/puertos/area-editor'
import type { Json, Port } from '@/types/database'

interface ExpandMapModalProps {
  open: boolean
  onClose: () => void
  countryGeo: CountryGeography | null
  activeCountry: string
  ports: readonly Port[]
  initialSelectedPortId: string | null
  onPortUpdated: (port: Port) => void
}

/**
 * "Ampliar mapa" (§2.f/§6.f del plan): el mismo mapa político en grande, con
 * el editor de áreas — desde este tramo, el ÚNICO lugar donde se edita una.
 * El panel derecho es la lista de puertos del país activo; al seleccionar
 * uno, se reemplaza por el editor de su área.
 */
export function ExpandMapModal({
  open,
  onClose,
  countryGeo,
  activeCountry,
  ports,
  initialSelectedPortId,
  onPortUpdated,
}: ExpandMapModalProps) {
  const editorRef = useRef<AreaEditorHandle>(null)
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedPortId,
  )
  const [pendingArea, setPendingArea] = useState<PortFeature | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [saving, setSaving] = useState(false)

  // Reinicia la selección al abrir — ajustado durante el render (patrón de
  // React para "derivar" estado de una prop) en vez de en un efecto, para no
  // encadenar un segundo render de más.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setSelectedId(initialSelectedPortId)
    }
  }

  const selectedPort = ports.find((p) => p.id === selectedId) ?? null

  const [prevSelectedId, setPrevSelectedId] = useState(selectedId)
  if (selectedId !== prevSelectedId) {
    setPrevSelectedId(selectedId)
    setPendingArea(selectedPort ? parseArea(selectedPort.area) : null)
    setDrawing(false)
  }

  function selectPort(port: Port) {
    setSelectedId(port.id)
  }

  function backToList() {
    editorRef.current?.cancelDrawingZone()
    setDrawing(false)
    setSelectedId(null)
  }

  function startDrawing() {
    editorRef.current?.startDrawingZone()
    setDrawing(true)
  }

  function cancelDrawing() {
    editorRef.current?.cancelDrawingZone()
    setDrawing(false)
  }

  async function handleSave() {
    if (!selectedPort) {
      return
    }
    setSaving(true)
    const res = await updatePort(selectedPort.id, {
      area: (pendingArea as unknown as Json) ?? null,
    })
    setSaving(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success('Área guardada')
    onPortUpdated({
      ...selectedPort,
      area: (pendingArea as unknown as Json) ?? null,
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Ampliar mapa" size="full">
      <div className="grid h-full grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <AreaEditor
          ref={editorRef}
          countryGeo={countryGeo}
          ports={ports}
          selectedPortId={selectedId}
          onSelectPort={selectPort}
          onAreaDrawn={(feature) => {
            setPendingArea(feature)
            setDrawing(false)
          }}
        />

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {!selectedPort ? (
            <div className="rounded-xl border border-(--color-line)">
              <div className="border-b border-(--color-line) bg-(--color-surface-2) px-4 py-2.5">
                <p className="text-sm font-semibold">
                  Puertos de {activeCountry}
                </p>
              </div>
              <ul className="divide-y divide-(--color-line)">
                {ports.map((port) => (
                  <li key={port.id}>
                    <button
                      type="button"
                      onClick={() => selectPort(port)}
                      className="flex min-h-11 w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-(--color-surface-2)"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: port.color }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {port.name}
                        </span>
                        <span className="block truncate text-xs text-(--color-ink-soft)">
                          {port.code ?? '—'}
                          {parseArea(port.area) ? ' · con área definida' : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
                {ports.length === 0 && (
                  <li className="px-4 py-6 text-center text-sm text-(--color-ink-faint)">
                    No hay puertos en {activeCountry}.
                  </li>
                )}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl border border-(--color-line) p-4 space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={backToList}
                  className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
                >
                  <ChevronLeft size={14} /> Volver a la lista
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ background: selectedPort.color }}
                />
                <p className="min-w-0 flex-1 truncate font-semibold">
                  {selectedPort.name}
                </p>
              </div>

              {drawing ? (
                <div className="space-y-2">
                  <p className="text-xs text-(--color-copper) animate-pulse">
                    Dibuja la zona (doble clic para cerrar)…
                  </p>
                  <button
                    type="button"
                    onClick={cancelDrawing}
                    className="btn btn-ghost btn-sm min-h-11 md:min-h-0 w-full justify-center"
                  >
                    <X size={13} /> Cancelar zona
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={startDrawing}
                    className="btn btn-ghost btn-sm min-h-11 md:min-h-0"
                  >
                    <Pentagon size={14} />
                    {pendingArea ? 'Re-dibujar zona' : 'Dibujar zona'}
                  </button>
                  {pendingArea && (
                    <>
                      <span className="flex items-center gap-1 text-xs text-(--color-pine)">
                        <Check size={12} /> Zona guardada
                      </span>
                      <button
                        type="button"
                        onClick={() => setPendingArea(null)}
                        className="btn btn-ghost btn-sm min-h-11 md:min-h-0 text-xs text-(--color-rust-ink)"
                      >
                        <X size={12} /> Quitar zona
                      </button>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleSave}
                disabled={saving || drawing}
                className="btn btn-copper min-h-11 w-full justify-center"
              >
                {saving ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Check size={15} />
                )}
                Guardar
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
