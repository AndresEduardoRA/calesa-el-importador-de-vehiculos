import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { PartsPermissions } from '../types'

/**
 * Permisos de la sección Repuestos, de la puerta única del frontend
 * (`getEffectivePermissions()`, ya intersectada con la perspectiva).
 *
 * **Entrar a la sección no pasa por acá**: el layout `(repuestos)` pregunta
 * `has('parts.project.read')` directo y hace `notFound()`. Esto es lo que
 * deciden los botones de adentro.
 *
 * `canConfigureFlow` es la clave `flows.parts.write`, la misma que gatea la
 * pestaña Repuestos de `/configuracion/flujos` (B2b): quien la tiene entra
 * ahí aunque su rol base no sea admin/owner, así que el enlace no lleva a un
 * 404. (Hasta B2a era un puente que replicaba el gate por rol de esa página.)
 */
export async function getPartsPermissions(): Promise<PartsPermissions> {
  const can = await getEffectivePermissions()
  return {
    canWriteCatalog: can.has('parts.catalog.write'),
    canWriteProject: can.has('parts.project.write'),
    canAdvanceItems: can.has('parts.item.advance'),
    canConfigureFlow: can.has('flows.parts.write'),
    canWriteDocuments: can.has('parts.document.write'),
    canReadCosts: can.has('parts.cost.read'),
    canWriteCosts: can.has('parts.cost.write'),
  }
}

/** Candado de afuera de las server actions de catálogos: falla rápido y en
 *  castellano. El de adentro son las RPC (`parts.catalog.write` otra vez). */
export async function denyUnlessCanWritePartsCatalog(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.catalog.write')
    ? null
    : 'No tenés permiso para editar los catálogos de repuestos.'
}

/** Candado de afuera del alta de proyecto: falla rápido y en castellano. El de
 *  adentro es la RLS de `part_projects` (`parts.project.write`). */
export async function denyUnlessCanWritePartsProject(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.project.write')
    ? null
    : 'No tenés permiso para crear proyectos de repuestos.'
}

/** Candado de afuera del movimiento por lote: el de adentro son las RPC
 *  (`parts.item.advance`, 42501 sin la clave). */
export async function denyUnlessCanAdvanceParts(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.item.advance')
    ? null
    : 'No tenés permiso para mover repuestos de fase.'
}

/** Candado de afuera de editar un repuesto (celdas, alta, borrado, notas, cerrar
 *  el proyecto): falla rápido y en castellano. El de adentro es la RLS
 *  (`parts.project.write`) o la RPC. */
export async function denyUnlessCanEditParts(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.project.write')
    ? null
    : 'No tenés permiso para editar repuestos.'
}

/** Candado de afuera de registrar, editar y borrar compras y pagos: falla rápido
 *  y en castellano. El de adentro es la RLS (`parts.cost.write`). */
export async function denyUnlessCanWriteCosts(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.cost.write') && can.has('parts.cost.read')
    ? null
    : 'No tenés permiso para registrar compras ni pagos de repuestos.'
}

/** ¿Puede ver los costos? Las páginas de costos hacen `notFound()` si no, y las
 *  queries de costos ni siquiera preguntan: la RLS no devolvería nada igual. */
export async function canReadPartCosts(): Promise<boolean> {
  const can = await getEffectivePermissions()
  return can.has('parts.cost.read')
}
