import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { CategoriesScreen } from '@/features/configuracion/components/guias'
import { getWebArticleCategoriesData } from '@/features/configuracion/queries/web-article-categories'

export const dynamic = 'force-dynamic'

export default async function GuiaCategoriasPage() {
  await requireRole('admin', 'owner')

  const data = await getWebArticleCategoriesData()

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion/sitio-web/guias" label="Guías" />

      <CategoriesScreen data={data} />
    </div>
  )
}
