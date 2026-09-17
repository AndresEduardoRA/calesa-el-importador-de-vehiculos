import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Los tres interruptores de vitrina de `web_settings` (`id = 1`), que es lo
 * único que las pantallas de publicación necesitan de esa fila.
 *
 * Existe aparte de `getSitioWebData()` —que trae la fila entera para el
 * formulario de `/configuracion/sitio-web`— porque los consumidores son otros:
 * `/vehiculos` y las tres fichas, que sólo quieren saber si publicar va a
 * tener algún efecto visible. Es una lectura de tres columnas contra una fila
 * singleton.
 *
 * **Sin fila = todo apagado, y eso es fiel a la base.** Las tres vistas de
 * `web` filtran con un subselect (`(SELECT ws.show_china FROM web_settings
 * WHERE ws.id = 1)`); sin fila, ese subselect da `NULL`, el `WHERE` no se
 * cumple y la vista devuelve cero. Poner `true` por defecto acá diría que se
 * publica algo que en realidad no se ve.
 */
export interface WebShowcaseSwitches {
  showUsa: boolean
  showChina: boolean
  showOffice: boolean
}

export async function getWebShowcaseSwitches(): Promise<WebShowcaseSwitches> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('web_settings')
    .select('show_usa, show_china, show_office')
    .eq('id', 1)
    .maybeSingle()

  return {
    showUsa: data?.show_usa ?? false,
    showChina: data?.show_china ?? false,
    showOffice: data?.show_office ?? false,
  }
}
