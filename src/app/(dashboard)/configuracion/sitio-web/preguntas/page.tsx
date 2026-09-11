import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PreguntasScreen } from '@/features/configuracion/components/preguntas'
import { getWebFaqs } from '@/features/configuracion/queries/web-faqs'

export const dynamic = 'force-dynamic'

export default async function PreguntasPage() {
  await requireRole('admin', 'owner')

  const data = await getWebFaqs()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion/sitio-web" label="Sitio web" />

      <PreguntasScreen data={data} />
    </div>
  )
}
