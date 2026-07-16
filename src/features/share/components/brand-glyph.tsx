/** Glifo SVG de una red social (lucide ya no incluye íconos de marca). */
export function BrandGlyph({
  path,
  color,
  size = 18,
}: {
  path: string
  color?: string
  size?: number
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color ?? 'currentColor'}
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}
