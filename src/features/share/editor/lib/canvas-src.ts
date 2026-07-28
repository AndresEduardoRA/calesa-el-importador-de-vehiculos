/**
 * Convierte la URL de una imagen en una `src` que el lienzo puede exportar.
 *
 * Esto es la pieza que hace viable el editor: una imagen remota sin cabeceras
 * CORS "tiñe" (taints) el canvas, y a partir de ahí `stage.toDataURL()` lanza —
 * se cae el export ENTERO, no solo esa foto. Pasándola por `/api/share/image` la
 * respuesta es same-origin y el canvas queda limpio.
 *
 * Deliberadamente NO se pone `crossOrigin` en la imagen: la src resultante ya es
 * del mismo origen, y ponerlo convertiría la petición en una CORS innecesaria
 * que fallaría si la respuesta no trae `Access-Control-Allow-Origin`.
 */
export function toCanvasSrc(url: string): string {
  // Rutas propias (`/img/logo-text.png`, texturas de `public/`) ya son
  // same-origin: proxearlas sería un salto de red gratis. Y una `data:`/`blob:`
  // —como el PNG de la tarjeta de cotización ya rasterizada— no tiene origen
  // remoto que proxear: pasarla por el proxy la rompería.
  if (
    url.startsWith('/') ||
    url.startsWith('data:') ||
    url.startsWith('blob:')
  ) {
    return url
  }
  return `/api/share/image?url=${encodeURIComponent(url)}`
}
