import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { TestimoniosScreen } from '@/features/configuracion/components/testimonios'
import { getWebTestimonialsData } from '@/features/configuracion/queries/web-testimonials'

export const dynamic = 'force-dynamic'

export default async function TestimoniosPage() {
  await requireRole('admin', 'owner')

  const data = await getWebTestimonialsData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion/sitio-web" label="Sitio web" />

      <TestimoniosScreen data={data} />
    </div>
  )
}
