/** Geometría con la que se dibuja una imagen dentro de la caja de su nodo. */
export interface ImageFitBox {
  x: number
  y: number
  width: number
  height: number
  /** Sub-rect de la imagen original a dibujar. Solo en `cover`. */
  crop?: { x: number; y: number; width: number; height: number }
}

/**
 * Encaja una imagen en la caja de su nodo sin deformarla.
 *
 * - `cover`: llena la caja y recorta el sobrante, centrado. Se resuelve con el
 *   `crop` de Konva en vez de escalando, para que el nodo conserve el tamaño
 *   que el usuario le dio.
 * - `contain`: la imagen entra entera y se centra; sobra fondo a los lados.
 */
export function fitImage(
  imageWidth: number,
  imageHeight: number,
  boxWidth: number,
  boxHeight: number,
  fit: 'cover' | 'contain',
): ImageFitBox {
  const box = { x: 0, y: 0, width: boxWidth, height: boxHeight }
  if (imageWidth <= 0 || imageHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) {
    return box
  }

  const boxRatio = boxWidth / boxHeight
  const imageRatio = imageWidth / imageHeight

  if (fit === 'cover') {
    if (imageRatio > boxRatio) {
      // Imagen más ancha que la caja: se recortan los lados.
      const cropWidth = imageHeight * boxRatio
      return {
        ...box,
        crop: {
          x: (imageWidth - cropWidth) / 2,
          y: 0,
          width: cropWidth,
          height: imageHeight,
        },
      }
    }
    // Imagen más alta: se recortan arriba y abajo.
    const cropHeight = imageWidth / boxRatio
    return {
      ...box,
      crop: {
        x: 0,
        y: (imageHeight - cropHeight) / 2,
        width: imageWidth,
        height: cropHeight,
      },
    }
  }

  // contain
  const scale = Math.min(boxWidth / imageWidth, boxHeight / imageHeight)
  const width = imageWidth * scale
  const height = imageHeight * scale
  return {
    x: (boxWidth - width) / 2,
    y: (boxHeight - height) / 2,
    width,
    height,
  }
}
