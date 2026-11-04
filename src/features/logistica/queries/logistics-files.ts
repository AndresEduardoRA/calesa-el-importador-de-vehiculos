import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { normalizeSearch } from '@/lib/utils'
import { escapeLikePattern } from '@/lib/search-pattern'
import {
  FILES_FILTER_PARAMS,
  FILES_PAGE_SIZE,
  parseFilesFilters,
} from '../lib/files-filters'
import { getLogisticsVehiclesList } from './logistics-vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { LogisticsFileRow, SignedLogisticsFile } from '../types'

/** Bucket y TTL: los mismos que ya usan `getVehicleLogisticsData` y el
 *  checklist del drawer. Esta superficie abre exactamente los mismos archivos,
 *  así que no inventa un TTL propio. */
const BUCKET = 'vehicle-files'
const SIGNED_URL_TTL_SECONDS = 60 * 60

/** Columnas del explorador. `storage_path` NO está: no puede salir al browser
 *  (ver el comentario de `LogisticsFileRow`), y para saber si la fila tiene
 *  archivo alcanza con el predicado `storage_path NOT NULL`. */
const FILE_COLUMNS =
  'id, document_type_id, status, filename, mime_type, size_bytes, created_at, document_type:document_types(name)'

// ── Nivel 1: carpetas ───────────────────────────────────────────────────────

export interface VehicleFileFolder {
  vehicleId: string
  label: string
  fileCount: number
}

export interface VehicleFileFoldersData {
  folders: VehicleFileFolder[]
  total: number
  hasAnyAccessibleVehicle: boolean
}

/**
 * Carpetas de la raíz `?por=vehiculo`.
 *
 * No hace ninguna query propia sobre vehículos: reusa `getLogisticsVehiclesList`
 * tal cual —20 por página, ya filtrada por el panel, con el recorte por asesor
 * y `count: 'exact'`— y le agrega un `count: 'exact'` + `limit(0)` de archivos
 * por cada vehículo DE LA PÁGINA. Son ≤20 conteos en paralelo, ninguno trae
 * filas: el mismo patrón que `getLogisticsPhaseFolders`, y nunca una query
 * sobre el universo.
 *
 * Los vehículos sin archivos se muestran igual, con el pie "Sin archivos":
 * filtrarlos después de contar rompería la paginación (una página de 20 podría
 * mostrar 3, y el total de `PaginationBar` mentiría).
 */
export async function getVehicleFileFolders(
  sp: FilterSearchParams,
  page: number,
): Promise<VehicleFileFoldersData> {
  const supabase = await createClient()
  const { items, total, hasAnyAccessibleVehicle } =
    await getLogisticsVehiclesList(sp, page)

  const counts = await Promise.all(
    items.map(async (v) => {
      const { count } = await supabase
        .from('vehicle_documents')
        .select('id', { count: 'exact' })
        .limit(0)
        .eq('vehicle_id', v.id)
        .is('deleted_at', null)
        .not('storage_path', 'is', null)
      return count ?? 0
    }),
  )

  return {
    folders: items.map((v, i) => ({
      vehicleId: v.id,
      label: `${v.lot} — ${v.name}`,
      fileCount: counts[i] ?? 0,
    })),
    total,
    hasAnyAccessibleVehicle,
  }
}

/**
 * Catálogo de tipos de documento activos. Es lo que lista la raíz `?por=tipo`
 * y lo que alimenta el grupo "Tipo de documento" del panel de filtros de las
 * hojas.
 *
 * **Sin conteo, a propósito.** Contar archivos por tipo serían N
 * `count: 'exact'` sobre el universo entero de `vehicle_documents`, y el único
 * índice disponible es `(vehicle_id, document_type_id)` — no hay uno por
 * `document_type_id` solo. La cifra real aparece en la hoja, donde es UN
 * `count: 'exact'` de una query ya acotada por `.eq('document_type_id', …)`.
 * Una carpeta sin número es honesta; un número que cuesta N scans, no.
 */
export async function getFilesDocumentTypes(): Promise<
  { id: string; name: string }[]
> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('document_types')
    .select('id, name')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true })
  return data ?? []
}

/** Los tipos que muestra la raíz `?por=tipo`, acotados por el buscador. El
 *  filtro por texto se aplica sobre el catálogo ya traído (decenas de filas),
 *  no con una query nueva. */
export function filterDocumentTypes(
  types: { id: string; name: string }[],
  q: string | undefined,
): { id: string; name: string }[] {
  if (!q) {
    return types
  }
  const needle = normalizeSearch(q).toLowerCase()
  return types.filter((t) => t.name.toLowerCase().includes(needle))
}

// ── Nivel 2: hojas ──────────────────────────────────────────────────────────

