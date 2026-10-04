import type { FlowKind } from './flow-model'

/**
 * La oferta de transporte de un flujo (docs/flujos-por-origen.md §5): qué puertos
 * de origen, qué puertos de destino y qué navieras ofrecen sus selectores, propia
 * o compartida con otro flujo. Puro: sin I/O ni React.
 *
 * Tres hechos que fijan el contrato:
 *
 *  · **Una lista vacía no restringe**: se ofrece todo, como hoy. Por eso nada
 *    cambia hasta que el dueño elige.
 *  · **Compartida** (`shareFrom`): el flujo lee la oferta de otro. De un solo
 *    nivel — la base lo impide encadenado.
 *  · **Lo ya guardado se respeta**: la oferta filtra lo que se ofrece, no lo que se
 *    guardó. Un valor que salió de la oferta se sigue viendo y se re-agrega a su
 *    selector (`withSavedOption`); ninguna restricción de la base lo rechaza.
 */

/** Una opción de un selector de la oferta: sólo id y nombre. */
export interface OfferOption {
  id: string
  name: string
}

/** Lo que devuelve `flow_transport_options(flow)`: lo que ofrecen HOY los selectores. */
export interface FlowTransportOptions {
  originPorts: OfferOption[]
  destinationPorts: OfferOption[]
  carriers: OfferOption[]
  /** Hay una categoría de Contactos marcada «Naviera»: si no, se ofrecen todas las compartidas. */
  hasMarkedCategory: boolean
}

/** Sin oferta que mostrar: la persona no edita el transporte, o la lectura no aplica. */
export const NO_TRANSPORT_OPTIONS: FlowTransportOptions = {
  originPorts: [],
  destinationPorts: [],
  carriers: [],
  hasMarkedCategory: true,
}

/** Las tres listas de un flujo, por id. Lista vacía = sin restricción. */
export interface FlowTransportLists {
  originPortIds: string[]
  destinationPortIds: string[]
  carrierIds: string[]
}

export const EMPTY_TRANSPORT_LISTS: FlowTransportLists = {
  originPortIds: [],
  destinationPortIds: [],
  carrierIds: [],
}

/** Lo que `set_flow_transport_offer` reemplaza: las tres listas y con quién se comparte. */
export interface FlowTransportOfferInput extends FlowTransportLists {
  shareFrom: FlowKind | null
}

/** ¿Es una clave de flujo (`flow_settings.flow_key`)? Para leer filas de la base sin un cast. */
export function isFlowKind(value: string | null): value is FlowKind {
  return value === 'usa' || value === 'china' || value === 'parts'
}

/** Cómo se llama cada flujo en una frase («Repuestos usa la oferta de USA»). */
export const FLOW_NAME: Record<FlowKind, string> = {
  usa: 'USA',
  china: 'China',
  parts: 'Repuestos',
}

/**
 * Con qué flujos puede compartir su oferta cada uno **hoy**. China ni comparte ni se comparte con
 * ella: el documento no lo pide (§5.2 nombra «Repuestos usa la oferta de USA»), así que no se
 * muestra ni se simula; su bloque «Transporte» (C3) edita la oferta propia.
 */
export const SHARE_CANDIDATES: Record<FlowKind, readonly FlowKind[]> = {
  usa: ['parts'],
  parts: ['usa'],
  china: [],
}

/** Con qué flujo comparte la oferta cada uno (`null` = usa la propia). */
export type FlowShares = Record<FlowKind, FlowKind | null>

export const NO_SHARES: FlowShares = { usa: null, china: null, parts: null }

/**
 * Por qué `kind` no puede usar la oferta de `source`, o `null` si puede. Es la
 * vista previa del `23514` de `set_flow_transport_offer` (la base decide): la
 * oferta compartida es de **un solo nivel**.
 */
