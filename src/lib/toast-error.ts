import { toast } from 'sonner'

const DEFAULT_MS = 4_000
const MAX_MS = 15_000
const MS_PER_CHAR = 60

/**
 * Un error de la base que se lee entero. El `<Toaster>` de la app dura 4 s, que no alcanzan para
 * un mensaje de dos renglones como el de H2 («El vehículo X está en "Y", que pide Z: no se
 * puede dejar vacío…», docs/auditoria-coherencia.md): la duración crece con el largo, con piso
 * de lo de siempre y tope de 15 s. Un mensaje corto se muestra EXACTAMENTE como con
 * `toast.error(message)` (sin opciones): sólo cambia lo que de otro modo se iría antes de poder
 * leerse.
 */
export function toastError(message: string): void {
  const duration = Math.min(
    MAX_MS,
    Math.max(DEFAULT_MS, message.length * MS_PER_CHAR),
  )
  if (duration === DEFAULT_MS) {
    toast.error(message)
    return
  }
  toast.error(message, { duration })
}
