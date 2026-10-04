import {
  withSavedOption,
  type OfferOption,
} from '@/features/configuracion/lib/flow-transport'
import type { SelectOption } from '../types'

/**
 * Las opciones de un selector de puerto del drawer y de la hoja de un repuesto
 * (docs/flujos-por-origen.md §5.2): lo que ofrece el flujo de Repuestos más lo que
 * algún repuesto ya tiene guardado y salió de la oferta (se sacó de la lista, o el
 * puerto se deshabilitó), con su nombre (`names` los tiene a todos).
 *
 * La oferta filtra lo que se **ofrece**, no lo que se **guardó**: sin esta
 * re-agregación la celda mostraría un id sin nombre, y guardar sin tocar el campo
 * lo pisaría a `null`. Un id que no se puede nombrar —el puerto ya no existe— no se
 * inventa.
 */
export function portSelectOptions(
  offered: readonly OfferOption[],
  used: ReadonlySet<string>,
  names: ReadonlyMap<string, string>,
): SelectOption[] {
  let list: OfferOption[] = [...offered]
  for (const id of used) {
    const name = names.get(id)
    list = withSavedOption(list, name ? { id, name } : null)
  }
  return list.map((p) => ({ value: p.id, label: p.name }))
}