export interface FilesPageData {
  items: LogisticsFileRow[]
  total: number
}

/**
 * Hoja `/logistica/archivos/vehiculo/{id}`.
 *
 * Comprueba el acceso con la RPC `can_access_vehicle_logistics` antes de leer
 * —igual que `getVehicleLogisticsData`— y devuelve `null` para que la página
 * responda `notFound()`: un vehículo fuera del alcance del asesor no debe
 * distinguirse de uno inexistente.
 *
 * Orden fijo `(document_type_id, created_at desc, id desc)`: la hoja se pinta
 * agrupada por tipo, así que las filas de un mismo tipo tienen que salir
 * contiguas. Por eso esta hoja no ofrece selector de orden — elegir uno
 * rompería la agrupación, que acá es la forma de la página y no una
 * preferencia. El desempate por `id` es el mismo criterio de
 * `fetchBoardColumn`: sin un orden total, dos filas con el mismo `created_at`
 * alternan de página entre requests.
 *
 * Los predicados comunes a las dos hojas van inline en cada una y no en un
 * helper compartido: el builder de PostgREST no es tipable sin arrastrar sus
 * genéricos, y el `.select()` de cada hoja tiene forma distinta. Es el mismo
 * criterio con el que `countLogisticsVehicles` repite el filtro de
 * `getLogisticsVehiclesList`. **Cualquier cambio acá va también en
 * `getDocumentTypeFiles`.**
 */
export async function getVehicleFiles(
  vehicleId: string,
  sp: FilterSearchParams,
  page: number,
): Promise<FilesPageData | null> {
  const supabase = await createClient()

  const { data: access } = await supabase.rpc('can_access_vehicle_logistics', {
    p_vehicle_id: vehicleId,
  })
  if (access !== true) {
    return null
  }

  const filters = parseFilesFilters(sp)
  const search = sp[FILES_FILTER_PARAMS.search]
  const from = (page - 1) * FILES_PAGE_SIZE

  let query = supabase
    .from('vehicle_documents')
    .select(FILE_COLUMNS, { count: 'exact' })
    .eq('vehicle_id', vehicleId)
    // Redundante con la policy de SELECT, que ya filtra `deleted_at IS NULL`,
    // y deliberado: el borrado suave no debería depender de una sola capa.
    .is('deleted_at', null)
    // Lo que separa "documento" de "archivo": una fila `pending` existe como
    // requisito, pero no hay nada que abrir.
    .not('storage_path', 'is', null)

  if (filters.estados.length > 0) {
    query = query.in('status', filters.estados)
  }
  if (filters.tipos.length > 0) {
    query = query.in('document_type_id', filters.tipos)
  }
  if (filters.from) {
    query = query.gte('created_at', filters.from)
  }
  if (filters.to) {
    query = query.lte('created_at', filters.to)
  }
  if (search) {
    query = query.ilike(
      'filename',
      `%${escapeLikePattern(normalizeSearch(search))}%`,
    )
  }

  const { data, count } = await query
    .order('document_type_id', { ascending: true })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, from + FILES_PAGE_SIZE - 1)

  return {
    items: (data ?? []).map((d) => toFileRow(d, null)),
    total: count ?? 0,
  }
}

/**
 * Hoja `/logistica/archivos/tipo/{id}` — la única vista del explorador sin
 * cota natural: cruza vehículos y puede tener decenas de miles de filas.
 *
 * Pagina desde el primer día con `.eq()` + `.range()` + `count: 'exact'`, la
 * misma receta que `fetchBoardColumn`: el `.eq('document_type_id', …)` es la
 * cota dura de la request y el total sale agregado en BD, nunca de
 * `data.length`. Bajo RLS el conteo cuenta solo las filas visibles al caller,
 * que es exactamente lo que corresponde mostrar.
 *
 * El vehículo de cada tarjeta viene por **embed en la misma query**, no por un
 * segundo `.in('id', …)` con los ids de la página: ningún `in` con cientos de
 * ids sale de acá. El embed nombra el FK explícito porque `vehicle_id` tiene
 * tres relaciones generadas (`vehicles`, `logistics_vehicles`,
 * `quote_picker_vehicles`) y el join por nombre de tabla es ambiguo.
 *
 * Límite conocido, sin arreglo en esta fase (va sin migración): no existe
 * índice por `document_type_id` solo —el que hay es `(vehicle_id,
 * document_type_id)`—, así que con la tabla muy grande esto es un scan
 * filtrado. Es el primer candidato a índice si la vista se pone lenta.
 */
