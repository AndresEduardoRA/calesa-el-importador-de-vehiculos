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
    canQuote: can.has('parts.quote.write'),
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

/** Candado de afuera de crear, editar y borrar cotizaciones de repuestos: falla rápido y
 *  en castellano. El de adentro es la RLS (`parts.quote.write`) y `create_part_quote`. */
export async function denyUnlessCanQuoteParts(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.quote.write')
    ? null
    : 'No tenés permiso para cotizar repuestos.'
}

/** Candado de afuera de aceptar: la RPC pide `parts.quote.write` y `parts.project.write`. */
export async function denyUnlessCanAcceptPartQuote(): Promise<string | null> {
  const can = await getEffectivePermissions()
  return can.has('parts.quote.write') && can.has('parts.project.write')
    ? null
    : 'Aceptar una cotización pide poder cotizar y poder editar repuestos.'
}

/**
 * ¿Puede abrir una cotización? Con una de las dos claves que abren sus costos
 * (`parts.quote.write` o `parts.cost.read`); con ninguna, la ruta es un 404: la RLS no
 * devolvería ni la cotización ni sus líneas, y ni siquiera un total.
 */
export async function canReadPartQuotes(): Promise<boolean> {
  const can = await getEffectivePermissions()
  return can.has('parts.quote.write') || can.has('parts.cost.read')
}

/**
 * ¿Puede vincular una unidad China a un proyecto de repuestos? Hace falta escribir proyectos Y
 * poder VER la unidad (C6, docs/flujos-por-origen.md §3.1): la base lo exige igual
 * (`trg_part_projects_china_unit`, 42501 con el mismo mensaje para «no existe» y «no la ves»).
 * Sin las dos claves el alta no ofrece «Unidad China».
 */
export async function canLinkChinaUnits(): Promise<boolean> {
  const can = await getEffectivePermissions()
  return can.has('parts.project.write') && can.has('china.unit.read')
}
