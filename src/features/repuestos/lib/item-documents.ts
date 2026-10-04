/**
 * Documentos de un repuesto (B6 de docs/repuestos-y-flujos.md §2.2, §6.4). **La
 * regla vive en la base** (`change_part_item_state` cuenta los archivos al entrar
 * a una fase); esto es su espejo para dibujar —qué pide la próxima fase, cuánto
 * falta, qué subir— y para validar un archivo antes de subirlo. Puro y sin React.
 *
 * El espejo NO decide nada: si difiriera de la base, la pantalla diría una cosa y
 * el movimiento fallaría con otra. Por eso `part-item-documents.sql-parity.test.ts`
 * le pasa los mismos casos que la sonda de la base (`EVALUATOR_CASES`) y exige el
 * mismo resultado.
 */

import {
  MIME_GROUPS,
  formatMimeGroupsLabel,
} from '@/features/configuracion/lib/document-mime-groups'
import type { PartTransition, PedidoState } from '../types'

export type DocumentStatus = 'pending' | 'uploaded' | 'approved' | 'rejected'

/** Un archivo de un repuesto, tal como lo muestra el drawer. */
export interface PartDocument {
  id: string
  itemId: string
  documentTypeId: string
  status: DocumentStatus
  /**
   * ¿Hay un archivo? Es `false` sólo mientras `status = 'pending'`. La ruta del
   * objeto NO viaja a la pantalla: ver el archivo pide una URL firmada por id
   * (`/api/repuestos/documento-url`), y la RLS de la fila decide quién la recibe.
   */
  hasFile: boolean
  filename: string | null
  mimeType: string | null
  sizeBytes: number | null
  notes: string | null
  createdAt: string
  uploadedBy: string | null
  reviewedAt: string | null
}

/**
 * Lo mínimo de un archivo para dibujar su fila. Lo comparten los documentos de repuestos y los de las
 * unidades China (C5): `DocumentFileRow` es genérico sobre esto, y cada feature trae su propia forma
 * completa (`PartDocument`, `ChinaDocument`).
 */
export type DocumentFileData = Pick<
  PartDocument,
  'id' | 'status' | 'hasFile' | 'filename' | 'sizeBytes'
>

/** Un tipo de documento que se puede elegir al subir. */
export interface DocumentTypeOption {
  id: string
  name: string
}

/** Un requisito de documento de una fase (`part_state_requirements`, `kind = 'document'`). */
export interface DocumentRequirement {
  stateId: string
  documentTypeId: string
  documentTypeName: string
  minFiles: number
  /** `null` = sin tope. */
  maxFiles: number | null
  /** `null` = lo que acepte el bucket. */
  allowedMimeTypes: string[] | null
  isBlocking: boolean
}

// ── La regla (espejo de change_part_item_state) ─────────────────────────────

/** Lo mínimo de un archivo para contarlo. */
type Countable = Pick<PartDocument, 'documentTypeId' | 'status' | 'mimeType'>

/**
 * ¿Cuenta este archivo para este requisito? Aprobado, del tipo pedido y de un
 * formato admitido. Un `mime_type` **nulo** cuenta para cualquier lista (un archivo
 * sin dato de formato no se excluye por falta de dato; mismo criterio que
 * `vehicle_documents`, A5b). Los borrados ya no llegan: la query no los trae.
 */
export function countsTowardRequirement(
  doc: Countable,
  req: Pick<DocumentRequirement, 'documentTypeId' | 'allowedMimeTypes'>,
): boolean {
  return (
    doc.documentTypeId === req.documentTypeId &&
    doc.status === 'approved' &&
    (req.allowedMimeTypes == null ||
      doc.mimeType == null ||
      req.allowedMimeTypes.includes(doc.mimeType))
  )
}

export interface RequirementProgress {
  /** Aprobados que cuentan. */
  approved: number
  /** Subidos sin revisar del mismo tipo (todavía no cuentan). */
  toReview: number
  /** Subidos y aprobados del tipo: los que pueden terminar contando (los rechazados y los pendientes sin archivo no). */
  alive: number
  /** Entre el mínimo y el tope. */
  met: boolean
  /** Se pasó del tope: también deja el requisito sin cumplir. */
  exceeded: boolean
  /** Cuántos aprobados faltan para el mínimo (0 si ya está). */
  missing: number
}