export function shareBlockedReason(
  kind: FlowKind,
  source: FlowKind,
  shares: Readonly<FlowShares>,
): string | null {
  if (kind === source) {
    return 'Un flujo no puede usar su propia oferta.'
  }
  const sharing = (Object.keys(shares) as FlowKind[]).filter(
    (f) => f !== kind && shares[f] === kind,
  )
  if (sharing.length > 0) {
    return `${sharing.map((f) => FLOW_NAME[f]).join(' y ')} ya usa${
      sharing.length > 1 ? 'n' : ''
    } la oferta de ${FLOW_NAME[kind]}: la oferta compartida es de un solo nivel.`
  }
  if (shares[source] != null) {
    return `${FLOW_NAME[source]} ya usa la oferta de ${
      FLOW_NAME[shares[source]]
    }: la oferta compartida es de un solo nivel.`
  }
  return null
}

/** `true` si la lista no restringe nada (vacía): el selector ofrece todo. */
export function isUnrestricted(ids: readonly string[]): boolean {
  return ids.length === 0
}

/**
 * Las opciones de un selector más lo ya guardado, si salió de la oferta. Sin esto,
 * guardar sin tocar el campo lo pisaría a `null` porque el navegador no puede
 * seleccionar un `<option>` que no existe (el patrón de la naviera de la tarjeta
 * «Transporte», ahora de todos los selectores de la oferta). Ordenado por nombre.
 */
export function withSavedOption(
  options: readonly OfferOption[],
  saved: OfferOption | null,
): OfferOption[] {
  if (!saved || options.some((o) => o.id === saved.id)) {
    return [...options]
  }
  return [...options, saved].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** Los ids de `selected` que siguen siendo candidatos, sin repetidos y en orden. */
export function keepCandidates(
  selected: readonly string[],
  candidates: readonly { id: string }[],
): string[] {
  const valid = new Set(candidates.map((c) => c.id))
  return [...new Set(selected)].filter((id) => valid.has(id))
}

/** El mismo conjunto de ids, sin importar el orden. */
export function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  const set = new Set(a)
  return b.every((id) => set.has(id))
}

/**
 * ¿La oferta que se va a guardar es la que ya está? Con `false` la pantalla
 * habilita «Guardar»; con `true` no hay nada que mandar (la RPC también es
 * idempotente, pero no hace falta el viaje).
 */
export function sameOffer(
  a: FlowTransportOfferInput,
  b: FlowTransportOfferInput,
): boolean {
  return (
    a.shareFrom === b.shareFrom &&
    sameIds(a.originPortIds, b.originPortIds) &&
    sameIds(a.destinationPortIds, b.destinationPortIds) &&
    sameIds(a.carrierIds, b.carrierIds)
  )
}

/**
 * La oferta efectiva de un flujo: la del flujo con el que comparte, o la propia.
 * Espejo de lo que resuelve `flow_transport_options` en SQL (un solo nivel).
 */
export function effectiveLists(
  kind: FlowKind,
  shareFrom: FlowKind | null,
  lists: Readonly<Record<FlowKind, FlowTransportLists>>,
): FlowTransportLists {
  return lists[shareFrom ?? kind]
}

/**
 * Los flujos en cuya oferta efectiva aparece algo (un puerto, una naviera) que la
 * tiene en la lista propia de `direct`: ésos, más los que comparten con alguno de
 * ellos. Es lo que dice «se ofrece en N flujos» al borrar un puerto o una empresa
 * (docs/flujos-por-origen.md §5.2): borrarlos los saca de la oferta, y si era el
 * único de una lista, ese selector vuelve a ofrecer todo.
 */
export function flowsThatOffer(
  direct: readonly FlowKind[],
  shares: Readonly<FlowShares>,
): FlowKind[] {
  const own = new Set(direct)
  const out = new Set<FlowKind>(own)
  for (const flow of Object.keys(shares) as FlowKind[]) {
    const source = shares[flow]
    if (source != null && own.has(source)) {
      out.add(flow)
    }
  }
  return [...out].sort()
}
