import { boliviaDateKey } from '@/lib/dates'

/**
 * La regla de partición de la Bandeja del día (§B.1 y §D/G6 del rediseño v2).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * LA REGLA DE PRECEDENCIA, EN DOS LÍNEAS
 *
 * Un vehículo del alcance cae en el PRIMER grupo cuya condición cumple,
 * recorriendo `INBOX_BUCKETS` de arriba abajo: fuera de la cadena → bloqueado
 * por un documento → vencido en aduana → embarque por cerrar → listo para
 * avanzar → sin pendientes.
 *
 * Ese array es el ÚNICO lugar donde la precedencia existe: los conteos, el
 * badge de la sidebar, el subtítulo, el orden de render y el estado vacío lo
 * consumen; ninguno lo repite. Es la misma disciplina que `buildAdminWorkQueue`
 * documenta para su partición de dos (una sola fuente, una sola llamada de
 * clasificación por fila) — pero no su regla, que parte por «hay algo que
 * revisar acá» y no por tipo de causa.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * POR QUÉ ESE ORDEN. Los cuatro grupos visibles co-ocurren de verdad: un
 * vehículo en «En tránsito terrestre» al que le falta el DUI y cuya declaración
 * ya venció cumple A y B a la vez. En cada choque gana el grupo que nombra la
 * ACCIÓN concreta: «Falta el DUI» dice qué hacer, «vencido» solo dice que se
 * llegó tarde. `fuera-de-la-cadena` va primero y no cuarto porque §E.1 no es
 * una preferencia de orden: un vehículo en fase jubilada no entra a ningún
 * grupo, tenga el vencimiento que tenga.
 *
 * SEIS BUCKETS, CUATRO VISIBLES. Los dos silenciosos existen para que la
 * partición sea exhaustiva y DEMOSTRABLE (`inbox-buckets.test.ts` agota el
 * espacio de hechos), no para dibujarse. `sin-pendientes` además no es un
 * hueco: es el contenido del estado vacío de la pantalla.
 *
 * QUÉ NO DECIDE ESTE ARCHIVO. Los hechos. Los deriva SQL
 * (`logistics_inbox_summary()` / `logistics_inbox_rows()`, migración
 * `20260907180000`), que no conoce ningún grupo: solo contesta «¿le falta un
 * requisito bloqueante del destino?», «¿venció su declaración?», «¿su embarque
 * sigue sin arribo confirmado?». La precedencia no aparece en SQL ni una vez.
 */

export type InboxBucketId =
  | 'fuera-de-la-cadena'
  | 'bloqueado'
  | 'vencido-aduana'
  | 'embarque-por-cerrar'
  | 'listo-para-avanzar'
  | 'sin-pendientes'

/** Tono del encabezado. `warn` no es `badge-*`: no hay variante ámbar. */
export type InboxBucketTone = 'rust' | 'warn' | 'copper' | 'pine'

/**
 * Los hechos sobre UN vehículo que la regla necesita: exactamente cinco
 * booleanos, así que el espacio entero son 2⁵ combinaciones y el test las agota
 * una por una. Los nombres de los documentos que faltan NO están acá a
 * propósito: son presentación, y la regla no puede depender de ellos.
 */
export interface InboxFacts {
  /** Su fase actual es una de las 12 del tablero (`isBoardPhaseState`). */
  inChain: boolean
  /** Tiene destino en el camino feliz (`nextBoardPhase()` devolvió algo). */
  hasNextPhase: boolean
  /**
   * Le falta al menos un requisito **bloqueante** de su destino. Los 5
   * requisitos `is_blocking = false` que sembró G3 NO pueden encender esto
   * nunca: el hecho lo deriva SQL con el mismo `is_blocking` que filtran
   * `computeTransitionBlock()` y `change_vehicle_state()`, y lo devuelven las
   * DOS funciones —resumen y filas— para que TypeScript no lo vuelva a
   * derivar por su cuenta.
   */
  isBlocked: boolean
  /**
   * Declaración activa con `tax_due_date <= hoy` **y todavía sin pagar**.
   *
   * Las dos mitades las decide SQL y ninguna se recalcula acá: la fecha, en
   * `logistics_inbox_facts()`; el pago, en el `case` de
   * `logistics_customs_tax_status()`, que es la única definición de «pagada»
   * del proyecto. Hasta G11 este hecho era solo la fecha, y por eso la Bandeja
   * pedía trabajo por una DUI que la pantalla de Declaraciones ya mostraba
   * `Pagado el …`.
   */
  customsOverdue: boolean
  /** Embarque activo sin `arrived_at` y con la ETA ya dentro del plazo de aviso. */
  shipmentPending: boolean
}

