/**
 * Las columnas de la hoja de pedidos, **en el orden de la hoja de Excel**.
 *
 * Es el orden de `docs/repuestos-y-flujos.md` §6.2 (descripción, tipo, condición,
 * cantidad, precio al cliente, fase, fecha de pedido, proveedor, bodega EEUU,
 * transportista, tracking, vía, naviera, puertos, contenedor, país de origen,
 * salida, llegada estimada, taller, llegada a taller, vencimiento AP, orden de
 * origen, observaciones). El vehículo y el cliente no son columnas: son la fila
 * separadora de cada bloque, como en el Excel.
 *
 * ⚠ El Excel original no está en el repo: el orden sale del diseño, no de una
 * copia de la hoja. Si quien la trabaja hoy ve las columnas en otro orden, se
 * corrige **acá**, en un solo lugar: la tabla se dibuja recorriendo esta lista.
 *
 * Puro y sin React: la tabla decide cómo pintar cada `kind`.
 */

import type { PedidoItemRow } from '../types'

export type PedidoColumnKind = 'text' | 'number' | 'money' | 'date' | 'state'

export interface PedidoColumn {
  key: keyof PedidoItemRow
  label: string
  kind: PedidoColumnKind
  /** Ancho mínimo (Tailwind), para que la hoja no baile entre páginas. */
  width: string
  /** La primera columna de datos queda fija al desplazar de lado. */
  sticky?: boolean
}

export const PEDIDOS_COLUMNS: readonly PedidoColumn[] = [
  {
    key: 'description',
    label: 'Repuesto',
    kind: 'text',
    width: 'min-w-56',
    sticky: true,
  },
  { key: 'typeName', label: 'Tipo', kind: 'text', width: 'min-w-28' },
  { key: 'conditionName', label: 'Condición', kind: 'text', width: 'min-w-28' },
  { key: 'quantity', label: 'Cant.', kind: 'number', width: 'min-w-14' },
  { key: 'price', label: 'Precio', kind: 'money', width: 'min-w-24' },
  { key: 'stateName', label: 'Fase', kind: 'state', width: 'min-w-36' },
  { key: 'orderedAt', label: 'Pedido', kind: 'date', width: 'min-w-24' },
  { key: 'supplier', label: 'Proveedor', kind: 'text', width: 'min-w-36' },
  { key: 'usWarehouse', label: 'Bodega EEUU', kind: 'text', width: 'min-w-32' },
  { key: 'courier', label: 'Transportista', kind: 'text', width: 'min-w-32' },
  { key: 'tracking', label: 'Tracking', kind: 'text', width: 'min-w-36' },
  { key: 'mode', label: 'Vía', kind: 'text', width: 'min-w-24' },
  { key: 'carrier', label: 'Naviera', kind: 'text', width: 'min-w-32' },
  {
    key: 'originPort',
    label: 'Puerto origen',
    kind: 'text',
    width: 'min-w-32',
  },
  {
    key: 'destinationPort',
    label: 'Puerto destino',
    kind: 'text',
    width: 'min-w-32',
  },
  { key: 'container', label: 'Contenedor', kind: 'text', width: 'min-w-32' },
  {
    key: 'originCountry',
    label: 'País origen',
    kind: 'text',
    width: 'min-w-28',
  },
  { key: 'departedAt', label: 'Salida', kind: 'date', width: 'min-w-24' },
  { key: 'eta', label: 'Llegada est.', kind: 'date', width: 'min-w-24' },
  { key: 'workshop', label: 'Taller', kind: 'text', width: 'min-w-36' },
  {
    key: 'workshopArrivedAt',
    label: 'En taller',
    kind: 'date',
    width: 'min-w-24',
  },
  { key: 'apExpiresAt', label: 'Venc. AP', kind: 'date', width: 'min-w-24' },
  {
    key: 'originOrder',
    label: 'Orden origen',
    kind: 'text',
    width: 'min-w-28',
  },
  {
    key: 'notes',
    label: 'Observaciones',
    kind: 'text',
    width: 'min-w-64',
  },
]
