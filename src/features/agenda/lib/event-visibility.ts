import type { EventVisibility } from '@/types/database'

export interface EventVisibilityTreatment {
  /** Corta, para badges/meta lines (drawer, fila de Día). */
  label: string
  /**
   * Larga, para la tarjeta radio del formulario (línea entera de ancho) —
   * igual a `label` salvo en `selected`, donde el prototipo usa "Asesores
   * seleccionados" en vez de "Seleccionados".
   */
  formLabel: string
  /** Descripción de la tarjeta radio del formulario. */
  description: string
}

/**
 * Único origen para la etiqueta de visibilidad — antes vivía duplicada en
 * `event-drawer-view.tsx` y `agenda-parts/event-form-fields.tsx`. No es una
 * desincronización a corregir: el prototipo usa a propósito la corta
 * ("Seleccionados") para badges/meta lines y la larga ("Asesores
 * seleccionados") para la tarjeta radio del formulario, que tiene espacio
 * de sobra — acá quedan ambas, cada una con su único origen.
 */
export const EVENT_VISIBILITY_TREATMENT: Record<
  EventVisibility,
  EventVisibilityTreatment
> = {
  private: {
    label: 'Privado',
    formLabel: 'Privado',
    description: 'Solo vos lo ves en tu agenda.',
  },
  public: {
    label: 'Todo el equipo',
    formLabel: 'Todo el equipo',
    description: 'Visible para todos los asesores.',
  },
  selected: {
    label: 'Seleccionados',
    formLabel: 'Asesores seleccionados',
    description: 'Elegís quién lo ve y lo recibe.',
  },
}

/** Orden canónico (Privado → Todo el equipo → Seleccionados). */
export const EVENT_VISIBILITY_ORDER: EventVisibility[] = [
  'private',
  'public',
  'selected',
]