export interface InboxBucketDef {
  id: InboxBucketId
  /** Los dos silenciosos cuentan para la partición y no se dibujan. */
  visible: boolean
  title: string
  /** La línea de justificación del encabezado, verbatim del prototipo. */
  porque: string
  tone: InboxBucketTone
  match: (facts: InboxFacts) => boolean
}

/**
 * EL ORDEN. Es a la vez el de precedencia y —filtrando por `visible`— el de
 * render. Mover una fila de este array cambia las dos cosas a la vez, que es
 * exactamente lo que se quiere: no puede haber una pantalla que dibuje un orden
 * y una regla que decida otro.
 */
export const INBOX_BUCKETS: readonly InboxBucketDef[] = [
  {
    id: 'fuera-de-la-cadena',
    visible: false,
    title: 'Fuera de la cadena',
    porque:
      'Fase jubilada: avanzan, pero a un estado que este rediseño ya no modela. Aparecen en La cadena.',
    tone: 'warn',
    match: (f) => !f.inChain,
  },
  {
    id: 'bloqueado',
    visible: true,
    title: 'Bloqueado por un documento',
    porque:
      'No avanza hasta que el documento esté aprobado. Es lo que más plata cuesta.',
    tone: 'rust',
    match: (f) => f.isBlocked,
  },
  {
    id: 'vencido-aduana',
    visible: true,
    title: 'Vencido en aduana',
    porque:
      'Cada día de mora suma almacenaje y multa en el recinto. Las ya pagadas no entran.',
    tone: 'warn',
    match: (f) => f.customsOverdue,
  },
  {
    id: 'embarque-por-cerrar',
    visible: true,
    title: 'Embarque por cerrar',
    porque:
      'El barco llegó o está por llegar y los vehículos siguen marcados a bordo.',
    tone: 'copper',
    match: (f) => f.shipmentPending,
  },
  {
    id: 'listo-para-avanzar',
    visible: true,
    title: 'Listo para avanzar',
    porque: 'Cumplen todo lo que pide la fase siguiente. Un clic cada uno.',
    tone: 'pine',
    match: (f) => f.hasNextPhase,
  },
  {
    id: 'sin-pendientes',
    visible: false,
    title: 'Sin nada pendiente',
    porque: 'Están en la cadena y hoy no esperan nada de nadie.',
    tone: 'pine',
    // El catch-all. Que sea total es lo que hace que `assignInboxBucket` no
    // pueda devolver «ninguno»: la partición es exhaustiva por construcción,
    // no por revisión.
    match: () => true,
  },
]

/** Los cuatro que se dibujan, en el orden del prototipo. */
export const VISIBLE_INBOX_BUCKETS = INBOX_BUCKETS.filter((b) => b.visible)

/**
 * A qué grupo pertenece un vehículo. **Único punto de decisión** de toda la
 * pantalla — si aparece un segundo `if` sobre estos hechos en otro archivo, la
 * partición dejó de tener un dueño.
 */
export function assignInboxBucket(facts: InboxFacts): InboxBucketId {
  for (const bucket of INBOX_BUCKETS) {
    if (bucket.match(facts)) {
      return bucket.id
    }
  }
  /* c8 ignore next 2 -- inalcanzable: el último bucket matchea siempre. */
  return 'sin-pendientes'
}

/* ────────────────────────────────────────────────────────────────────────────
 * De hechos a filas. Todo lo de acá abajo es presentación derivada: no vuelve
 * a decidir a qué grupo va nadie, le pregunta a `assignInboxBucket`.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Una fila del RPC de filas, ya con sus hechos resueltos. */
export interface InboxVehicleFacts extends InboxFacts {
  /** Los nombres detrás de `isBlocked`. Presentación, no regla. */
  missingBlockingDocs: string[]
  vehicleId: string
  lot: string
  name: string
  stateName: string
  /** Hue del catálogo de estados. Va como PUNTO de identidad, nunca como texto. */
  stateColor: string | null
  stateEnteredAt: string
  nextStateId: string | null
  nextStateName: string | null
  customsDeclarationId: string | null
  customsDuiNumber: string | null
  customsTaxDueDate: string | null
  shipmentId: string | null
  shipmentReference: string | null
  shipmentEta: string | null
}

