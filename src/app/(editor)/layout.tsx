import { requireProfile } from '@/features/auth/lib/auth'

/**
 * Route group del editor: pantalla completa, sin sidebar ni topbar — el lienzo
 * se queda con todo el viewport.
 *
 * El gate de `src/proxy.ts` se salta con un header de prefetch, así que la
 * autorización de verdad la hace `requireProfile()` aquí, no el proxy.
 */
export default async function EditorLayout({
  children,
}: {
  children: React.ReactNode
}) {
  await requireProfile()
  return children
}
