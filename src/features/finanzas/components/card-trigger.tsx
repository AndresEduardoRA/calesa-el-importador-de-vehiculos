'use client'

import { useUrlState } from '@/hooks/use-url-state'
import { PANEL_PARAM } from '@/features/dashboard/components/section-drawer'

/**
 * El disparador de la tarjeta entera: un botón transparente que la cubre y
 * abre su `SectionDrawer`.
 *
 * Reusa el **mecanismo** del panel (`PANEL_PARAM` + `useUrlState`, así Back
 * cierra el drawer en vez de salir de la página) pero no `SectionDrawerButton`,
 * que es un botón chico con etiqueta visible. Acá la superficie de disparo es
 * la tarjeta completa, que es lo que pide el mockup de finanzas.
 *
 * **Por qué un overlay absoluto y no un `<button>` envolviendo la tarjeta:**
 * anidar interactivos no es HTML válido, y las tarjetas llevan adentro el "?"
 * que abre su propio modal. Con el overlay hay un solo `<button>` en el flujo
 * normal; el "?" se sube por encima con `relative z-20` desde `FinanceCard` y
 * queda clickeable sin anidarse. El precio es que no se puede seleccionar el
 * texto de la tarjeta — son cifras y barras, no texto para copiar.
 */
export function FinanceCardTrigger({
  panelId,
  label,
}: {
  panelId: string
  label: string
}) {
  const [, setOpen] = useUrlState(PANEL_PARAM, { history: 'push' })

  return (
    <button
      type="button"
      onClick={() => setOpen(panelId)}
      aria-label={label}
      className="absolute inset-0 z-10 rounded-2xl focus-visible:ring-2 focus-visible:ring-(--color-copper) focus-visible:outline-none"
    />
  )
}
