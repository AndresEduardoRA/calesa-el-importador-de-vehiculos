'use client'

import { RouteError } from '@/components/layout/route-error'

/**
 * Un fallo de una página de este route group se muestra DENTRO del chrome
 * (sidebar y barra siguen disponibles). Un fallo del layout no llega acá —lo
 * atrapa `app/error.tsx`—.
 */
export default function Error(props: Parameters<typeof RouteError>[0]) {
  return <RouteError {...props} />
}