export async function getDocumentTypeFiles(
  documentTypeId: string,
  sp: FilterSearchParams,
  page: number,
): Promise<FilesPageData> {
  const supabase = await createClient()
  const filters = parseFilesFilters(sp)
  const search = sp[FILES_FILTER_PARAMS.search]
  const sort = sp[FILES_FILTER_PARAMS.sort]
  const from = (page - 1) * FILES_PAGE_SIZE

  let query = supabase
    .from('vehicle_documents')
    .select(
      `${FILE_COLUMNS}, vehicle:vehicles!vehicle_documents_vehicle_id_fkey(id, lot, name)`,
      { count: 'exact' },
    )
    .eq('document_type_id', documentTypeId)
    .is('deleted_at', null)
    .not('storage_path', 'is', null)

  if (filters.estados.length > 0) {
    query = query.in('status', filters.estados)
  }
  if (filters.from) {
    query = query.gte('created_at', filters.from)
  }
  if (filters.to) {
    query = query.lte('created_at', filters.to)
  }
  if (search) {
    query = query.ilike(
      'filename',
      `%${escapeLikePattern(normalizeSearch(search))}%`,
    )
  }

  switch (sort) {
    case 'antiguo':
      query = query
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
      break
    case 'nombre':
      query = query
        .order('filename', { ascending: true, nullsFirst: false })
        .order('id', { ascending: true })
      break
    default:
      query = query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
  }

  const { data, count } = await query.range(from, from + FILES_PAGE_SIZE - 1)

  return {
    items: (data ?? []).map((d) => {
      const v = Array.isArray(d.vehicle) ? d.vehicle[0] : d.vehicle
      return toFileRow(d, v ? { id: v.id, lot: v.lot, name: v.name } : null)
    }),
    total: count ?? 0,
  }
}

// ── Metadata de cabecera / breadcrumb ───────────────────────────────────────

export async function getVehicleFileFolderMeta(
  vehicleId: string,
): Promise<{ id: string; lot: string; name: string } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('vehicles')
    .select('id, lot, name')
    .eq('id', vehicleId)
    .is('deleted_at', null)
    .maybeSingle()
  return data
}

export async function getDocumentTypeFolderMeta(
  documentTypeId: string,
): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('document_types')
    .select('id, name')
    .eq('id', documentTypeId)
    .maybeSingle()
  return data
}

// ── Firma on-demand ─────────────────────────────────────────────────────────

/**
 * URL firmada de UN archivo, pedida al abrir su previsualización.
 *
 * La fila se lee por `id` bajo la sesión del caller: la RLS de
 * `vehicle_documents` (`deleted_at IS NULL AND (logistics.read.all OR
 * can_access_vehicle_logistics)`) es la que decide si esa fila existe para él.
 * Recién con el `storage_path` ya autorizado se firma, y el path **no sale de
 * esta función**.
 *
 * Es la razón de que exista `/api/logistica/file-url` en vez de firmar desde el
 * browser como hace el resto de los `*.client.ts`: la policy del bucket
 * (`vehicle_files_select_auth`) es `bucket_id = 'vehicle-files'` a secas, así
 * que mandarle el path al cliente le daría la llave para firmar cualquier
 * objeto del bucket, tenga o no alcance sobre ese vehículo.
 *
 * No recibe el perfil: el recorte real lo hace la RLS bajo la sesión del
 * caller, y quien autentica es el route handler —que necesita responder 401 en
 * JSON, no el `redirect()` de `requireProfile()`— antes de llamar acá.
 */
export async function getLogisticsFileUrl(
  documentId: string,
): Promise<SignedLogisticsFile | null> {
  const supabase = await createClient()

  const { data: doc } = await supabase
    .from('vehicle_documents')
    .select('id, storage_path, filename, mime_type')
    .eq('id', documentId)
    .is('deleted_at', null)
    .maybeSingle()

  if (!doc?.storage_path) {
    return null
  }

  const { data: signed } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(doc.storage_path, SIGNED_URL_TTL_SECONDS)

  if (!signed?.signedUrl) {
    return null
  }

  return {
    url: signed.signedUrl,
    expiresAt: Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
    filename: doc.filename,
    mimeType: doc.mime_type,
  }
}

// ── Internos ────────────────────────────────────────────────────────────────

interface RawFileRow {
  id: string
  document_type_id: string
  status: string
  filename: string | null
  mime_type: string | null
  size_bytes: number | null
  created_at: string
  document_type: { name: string } | { name: string }[] | null
}

function toFileRow(
  d: RawFileRow,
  vehicle: { id: string; lot: string; name: string } | null,
): LogisticsFileRow {
  const type = Array.isArray(d.document_type)
    ? d.document_type[0]
    : d.document_type
  return {
    id: d.id,
    documentTypeId: d.document_type_id,
    documentTypeName: type?.name ?? 'Documento',
    status: d.status,
    filename: d.filename,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    createdAt: d.created_at,
    vehicle,
  }
}
