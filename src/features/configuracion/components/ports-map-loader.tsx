'use client'

import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import type { Port } from '@/types/database'

// MapLibre toca `window` al importarse: nunca se renderiza en servidor,
// igual que EditorCanvas en share/editor/components/share-editor.tsx.
const PortsMap = dynamic(() => import('./ports-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] items-center justify-center rounded-xl border border-(--color-line) text-sm text-(--color-ink-faint)">
      <Loader2 size={16} className="mr-2 animate-spin" /> Cargando mapa…
    </div>
  ),
})

export function PortsMapLoader(props: {
  userId: string
  initialPorts: Port[]
}) {
  return <PortsMap {...props} />
}
