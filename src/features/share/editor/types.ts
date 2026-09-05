import type { ArtFormat } from '../types'
import type { ImportSource } from '@/types/database'

/**
 * La cotización tal como la ve el editor: forma neutra, ya resuelta por quien la
 * abre (USA o China). El editor no sabe de `vehicles` ni de `catalog_vehicles`,
 * igual que `ShareableQuote` aísla al `ShareModal` del esquema de la BD.
 */
export interface EditorQuote {
  id: string
  /** Título de la cotización, o el nombre del vehículo si no tiene. */
  title: string
  vehicleName: string | null
  year: number | null
  lot: string | null
  /** Fotos ya unificadas: columnas de `vehicles` en USA, catálogo en China. */
  photos: string[]
  auctionDate: string | null
  auctionEndAt: string | null
  yardTz: string | null
  /** Total en la moneda que corresponda al `exchange_mode` de la cotización. */
  totalUsd: number | null
  importSource: ImportSource
}

// ── Documento del lienzo ─────────────────────────────────────────────────────
//
// `EditorDoc` es JSON puro y es la ÚNICA fuente de verdad del lienzo: react-konva
// lo renderiza de forma declarativa. No se usa `stage.toJSON()` de Konva porque
// no sabe serializar un `HTMLImageElement` (perdería todas las fotos) y hornearía
// nombres de clase de Konva en lo que mañana se guarde en la BD.
//
// Guardar plantilla = `JSON.stringify(doc)`. Restaurar = `parseDoc(texto)`.

/** Versión del formato del documento; sube si cambia de forma incompatible. */
export const EDITOR_DOC_VERSION = 1

export interface EditorDoc {
  version: typeof EDITOR_DOC_VERSION
  format: ArtFormat['key']
  /** Px lógicos del formato (1080×1920 en story). El Stage escala, el doc no. */
  width: number
  height: number
  background: BackgroundSpec
  /** El orden del array ES el orden de capas: el índice 0 va al fondo. */
  nodes: EditorNode[]
}

export type BackgroundSpec =
  | { kind: 'solid'; color: string }
  | {
      kind: 'gradient'
      from: string
      to: string
      /** Ángulo en grados; 0 = de arriba abajo. */
      angle: number
    }

export type EditorNode =
  TextNode | PhotoNode | LogoNode | QuoteCardNode | ShapeNode

/**
 * Parche parcial de un nodo. Es la intersección de todas las variantes sin
 * `id`/`type` (los dos campos que nunca se editan): las claves que comparten
 * varias variantes tienen el mismo tipo en todas, así que la intersección es
 * sana y da autocompletado, en vez de un `Record<string, unknown>`.
 */
export type NodePatch = Partial<
  Omit<TextNode, 'id' | 'type'> &
    Omit<PhotoNode, 'id' | 'type'> &
    Omit<LogoNode, 'id' | 'type'> &
    Omit<QuoteCardNode, 'id' | 'type'> &
    Omit<ShapeNode, 'id' | 'type'>
>

interface BaseNode {
  id: string
  /** Coordenadas en px lógicos del documento, nunca en px de pantalla. */
  x: number
  y: number
  rotation: number
  opacity: number
  locked?: boolean
  hidden?: boolean
}

export interface TextNode extends BaseNode {
  type: 'text'
  /**
   * Lo que se pinta, siempre. Es la única fuente de verdad del render: aunque
   * el texto venga de la fecha de subasta, se guarda ya resuelto para que
   * dibujar no dependa de recalcular nada.
   */
  text: string
  width: number
  fontSize: number
  fontFamily: string
  fill: string
  align: 'left' | 'center' | 'right'
  fontStyle: string
  lineHeight: number
  /**
   * Marca que `text` se generó desde la fecha de subasta. Guarda con qué zona y
   * con qué fecha, para que el panel pueda regenerarlo al cambiarlas — no para
   * recalcularlo en cada render.
   */
  auction?: { zone: string; endAtOverride: string | null } | undefined
}

export interface PhotoNode extends BaseNode {
  type: 'photo'
  /** La URL REMOTA original. La proxificación a same-origin es de runtime. */
  src: string
  width: number
  height: number
  fit: 'cover' | 'contain'
  cornerRadius: number
}

export interface LogoNode extends BaseNode {
  type: 'logo'
  width: number
  height: number
}

/**
 * La tarjeta de cotización. No guarda QUÉ tarjeta usar a propósito: se resuelve
 * por `import_source` en el runtime, así el bug de que China exportaba con la
 * tarjeta USA no puede volver por una plantilla vieja.
 */
export interface QuoteCardNode extends BaseNode {
  type: 'quote-card'
  width: number
  height: number
}

export interface ShapeNode extends BaseNode {
  type: 'shape'
  shape: 'rect' | 'ellipse'
  width: number
  height: number
  fill: string
  /**
   * Si está, sustituye a `fill`. Es lo que convierte una forma en un "efecto"
   * (scrim, viñeta, tinte) sin necesidad de un tipo de nodo aparte.
   */
  gradient?: { from: string; to: string; angle: number } | undefined
  cornerRadius: number
}

// ── Plantillas guardadas (BD) ────────────────────────────────────────────────
//
// `share_templates` (Supabase): mismo vocabulario que `contact_companies`
// (`visibility`/`owner_id`), sin su gate de rol admin/owner — ver la
// migración. `doc` en la fila cruda es `Json` sin parsear; este es el tipo de
// dominio que arma `editor/queries/templates.ts`, con `doc` ya validado por
// `parseDoc` — nunca se vuelve a parsear después de la query.
//
// Aplicar una plantilla es literal: `replaceDoc(template.doc)` en
// `share-editor.tsx` — mismo criterio que ya usa `handlePasteDoc` hoy, sin
// recalcular fotos ni texto de subasta contra la cotización nueva. (Todavía
// sin UI que lo llame — ver el README de la feature.)

export type ShareTemplateVisibility = 'private' | 'shared'

export interface ShareTemplate {
  id: string
  name: string
  doc: EditorDoc
  thumbnail: string | null
  visibility: ShareTemplateVisibility
  ownerId: string
  createdAt: string
  updatedAt: string
}
