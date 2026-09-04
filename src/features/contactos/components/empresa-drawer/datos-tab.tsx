import { TagPill } from '@/components/ui/tag-pill'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

const FIELD_ROWS: { label: string; key: keyof EmpresaWithCategories }[] = [
  { label: 'Ciudad', key: 'city' },
  { label: 'País', key: 'country' },
  { label: 'Dirección', key: 'address' },
  { label: 'Teléfono', key: 'phone' },
  { label: 'Email', key: 'email' },
]

export function DatosTab({
  empresa,
  categorias,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
}) {
  const names = empresa.categoryIds
    .map((id) => categorias.find((c) => c.id === id))
    .filter((c): c is ContactCategory => c != null)

  return (
    <div className="space-y-4 pt-4">
      {names.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {names.map((c) => (
            <TagPill
              key={c.id}
              tag={{ name: c.name, color: categoryColor(c.name) }}
              className="px-2 py-0.5"
            />
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-(--color-line)">
        {FIELD_ROWS.map((row, i) => (
          <div
            key={row.key}
            className={`grid grid-cols-[96px_1fr] gap-2 bg-(--color-surface-2)/40 px-3 py-2 text-[13px] ${
              i > 0 ? 'border-t border-(--color-line)' : ''
            }`}
          >
            <span className="text-(--color-ink-faint)">{row.label}</span>
            <span className="truncate">
              {(empresa[row.key] as string | null) ?? '—'}
            </span>
          </div>
        ))}
      </div>

      <div>
        <p className="kicker mb-1.5">Notas</p>
        <p className="text-sm text-(--color-ink-soft)">
          {empresa.notes ?? 'Sin notas.'}
        </p>
      </div>
    </div>
  )
}
