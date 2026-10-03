import { getProjectCosts } from '../../queries/project-costs'
import type { SelectOption } from '../../types'
import { ProjectCostsSection } from './project-costs-section'

/**
 * Lee los costos de **un** proyecto y dibuja su sección. Es un Server Component
 * asíncrono pensado para ir **dentro de un `<Suspense>`**: la hoja de repuestos no
 * espera a las compras, los pagos y el margen (cinco lecturas más), así que la
 * sección no alarga la carga de lo que ya se podía ver; llega después, por
 * streaming.
 *
 * Sin `parts.cost.read` `getProjectCosts` devuelve `null` sin leer nada y esto no
 * dibuja nada (la página tampoco lo monta: es la segunda línea, la primera es la
 * RLS de la base).
 */
export async function ProjectCostsLoader({
  projectId,
  itemOptions,
  canWrite,
}: {
  projectId: string
  /** Los repuestos del proyecto, para ligar una compra a uno. */
  itemOptions: SelectOption[]
  canWrite: boolean
}) {
  const costs = await getProjectCosts(projectId)
  if (!costs) {
    return null
  }
  return (
    <ProjectCostsSection
      projectId={projectId}
      costs={costs}
      itemOptions={itemOptions}
      canWrite={canWrite}
    />
  )
}