export type InboxRowAction =
  | { kind: 'upload'; label: string; href: string }
  | { kind: 'link'; label: string; href: string }
  | { kind: 'advance'; label: string; toStateId: string; toStateName: string }

export interface InboxRowView {
  vehicleId: string
  title: string
  ref: string
  phase: string
  phaseColor: string | null
  /** La columna «qué falta», ya redactada. */
  falta: string
  /** Compacto para la columna angosta (`6 d`). */
  age: string
  /** La redacción larga de siempre, para el `title` del elemento. */
  ageTitle: string
  action: InboxRowAction
}

export interface InboxGroupView {
  id: InboxBucketId
  title: string
  porque: string
  tone: InboxBucketTone
  /** Vehículos del grupo en TODO el alcance — no las filas de abajo. */
  total: number
  /** Las filas que llegaron del RPC, ya ordenadas por antigüedad. */
  rows: InboxRowView[]
}

export interface DailyInboxView {
  /** Solo los cuatro visibles, en el orden del prototipo. */
  groups: InboxGroupView[]
  /** La suma de los cuatro: el subtítulo y el badge de la sidebar. */
  visibleTotal: number
  /** Todo el alcance de la cadena. `visibleTotal + silentTotal`. */
  scopeTotal: number
  /** Los dos buckets que no se dibujan, por separado: dicen cosas distintas. */
  outOfChain: number
  nothingPending: number
}

const MS_PER_DAY = 86_400_000

/**
 * Días enteros entre dos claves `YYYY-MM-DD`, sin que la zona los corra.
 * Exportada porque la página del embarque redacta el mismo hecho que la
 * Bandeja («arribó hace N d, sin confirmar») y las dos tienen que contar los
 * días igual, o la misma fila dice dos números distintos según dónde se mire.
 */
export function dayDiff(fromKey: string, toKey: string): number {
  return Math.round(
    (Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) /
      MS_PER_DAY,
  )
}

/**
 * La pluralización que §B.1 marca como faltante: `computeTransitionBlock()`
 * devuelve UN string por par de estados (`Falta: A, B`), y el prototipo redacta
 * `Faltan MIC/DTA y DUI`. Se construye acá, sobre la lista de nombres.
 */
export function missingDocsLabel(names: string[]): string {
  if (names.length === 0) {
    return ''
  }
  if (names.length === 1) {
    return `Falta ${names[0]}`
  }
  const last = names[names.length - 1]
  return `Faltan ${names.slice(0, -1).join(', ')} y ${last}`
}

/**
 * La etiqueta del botón del grupo bloqueado. El prototipo abrevia a mano
 * (`Subir título` por «Título de propiedad», `Subir BL` por «Bill of Lading»);
 * esas abreviaturas no existen en `document_types`, así que se usa el nombre
 * real y la columna lo trunca. Con más de uno, no se elige cuál.
 */
export function uploadLabel(names: string[]): string {
  return names.length === 1 ? `Subir ${names[0]}` : 'Subir documentos'
}

function faltaFor(
  row: InboxVehicleFacts,
  bucket: InboxBucketId,
  today: string,
): string {
  switch (bucket) {
    case 'bloqueado':
      return missingDocsLabel(row.missingBlockingDocs)
    case 'vencido-aduana': {
      const dui = row.customsDuiNumber
        ? `DUI ${row.customsDuiNumber}`
        : 'Declaración sin número'
      if (!row.customsTaxDueDate) {
        return `${dui} · tributos vencidos`
      }
      const d = dayDiff(row.customsTaxDueDate, today)
      return d <= 0 ? `${dui} · vence hoy` : `${dui} · vencido hace ${d} d`
    }
    case 'embarque-por-cerrar': {
      const ref = row.shipmentReference ?? 'Embarque sin referencia'
      if (!row.shipmentEta) {
        return `${ref} · sin arribo confirmado`
      }
      const d = dayDiff(boliviaDateKey(row.shipmentEta), today)
      if (d > 0) {
        return `${ref} · arribó hace ${d} d, sin confirmar`
      }
      if (d === 0) {
        return `${ref} · arriba hoy, sin confirmar`
      }
      return `${ref} · ETA en ${-d} d`
    }
    case 'listo-para-avanzar':
      return `Pasa a ${row.nextStateName ?? 'la fase siguiente'}`
    default:
      return ''
  }
}

