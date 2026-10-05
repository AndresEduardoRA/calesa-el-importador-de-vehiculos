'use client'

import { useId } from 'react'
import { Lock } from 'lucide-react'
import { phaseLockHintFor, type PhaseLock } from '@/lib/phase-lock'
import {
  ITEM_FIELD_GROUPS,
  ITEM_REQUIREMENT_KEYS,
  isInheritedTransportField,
  itemField,
  type ItemFieldValue,
} from '../../lib/item-fields'
import type { ItemOptions, ProjectItem } from '../../types'
import { ItemFieldCell } from './item-field-cell'
import { TravelsWithVehicle } from './travels-with-vehicle'

/**
 * **Todos** los campos de un repuesto, agrupados para leerlos (no en el orden de
 * la hoja): los que la hoja no muestra —tipo de pieza, condición, cantidad,
 * transportista, naviera, puertos, país de origen— se editan acá. Cada campo es
 * la misma celda que en la hoja (`ItemFieldCell`, variante `field`): se guarda al
 * salir del campo, Esc cancela, y un repuesto en una fase final **sigue siendo
 * editable** en sus datos.
 *
 * **Viajar juntos (T2, §5.4 de `docs/flujos-por-origen.md`)**: en el grupo
 * «Transporte», el interruptor «Viaja con el vehículo». Con él encendido, la naviera,
 * los puertos, el contenedor, la salida y la llegada estimada son los del vehículo
 * —se leen, no se copian— y se ven de sólo lectura; la vía y el transportista siguen
 * siendo del repuesto.
 */
export function ItemFieldsPanel({
  item,
  options,
  canEdit,
  vehicleLinked,
  phaseLock = null,
  onSaveField,
  onSetTravelsWithVehicle,
  onInvalid,
}: {
  item: ProjectItem
  options: ItemOptions
  canEdit: boolean
  /** El proyecto tiene un vehículo del sistema con el que viajar (no uno externo ni una venta suelta). */
  vehicleLinked: boolean
  /** Lo que la fase actual del repuesto pide y no se puede vaciar (H2); `null` sin nada que avisar. */
  phaseLock?: PhaseLock | null
  onSaveField: (itemId: string, key: string, value: ItemFieldValue) => void
  onSetTravelsWithVehicle: (itemId: string, travels: boolean) => void
  onInvalid: (message: string) => void
}) {
  const travels = item.transport.follows === 'vehicle'
  const baseId = useId()

  return (
    <div className="space-y-5">
      {ITEM_FIELD_GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3 className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-(--color-ink-faint) uppercase">
            {group.title}
          </h3>
          {group.title === 'Transporte' && (
            <TravelsWithVehicle
              transport={item.transport}
              vehicleLinked={vehicleLinked}
              canEdit={canEdit}
              onChange={(next) => onSetTravelsWithVehicle(item.id, next)}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {group.keys.map((key) => {
              const def = itemField(key)
              if (!def) {
                return null
              }
              const labelId = `${baseId}-${key}`
              // El aviso sale de los requisitos de la fase: sólo de un campo que hoy tiene valor.
              const requirementKey = ITEM_REQUIREMENT_KEYS[key]
              const lockHint =
                requirementKey == null
                  ? undefined
                  : phaseLockHintFor(
                      phaseLock,
                      requirementKey,
                      String(item.values[key] ?? '').trim() !== '',
                    )
              return (
                <div
                  key={key}
                  role="group"
                  aria-labelledby={labelId}
                  className={
                    key === 'description' || key === 'notes'
                      ? 'sm:col-span-2'
                      : ''
                  }
                >
                  <div
                    id={labelId}
                    className="mb-1 text-[12px] text-(--color-ink-soft)"
                  >
                    {def.label}
                  </div>
                  {lockHint && (
                    <p className="mb-1 flex items-center gap-1 text-[11px] text-(--color-ink-faint)">
                      <Lock size={11} aria-hidden="true" />
                      {lockHint}
                    </p>
                  )}
                  <ItemFieldCell
                    def={def}
                    value={item.values[key]}
                    options={def.source ? options[def.source] : []}
                    variant="field"
                    editable={
                      canEdit && !(travels && isInheritedTransportField(key))
                    }
                    onSave={(value) => onSaveField(item.id, key, value)}
                    onInvalid={onInvalid}
                  />
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
