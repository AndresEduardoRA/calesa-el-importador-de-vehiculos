import type { EventVisibility } from '@/types/database'

export interface EventVisibilityTreatment {
  /** Corta, para badges/meta lines (drawer, fila de Día). */
  label: string
  /** Más larga, para las tarjetas radio del formulario. */
  description: string
}

/**
 * Etiqueta única por visibilidad — antes vivía duplicada (y desincronizada:
 * el drawer decía "Seleccionados", el formulario "Asesores seleccionados"
 * para el mismo valor) en `event-drawer-view.tsx` y
 * `agenda-parts/event-form-fields.tsx`. `'Seleccionados'` queda como
 * canónica por ser la más corta, coherente con "Privado"/"Todo el equipo".
 */
export const EVENT_VISIBILITY_TREATMENT: Record<
  EventVisibility,
  EventVisibilityTreatment
> = {
  private: {
    label: 'Privado',
    description: 'Solo vos lo ves en tu agenda.',
  },
  public: {
    label: 'Todo el equipo',
    description: 'Visible para todos los asesores.',
  },
  selected: {
    label: 'Seleccionados',
    description: 'Elegís quién lo ve y lo recibe.',
  },
}

/** Orden canónico (Privado → Todo el equipo → Seleccionados). */
export const EVENT_VISIBILITY_ORDER: EventVisibility[] = [
  'private',
  'public',
  'selected',
]