function actionFor(
  row: InboxVehicleFacts,
  bucket: InboxBucketId,
): InboxRowAction {
  const vehicleHref = `/logistica/vehiculo/${row.vehicleId}`
  switch (bucket) {
    case 'bloqueado':
      // Navega, no sube: §B.1 deja `AdvanceButton` como el único componente de
      // la pantalla con una action. La subida tipada ya vive en la ficha del
      // vehículo, que es a donde lleva.
      return {
        kind: 'upload',
        label: uploadLabel(row.missingBlockingDocs),
        href: vehicleHref,
      }
    case 'vencido-aduana':
      return {
        kind: 'link',
        label: 'Ver declaración',
        href: row.customsDeclarationId
          ? `/logistica/declaraciones/${row.customsDeclarationId}`
          : vehicleHref,
      }
    case 'embarque-por-cerrar':
      return {
        kind: 'link',
        label: 'Ver embarque',
        href: row.shipmentId
          ? `/logistica/embarques/${row.shipmentId}`
          : vehicleHref,
      }
    case 'listo-para-avanzar':
      return row.nextStateId && row.nextStateName
        ? {
            kind: 'advance',
            label: 'Avanzar',
            toStateId: row.nextStateId,
            toStateName: row.nextStateName,
          }
        : { kind: 'link', label: 'Ver vehículo', href: vehicleHref }
    default:
      return { kind: 'link', label: 'Ver vehículo', href: vehicleHref }
  }
}

export function toInboxRow(
  row: InboxVehicleFacts,
  bucket: InboxBucketId,
  today: string,
): InboxRowView {
  const days = Math.max(0, dayDiff(boliviaDateKey(row.stateEnteredAt), today))
  return {
    vehicleId: row.vehicleId,
    title: row.name,
    ref: row.lot,
    phase: row.stateName,
    phaseColor: row.stateColor,
    falta: faltaFor(row, bucket, today),
    age: `${days} d`,
    ageTitle: `En esta fase desde hace ${days} día${days === 1 ? '' : 's'}`,
    action: actionFor(row, bucket),
  }
}

/**
 * Arma la pantalla entera: los cuatro grupos visibles con sus filas y su total,
 * y los dos conteos silenciosos.
 *
 * `counts` viene del RPC de resumen (exacto sobre TODO el alcance); `rows`, del
 * RPC de filas (top-N por combinación de hechos). Los dos se clasifican con la
 * MISMA `assignInboxBucket`, así que el total de un grupo y las filas que
 * muestra no pueden discrepar de criterio.
 */
export function buildInboxGroups({
  rows,
  counts,
  today,
}: {
  rows: InboxVehicleFacts[]
  counts: Record<InboxBucketId, number>
  /** `boliviaToday()`. Entra como argumento para que esto siga siendo puro. */
  today: string
}): DailyInboxView {
  const byBucket = new Map<InboxBucketId, InboxRowView[]>()
  for (const row of rows) {
    const bucket = assignInboxBucket(row)
    const list = byBucket.get(bucket)
    const view = toInboxRow(row, bucket, today)
    if (list) {
      list.push(view)
    } else {
      byBucket.set(bucket, [view])
    }
  }

  const groups = VISIBLE_INBOX_BUCKETS.map((bucket) => ({
    id: bucket.id,
    title: bucket.title,
    porque: bucket.porque,
    tone: bucket.tone,
    total: counts[bucket.id],
    rows: byBucket.get(bucket.id) ?? [],
  }))

  const visibleTotal = groups.reduce((n, g) => n + g.total, 0)
  const outOfChain = counts['fuera-de-la-cadena']
  const nothingPending = counts['sin-pendientes']

  return {
    groups,
    visibleTotal,
    scopeTotal: visibleTotal + outOfChain + nothingPending,
    outOfChain,
    nothingPending,
  }
}

/** Los seis en cero — punto de partida para acumular el resumen del RPC. */
export function emptyInboxCounts(): Record<InboxBucketId, number> {
  return {
    'fuera-de-la-cadena': 0,
    bloqueado: 0,
    'vencido-aduana': 0,
    'embarque-por-cerrar': 0,
    'listo-para-avanzar': 0,
    'sin-pendientes': 0,
  }
}
