/**
 * La regla de partición de Archivos por tareas (§B.7 y §D/G9 del rediseño
 * v2). Mismo patrón que `inbox-buckets.ts` de G6 — hechos derivados en SQL,
 * regla única en TypeScript, test que agota combinaciones — adaptado a un
 * grano distinto: acá cada candidato es un documento o un requisito ausente,
 * no un vehículo.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * RECHAZADO VS. AUSENTE
 *
 * Un candidato con CUALQUIER fila viva en `vehicle_documents` (subida o
 * rechazada) nunca puede tener `docStatus: null` — la garantía la da el
 * anti-join de `logistics_document_task_facts()` (rama `missing`), que exige
 * que no exista ninguna fila viva de ese tipo para entrar ahí. Así que un
 * mismo candidato jamás matchea `falta-y-bloquea` Y `por-revisar`/`rechazados`
 * a la vez: los tres predicados de abajo ya son mutuamente excluyentes por
 * construcción en SQL, y el orden del array es el de RENDER del prototipo
 * (`Falta y bloquea` · `Por revisar` · `Rechazados`), no uno que resuelva un
 * empate que no puede ocurrir.
 * ────────────────────────────────────────────────────────────────────────────
 *
 * CUATRO BUCKETS, TRES VISIBLES. El cuarto (`falta-no-bloqueante`) existe para
 * que la partición sea exhaustiva: un requisito `is_blocking = false` ausente
 * —los cinco que sembró G3— NO puede encender `falta-y-bloquea` nunca, pero
 * tampoco puede desaparecer sin dejar rastro, o la suma de los tres grupos
 * visibles dejaría de cerrar contra el total de candidatos. "Que el grupo se
 * llame por `is_blocking` y no por «no hay documento»" es literal: el único
 * campo que distingue `falta-y-bloquea` de `falta-no-bloqueante` es
 * `isBlockingRequirement`.
 *
 * QUÉ NO DECIDE ESTE ARCHIVO. Los hechos. Los deriva SQL
 * (`logistics_document_task_summary()` / `logistics_document_task_rows()`,
 * migración `20260908110000`), que no conoce ningún grupo: solo contesta «¿hay
 * una fila viva de este documento, y en qué estado?» y, si no hay ninguna,
 * «¿el requisito ausente es bloqueante?». La precedencia no aparece en SQL ni
 * una vez.
 */

export type DocumentTaskBucket =
  | 'falta-y-bloquea'
  | 'por-revisar'
  | 'rechazados'
  /** Silencioso: nunca se dibuja, solo cuenta para que la partición cierre. */
  | 'falta-no-bloqueante'

/** Tono del encabezado de grupo. `warn` no es `badge-*`: no hay variante ámbar
 *  (mismo apaño que ya documentan `InboxGroup` y `ChainGroupHeader`). */
export type DocumentTaskTone = 'rust' | 'copper' | 'warn'

/**
 * Los hechos sobre UN candidato. `docStatus` es la fila real más reciente (si
 * existe); `isBlockingRequirement` solo tiene sentido cuando `docStatus` es
 * `null` — un candidato con fila viva ya no es una ausencia.
 */
export interface DocumentTaskFacts {
  docStatus: 'uploaded' | 'rejected' | null
  isBlockingRequirement: boolean
}

export interface DocumentTaskBucketDef {
  id: DocumentTaskBucket
  visible: boolean
  title: string
  porque: string
  tone: DocumentTaskTone | null
  match: (facts: DocumentTaskFacts) => boolean
}

/**
 * EL ORDEN. Es el de RENDER del prototipo (`Falta y bloquea` · `Por revisar` ·
 * `Rechazados`). No hace falta que sea también el de precedencia: los tres
 * predicados ya son mutuamente excluyentes por construcción (ver arriba), así
 * que cualquier orden entre ellos da el mismo resultado — este es el que
 * dibuja la pantalla.
 */
