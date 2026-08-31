'use client'

import Link from 'next/link'
import { FileText } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { Modal } from '@/components/ui/modal'

const USA_VEHICLE_CTA_HREF = '/cotizaciones/nuevo?source=usa'

/**
 * Contraparte del "+" de China/Oficina para la pestaña USA: acá un vehículo
 * nunca se crea suelto, así que `?nuevo=1` no abre un formulario de alta sino
 * este modal explicativo con un CTA al cotizador (que arranca con el drawer
 * "Vehículo" y su alta manual ya abiertos vía `open_vehicle=1`).
 *
 * `history: 'replace'` (a diferencia del `push` de China/Oficina) para que
 * cerrar con X/backdrop no sume una entrada de historial extra.
 */
export function UsaNewVehicleInfoModal({
  quoteReady,
}: {
  quoteReady: boolean
}) {
  const [nuevoParam, setNuevoParam] = useUrlState('nuevo', {
    history: 'replace',
  })
  const open = nuevoParam === '1'
  const close = () => setNuevoParam(null)

  return (
    <Modal open={open} onClose={close} title="Vehículo USA" size="sm">
      <div className="space-y-4">
        <p className="text-sm text-(--color-ink)">
          Los vehículos USA no se crean por separado: se registran al armar una
          cotización, desde el paso &quot;Vehículo&quot; del cotizador.
        </p>

        {quoteReady ? (
          <Link
            href={USA_VEHICLE_CTA_HREF}
            className="btn btn-primary w-full justify-center gap-2"
          >
            <FileText size={13} /> Ir al cotizador
          </Link>
        ) : (
          <div className="space-y-1.5">
            <button
              type="button"
              disabled
              className="btn btn-primary w-full cursor-not-allowed justify-center gap-2 opacity-50"
            >
              <FileText size={13} /> Ir al cotizador
            </button>
            <p className="text-center text-xs text-(--color-ink-faint)">
              No se encontró la configuración de costos. Pide al dueño que la
              inicialice en Configuración.
            </p>
          </div>
        )}
      </div>
    </Modal>
  )
}
