import { LeadDetailSkeleton } from '@/features/leads/components/lead-detail-skeleton'

/**
 * `page.tsx` de esta ruta es un Server Component `async` que espera datos
 * antes de devolver JSX — sin este archivo Next reutiliza el boundary del
 * segmento padre (`leads/loading.tsx`, la silueta de LISTADO) mientras
 * carga el detalle. Ver `lead-detail-skeleton.tsx`.
 */
export default function LeadDetailLoading() {
  return (
    <div className="section space-y-6">
      <LeadDetailSkeleton />
    </div>
  )
}
