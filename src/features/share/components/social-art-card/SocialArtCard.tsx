import type { SocialArtCardProps, VProps } from '../../types'
import { computeDims, formatAuctionDate } from '../../utils'
import { LightVariant } from './LightVariant'
import { HorizontalLayout } from './HorizontalLayout'

export function SocialArtCard({
  artType,
  vehicleName,
  year,
  price,
  auctionDate,
  auctionEndAt,
  images,
  mainImageIndex,
  logoUrl,
  advisorName,
  advisorPhone,
  imageFit = 'cover',
  displayTz = 'America/La_Paz',
  yardTz = 'America/Los_Angeles',
  width = 1080,
  height = 1920,
}: SocialArtCardProps) {
  // Solo modo claro. `artType` sólo distingue collage (con miniaturas) de simple.
  const withThumbs = artType.startsWith('collage')

  const safeIdx = Math.min(mainImageIndex, Math.max(0, images.length - 1))
  const mainImage = images[safeIdx] ?? null
  // En formatos altos (story) caben 2 filas; en los más bajos, solo una fila para
  // no comerse el espacio vertical del contenido.
  const maxThumbs = height >= 1600 ? 8 : width === height ? 3 : 4
  const thumbnails = withThumbs
    ? images.filter((_, i) => i !== safeIdx).slice(0, maxThumbs)
    : []

  const { dateStr, timeStr } = formatAuctionDate(
    auctionDate,
    auctionEndAt,
    displayTz,
    yardTz,
  )

  const cleanPhone = advisorPhone?.replace(/\D/g, '') || null
  const dims = computeDims(width, height)

  const shared: VProps = {
    vehicleName,
    year,
    price,
    mainImage,
    thumbnails,
    dateStr,
    timeStr,
    logoUrl,
    advisorName,
    cleanPhone,
    withThumbs,
    imageFit,
    dims,
  }

  if (width > height) {
    return <HorizontalLayout {...shared} />
  }
  return <LightVariant {...shared} />
}
