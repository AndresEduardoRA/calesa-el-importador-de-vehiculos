import type Konva from 'konva'
import type { EditorNode, NodePatch } from '../../types'

/** Nada por debajo de esto es manipulable con el ratón. */
export const MIN_NODE_SIZE = 16

export interface CanvasNodeProps<T extends EditorNode> {
  node: T
  isSelected: boolean
  onSelect: () => void
  onChange: (patch: NodePatch) => void
  /** Herramienta "mano" activa: el arrastre lo resuelve el Stage (paneo), no el nodo. */
  panMode?: boolean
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
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      onChange({ x: Math.round(e.target.x()), y: Math.round(e.target.y()) })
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
