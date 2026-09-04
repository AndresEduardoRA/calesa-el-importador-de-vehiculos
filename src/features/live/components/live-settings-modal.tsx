'use client'

import { Modal } from '@/components/ui/modal'
import { Switch } from '@/components/ui/switch'
import { useLiveCameraStore } from '@/lib/layout/live-camera-store'

export type Corner = 'tl' | 'tr' | 'bl' | 'br'

const CORNERS: { key: Corner; label: string }[] = [
  { key: 'tl', label: '↖ Arriba izq.' },
  { key: 'tr', label: '↗ Arriba der.' },
  { key: 'bl', label: '↙ Abajo izq.' },
  { key: 'br', label: '↘ Abajo der.' },
]

// Todo lo que antes vivía dentro de la ventana flotante de la cámara:
// selección de dispositivo + los interruptores de "escenografía" (qué se
// pinta alrededor de la ventana/dentro de ella). El store es global, así que
// este modal lee/escribe `useLiveCameraStore()` directamente — sin prop
// drilling desde `LiveCameraOverlay` — salvo `onPickCorner`, que sí llega por
// prop porque necesita medir el tamaño real del DOM de la ventana (`boxRef`),
// algo que no le corresponde al store.
export function LiveSettingsModal({
  open,
  onClose,
  onPickCorner,
}: {
  open: boolean
  onClose: () => void
  onPickCorner: (corner: Corner) => void
}) {
  const {
    cameras,
    mics,
    camDeviceId,
    micDeviceId,
    setCamDevice,
    setMicDevice,
    showMarketing,
    showParticles,
    showRouteAnimation,
    setShowMarketing,
    setShowParticles,
    setShowRouteAnimation,
  } = useLiveCameraStore()

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración del modo live"
      subtitle="Todo lo que antes vivía dentro de la ventana flotante."
      size="md"
    >
      <div className="space-y-6">
        <div>
          <div className="mb-3 flex items-center gap-2">
            <span className="text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
              Dispositivos
            </span>
            <span className="h-px flex-1 bg-(--color-line)" />
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)">
                Cámara
              </label>
              <select
                value={camDeviceId ?? ''}
                onChange={(e) => setCamDevice(e.target.value)}
                aria-label="Seleccionar cámara"
                className="h-10 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2.5 text-sm"
              >
                <option value="">Cámara (predeterminada)</option>
                {cameras.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Cámara ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-(--color-ink-soft)">
                Micrófono
              </label>
              <select
                value={micDeviceId ?? ''}
                onChange={(e) => setMicDevice(e.target.value)}
                aria-label="Seleccionar micrófono"
                className="h-10 w-full rounded-md border border-(--color-line) bg-(--color-surface) px-2.5 text-sm"
              >
                <option value="">Micrófono (predeterminado)</option>
                {mics.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Micrófono ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-center gap-2">
            <span className="text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
              Ventana
            </span>
            <span className="h-px flex-1 bg-(--color-line)" />
          </div>
          <div className="flex gap-1.5">
            {CORNERS.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => onPickCorner(c.key)}
                className="h-9 flex-1 rounded-md border border-(--color-line) text-xs text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2)"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-3 flex items-center gap-2">
            <span className="text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
              Escenografía
            </span>
            <span className="h-px flex-1 bg-(--color-line)" />
          </div>
          <div className="flex flex-col gap-1">
            <Switch
              checked={showMarketing}
              onChange={setShowMarketing}
              label="Nombre y redes bajo el teléfono"
              hint="Apagado: la ventana queda solo cámara + teléfono."
              className="w-full rounded-md px-1 py-2 hover:bg-(--color-surface-2)"
            />
            <Switch
              checked={showParticles}
              onChange={setShowParticles}
              label="Brillos de fondo"
              hint="Partículas sutiles que dan movimiento sin tapar nada."
              className="w-full rounded-md px-1 py-2 hover:bg-(--color-surface-2)"
            />
            <Switch
              checked={showRouteAnimation}
              onChange={setShowRouteAnimation}
              label="Animación de la ruta de importación"
              hint="Loop de 18 s abajo a la derecha: subasta → barco → aduana → entrega."
              className="w-full rounded-md px-1 py-2 hover:bg-(--color-surface-2)"
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}