export const DOCUMENT_TASK_BUCKETS: readonly DocumentTaskBucketDef[] = [
  {
    id: 'falta-y-bloquea',
    visible: true,
    title: 'Falta y bloquea',
    porque: 'El vehículo no avanza hasta que esté cargado y aprobado.',
    tone: 'rust',
    match: (f) => f.docStatus == null && f.isBlockingRequirement,
  },
  {
    id: 'por-revisar',
    visible: true,
    title: 'Por revisar',
    porque:
      'Están cargados y esperan tu visto bueno. Sin aprobar, siguen contando como faltantes.',
    tone: 'copper',
    match: (f) => f.docStatus === 'uploaded',
  },
  {
    id: 'rechazados',
    visible: true,
    title: 'Rechazados',
    porque:
      'Se rechazaron y nadie volvió a cargarlos. Vuelven a bloquear la fase.',
    tone: 'warn',
    match: (f) => f.docStatus === 'rejected',
  },
  {
    id: 'falta-no-bloqueante',
    visible: false,
    title: 'Falta, sin bloquear',
    porque:
      'Documento esperado por la fase siguiente, pero no obligatorio: no frena la transición.',
    tone: null,
    // El catch-all. Que sea total es lo que hace que `assignDocumentTaskBucket`
    // no pueda devolver «ninguno»: la partición es exhaustiva por
    // construcción, no por revisión.
    match: () => true,
  },
]

/** Los tres que se dibujan, en el orden del prototipo. */
export const VISIBLE_DOCUMENT_TASK_BUCKETS = DOCUMENT_TASK_BUCKETS.filter(
  (b) => b.visible,
)

/**
 * A qué grupo pertenece un candidato. **Único punto de decisión** de toda la
 * pantalla — si aparece un segundo `if` sobre estos hechos en otro archivo, la
 * partición dejó de tener un dueño.
 */
export function assignDocumentTaskBucket(
  facts: DocumentTaskFacts,
): DocumentTaskBucket {
  for (const bucket of DOCUMENT_TASK_BUCKETS) {
    if (bucket.match(facts)) {
      return bucket.id
    }
  }
  /* c8 ignore next 2 -- inalcanzable: el último bucket matchea siempre. */
  return 'falta-no-bloqueante'
}

/* ────────────────────────────────────────────────────────────────────────────
 * De hechos a filas. Todo lo de acá abajo es presentación derivada: no vuelve
 * a decidir a qué grupo va nadie, le pregunta a `assignDocumentTaskBucket`.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Una fila del RPC de filas, ya con sus hechos resueltos. */
export interface DocumentTaskRowFacts extends DocumentTaskFacts {
  vehicleId: string
  vehicleLot: string
  vehicleName: string
  currentStateName: string
  currentStateColor: string | null
  documentTypeName: string
  targetStateName: string | null
  notes: string | null
  uploadedBy: string | null
  uploadedByName: string | null
  referenceAt: string
}

export interface DocumentTaskRowView {
  vehicleId: string
  title: string
  ref: string
  phase: string
  phaseColor: string | null
  documentTypeName: string
  /** La columna «nota»: significado distinto por grupo (destino que bloquea /
   *  quién y cuándo subió / motivo del rechazo). */
  nota: string
  actionLabel: string
  actionHref: string
  /** `primario` solo para "Subir" (nunca se intentó nada) — el resto ya tiene
   *  historial y va secundario, mismo peso visual que el prototipo. */
  actionVariant: 'primario' | 'secundario'
}

export interface DocumentTaskGroupView {
  id: DocumentTaskBucket
  title: string
  porque: string
  tone: DocumentTaskTone
  /** Candidatos del grupo en TODO el alcance — no las filas de abajo. */
  total: number
  rows: DocumentTaskRowView[]
}

export interface DocumentTasksView {
  /** Los tres visibles, en el orden del prototipo. */
  groups: DocumentTaskGroupView[]
  /** La suma de los tres: el badge de la sidebar. */
  total: number
  /** El silencioso: documentos opcionales ausentes, sin bloquear nada. */
  nonBlockingResting: number
}

/** Abrevia un nombre completo al estilo "Ana P." del prototipo. Ningún otro
 *  lugar del repo abrevia así (auditoría muestra el nombre completo), así que
 *  no hay un helper compartido que reusar acá. */
