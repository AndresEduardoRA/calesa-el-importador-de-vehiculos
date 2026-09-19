'use client'

import type {
  AuthorOption,
  CategoryOption,
} from '@/features/configuracion/queries/web-articles'
import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import type { CoverItem } from '../article-form'
import { PublicationSection } from './publication-section'
import { CoverSection } from './cover-section'
import { SlugSection } from './slug-section'
import { SeoSection } from './seo-section'
import { FileStatusSection } from './file-status-section'

interface SettingsPanelProps {
  saving: boolean

  status: PublicationStatus
  publishedAt: string | null
  onUnpublish: () => void
  unpublishing: boolean

  coverItem: CoverItem | null
  coverError: string | null
  onCoverFile: (file: File) => void
  onRemoveCover: () => void

  slug: string
  slugLocked: boolean
  onSlugChange: (value: string) => void
  onSuggestSlug: () => void
  canSuggestSlug: boolean

  categoryId: string
  categoryOptions: CategoryOption[]
  categoryIsRetired: boolean
  onCategoryChange: (value: string) => void

  authorId: string
  authorOptions: AuthorOption[]
  hasAnyAuthorOption: boolean
  authorStale: AuthorOption | null
  onAuthorChange: (value: string) => void

  /** Enlaces del panel a otras pantallas (Equipo, Categorías) — pasan por el
   * mismo confirm de cambios sin guardar que "Volver"/"Cancelar"
   * (`guias-plan.md` §6 caso 2). */
  onNavigateAway: (href: string) => void

  title: string
  excerpt: string
  seoTitle: string
  onSeoTitleChange: (value: string) => void
  seoDescription: string
  onSeoDescriptionChange: (value: string) => void

  wordCount: number
  minutes: number
  updatedAt: string | null
  isNew: boolean
}

/**
 * Las cinco secciones del mockup, en su orden: Publicación, Portada,
 * Dirección, SEO, Estado del archivo (`guias-plan.md` §3.a, §3.c). Sin
 * chrome propio — quien lo usa decide el contenedor: `article-form.tsx` lo
 * monta dos veces, igual que `FilterShell` con su `panel` (`filter-shell.tsx`
 * `:128`, `:178`, `:306`), una vez dentro de un `<aside>` (`hidden lg:flex`)
 * y otra dentro de la hoja inferior del teléfono (commit 8, §7) — las dos
 * atadas al mismo estado por props, nunca montadas visibles a la vez.
 */
export function SettingsPanel({
  saving,
  status,
  publishedAt,
  onUnpublish,
  unpublishing,
  coverItem,
  coverError,
  onCoverFile,
  onRemoveCover,
  slug,
  slugLocked,
  onSlugChange,
  onSuggestSlug,
  canSuggestSlug,
  categoryId,
  categoryOptions,
  categoryIsRetired,
  onCategoryChange,
  authorId,
  authorOptions,
  hasAnyAuthorOption,
  authorStale,
  onAuthorChange,
  onNavigateAway,
  title,
  excerpt,
  seoTitle,
  onSeoTitleChange,
  seoDescription,
  onSeoDescriptionChange,
  wordCount,
  minutes,
  updatedAt,
  isNew,
}: SettingsPanelProps) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PublicationSection
        status={status}
        publishedAt={publishedAt}
        onUnpublish={onUnpublish}
        unpublishing={unpublishing}
        categoryId={categoryId}
        categoryOptions={categoryOptions}
        categoryIsRetired={categoryIsRetired}
        onCategoryChange={onCategoryChange}
        authorId={authorId}
        authorOptions={authorOptions}
        hasAnyAuthorOption={hasAnyAuthorOption}
        authorStale={authorStale}
        onAuthorChange={onAuthorChange}
        onNavigateAway={onNavigateAway}
        saving={saving}
      />

      <CoverSection
        saving={saving}
        coverItem={coverItem}
        coverError={coverError}
        onFile={onCoverFile}
        onRemoveCover={onRemoveCover}
      />

      <SlugSection
        slug={slug}
        slugLocked={slugLocked}
        onSlugChange={onSlugChange}
        onSuggestSlug={onSuggestSlug}
        canSuggestSlug={canSuggestSlug}
        saving={saving}
      />

      <SeoSection
        title={title}
        seoTitle={seoTitle}
        onSeoTitleChange={onSeoTitleChange}
        excerpt={excerpt}
        seoDescription={seoDescription}
        onSeoDescriptionChange={onSeoDescriptionChange}
        saving={saving}
      />

      <FileStatusSection
        wordCount={wordCount}
        minutes={minutes}
        updatedAt={updatedAt}
        publishedAt={publishedAt}
        isNew={isNew}
      />
    </div>
  )
}
