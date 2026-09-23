'use client'

/**
 * Pila compartida por overlays que viven en portals (`Modal`, `Drawer` y los
 * overlays que se registran como modal, como PhotoSwipe). El último montado es
 * el único que puede reaccionar a Escape.
 *
 * Antes `Drawer` solo preguntaba si existía *algún* modal. Eso resolvía un
 * modal abierto encima de un drawer, pero no la dirección inversa: un selector
 * en drawer abierto desde un modal dejaba al modal de abajo como dueño de
 * Escape. La pila conserva el orden real sin acoplar los dos componentes.
 */
const openOverlayIds: string[] = []

export function registerOpenOverlay(id: string): void {
  const previous = openOverlayIds.indexOf(id)
  if (previous !== -1) {
    openOverlayIds.splice(previous, 1)
  }
  openOverlayIds.push(id)
}

export function unregisterOpenOverlay(id: string): void {
  const index = openOverlayIds.indexOf(id)
  if (index !== -1) {
    openOverlayIds.splice(index, 1)
  }
}

export function isTopmostOverlay(id: string): boolean {
  return openOverlayIds[openOverlayIds.length - 1] === id
}
