import type { FlowKind } from './flow-model'

/**
 * Las cuatro reglas de un flujo (docs/flujos-por-origen.md §4): lo que antes
 * eran capacidades fijas en `FLOW_CAPABILITIES` y ahora el dueño enciende y apaga
 * desde `/configuracion/flujos`. Los nombres son los de las columnas de
 * `flow_settings` y los que recibe `set_flow_rule`.
 *
 * Cada regla tiene dos atributos distintos:
 *
 *  · **Soportada** (`FLOW_SUPPORT`): cableado de código — el flujo tiene las
 *    columnas por fase y existe quien la lea. Espejo de `_flow_supports()` (SQL);
 *    una sonda de `sql-parity` fija que coinciden. Una regla no soportada se
 *    muestra igual, apagada y con su motivo.
 *  · **Encendida** (dato, `flow_settings`): sin fila vale `FLOW_RULE_DEFAULTS`,
 *    que es el valor de hoy. Espejo de `_flow_rule_default()`.
 *
 * Puro: sin I/O ni React.
 */
export const FLOW_RULES = [
  'logistics',
  'stale_alert',
  'public_showcase',
  'client_portal',
] as const

export type FlowRule = (typeof FLOW_RULES)[number]

export type FlowRules = Record<FlowRule, boolean>

/**
 * Qué reglas sabe hacer el código en cada flujo. Sólo USA las tiene todas; China suma la demora
 * (D1: `china_unit_states.stale_after_days` y el cron `notify_stalled_china_units`) y Repuestos no
 * tiene ninguna.
 */
export const FLOW_SUPPORT: Record<FlowKind, FlowRules> = {
  usa: {
    logistics: true,
    stale_alert: true,
    public_showcase: true,
    client_portal: true,
  },
  // La demora de China tiene su lector desde D1; el resto, no (§4.2).
  china: {
    logistics: false,
    stale_alert: true,
    public_showcase: false,
    client_portal: false,
  },
  // Repuestos no tiene ninguna: el dueño decidió no avisar su demora (§13) y el resto no aplica (§4.2).
  parts: {
    logistics: false,
    stale_alert: false,
    public_showcase: false,
    client_portal: false,
  },
}

/** El valor de cada regla cuando el flujo no tiene fila: el de hoy. */
export const FLOW_RULE_DEFAULTS: Record<FlowKind, FlowRules> = {
  usa: {
    logistics: true,
    stale_alert: true,
    public_showcase: true,
    client_portal: true,
  },
  china: {
    logistics: false,
    stale_alert: false,
    public_showcase: false,
    client_portal: false,
  },
  parts: {
    logistics: false,
    stale_alert: false,
    public_showcase: false,
    client_portal: false,
  },
}

/** Lo que hay guardado en `flow_settings` para un flujo (`null` = sin fila). */
export type StoredFlowRules = Partial<FlowRules> | null

/**
 * Las reglas VIGENTES de un flujo: soportada **y** encendida. Es lo que le pasa
 * la página a la pantalla y lo que decide qué secciones muestra el inspector.
 * Espejo de `flow_rule_enabled()` (SQL).
 */
export function resolveFlowRules(
  kind: FlowKind,
  stored: StoredFlowRules = null,
): FlowRules {
  const rules = { ...FLOW_RULE_DEFAULTS[kind] }
  for (const rule of FLOW_RULES) {
    rules[rule] =
      FLOW_SUPPORT[kind][rule] &&
      (stored?.[rule] ?? FLOW_RULE_DEFAULTS[kind][rule])
  }
  return rules
}

export interface FlowRuleMeta {
  /** El nombre de la regla, como lo dice la pantalla. */
  label: string
  /** «Cómo se llama apagarla» en una frase de error: «apagar la vitrina del sitio». */
  noun: string
  /** Qué hace encendida. */
  description: string
  /** La columna por fase que la marca; `null` = no tiene marca que mirar (la demora). */
  mark: 'is_logistics_phase' | 'is_public_listing' | 'is_client_visible' | null
}

