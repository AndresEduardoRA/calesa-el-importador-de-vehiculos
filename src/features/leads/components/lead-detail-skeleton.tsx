import { Card } from '@/components/ui/ui'

/**
 * Silueta del detalle de un lead (`/leads/[id]`) mientras carga: mismos
 * bloques (cabecera sticky, tabs, columna lateral) para que el layout no
 * salte al llegar la página real. Ver `loading.tsx` de esta ruta.
 */
export function LeadDetailSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      {/* Fila superior: back link + botón "Nuevo lead" */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="h-4 w-24 rounded bg-(--color-surface-2)" />
        <div className="h-9 w-32 rounded-lg bg-(--color-surface-2)" />
      </div>

      {/* Cabecera fija: identidad + acciones principales */}
      <div className="card px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <div className="h-5 w-16 rounded-full bg-(--color-surface-2)" />
              <div className="h-4 w-10 rounded bg-(--color-surface-2)" />
              <div className="h-5 w-20 rounded-full bg-(--color-surface-2)" />
            </div>
            <div className="h-8 w-64 max-w-full rounded bg-(--color-surface-2)" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-(--color-surface-2)" />
            <div className="h-9 w-9 rounded-lg bg-(--color-surface-2)" />
            <div className="h-9 w-28 rounded-lg bg-(--color-surface-2)" />
            <div className="h-9 w-20 rounded-lg bg-(--color-surface-2)" />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal: silueta de DetailTabs */}
        <div className="space-y-3 lg:col-span-2">
          <div className="mx-auto h-4 w-24 rounded bg-(--color-surface-2)" />
          <hr />
          <div className="flex gap-1 overflow-x-auto border-b border-(--color-line)">
            {Array.from({ length: 4 }, (_, i) => (
              <div
                key={i}
                className="flex flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent px-2.5 py-2.5"
              >
                <div className="h-4 w-4 rounded bg-(--color-surface-2)" />
                <div className="h-3.5 w-14 rounded bg-(--color-surface-2)" />
                <div className="h-4 w-5 rounded-full bg-(--color-surface-2)" />
              </div>
            ))}
          </div>
          <Card className="space-y-3 p-5">
            <div className="h-4 w-3/4 rounded bg-(--color-surface-2)" />
            <div className="h-4 w-full rounded bg-(--color-surface-2)" />
            <div className="h-4 w-5/6 rounded bg-(--color-surface-2)" />
            <div className="h-4 w-2/3 rounded bg-(--color-surface-2)" />
          </Card>
        </div>

        {/* Columna lateral: contacto, tags, acordeones */}
        <div className="space-y-4">
          <Card className="space-y-2 p-5">
            <div className="h-4 w-24 rounded bg-(--color-surface-2)" />
            <div className="h-4 w-40 rounded bg-(--color-surface-2)" />
          </Card>

          <Card className="space-y-2 p-5">
            <div className="h-4 w-16 rounded bg-(--color-surface-2)" />
            <div className="flex flex-wrap gap-1.5">
              <div className="h-6 w-16 rounded-full bg-(--color-surface-2)" />
              <div className="h-6 w-20 rounded-full bg-(--color-surface-2)" />
            </div>
          </Card>

          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="card overflow-hidden p-0">
              <div className="flex items-center gap-2 px-5 py-4">
                <div className="h-4 w-4 rounded bg-(--color-surface-2)" />
                <div className="h-4 w-32 rounded bg-(--color-surface-2)" />
                <div className="ml-auto h-3.5 w-3.5 rounded bg-(--color-surface-2)" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
