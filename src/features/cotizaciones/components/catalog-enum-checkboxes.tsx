'use client'

/**
 * Lista de checkboxes para un enum de catálogo (carrocería/combustible) al
 * editar una fila de `tax_vehicle_types`/`transport_rates`. Compartido por
 * `TaxModal` y `TransportRatesTable` — ambos consumidores viven en esta
 * misma feature, por eso no va en `src/components/ui`.
 */
export function CatalogEnumCheckboxGroup<T extends string>({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: readonly { value: T; label: string }[]
  selected: readonly T[]
  onChange: (next: T[]) => void
}) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-(--color-ink-soft)">
        {label}
      </p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((opt) => {
          const checked = selected.includes(opt.value)
          return (
            <label key={opt.value} className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={checked}
                onChange={() =>
                  onChange(
                    checked
                      ? selected.filter((v) => v !== opt.value)
                      : [...selected, opt.value],
                  )
                }
              />
              {opt.label}
            </label>
          )
        })}
      </div>
    </div>
  )
}