export const FLOW_RULE_META: Record<FlowRule, FlowRuleMeta> = {
  logistics: {
    label: 'Participación en logística',
    noun: 'la participación en logística',
    description:
      'Las fases marcadas aparecen en La cadena, la bandeja y Medición de /logistica.',
    mark: 'is_logistics_phase',
  },
  stale_alert: {
    label: 'Alerta por demora',
    noun: 'la alerta por demora',
    description:
      'Avisa cuando un vehículo pasa más días de los esperados en una fase de logística: la campanita, la cola del dashboard y la cifra «trabados» de Medición.',
    mark: null,
  },
  public_showcase: {
    label: 'Vitrina del sitio',
    noun: 'la vitrina del sitio',
    description:
      'Las fases marcadas dejan que un vehículo se publique en el sitio público.',
    mark: 'is_public_listing',
  },
  client_portal: {
    label: 'Portal del cliente',
    noun: 'el portal del cliente',
    description:
      'Las fases marcadas se muestran al cliente en su portal, con el nombre y la descripción que les pongas.',
    mark: 'is_client_visible',
  },
}

/**
 * Qué hace una regla encendida en ESE flujo: la de `FLOW_RULE_META`, salvo donde el flujo la
 * lee distinto. La demora de China (D1) no es la de USA: no mira «fases de logística» ni avisa a
 * dueño y admin por rol, sino a quien puede mover la unidad desde su fase.
 */
export function flowRuleDescription(kind: FlowKind, rule: FlowRule): string {
  if (kind === 'china' && rule === 'stale_alert') {
    return 'Avisa cuando una unidad pasa más días de los esperados en una fase: a quien puede moverla desde esa fase, por la campanita y como aviso del navegador.'
  }
  return FLOW_RULE_META[rule].description
}

/** Por qué una regla no está disponible en un flujo (§4.2). */
export const FLOW_RULE_UNSUPPORTED_REASON: Record<
  FlowKind,
  Record<FlowRule, string>
> = {
  usa: {
    logistics: '',
    stale_alert: '',
    public_showcase: '',
    client_portal: '',
  },
  china: {
    logistics:
      'La sección de logística lee vehículos de USA; China tiene su propia hoja.',
    stale_alert: '',
    public_showcase:
      'La unidad ya está vendida: la vitrina de China es el catálogo de modelos, que no mira fases.',
    client_portal:
      'El portal del cliente lee sólo vehículos de USA y vive en otro repositorio.',
  },
  parts: {
    logistics: 'La sección de logística lee vehículos de USA.',
    stale_alert: 'Todavía no hay quien la lea en Repuestos.',
    public_showcase: 'Un repuesto no se publica en el sitio.',
    client_portal:
      'El portal del cliente lee sólo vehículos de USA y vive en otro repositorio.',
  },
}

/** Una fase con la marca de una regla puesta, para explicar por qué no se puede apagar. */
export interface MarkedPhase {
  name: string
  sort_order: number
  is_logistics_phase: boolean
  is_public_listing: boolean
  is_client_visible: boolean
}

/**
 * Los nombres de las fases que tienen la marca de `rule`, en orden de la
 * cadena. Vacío si la regla no tiene marca (la demora) o ninguna la tiene.
 * Es la vista previa de lo que `set_flow_rule` rechaza con `23514`: la base
 * decide, esto sólo deja avisar antes del viaje.
 */
export function phasesMarkedFor(
  rule: FlowRule,
  states: readonly MarkedPhase[],
): string[] {
  const mark = FLOW_RULE_META[rule].mark
  if (mark == null) {
    return []
  }
  return states
    .filter((s) => s[mark])
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((s) => s.name)
}

/** ««A»», ««A» y «B»», ««A», «B» y «C»». */
export function joinPhaseNames(names: readonly string[]): string {
  const quoted = names.map((n) => `«${n}»`)
  if (quoted.length <= 1) {
    return quoted.join('')
  }
  return `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]}`
}
