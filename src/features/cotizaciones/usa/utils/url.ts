/** ¿El texto parece una URL de subasta (o link de lote) en vez de un título? */
export function isAuctionUrl(input: string): boolean {
  return (
    /^https?:\/\//i.test(input) ||
    input.includes('copart.com') ||
    input.includes('iaai.com') ||
    input.includes('/lot/') ||
    input.includes('/VehicleDetail/')
  )
}

/**
 * Detecta la plataforma de subasta a partir de la URL, o `undefined` si no
 * es ninguna de las soportadas (Copart o IAAI).
 */
export function detectAuctionPlatform(
  url: string,
): 'copart' | 'iaai' | undefined {
  if (url.includes('copart.com') || url.includes('/lot/')) {
    return 'copart'
  }
  if (url.includes('iaai.com') || url.includes('/VehicleDetail/')) {
    return 'iaai'
  }
  return undefined
}

/** ¿La URL es de una plataforma de subasta soportada (Copart o IAAI)? */
export function isSupportedAuctionUrl(url: string): boolean {
  return detectAuctionPlatform(url) != null
}
