'use client'

import dynamic from 'next/dynamic'
import { Loader2 } from 'lucide-react'
import type { Port } from '@/types/database'

// MapLibre toca `window` al importarse: nunca se renderiza en servidor,
// igual que EditorCanvas en share/editor/components/share-editor.tsx.
const PuertosScreen = dynamic(
  () => import('./puertos/puertos-screen').then((m) => m.PuertosScreen),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[520px] items-center justify-center rounded-xl border border-(--color-line) text-sm text-(--color-ink-faint)">
        <Loader2 size={16} className="mr-2 animate-spin" /> Cargando mapa…
      </div>
    ),
  },
)

export function PuertosLoader(props: {
  userId: string
  initialPorts: Port[]
  initialCountry: string | null
  globalDefaultCountry: string | null
  personalDefaultCountry: string | null
  canSetGlobalDefault: boolean
}) {
  return <PuertosScreen {...props} />
}
