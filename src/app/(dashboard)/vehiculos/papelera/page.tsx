import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { listTrashBatches } from '@/features/vehiculos/queries/trash'
import { TrashBatchList } from '@/features/vehiculos/components/trash/trash-batch-list'
import { BulkCandidatesSection } from '@/features/vehiculos/components/trash/bulk-candidates-section'

export const dynamic = 'force-dynamic'

/**
 * Lotes de la papelera (docs/papelera-vehiculos.md §11 etapa 5): qué
 * contiene cada uno, quién y cuándo lo borró, cuánto falta para la purga
 * (etapa 7) y restaurar. La RLS de `trash_batches` ya acota lo que cada rol
 * ve (admin/owner todo, un asesor sólo lo suyo) — `listTrashBatches` no
 * repite ese filtro.
 *
 * El borrado por lotes (etapa 8, §9) es sólo admin/owner (§10): asesores no
 * ven la sección.
 */
export default async function PapeleraPage() {
  await requireProfile()
  const { role } = await getPerspective()
  const canManage = role === 'admin' || role === 'owner'
  const batches = await listTrashBatches()

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Vehículos"
        title="Papelera"
        subtitle="Lo que se manda a la papelera se puede restaurar durante 30 días, con sus fotos y archivos intactos. Pasado ese plazo se purga."
        action={
          <Link href="/vehiculos" className="btn btn-ghost btn-sm">
            Volver al inventario
          </Link>
        }
      />
      {canManage && <BulkCandidatesSection />}
      {batches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-10 text-center text-sm text-ink-soft">
          <Trash2 className="mx-auto mb-2 text-ink-faint" size={28} />
          La papelera está vacía.
        </div>
      ) : (
        <TrashBatchList batches={batches} />
      )}
    </div>
  )
}
