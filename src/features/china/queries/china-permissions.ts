import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { ChinaPermissions } from '../types'

/**
 * Permisos de la sección China, de la puerta única del frontend (`getEffectivePermissions()`, ya
 * intersectada con la perspectiva).
 *
 * **Entrar a la sección no pasa por acá**: el layout `(china)` pregunta `has('china.unit.read')`
 * directo y hace `notFound()`. Esto es lo que deciden los botones de adentro. El límite real es la
 * RLS y las RPC (`china.unit.write`, `china.unit.advance`).
 */
export async function getChinaPermissions(): Promise<ChinaPermissions> {
  const can = await getEffectivePermissions()
  return {
    canWrite: can.has('china.unit.write'),
    canAdvance: can.has('china.unit.advance'),
    canConfigureFlow: can.has('flows.china.write'),
    canWriteDocuments: can.has('china.document.write'),
    canWriteCatalog: can.has('china.catalog.write'),
  }
}

/** Candado de afuera de crear unidades, anotar cuántas cubre una venta, editar y borrar: falla
 *  rápido y en castellano. El de adentro es la RPC / la RLS (`china.unit.write`). */
export async function denyUnlessCanWriteChina(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('china.unit.write')
    ? null
    : 'No tenés permiso para crear ni editar unidades China.'
}

/** Candado de afuera del movimiento de fase: el de adentro son las RPC (`china.unit.advance`, 42501). */
export async function denyUnlessCanAdvanceChina(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('china.unit.advance')
    ? null
    : 'No tenés permiso para mover unidades China de fase.'
}

/** Candado de afuera de editar el catálogo de tipos de documento: el de adentro son las RPC (`china.catalog.write`, 42501). */
export async function denyUnlessCanWriteChinaCatalog(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('china.catalog.write')
    ? null
    : 'No tenés permiso para editar los tipos de documento de China.'
}

/**
 * Candado de afuera de editar el transporte de un contenedor: `china.unit.write` **y**
 * `china.unit.read`. La RPC pide las dos (`set_china_container_transport`, 42501): una unidad se
 * edita desde su ficha sólo si se la ve, y editar por número de contenedor le permitiría a quien
 * sólo escribe tocar, a ciegas, unidades que no puede ver.
 */
export async function denyUnlessCanEditChinaContainers(): Promise<
  string | null
> {
  const can = await getEffectivePermissions()
  return can.has('china.unit.write') && can.has('china.unit.read')
    ? null
    : 'No tenés permiso para editar el transporte de un contenedor.'
}
