import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentProfile } from '@/features/auth/lib/auth'

export const dynamic = 'force-dynamic'

/** Tope de descarga: una foto de subasta real no pasa de unos pocos MB. */
const MAX_BYTES = 15 * 1024 * 1024

/**
 * GET /api/share/image?url=...
 *
 * Proxy same-origin para imágenes remotas (Copart, Supabase Storage, o cualquier
 * URL que el asesor haya pegado a mano en la ficha del vehículo). Sirve para dos
 * cosas: copiar la foto al portapapeles, y meterla en el lienzo del editor sin
 * que el canvas quede "tainted" y rompa el export.
 *
 * No hay allowlist de hosts a propósito: `VehicleImagesModal` y el editor de la
 * galería aceptan cualquier URL, así que una lista blanca rompería en silencio
 * fotos legítimas ya guardadas. Lo que se cierra es la amenaza real de un SSRF —
 * que el servidor alcance la red interna — resolviendo el DNS y rechazando las
 * IPs privadas antes de hacer la petición.
 */
export async function GET(req: NextRequest) {
  // Auth primero: nada de trabajo (ni DNS, ni fetch) para un anónimo.
  const profile = await getCurrentProfile()
  if (!profile) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 })
  }
  if (profile.is_blocked) {
    return NextResponse.json({ error: 'Sin permisos.' }, { status: 403 })
  }

  const raw = req.nextUrl.searchParams.get('url')
  if (!raw) {
    return NextResponse.json(
      { error: 'Falta el parámetro url.' },
      { status: 400 },
    )
  }

  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return NextResponse.json({ error: 'URL inválida.' }, { status: 400 })
  }
  if (target.protocol !== 'https:') {
    return NextResponse.json(
      { error: 'Solo se permiten URLs https.' },
      { status: 400 },
    )
  }

  if (await resolvesToPrivateAddress(target.hostname)) {
    return NextResponse.json(
      { error: 'Destino no permitido.' },
      { status: 403 },
    )
  }

  try {
    const upstream = await fetch(target.toString(), {
      headers: { Accept: 'image/*' },
      // Un host público no puede rebotarnos a la red interna: el redirect se
      // corta aquí en vez de seguirse a ciegas.
      redirect: 'manual',
    })
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `No se pudo obtener la imagen (${upstream.status}).` },
        { status: 502 },
      )
    }

    const contentType = upstream.headers.get('content-type') ?? ''
    if (!contentType.startsWith('image/')) {
      return NextResponse.json(
        { error: 'El recurso no es una imagen.' },
        { status: 415 },
      )
    }

    const declared = Number(upstream.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      return NextResponse.json(
        { error: 'La imagen es demasiado grande.' },
        { status: 413 },
      )
    }

    const body = await upstream.arrayBuffer()
    // El Content-Length puede faltar o mentir: se revalida sobre el cuerpo real.
    if (body.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: 'La imagen es demasiado grande.' },
        { status: 413 },
      )
    }

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'No se pudo conectar con la imagen.' },
      { status: 502 },
    )
  }
}

/**
 * Resuelve el host y responde si alguna de sus IPs cae en un rango que no debe
 * ser alcanzable desde el servidor (loopback, link-local/metadatos de cloud,
 * privadas RFC1918, y demás rangos reservados).
 *
 * Queda una ventana TOCTOU teórica entre esta resolución y el `fetch` posterior
 * (DNS rebinding). Se acepta: la ruta exige sesión, así que el atacante tendría
 * que ser alguien del equipo.
 */
async function resolvesToPrivateAddress(hostname: string): Promise<boolean> {
  // Un literal IP no pasa por DNS; se valida directo.
  if (isIP(hostname)) {
    return isPrivateAddress(hostname)
  }
  try {
    const addresses = await lookup(hostname, { all: true })
    if (addresses.length === 0) {
      return true
    }
    return addresses.some((a) => isPrivateAddress(a.address))
  } catch {
    // No resuelve: se bloquea en vez de dejar que lo intente el fetch.
    return true
  }
}

function isPrivateAddress(address: string): boolean {
  const version = isIP(address)
  if (version === 4) {
    return isPrivateIPv4(address)
  }
  if (version === 6) {
    return isPrivateIPv6(address)
  }
  return true
}

function isPrivateIPv4(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) {
    return true
  }
  const [a, b] = parts as [number, number, number, number]
  return (
    a === 0 || // 0.0.0.0/8 — "este" host
    a === 10 || // 10/8 privada
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // 100.64/10 CGNAT
    (a === 169 && b === 254) || // link-local: metadatos de cloud
    (a === 172 && b >= 16 && b <= 31) || // 172.16/12 privada
    (a === 192 && b === 168) || // 192.168/16 privada
    (a === 192 && b === 0) || // 192.0.0/24 + 192.0.2/24
    (a === 198 && (b === 18 || b === 19)) || // 198.18/15 benchmarking
    a >= 224 // multicast + reservado
  )
}

function isPrivateIPv6(address: string): boolean {
  const addr = address.toLowerCase().split('%')[0] ?? ''

  // IPv4 mapeada (::ffff:10.0.0.1) — se valida como IPv4.
  const mapped = addr.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped?.[1]) {
    return isPrivateIPv4(mapped[1])
  }

  if (addr === '::' || addr === '::1') {
    return true
  }
  return (
    addr.startsWith('fe80:') || // link-local
    addr.startsWith('fc') || // fc00::/7 unique-local
    addr.startsWith('fd') ||
    addr.startsWith('ff') // multicast
  )
}
