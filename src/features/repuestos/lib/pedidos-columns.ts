/**
 * Las columnas de la hoja de pedidos, **en el orden de la hoja de Excel**.
 *
 * Es el orden real de la hoja, tal como lo confirmó quien la trabaja (B4b;
 * reemplaza al que B4a había inferido de §6.2): Repuesto, Precio (con su
 * Moneda al lado desde B7: cada monto lleva la suya), Tracking,
 * Estado, Fecha pedido, Taller destino, Bodega EEUU, Proveedor, Vía de
 * transporte, N° contenedor, Fecha salida, Llegada estimada, Llegada a taller,
 * Vencimiento AP, Orden de origen, Observaciones. El cliente, el celular, el
 * vehículo, el VIN y (en B5) la llegada del vehículo no son columnas: van en la
 * fila separadora de cada bloque, como en el Excel.
 *
 * El tipo de pieza, la condición, la cantidad, el transportista, la naviera, los
 * puertos y el país de origen **no son columnas de la hoja**: viven en el drawer
 * del repuesto (`ITEM_FIELDS`), donde se editan. Que no tengan columna no quita
 * el filtro por transportista de `/repuestos`.
 *
 * Una sola lista para las dos hojas: la de `/repuestos` (sólo lectura) y la del
 * proyecto (editable) recorren **ésta**, así que no pueden discrepar. `field`
 * apunta al campo editable (`ITEM_FIELDS`); la columna de la fase no lo tiene:
 * la fase se cambia con `change_part_item_state`, no editando una celda.
 *
 * Puro y sin React: la tabla decide cómo pintar cada `kind`.
 */

import type { PedidoItemRow } from '../types'
import type { ItemFieldKey } from './item-fields'

export type PedidoColumnKind =
  'text' | 'number' | 'money' | 'currency' | 'date' | 'state'

export interface PedidoColumn {
  key: keyof PedidoItemRow
  /** El campo editable de esta columna; ausente en la fase. */
  field?: ItemFieldKey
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
    field: 'description',
    label: 'Repuesto',
    kind: 'text',
    width: 'min-w-56',
    sticky: true,
  },
  {
    key: 'price',
    field: 'price',
    label: 'Precio',
    kind: 'money',
    width: 'min-w-28',
  },
  {
    key: 'priceCurrency',
    field: 'priceCurrency',
    label: 'Moneda',
    kind: 'currency',
    width: 'min-w-20',
  },
  {
    key: 'tracking',
    field: 'tracking',
    label: 'Tracking',
    kind: 'text',
    width: 'min-w-36',
  },
  { key: 'stateName', label: 'Estado', kind: 'state', width: 'min-w-40' },
  {
    key: 'orderedAt',
    field: 'orderedAt',
    label: 'Fecha pedido',
    kind: 'date',
    width: 'min-w-28',
  },
  {
    key: 'workshop',
    field: 'workshop',
    label: 'Taller destino',
    kind: 'text',
    width: 'min-w-40',
  },
  {
    key: 'usWarehouse',
    field: 'usWarehouse',
    label: 'Bodega EEUU',
    kind: 'text',
    width: 'min-w-36',
  },
  {
    key: 'supplier',
    field: 'supplier',
    label: 'Proveedor',
    kind: 'text',
    width: 'min-w-40',
  },
  {
    key: 'mode',
    field: 'mode',
    label: 'Vía de transporte',
    kind: 'text',
    width: 'min-w-36',
  },
  {
    key: 'container',
    field: 'container',
    label: 'N° contenedor',
    kind: 'text',
    width: 'min-w-36',
  },
  {
    key: 'departedAt',
    field: 'departedAt',
    label: 'Fecha salida',
    kind: 'date',
    width: 'min-w-28',
  },
  {
    key: 'eta',
    field: 'eta',
    label: 'Llegada estimada',
    kind: 'date',
    width: 'min-w-28',
  },
  {
    key: 'workshopArrivedAt',
    field: 'workshopArrivedAt',
    label: 'Llegada a taller',
    kind: 'date',
    width: 'min-w-28',
  },
  {
    key: 'apExpiresAt',
    field: 'apExpiresAt',
    label: 'Vencimiento AP',
    kind: 'date',
    width: 'min-w-28',
  },
  {
    key: 'originOrder',
    field: 'originOrder',
    label: 'Orden de origen',
    kind: 'text',
    width: 'min-w-36',
  },
  {
    key: 'notes',
    field: 'notes',
    label: 'Observaciones',
    kind: 'text',
    width: 'min-w-64',
  },
]
