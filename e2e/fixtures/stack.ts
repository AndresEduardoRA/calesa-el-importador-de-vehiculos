// El stack local de ESTE árbol (scripts/lib/stack-local.mjs): en un carril, el de su `.env.carril` (`supabase_db_cli-ip-crm-a`…); en
// la principal y en el CI, el project_id «ip» de supabase/config.toml. `DB_CONTAINER` y `E2E_KONG_CONTAINER` siguen mandando.
// Antes cada fixture caía en `supabase_db_ip` y un carril sin `DB_CONTAINER` escribía en la base de la principal.
import { stackLocal } from '../../scripts/lib/stack-local.mjs'

const stack = stackLocal()

/** El contenedor de Postgres donde las fixtures corren `psql`. */
export const CONTENEDOR_DB: string =
  process.env['DB_CONTAINER'] ?? stack.contenedorDb

/** El contenedor de Kong, cuyo log guarda el reporter de fallos. */
export const CONTENEDOR_KONG: string =
  process.env['E2E_KONG_CONTAINER'] ?? stack.contenedorKong

/** La URL de la API del stack (`http://127.0.0.1:<puerto>`). */
export const URL_API: string = stack.urlApi

/** La URL de Mailpit del stack. */
export const URL_MAILPIT: string = stack.urlMailpit
