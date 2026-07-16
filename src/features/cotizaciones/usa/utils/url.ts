/** ¿El texto parece una URL de subasta (o link de lote) en vez de un título? */
export function isAuctionUrl(input: string): boolean {
  return (
    /^https?:\/\//i.test(input) ||
    input.includes('copart.com') ||
    input.includes('/lot/')
  )
}

/** ¿El texto es un número de lote de Copart (7-9 dígitos)? */
export function isCopartLot(input: string): boolean {
  return /^\d{7,9}$/.test(input.trim())
}

/** Construye la URL de Copart a partir de un número de lote. */
export function toCopartUrl(lot: string): string {
  return `https://www.copart.com/lot/${lot}`
}

/** ¿La URL es de Copart (soporta scraping automático)? */
export function isCopartUrl(url: string): boolean {
  return url.includes('copart.com') || url.includes('/lot/')
}
