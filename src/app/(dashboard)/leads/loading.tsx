import { PageHeader } from '@/components/ui/ui'
import { LeadListSkeleton } from '@/features/leads/components/lead-list-skeleton'

/**
 * `page.tsx` de esta ruta es un Server Component `async` que espera datos
 * antes de devolver JSX — sin este archivo Next no envuelve la ruta en
 * `<Suspense>` y la carga inicial se ve como pantalla en blanco.
 */
export default function LeadsLoading() {
  return (
    <div className="section space-y-6">
      <PageHeader
        title="Gestión de Leads"
        subtitle="Gestiona tus prospectos, clientes y oportunidades de venta."
      />
      <LeadListSkeleton />
    </div>
  )
}
