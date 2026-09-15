import { notFound } from 'next/navigation'
import { requireRole } from '@/features/auth/lib/auth'
import { RETURN_TO_PARAM, sanitizeReturnTo } from '@/lib/return-to'
import { ArticleForm } from '@/features/configuracion/components/guias'
import {
  getWebArticleById,
  getWebArticleFormOptions,
} from '@/features/configuracion/queries/web-articles'

export const dynamic = 'force-dynamic'

export default async function EditarGuiaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requireRole('admin', 'owner')

  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp[RETURN_TO_PARAM])

  const article = await getWebArticleById(id)
  if (!article) {
    notFound()
  }

  const { authorOptions, authorsById, categoryOptions, categoriesById } =
    await getWebArticleFormOptions(article.author_id)

  return (
    <ArticleForm
      article={article}
      authorOptions={authorOptions}
      authorsById={authorsById}
      categoryOptions={categoryOptions}
      categoriesById={categoriesById}
      returnTo={returnTo}
    />
  )
}