export function requirementProgress(
  req: DocumentRequirement,
  docs: readonly Countable[],
): RequirementProgress {
  const approved = docs.filter((d) => countsTowardRequirement(d, req)).length
  const ofType = docs.filter((d) => d.documentTypeId === req.documentTypeId)
  const toReview = ofType.filter((d) => d.status === 'uploaded').length
  const alive = ofType.filter(
    (d) => d.status === 'uploaded' || d.status === 'approved',
  ).length
  const exceeded = req.maxFiles != null && approved > req.maxFiles
  const met = approved >= req.minFiles && !exceeded
  return {
    approved,
    toReview,
    alive,
    met,
    exceeded,
    missing: Math.max(req.minFiles - approved, 0),
  }
}

export function isRequirementMet(
  req: DocumentRequirement,
  docs: readonly Countable[],
): boolean {
  return requirementProgress(req, docs).met
}

// ── Lo que pide la próxima fase ─────────────────────────────────────────────

/** Una fase destino y los documentos que pide para entrar. */
export interface DestinationRequirements {
  state: PedidoState
  requirements: DocumentRequirement[]
}

/**
 * Los requisitos de documento de **cada fase a la que el repuesto puede ir desde
 * donde está** (transiciones salientes hacia fases activas), agrupados por
 * destino y sin los destinos que no piden ningún archivo. Es «lo que pide la
 * próxima fase»: con un flujo lineal hay un solo grupo.
 */
export function requirementsForNextPhases(
  currentStateId: string,
  states: readonly PedidoState[],
  transitions: readonly PartTransition[],
  requirements: readonly DocumentRequirement[],
): DestinationRequirements[] {
  const byId = new Map(states.map((s) => [s.id, s]))
  const out: DestinationRequirements[] = []
  const seen = new Set<string>()
  for (const t of transitions) {
    if (t.fromStateId !== currentStateId || seen.has(t.toStateId)) {
      continue
    }
    const state = byId.get(t.toStateId)
    if (!state || !state.isActive) {
      continue
    }
    seen.add(t.toStateId)
    const reqs = requirements
      .filter((r) => r.stateId === t.toStateId)
      .sort((a, b) => a.documentTypeName.localeCompare(b.documentTypeName))
    if (reqs.length > 0) {
      out.push({ state, requirements: reqs })
    }
  }
  return out
}

// ── Lo que espera la próxima fase (E2) ──────────────────────────────────────

/**
 * Una ESPERA de una fase de Repuestos a una fase de USA, tal como la devuelve
 * `part_project_waits()` (E2, docs/flujos-por-origen.md §3.3): el vehículo del proyecto tiene
 * que haber llegado a esa fase. **La regla es de la base** (`change_part_item_state` la evalúa
 * con `_vehicle_reached_state`); esto sólo la dibuja. Una espera que no aplica (proyecto
 * externo, venta suelta, vehículo ilegible) no trae fila.
 */
export interface ProjectWait {
  /** La fase de Repuestos que lleva la espera: a la que el repuesto quiere entrar. */
  stateId: string
  /** `false`: sólo avisa y no frena. */
  isBlocking: boolean
  /** El vehículo llegó (`arrived` o `passed`). `ended` y `pending` no cumplen. */
  met: boolean
  /** El motivo, redactado por la base: «Vehículo en «En patio»». */
  label: string
}

/** La forma de una fila de `part_project_waits()`. */
export interface ProjectWaitRow {
  state_id: string
  is_blocking: boolean
  /** `arrived` | `passed` cumplen; `pending` | `ended` no. */
  status: string
  label: string
}

/** La fila del RPC, traducida: cumple con `arrived` o `passed` (la regla de la base, §3.3). */
export function toProjectWait(row: ProjectWaitRow): ProjectWait {
  return {
    stateId: row.state_id,
    isBlocking: row.is_blocking,
    met: row.status === 'arrived' || row.status === 'passed',
    label: row.label,
  }
}

/** Una fase destino y las esperas que lleva. */
export interface DestinationWaits {
  state: PedidoState
  waits: ProjectWait[]
}

