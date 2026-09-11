import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { GuiasScreen } from '@/features/configuracion/components/guias'
import { getWebArticlesData } from '@/features/configuracion/queries/web-articles'

export const dynamic = 'force-dynamic'

export default async function GuiasPage() {
  await requireRole('admin', 'owner')

  const data = await getWebArticlesData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion/sitio-web" label="Sitio web" />

      <GuiasScreen data={data} />
    </div>
  )
}
