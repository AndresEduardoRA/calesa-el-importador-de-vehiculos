export const MAX_ZOOM = 3
/** Piso por defecto del zoom manual — igual que el prototipo de referencia. */
export const DEFAULT_MIN_ZOOM = 0.08
/** Factor de paso de los botones ± y del "100%" relativo. */
export const ZOOM_STEP_FACTOR = 1.25
/** Factor por tick de rueda — más fino que el paso de los botones. */
export const WHEEL_ZOOM_FACTOR = 1.08

/**
 * Clampea el zoom manual a `[floor, MAX_ZOOM]`. `floor` normalmente es
 * `DEFAULT_MIN_ZOOM`, pero se relaja hacia abajo hasta `fitScale` cuando el
 * viewport es tan chico que ni `DEFAULT_MIN_ZOOM` alcanzaría a mostrar el doc
 * ya ajustado — evita que entrar en zoom manual fuerce un salto hacia adentro.
 */
export function clampZoom(zoom: number, floor: number): number {
  return Math.min(MAX_ZOOM, Math.max(floor, zoom))
}

export function zoomFloor(fitScale: number): number {
  return Math.min(DEFAULT_MIN_ZOOM, fitScale > 0 ? fitScale : DEFAULT_MIN_ZOOM)
}

/** Centrado puro del doc dentro del contenedor a una escala dada, sin pan. */
export function centeredPosition(
  containerWidth: number,
  containerHeight: number,
  docWidth: number,
  docHeight: number,
  scale: number,
): { x: number; y: number } {
  return {
    x: containerWidth / 2 - (docWidth * scale) / 2,
    y: containerHeight / 2 - (docHeight * scale) / 2,
  }
}

/**
 * Zoom centrado en el puntero: dado el estado actual del Stage (escala y
 * posición en px de pantalla) y dónde está el puntero, calcula la nueva
 * escala (clampeada) y la posición que deja ese mismo punto del documento
 * bajo el puntero después de aplicar el zoom.
 */
export function wheelZoom({
  oldScale,
  stageX,
  stageY,
  pointer,
  deltaY,
  floor,
}: {
  oldScale: number
  stageX: number
  stageY: number
  pointer: { x: number; y: number }
  deltaY: number
  floor: number
}): { scale: number; x: number; y: number } {
  const contentPoint = {
    x: (pointer.x - stageX) / oldScale,
    y: (pointer.y - stageY) / oldScale,
  }
  const scale = clampZoom(
    oldScale * (deltaY > 0 ? 1 / WHEEL_ZOOM_FACTOR : WHEEL_ZOOM_FACTOR),
    floor,
  )
  return {
    scale,
    x: pointer.x - contentPoint.x * scale,
    y: pointer.y - contentPoint.y * scale,
  }
}