/**
 * Las esperas de **cada fase a la que el repuesto puede ir desde donde está** (las mismas
 * transiciones salientes hacia fases activas de `requirementsForNextPhases`), agrupadas por
 * destino y sin los destinos que no esperan nada. Las que frenan primero.
 */
export function waitsForNextPhases(
  currentStateId: string,
  states: readonly PedidoState[],
  transitions: readonly PartTransition[],
  waits: readonly ProjectWait[],
): DestinationWaits[] {
  const byId = new Map(states.map((s) => [s.id, s]))
  const out: DestinationWaits[] = []
  const seen = new Set<string>()
  for (const t of transitions) {
    if (t.fromStateId !== currentStateId || seen.has(t.toStateId)) {
      continue
    }
    const state = byId.get(t.toStateId)
    if (!state || !state.isActive) {
      continue
    }
    seen.add(t.toStateId)
    const mine = waits
      .filter((w) => w.stateId === t.toStateId)
      .sort(
        (a, b) =>
          Number(b.isBlocking && !b.met) - Number(a.isBlocking && !a.met) ||
          a.label.localeCompare(b.label, 'es'),
      )
    if (mine.length > 0) {
      out.push({ state, waits: mine })
    }
  }
  return out
}

export interface ItemDocumentSummary {
  /** Archivos vivos del repuesto (de cualquier tipo). */
  total: number
  /** Subidos que esperan revisión. */
  toReview: number
  /** Requisitos BLOQUEANTES de las fases alcanzables (cada par fase × tipo). */
  required: number
  /** Cuántos de esos ya se cumplen. */
  met: number
  /**
   *  · `none` — la próxima fase no pide archivos;
   *  · `ok` — pide y están todos;
   *  · `missing` — pide y falta alguno.
   */
  tone: 'none' | 'ok' | 'missing'
}

/** El indicador de un repuesto en la hoja: cuántos requisitos de la próxima fase se cumplen. */
export function summarizeItemDocuments(
  docs: readonly PartDocument[],
  groups: readonly DestinationRequirements[],
): ItemDocumentSummary {
  const blocking = groups.flatMap((g) =>
    g.requirements.filter((r) => r.isBlocking),
  )
  const met = blocking.filter((r) => isRequirementMet(r, docs)).length
  return {
    total: docs.length,
    toReview: docs.filter((d) => d.status === 'uploaded').length,
    required: blocking.length,
    met,
    tone:
      blocking.length === 0
        ? 'none'
        : met === blocking.length
          ? 'ok'
          : 'missing',
  }
}

// ── Textos ──────────────────────────────────────────────────────────────────

/** «2 a 4», «1 o más», «exactamente 2». */
export function formatCountRange(min: number, max: number | null): string {
  if (max == null) {
    return `${min} o más`
  }
  return max === min ? `exactamente ${min}` : `${min} a ${max}`
}

/**
 * Lo que pide un requisito, corto: **«PDF · 2 a 4»**, «Imágenes · 1 o más»,
 * «2 a 4» si acepta cualquier formato. El formato sale de los grupos que ofrece
 * la configuración (`document-mime-groups`), nunca de un mime suelto.
 */
export function formatRequirementCaption(
  req: Pick<DocumentRequirement, 'minFiles' | 'maxFiles' | 'allowedMimeTypes'>,
): string {
  const format = formatMimeGroupsLabel(req.allowedMimeTypes)
  return [format, formatCountRange(req.minFiles, req.maxFiles)]
    .filter(Boolean)
    .join(' · ')
}

/** «1 de 2 aprobados», con el aviso de tope si se pasó. */
export function formatProgress(
  req: Pick<DocumentRequirement, 'minFiles' | 'maxFiles'>,
  progress: RequirementProgress,
): string {
  if (progress.exceeded && req.maxFiles != null) {
    return `Hay ${progress.approved} aprobados y se admiten hasta ${req.maxFiles}`
  }
  return `${progress.approved} de ${req.minFiles} aprobados`
}

export const STATUS_LABEL: Record<DocumentStatus, string> = {
  pending: 'Pendiente',
  uploaded: 'Por revisar',
  approved: 'Aprobado',
  rejected: 'Rechazado',
}

