/**
 * Definición declarativa de los campos "homogéneos" del formulario de vehículo
 * (identidad secundaria, detalles técnicos y daños). Agregar un campo a esos
 * grupos es un cambio localizado aquí, no en el JSX.
 *
 * Los campos con lógica propia (año con validación, galería de imágenes y toda
 * la tarjeta de subasta) siguen escritos a mano en sus componentes.
 */

/** Campos de texto/select cubiertos por la definición declarativa. */
export type VehicleFieldName =
  | 'color'
  | 'vehicle_type'
  | 'body_style'
  | 'vin'
  | 'transmission'
  | 'mileage'
  | 'engine_type'
  | 'cylinders'
  | 'drivetrain'
  | 'fuel_type'
  | 'has_key'
  | 'location'
  | 'primary_damage'
  | 'secondary_damage'
  | 'title_code'
  | 'run_and_drive'

export interface VehicleFieldDescriptor {
  name: VehicleFieldName
  label: string
  kind: 'text' | 'number' | 'select' | 'segmented'
  placeholder?: string
  options?: readonly { value: string; label: string }[]
  /** Aplica el resaltado de "campo importante vacío" (naranja). */
  warn?: boolean
  /** Base del resaltado warn: 'input' (por defecto) o 'select' (rareza de fuel_type). */
  warnStyle?: 'input' | 'select'
  /** onChange limpia el error/warn del campo. */
  clear?: boolean
  /** Muestra <InlineError> con el error del campo debajo del control. */
  error?: boolean
  /** El defaultValue del select usa `?? ''` (selecciona la opción vacía). */
  emptyDefault?: boolean
  min?: string
  step?: string
  /** Ocupa el ancho completo de la grilla (campos largos/identificadores únicos, ej. VIN). */
  fullWidth?: boolean
}

/** Campos marcados en naranja cuando `warnEmpty` y vienen vacíos del scrape. */
export const WARN_KEYS = [
  'year',
  'mileage',
  'engine_type',
  'color',
  'transmission',
  'title_code',
  'run_and_drive',
  'primary_damage',
  'has_key',
] as const

export const TRANSMISSION_OPTIONS = [
  { value: '', label: '—' },
  { value: 'automatic', label: 'Automática' },
  { value: 'manual', label: 'Manual' },
  { value: 'cvt', label: 'CVT' },
  { value: 'other', label: 'Otra' },
] as const

export const HAS_KEY_OPTIONS = [
  { value: '', label: '—' },
  { value: 'true', label: 'Sí' },
  { value: 'false', label: 'No' },
] as const

export const RUN_AND_DRIVE_OPTIONS = [
  { value: '', label: '—' },
  { value: 'true', label: 'Sí' },
  { value: 'false', label: 'No' },
] as const

/** Campos de identidad secundarios (se renderizan tras el campo "Año"). */
export const IDENTITY_EXTRA_FIELDS: readonly VehicleFieldDescriptor[] = [
  { name: 'color', label: 'Color', kind: 'text', warn: true, clear: true },
  {
    name: 'vehicle_type',
    label: 'Tipo de vehículo',
    kind: 'text',
    placeholder: 'Automobile, Motorcycle…',
  },
  {
    name: 'body_style',
    label: 'Carrocería (Body style)',
    kind: 'text',
    placeholder: 'SUV, Sedan, Coupe…',
  },
  {
    name: 'vin',
    label: 'VIN / Nº de chasis',
    kind: 'text',
    placeholder: '1HGCM82633A004352',
    warn: true,
    clear: true,
    error: true,
    fullWidth: true,
  },
]

/**
 * Card "Detalles técnicos". Orden agrupado por lógica (no alfabético ni de
 * llegada): tracción → motor → otros atributos cortos → uso/ubicación. Cada
 * par consecutivo se renderiza lado a lado en la grilla de 2 columnas.
 */
export const TECHNICAL_FIELDS: readonly VehicleFieldDescriptor[] = [
  // Tracción: cómo se transmite la potencia.
  {
    name: 'transmission',
    label: 'Transmisión (Transmission)',
    kind: 'select',
    options: TRANSMISSION_OPTIONS,
    warn: true,
    clear: true,
  },
  {
    name: 'drivetrain',
    label: 'Tren motriz (Drivetrain)',
    kind: 'text',
    placeholder: 'FWD, RWD, AWD, 4WD…',
  },
  // Motor: descripción + cilindros.
  {
    name: 'engine_type',
    label: 'Motor (Engine type)',
    kind: 'text',
    placeholder: '3.5L V-6 DOHC',
    warn: true,
    clear: true,
  },
  {
    name: 'cylinders',
    label: 'Cilindros',
    kind: 'text',
    placeholder: '4, 6, ROTARY, ELECTRIC…',
  },
  // Otros atributos cortos del vehículo.
  {
    name: 'fuel_type',
    label: 'Combustible (Fuel type)',
    kind: 'text',
    placeholder: 'Gasoline, Electric, Hybrid…',
    warn: true,
    warnStyle: 'select',
  },
  {
    name: 'has_key',
    label: '¿Tiene llave?',
    kind: 'segmented',
    options: HAS_KEY_OPTIONS,
    warn: true,
    clear: true,
    emptyDefault: true,
  },
  // Uso y ubicación de la unidad.
  {
    name: 'mileage',
    label: 'Kilometraje (Odometer)',
    kind: 'number',
    min: '0',
    step: '1',
    placeholder: '0',
    warn: true,
    clear: true,
    error: true,
  },
  {
    name: 'location',
    label: 'Ubicación (Location)',
    kind: 'text',
    placeholder: 'Patio / Aduana / EE.UU.',
  },
]

/**
 * Card "Condición y título": estado legal del título + condición mecánica.
 * Vivían en la card "Subasta"; se separan porque describen al vehículo, no al
 * evento de subasta.
 */
export const CONDITION_FIELDS: readonly VehicleFieldDescriptor[] = [
  {
    name: 'title_code',
    label: 'Código de título',
    kind: 'text',
    placeholder: 'SC, CERT OF TITLE…',
    warn: true,
    clear: true,
  },
  {
    name: 'run_and_drive',
    label: 'Run & Drive',
    kind: 'segmented',
    options: RUN_AND_DRIVE_OPTIONS,
    warn: true,
    clear: true,
    emptyDefault: true,
  },
]

/** Card "Daños". */
export const DAMAGE_FIELDS: readonly VehicleFieldDescriptor[] = [
  {
    name: 'primary_damage',
    label: 'Daño primario',
    kind: 'text',
    placeholder: 'Front End, Side…',
    warn: true,
    clear: true,
  },
  {
    name: 'secondary_damage',
    label: 'Daño secundario',
    kind: 'text',
    placeholder: 'Minor Dents/Scratches…',
  },
]
