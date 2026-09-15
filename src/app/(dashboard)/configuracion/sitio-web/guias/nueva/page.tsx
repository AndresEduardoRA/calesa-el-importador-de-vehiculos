import { requireRole } from '@/features/auth/lib/auth'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { ArticleForm } from '@/features/configuracion/components/guias'
import { getWebArticleFormOptions } from '@/features/configuracion/queries/web-articles'

export const dynamic = 'force-dynamic'

export default async function NuevaGuiaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requireRole('admin', 'owner')

  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])

  const { authorOptions, authorsById, categoryOptions, categoriesById } =
    await getWebArticleFormOptions()

  return (
    <ArticleForm
      article={null}
      authorOptions={authorOptions}
      authorsById={authorsById}
      categoryOptions={categoryOptions}
      categoriesById={categoriesById}
      returnTo={returnTo}
    />
  )
}
