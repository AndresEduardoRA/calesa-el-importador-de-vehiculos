'use client'

import 'photoswipe/style.css'
import { useEffect, useId } from 'react'
import { registerOpenModal, unregisterOpenModal } from './modal'

interface PhotoSwipeViewerProps {
  images: string[]
  index?: number
  onClose: () => void
}

export function PhotoSwipeViewer({
  images,
  index = 0,
  onClose,
}: PhotoSwipeViewerProps) {
  const id = useId()

  // Photoswipe cierra por Escape con su propio listener interno, sin pasar
  // por `Drawer`/`Modal`. Sin este registro, `Drawer.hasOpenModal()` no se
  // entera de que hay un visor encima y el mismo Escape cierra las dos cosas.
  useEffect(() => {
    registerOpenModal(id)
    return () => unregisterOpenModal(id)
  }, [id])

  useEffect(() => {
    if (images.length === 0) {
      onClose()
      return
    }

    let closed = false

    import('photoswipe').then(({ default: PhotoSwipe }) => {
      if (closed) {
        return
      }

      const pswp = new PhotoSwipe({
        dataSource: images.map((src) => ({ src, width: 1080, height: 720 })),
        index,
        showHideAnimationType: 'fade' as const,
        bgOpacity: 0.92,
        closeTitle: 'Cerrar',
        zoomTitle: 'Zoom',
        arrowPrevTitle: 'Anterior',
        arrowNextTitle: 'Siguiente',
        errorMsg: 'No se pudo cargar la imagen',
      })

      pswp.on('close', () => {
        if (!closed) {
          closed = true
          onClose()
        }
      })

      pswp.init()
    })

    return () => {
      closed = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}
