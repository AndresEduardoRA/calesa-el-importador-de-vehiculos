'use client'

import { useEffect, useState } from 'react'
import { toCanvasSrc } from '../lib/canvas-src'

/**
 * Caché de imágenes ya cargadas, a nivel de módulo: la misma foto usada en dos
 * nodos (o tras cambiar de formato) se descarga una sola vez.
 */
const cache = new Map<string, Promise<HTMLImageElement>>()

function loadImage(src: string): Promise<HTMLImageElement> {
  const hit = cache.get(src)
  if (hit) {
    return hit
  }
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image()
    // Sin `crossOrigin` — ver toCanvasSrc: la src ya es same-origin.
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`No se pudo cargar la imagen: ${src}`))
    img.src = src
  })
  // Un fallo no se cachea: que un reintento pueda volver a pedirla.
  pending.catch(() => cache.delete(src))
  cache.set(src, pending)
  return pending
}

export interface CanvasImage {
  image: HTMLImageElement | null
  /** La carga terminó y falló (sirve para pintar un marcador en el lienzo). */
  failed: boolean
}

/**
 * Carga una imagen lista para meter en un `Konva.Image`, ya proxeada.
 *
 * El resultado se guarda junto a la url que lo produjo, así que una respuesta
 * que llega tarde tras cambiar de `url` se descarta sola en el render — sin
 * `setState` síncrono dentro del efecto, que el React Compiler marca.
 */
export function useCanvasImage(url: string | null): CanvasImage {
  const [entry, setEntry] = useState<{
    url: string
    image: HTMLImageElement | null
  } | null>(null)

  useEffect(() => {
    if (!url) {
      return
    }
    let cancelled = false
    loadImage(toCanvasSrc(url)).then(
      (image) => {
        if (!cancelled) {
          setEntry({ url, image })
        }
      },
      () => {
        if (!cancelled) {
          setEntry({ url, image: null })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [url])

  const current = entry && entry.url === url ? entry : null
  return {
    image: current?.image ?? null,
    failed: current != null && current.image == null,
  }
}

export interface CanvasImagesReady {
  /** Todas las imágenes del documento terminaron (con éxito o no). */
  allReady: boolean
  /** Las que fallaron, por su URL original. */
  failed: string[]
}

/**
 * Estado de carga del conjunto de imágenes que usa el lienzo.
 *
 * Sirve para no dejar exportar mientras algo sigue cargando: el PNG saldría con
 * el placeholder "Cargando…" horneado dentro, que además se confunde con un
 * fallo de CORS. Comparte la caché de módulo con `useCanvasImage`, así que
 * pedirlas aquí no dispara ni una descarga extra.
 */
export function useCanvasImagesReady(srcs: string[]): CanvasImagesReady {
  // Una clave escalar evita re-lanzar el efecto por un array nuevo con el mismo
  // contenido, que es lo que produce el render en cada cambio del documento.
  const key = srcs.join('\n')

  const [entry, setEntry] = useState<{ key: string; failed: string[] } | null>(
    null,
  )

  useEffect(() => {
    let cancelled = false
    const list = key === '' ? [] : key.split('\n')
    Promise.all(
      list.map((src) =>
        loadImage(toCanvasSrc(src)).then(
          () => null,
          () => src,
        ),
      ),
    ).then((results) => {
      if (!cancelled) {
        setEntry({
          key,
          failed: results.filter((r): r is string => r !== null),
        })
      }
    })
    return () => {
      cancelled = true
    }
  }, [key])

  const current = entry && entry.key === key ? entry : null
  return { allReady: current != null, failed: current?.failed ?? [] }
}