export function shortAttribution(fullName: string | null): string | null {
  if (!fullName) {
    return null
  }
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return null
  }
  if (parts.length === 1) {
    return parts[0] ?? null
  }
  const last = parts[parts.length - 1]
  return `${parts[0]} ${(last ?? '').charAt(0)}.`
}

const MS_PER_DAY = 86_400_000

function daysAgo(iso: string): number {
  return Math.max(0, Math.round((Date.now() - Date.parse(iso)) / MS_PER_DAY))
}

function notaFor(
  row: DocumentTaskRowFacts,
  bucket: DocumentTaskBucket,
): string {
  switch (bucket) {
    case 'falta-y-bloquea':
      return `Bloquea ${row.targetStateName ?? 'la fase siguiente'}`
    case 'por-revisar': {
      const days = daysAgo(row.referenceAt)
      const when = days === 0 ? 'hoy' : `hace ${days} d`
      return row.uploadedByName
        ? `Cargado ${when} por ${row.uploadedByName}`
        : `Cargado ${when}`
    }
    case 'rechazados':
      return row.notes ? `Rechazado: ${row.notes}` : 'Rechazado'
    default:
      return ''
  }
}

function actionFor(bucket: DocumentTaskBucket): {
  label: string
  variant: 'primario' | 'secundario'
} {
  switch (bucket) {
    case 'falta-y-bloquea':
      return { label: 'Subir', variant: 'primario' }
    case 'por-revisar':
      return { label: 'Revisar', variant: 'secundario' }
    case 'rechazados':
      return { label: 'Pedir de nuevo', variant: 'secundario' }
    default:
      return { label: 'Ver vehículo', variant: 'secundario' }
  }
}

export function toDocumentTaskRow(
  row: DocumentTaskRowFacts,
  bucket: DocumentTaskBucket,
): DocumentTaskRowView {
  const action = actionFor(bucket)
  return {
    vehicleId: row.vehicleId,
    title: row.vehicleName,
    ref: row.vehicleLot,
    phase: row.currentStateName,
    phaseColor: row.currentStateColor,
    documentTypeName: row.documentTypeName,
    nota: notaFor(row, bucket),
    actionLabel: action.label,
    actionVariant: action.variant,
    actionHref: `/logistica/vehiculo/${row.vehicleId}`,
  }
}

/**
 * Arma la pantalla entera: los tres grupos visibles con sus filas y su total,
 * y el conteo silencioso.
 *
 * `counts` viene del RPC de resumen (exacto sobre TODO el alcance); `rows`,
 * del RPC de filas (top-N por combinación de hechos). Los dos se clasifican
 * con la MISMA `assignDocumentTaskBucket`, así que el total de un grupo y las
 * filas que muestra no pueden discrepar de criterio.
 */
export function buildDocumentTaskGroups({
  rows,
  counts,
}: {
  rows: DocumentTaskRowFacts[]
  counts: Record<DocumentTaskBucket, number>
}): DocumentTasksView {
  const byBucket = new Map<DocumentTaskBucket, DocumentTaskRowView[]>()
  for (const row of rows) {
    const bucket = assignDocumentTaskBucket(row)
    const view = toDocumentTaskRow(row, bucket)
    const list = byBucket.get(bucket)
    if (list) {
      list.push(view)
    } else {
      byBucket.set(bucket, [view])
    }
  }

  const groups = VISIBLE_DOCUMENT_TASK_BUCKETS.map((bucket) => ({
    id: bucket.id,
    title: bucket.title,
    porque: bucket.porque,
    // Los tres visibles siempre tienen tono — solo el silencioso es `null`.
    tone: (bucket.tone ?? 'copper') as DocumentTaskTone,
    total: counts[bucket.id],
    rows: byBucket.get(bucket.id) ?? [],
  }))

  return {
    groups,
    total: groups.reduce((n, g) => n + g.total, 0),
    nonBlockingResting: counts['falta-no-bloqueante'],
  }
}

/** Los cuatro en cero — punto de partida para acumular el resumen del RPC. */
export function emptyDocumentTaskCounts(): Record<DocumentTaskBucket, number> {
  return {
    'falta-y-bloquea': 0,
    'por-revisar': 0,
    rechazados: 0,
    'falta-no-bloqueante': 0,
  }
}
