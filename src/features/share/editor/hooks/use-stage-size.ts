'use client'

import { useEffect, useState } from 'react'

export interface StageSize {
  /** Factor de ajuste px-lógico → px-pantalla para mostrar el doc entero. 0 hasta la primera medición. */
  fitScale: number
  /** Tamaño en pantalla del contenedor, sin ajustar al doc — es lo que mide el Stage siempre (modo fit o manual). */
  containerWidth: number
  containerHeight: number
}

/**
 * Mide `container` en pantalla y deriva `fitScale`: el factor que hace entrar
 * un documento de `docWidth × docHeight` px lógicos en ese espacio, sin
 * deformarlo y sin ampliarlo por encima de 1 (un lienzo de 1080px estirado a
 * 2000 se vería borroso). El Stage se dibuja escalado, pero el documento se
 * mantiene siempre en sus px lógicos.
 *
 * `containerWidth`/`containerHeight` son el box crudo del `ResizeObserver`,
 * sin relación con el doc: el llamador arma la posición/escala final del
 * Stage (fit o zoom manual) combinando estos números con su propio estado de
 * cámara — este hook no sabe de zoom ni de pan, solo mide.
 *
 * El contenedor entra como NODO, no como `ref`: el llamador lo guarda con un
 * `useState` y lo pasa. Así el hook solo devuelve números — si devolviera algo
 * llamado `ref`, el React Compiler daría por contaminado todo el objeto y
 * marcaría leer `fitScale`/`containerWidth` durante el render. Además, al ser
 * estado, si el contenedor se desmonta y se remonta (al cambiar de pestaña) el
 * efecto se vuelve a disparar solo y el `ResizeObserver` no queda observando
 * un nodo desconectado.
 */
export function useStageSize(
  container: HTMLElement | null,
  docWidth: number,
  docHeight: number,
): StageSize {
  const [box, setBox] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (!container) {
      return
    }
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) {
        setBox({ width: rect.width, height: rect.height })
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [container])

  const fitScale =
    box.width > 0 && box.height > 0
      ? Math.min(box.width / docWidth, box.height / docHeight, 1)
      : 0

  return {
    fitScale,
    containerWidth: box.width,
    containerHeight: box.height,
  }
}
