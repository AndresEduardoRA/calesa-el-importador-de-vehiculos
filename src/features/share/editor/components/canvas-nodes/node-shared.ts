import type Konva from 'konva'
import type { EditorNode, NodePatch } from '../../types'

/** Nada por debajo de esto es manipulable con el ratón. */
export const MIN_NODE_SIZE = 16

/** Umbral de snap al centro del doc, en px lógicos del doc (ver `dragBoundFunc` abajo). */
export const SNAP_THRESHOLD = 26

export interface CanvasNodeProps<T extends EditorNode> {
  node: T
  isSelected: boolean
  onSelect: () => void
  onChange: (patch: NodePatch) => void
  /** Herramienta "mano" activa: el arrastre lo resuelve el Stage (paneo), no el nodo. */
  panMode?: boolean
  /** Tamaño lógico del doc, para el snap al centro durante el arrastre. */
  docSize?: { width: number; height: number }
  /** Prende/apaga las guías de snap (estado local a `editor-canvas.tsx`). */
  onGuideChange?: (v: boolean, h: boolean) => void
}

/**
 * Convierte un punto del espacio de pantalla del `Stage` (el que usa
 * `dragBoundFunc`, con el `x`/`y`/`scaleX` del Stage ya aplicados) a px
 * lógicos del documento, y viceversa. Factoriza la única parte de la
 * matemática de snap que es igual para todos los nodos — el offset de ancla
 * (esquina vs. centro, ver la elipse en `shape-canvas-node.tsx`) es lo único
 * que cambia según el nodo.
 */
export function toDocPoint(
  stage: Konva.Stage,
  p: Konva.Vector2d,
): Konva.Vector2d {
  const scale = stage.scaleX()
  return { x: (p.x - stage.x()) / scale, y: (p.y - stage.y()) / scale }
}

export function toScreenPoint(
  stage: Konva.Stage,
  p: Konva.Vector2d,
): Konva.Vector2d {
  const scale = stage.scaleX()
  return { x: stage.x() + p.x * scale, y: stage.y() + p.y * scale }
}

/**
 * Props comunes a todos los nodos: identidad para que el `Transformer` los
 * encuentre por id, selección al pulsar, y confirmación de la posición al
 * soltar el arrastre.
 *
 * El commit va en `onDragEnd`, no en `onDragMove`: así un arrastre entero es un
 * solo paso de deshacer.
 */
export function baseNodeProps<T extends EditorNode>({
  node,
  onSelect,
  onChange,
  panMode,
  docSize,
  onGuideChange,
}: CanvasNodeProps<T>) {
  return {
    id: node.id,
    x: node.x,
    y: node.y,
    rotation: node.rotation,
    opacity: node.opacity,
    // Con la mano puesta el nodo no se arrastra: si no, Konva resolvería el
    // drag sobre el nodo (el primer ancestro `draggable` desde el target) en
    // vez de dejarlo subir hasta el Stage, que es quien tiene que panear.
    draggable: !node.locked && !panMode,
    onMouseDown: onSelect,
    onTouchStart: onSelect,
    /**
     * Snap al centro del doc mientras se arrastra. Cubre todos los nodos
     * anclados por su esquina superior izquierda (todos salvo la elipse, que
     * se sobreescribe en `shape-canvas-node.tsx` por la misma razón que ya
     * sobreescribe `x`/`y`/`onDragEnd`: Konva la ancla por el centro).
     */
    dragBoundFunc(this: Konva.Node, pos: Konva.Vector2d): Konva.Vector2d {
      if (!docSize) {
        return pos
      }
      const stage = this.getStage()
      if (!stage) {
        return pos
      }
      const p = toDocPoint(stage, pos)
      const w = node.width
      // Todas las variantes salvo texto guardan `height`; el texto lo
      // autocalcula Konva y `this.height()` ya da el valor correcto ahí
      // (`Text` lo sobreescribe — no así `Group`, que es lo que usan
      // foto/logo/tarjeta, pero esas nunca caen en esta rama porque sí
      // tienen `height` guardada).
      const h = 'height' in node ? node.height : this.height()
      const snapV = Math.abs(p.x + w / 2 - docSize.width / 2) < SNAP_THRESHOLD
      const snapH = Math.abs(p.y + h / 2 - docSize.height / 2) < SNAP_THRESHOLD
      if (snapV) {
        p.x = docSize.width / 2 - w / 2
      }
      if (snapH) {
        p.y = docSize.height / 2 - h / 2
      }
      onGuideChange?.(snapV, snapH)
      return toScreenPoint(stage, p)
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      onChange({ x: Math.round(e.target.x()), y: Math.round(e.target.y()) })
      onGuideChange?.(false, false)
    },
  }
}

/**
 * Traduce una transformación de Konva al documento.
 *
 * El `Transformer` escala el nodo (`scaleX`/`scaleY`) en vez de cambiar su
 * tamaño. Se convierte esa escala a `width`/`height` reales y se devuelve la
 * escala a 1, para que el documento siga guardando medidas absolutas y no un
 * factor acumulado — si no, exportar a otro tamaño daría resultados distintos.
 */
export function commitTransform(
  target: Konva.Node,
  node: { width: number; height: number },
  onChange: (patch: NodePatch) => void,
): void {
  const scaleX = target.scaleX()
  const scaleY = target.scaleY()
  target.scaleX(1)
  target.scaleY(1)
  onChange({
    x: Math.round(target.x()),
    y: Math.round(target.y()),
    rotation: Math.round(target.rotation()),
    width: Math.max(MIN_NODE_SIZE, Math.round(node.width * scaleX)),
    height: Math.max(MIN_NODE_SIZE, Math.round(node.height * scaleY)),
  })
}
