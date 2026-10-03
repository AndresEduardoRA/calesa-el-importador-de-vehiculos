import type { ProjectCosts, SelectOption } from '../../types'
import { MarginPanel } from './margin-panel'
import { PaymentsPanel } from './payments-panel'
import { PurchasesPanel } from './purchases-panel'

/**
 * La sección «Compras y pagos» del detalle de un proyecto: el margen por moneda,
 * las compras del vehículo y los pagos del cliente.
 *
 * **Sólo se monta con `parts.cost.read`**: la página no la dibuja ni pide sus
 * datos sin esa clave, y aunque lo hiciera la base no devolvería un costo (RLS de
 * las dos tablas y `part_projects_margin` con 42501). Escribir (registrar, editar,
 * borrar) pide además `parts.cost.write`; sin ella, todo es de sólo lectura.
 *
 * Server Component: sólo los dos paneles que guardan son de cliente.
 */
export function ProjectCostsSection({
  projectId,
  costs,
  itemOptions,
  canWrite,
}: {
  projectId: string
  costs: ProjectCosts
  /** Los repuestos del proyecto, para ligar una compra a uno. */
  itemOptions: SelectOption[]
  canWrite: boolean
}) {
  return (
    <section
      aria-labelledby="costos-titulo"
      data-costs-section
      className="min-w-0 space-y-4"
    >
      <h2 id="costos-titulo" className="m-0 text-lg font-bold">
        Compras y pagos
      </h2>

      {costs.truncated && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
        >
          Este proyecto tiene más compras o pagos de los que se pueden mostrar
          de una vez: los totales de abajo pueden no incluirlos todos.
        </p>
      )}

      <MarginPanel rows={costs.margin} rate={costs.exchangeRate} />

      <div className="space-y-2">
        <h3 className="m-0 text-sm font-semibold">Compras realizadas</h3>
        <PurchasesPanel
          projectId={projectId}
          purchases={costs.purchases}
          supplierOptions={costs.supplierOptions}
          itemOptions={itemOptions}
          canEdit={canWrite}
          rate={costs.exchangeRate}
        />
      </div>

      <div className="space-y-2">
        <h3 className="m-0 text-sm font-semibold">Pagos del cliente</h3>
        <PaymentsPanel
          projectId={projectId}
          payments={costs.payments}
          canEdit={canWrite}
          rate={costs.exchangeRate}
        />
      </div>
    </section>
  )
}
