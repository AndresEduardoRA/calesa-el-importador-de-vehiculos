'use client'

import { RouteError } from '@/components/layout/route-error'

/**
 * Boundary de último recurso: está bajo el layout raíz pero **por encima** de
 * los layouts de `(dashboard)`, `(logistica)`, `(repuestos)` y `(editor)`, así
 * que es el único que atrapa un fallo del layout mismo —un `error.tsx` dentro
 * del route group no atrapa a su propio layout—. Sin chrome: si el layout
 * falló, el chrome no se pudo armar.
 */
export default function Error(props: Parameters<typeof RouteError>[0]) {
  return <RouteError {...props} fullScreen />
}
