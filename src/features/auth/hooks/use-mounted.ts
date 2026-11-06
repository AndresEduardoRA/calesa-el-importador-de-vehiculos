import { useSyncExternalStore } from 'react'

/**
 * `false` en el servidor y en la hidratación, `true` ya montado. Los formularios de auth deshabilitan su botón hasta entonces:
 * un clic antes de que React esté hidratado dejaría que el navegador mande el `<form>` como un GET y recargara la página
 * (perdiendo lo escrito, y con un enlace de un solo uso en la URL).
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
}
