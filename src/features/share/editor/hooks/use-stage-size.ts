'use client'

import { useEffect, useState } from 'react'

export interface StageSize {
  /** Factor de ajuste px-lógico → px-pantalla. 0 hasta la primera medición. */
  scale: number
  /** Tamaño en pantalla del Stage, ya escalado. */
  width: number
  height: number
}

/**
 * Ajusta un documento de `docWidth × docHeight` px lógicos al espacio que ocupe
 * `container`, sin deformarlo. El Stage se dibuja escalado, pero el documento se
 * mantiene siempre en sus px lógicos — por eso el export puede pedir la
 * resolución completa con `pixelRatio: 1 / scale` aunque en pantalla se vea a
 * 400px.
 *
 * No se amplía por encima de 1: un lienzo de 1080px de ancho estirado a 2000
 * se vería borroso.
 *
 * El contenedor entra como NODO, no como `ref`: el llamador lo guarda con un
 * `useState` y lo pasa. Así el hook solo devuelve números — si devolviera algo
 * llamado `ref`, el React Compiler daría por contaminado todo el objeto y
 * marcaría leer `scale`/`width` durante el render. Además, al ser estado, si el
 * contenedor se desmonta y se remonta (al cambiar de pestaña) el efecto se
 * vuelve a disparar solo y el `ResizeObserver` no queda observando un nodo
 * desconectado.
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

  const scale =
    box.width > 0 && box.height > 0
      ? Math.min(box.width / docWidth, box.height / docHeight, 1)
      : 0

  return {
    scale,
    width: Math.round(docWidth * scale),
    height: Math.round(docHeight * scale),
  }
}
