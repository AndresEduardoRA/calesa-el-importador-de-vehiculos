import {
  type SeoLengthTone,
  seoLengthTone,
  serpDescription,
  serpTitle,
} from '@/features/configuracion/lib/web-articles-editor'
import { WEB_PUBLICA_URL } from '@/features/configuracion/lib/web-publica-url'

const SEO_TITLE_MAX = 60
const SEO_DESCRIPTION_MAX = 158

const TONE_CLASS: Record<SeoLengthTone, string> = {
  default: 'text-(--color-ink-faint)',
  warning: 'text-(--color-amber-ink)',
  danger: 'text-(--color-rust-ink)',
}

interface SeoSectionProps {
  title: string
  seoTitle: string
  onSeoTitleChange: (value: string) => void
  excerpt: string
  seoDescription: string
  onSeoDescriptionChange: (value: string) => void
  saving: boolean
}

/**
 * Espeja lo que el sitio emite (`page.tsx:34-35` dentro de la plantilla de
 * `layout.tsx:32`), no lo que dibuja el mockup — `serpTitle`/
 * `serpDescription`/`seoLengthTone` vienen de `web-articles-editor.ts`, que
 * fija esa paridad con un test (`guias-plan.md` §4.f).
 */
export function SeoSection({
  title,
  seoTitle,
  onSeoTitleChange,
  excerpt,
  seoDescription,
  onSeoDescriptionChange,
  saving,
}: SeoSectionProps) {
  const effectiveTitle = seoTitle.trim() || title.trim()
  const effectiveDescriptionLength = (seoDescription.trim() || excerpt.trim())
    .length
  const shownTitle = serpTitle(title, seoTitle)
  const shownDescription =
    serpDescription(excerpt, seoDescription) ??
    'Sin descripción: Google elige un fragmento del cuerpo.'
  const host = WEB_PUBLICA_URL
    ? WEB_PUBLICA_URL.replace(/^https?:\/\//, '')
    : 'elimportadordevehiculos.com'

  return (
    <section className="flex flex-col gap-3 border-t border-(--color-line) pt-4">
      <p className="label mb-0">SEO</p>

      <div className="rounded-lg border border-(--color-line) bg-(--color-surface) p-3">
        <p className="m-0 font-mono text-[10.5px] text-(--color-ink-faint)">
          {host} › guias
        </p>
        <p className="m-0 mt-0.5 truncate text-[15px] leading-tight text-(--color-copper-ink)">
          {shownTitle}
        </p>
        <p className="m-0 mt-1 text-xs leading-snug text-(--color-ink-soft)">
          {shownDescription}
        </p>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="label mb-0">Título</label>
          <span
            className={`font-mono text-[10.5px] ${TONE_CLASS[seoLengthTone(effectiveTitle.length, SEO_TITLE_MAX)]}`}
          >
            {effectiveTitle.length} / {SEO_TITLE_MAX}
          </span>
        </div>
        <input
          className="input h-11 lg:h-auto"
          value={seoTitle}
          onChange={(e) => onSeoTitleChange(e.target.value)}
          placeholder="Si queda vacío usa el título de la guía"
          disabled={saving}
        />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="label mb-0">Descripción</label>
          <span
            className={`font-mono text-[10.5px] ${TONE_CLASS[seoLengthTone(effectiveDescriptionLength, SEO_DESCRIPTION_MAX)]}`}
          >
            {effectiveDescriptionLength} / {SEO_DESCRIPTION_MAX}
          </span>
        </div>
        <textarea
          className="input"
          rows={3}
          value={seoDescription}
          onChange={(e) => onSeoDescriptionChange(e.target.value)}
          placeholder="Si queda vacía usa la bajada"
          disabled={saving}
        />
      </div>
    </section>
  )
}
