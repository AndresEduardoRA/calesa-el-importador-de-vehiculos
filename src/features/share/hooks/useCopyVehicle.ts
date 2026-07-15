'use client'

import { useState, useCallback, useRef, useEffect } from 'react'
import { toast } from 'sonner'
import { toPng } from 'html-to-image'
import type { QuoteWithLinks } from '@/features/cotizaciones/list/components/quote-list-item'
import { buildVehicleText } from '../share'
import type { CopyMode } from '../../cotizaciones/list/components/quote-accordion/types'

export function useCopyVehicle(quote: QuoteWithLinks) {
  const exportRef = useRef<HTMLDivElement>(null)
  const [logoBase64, setLogoBase64] = useState<string | null>(null)
  const [copyMode, setCopyMode] = useState<CopyMode>(null)
  const [copying, setCopying] = useState(false)
  const [renderForCopy, setRenderForCopy] = useState(false)

  useEffect(() => {
    fetch('/img/logo-text.png')
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader()
        reader.onloadend = () => setLogoBase64(reader.result as string)
        reader.readAsDataURL(blob)
      })
      .catch(() => {})
  }, [])

  const copyImg = useCallback(() => {
    if (copying) {
      return
    }
    setCopying(true)
    setCopyMode('img')
    setRenderForCopy(true)
  }, [copying])

  const copyTxt = useCallback(async () => {
    if (copying) {
      return
    }
    setCopying(true)
    try {
      await navigator.clipboard.writeText(buildVehicleText(quote))
      toast.success('Texto copiado')
    } catch {
      toast.error('No se pudo copiar el texto')
    } finally {
      setCopying(false)
    }
  }, [copying, quote])

  useEffect(() => {
    if (!renderForCopy) {
      return
    }
    let raf2: number
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(async () => {
        const node = exportRef.current
        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          setRenderForCopy(false)
          setCopying(false)
          setCopyMode(null)
          return
        }
        try {
          const dataUrl = await toPng(node, {
            cacheBust: true,
            pixelRatio: 2,
            width: node.scrollWidth,
            height: node.scrollHeight,
          })
          const pngResp = await fetch(dataUrl)
          const pngBlob = await pngResp.blob()

          if (typeof ClipboardItem === 'undefined') {
            toast.error('Tu navegador no soporta copiar imágenes')
            return
          }

          if (copyMode === 'both') {
            const textBlob = new Blob([buildVehicleText(quote)], {
              type: 'text/plain',
            })
            try {
              await navigator.clipboard.write([
                new ClipboardItem({
                  'image/png': pngBlob,
                  'text/plain': textBlob,
                }),
              ])
            } catch {
              // Fallback: write only image if multi-type fails
              await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': pngBlob }),
              ])
            }
            toast.success(
              'Imagen y texto copiados — pega la imagen primero, luego el texto',
            )
          } else {
            await navigator.clipboard.write([
              new ClipboardItem({ 'image/png': pngBlob }),
            ])
            toast.success('Imagen copiada')
          }
        } catch {
          toast.error('No se pudo copiar')
        } finally {
          setRenderForCopy(false)
          setCopying(false)
          setCopyMode(null)
        }
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderForCopy, copyMode])

  // ── Copia de imágenes remotas (fotos del auto) ──────────────────────────
  // Vía proxy same-origin para evitar CORS / canvas "tainted", y normalizando
  // a PNG porque es el único tipo que el portapapeles acepta de forma fiable.
  const [copyingImages, setCopyingImages] = useState(false)

  const copyImageUrl = useCallback(async (url: string) => {
    if (typeof ClipboardItem === 'undefined') {
      toast.error('Tu navegador no soporta copiar imágenes')
      return
    }
    setCopyingImages(true)
    try {
      const item = await imageUrlToClipboardItem(url)
      await navigator.clipboard.write([item])
      toast.success('Imagen copiada')
    } catch {
      toast.error('No se pudo copiar la imagen')
    } finally {
      setCopyingImages(false)
    }
  }, [])

  const copyAllImages = useCallback(async (urls: string[]) => {
    if (urls.length === 0) {
      return
    }
    if (typeof ClipboardItem === 'undefined') {
      toast.error('Tu navegador no soporta copiar imágenes')
      return
    }
    setCopyingImages(true)
    try {
      const items = await Promise.all(urls.map(imageUrlToClipboardItem))
      try {
        // Intento óptimo: varias imágenes en una sola escritura.
        await navigator.clipboard.write(items)
        toast.success(`${items.length} imágenes copiadas`)
      } catch {
        // Fallback: la mayoría de navegadores sólo aceptan una imagen.
        await navigator.clipboard.write([items[0]!])
        toast.info(
          'Tu navegador sólo permite copiar una imagen; copiamos la primera',
        )
      }
    } catch {
      toast.error('No se pudieron copiar las imágenes')
    } finally {
      setCopyingImages(false)
    }
  }, [])

  return {
    exportRef,
    logoBase64,
    copying,
    renderForCopy,
    copyImg,
    copyTxt,
    copyingImages,
    copyImageUrl,
    copyAllImages,
  }
}

/** Descarga una imagen remota (vía proxy) y la normaliza a un ClipboardItem PNG. */
async function imageUrlToClipboardItem(url: string): Promise<ClipboardItem> {
  const resp = await fetch(`/api/share/image?url=${encodeURIComponent(url)}`)
  if (!resp.ok) {
    throw new Error('fetch failed')
  }
  const blob = await resp.blob()
  const png = blob.type === 'image/png' ? blob : await blobToPng(blob)
  return new ClipboardItem({ 'image/png': png })
}

/** Convierte cualquier imagen a PNG vía canvas (el blob es same-origin, no taint). */
async function blobToPng(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('no canvas ctx')
  }
  ctx.drawImage(bitmap, 0, 0)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('toBlob failed'))),
      'image/png',
    )
  })
}
