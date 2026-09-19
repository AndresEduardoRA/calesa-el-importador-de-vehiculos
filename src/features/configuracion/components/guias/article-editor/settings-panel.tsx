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
  onCategoryChange: (value: string) => void

  authorId: string
  authorOptions: AuthorOption[]
  hasAnyAuthorOption: boolean
  onAuthorChange: (value: string) => void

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
 * `<aside>` con las cinco secciones del mockup, en su orden: Publicación,
 * Portada, Dirección, SEO, Estado del archivo (`guias-plan.md` §3.a, §3.c).
 * Por debajo de `lg` queda apilado debajo del lienzo — la hoja inferior es
 * el commit 8.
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
  onCategoryChange,
  authorId,
  authorOptions,
  hasAnyAuthorOption,
  onAuthorChange,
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
    <aside className="flex w-full flex-none flex-col gap-4 border-t border-(--color-line) bg-(--color-surface) p-4 lg:w-80 lg:overflow-y-auto lg:border-t-0 lg:border-l">
      <PublicationSection
        status={status}
        publishedAt={publishedAt}
        onUnpublish={onUnpublish}
        unpublishing={unpublishing}
        categoryId={categoryId}
        categoryOptions={categoryOptions}
        onCategoryChange={onCategoryChange}
        authorId={authorId}
        authorOptions={authorOptions}
        hasAnyAuthorOption={hasAnyAuthorOption}
        onAuthorChange={onAuthorChange}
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
    </aside>
  )
}
