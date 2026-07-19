'use client'

export function ImageModeSwitcher({
  imageMode,
  setImageMode,
}: {
  imageMode: 'cotizacion' | 'fotos' | 'social'
  setImageMode: (mode: 'cotizacion' | 'fotos' | 'social') => void
}) {
  return (
    <div className="flex gap-1 rounded-lg bg-(--color-surface-2) p-1">
      {(
        [
          ['cotizacion', 'Cotización'],
          ['social', 'Social'],
          ['fotos', 'Fotos'],
        ] as const
      ).map(([mode, label]) => (
        <button
          key={mode}
          type="button"
          onClick={() => setImageMode(mode)}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
            imageMode === mode
              ? 'bg-(--color-surface) text-(--color-ink) shadow-sm'
              : 'text-(--color-ink-faint) hover:text-(--color-ink-soft)'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