/** Tamaño legible: «850 KB», «1,4 MB». */
export function formatFileSize(bytes: number | null): string {
  if (bytes == null) {
    return ''
  }
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

// ── Validar un archivo antes de subirlo ─────────────────────────────────────

/**
 * El tope de tamaño de `vehicle-files` (el bucket que comparten los documentos
 * de repuestos, §6.4): `file_size_limit` = 20 MB. Copia propia, fijada contra
 * `storage.buckets` por `part-item-documents.sql-parity.test.ts`.
 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024

/** Los formatos que acepta el bucket: la unión de los grupos que ofrece la configuración. */
export const BUCKET_MIME_TYPES: readonly string[] = MIME_GROUPS.flatMap(
  (g) => g.mimeTypes,
)

/**
 * Valida tipo y tamaño antes de subir. `null` = válido. Con un requisito, además
 * el formato tiene que ser uno de los que pide: la base no lo impide al subir (el
 * archivo simplemente no contaría), pero subir un archivo que de entrada no puede
 * cumplir el requisito sólo confunde.
 */
export function validateDocumentFile(
  file: Pick<File, 'type' | 'size' | 'name'>,
  requirement?: Pick<DocumentRequirement, 'allowedMimeTypes'> | null,
): string | null {
  if (!BUCKET_MIME_TYPES.includes(file.type)) {
    return 'Formato no admitido. Usá PDF, JPG, PNG, WEBP o HEIC.'
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'El archivo supera los 20 MB.'
  }
  if (
    requirement?.allowedMimeTypes != null &&
    !requirement.allowedMimeTypes.includes(file.type)
  ) {
    const label = formatMimeGroupsLabel(requirement.allowedMimeTypes)
    return label
      ? `Este documento pide ${label}.`
      : 'Este formato no es el que pide el documento.'
  }
  return null
}

/**
 * Avisa —sin impedir— cuando subir estos archivos puede pasarse del tope del
 * requisito (§2.2: «la pantalla de subida lo advierte antes»). Cuenta los vivos
 * que no están rechazados más los que se van a subir.
 */
export function warnIfOverCap(
  req: Pick<DocumentRequirement, 'maxFiles'>,
  progress: Pick<RequirementProgress, 'alive'>,
  staged: number,
): string | null {
  if (req.maxFiles == null || staged === 0) {
    return null
  }
  const total = progress.alive + staged
  return total > req.maxFiles
    ? `Con estos archivos habría ${total} y se admiten hasta ${req.maxFiles}: si se aprueban todos, el requisito quedaría sin cumplir.`
    : null
}

// ── El nombre del objeto ────────────────────────────────────────────────────

/** El prefijo de repuestos en `vehicle-files`: lo que las políticas de storage miran. */
export const PARTS_PREFIX = 'parts/'

/**
 * El nombre de un archivo apto para una clave de Storage: sin tildes ni
 * caracteres que el bucket rechaza, acotado. El nombre original se guarda aparte
 * (`filename`) para mostrarlo.
 */
export function safeObjectName(rawName: string): string {
  // Sólo la última parte: un navegador da `File.name` sin carpetas, pero un nombre
  // con barras no puede colarse como una ruta ni confundir a la extensión.
  const name = rawName.split(/[\\/]/).pop() ?? rawName
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot).toLowerCase() : ''
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 60)
  const safeExt = ext.replace(/[^a-z0-9.]/g, '').slice(0, 8)
  return `${base || 'archivo'}${safeExt}`
}

/**
 * `parts/{proyecto}/{ítem}/{uuid}-{archivo}` (§6.4). El uuid hace único cada
 * objeto: dos subidas del mismo archivo no se pisan ni se comparten, así que
 * revertir una no puede romper la otra. El tercer segmento **tiene que** ser el
 * id del ítem: lo exige el CHECK de la tabla.
 */
export function buildPartDocumentPath(
  projectId: string,
  itemId: string,
  filename: string,
  uuid: string,
): string {
  return `${PARTS_PREFIX}${projectId}/${itemId}/${uuid}-${safeObjectName(filename)}`
}
