'use client'

import { createContext, useContext } from 'react'

/**
 * Si el cajón que contiene a este componente está abierto, para quien guarda estado en la URL y tiene que soltarlo
 * al cerrarse (`VehicleRelationsTab` y su `?rel=`). `VehicleDrawerGrid` no sabe qué hay dentro de cada cajón: sólo
 * dice si el suyo está abierto, y cada dueño decide qué limpiar.
 *
 * Fuera de un cajón vale `true`: nada se cierra, nada se limpia. Se reacciona al cambio a `false` y no al desmontaje:
 * el `Drawer` desmonta su contenido 300 ms después de cerrar, y también cuando una navegación se lleva la página, y
 * escribir la URL en ese segundo caso le pisa la navegación a un enlace de adentro (`d176ea67`).
 */
const DrawerOpenContext = createContext(true)

export const DrawerOpenProvider = DrawerOpenContext.Provider

export function useDrawerOpen(): boolean {
  return useContext(DrawerOpenContext)
}
