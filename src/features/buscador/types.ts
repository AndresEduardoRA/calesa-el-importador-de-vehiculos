/**
 * Tipos del buscador global. Una fila por entidad, con **lo mínimo para pintar
 * un resultado**: qué es, cómo se llama, adónde lleva.
 *
 * Las cuatro primeras interfaces son el reflejo exacto del `RETURNS TABLE` de su RPC
 * (`supabase/migrations/20260828080000_search_global.sql`). El gate de verdad
 * es ese, no éste: lo que la función no devuelve no se puede leer aunque
 * alguien escriba un `select *` aguas arriba. Lo que aporta el tipo es la
 * segunda mitad —leer `min_price_usd` o `purchase_price_china` desde acá no
 * compila— y lo que fija que no aparezca una columna nueva "de paso" es la
 * aserción de `scripts/leak-guardrails-smoke.sql`, que lee la firma de las
 * cuatro funciones y falla si alguna de las prohibidas asoma.
 */

/**
 * Lead. Sin `primary_phone` ni `phone_visible`: el teléfono no es buscable ni
 * mostrable acá, para nadie. Sin `notes` ni
 * `address` (texto libre que nadie clasificó). Sin `last_follow_up_summary`
 * (mostrarlo es mostrar seguimientos, que es otra entidad).
 *
 * Las tres columnas de origen sí: salen del `LEFT JOIN` a `lead_origins`, cuya
 * policy es `USING (true)` — no hay regla de visibilidad que arrastrar.
 */
export interface GlobalSearchLead {
  id: string
  full_name: string
  city: string | null
  creator_seq: number | null
  origin_label: string | null
  origin_color: string | null
  origin_icon_name: string | null
}

/**
 * Vehículo de subasta. Sin precios ni `auction_note` ni `source_url`.
 *
 * `vin` viaja en la respuesta desde `20260828090000_search_vehicles_global_vin.sql`
 * **sólo** para que la promoción de identificador exacto (`lib/promote-exact-match.ts`)
 * pueda confirmar que un resultado matcheó por
 * VIN y no por nombre/lote. La fila normal de un resultado de vehículo no lo
 * muestra — el diseño especifica nombre, lote, año y foto.
 */
export interface GlobalSearchVehicle {
  id: string
  name: string
  lot: string
  year: number | null
  image_url: string | null
  vin: string | null
}

/**
 * Catálogo China. **Sin `purchase_price_china`**, sin `fob_usd`, sin `note`.
 *
 * `is_active` viaja siempre: para un asesor —o un admin simulándolo— nunca
 * llega en `false`, porque la RPC no devuelve archivados salvo que quien
 * pregunta sea admin/owner real (ver `search_catalog_vehicles`). Solo esos
 * dos roles, sin simular, pueden recibir una fila con `is_active: false`.
 */
export interface GlobalSearchCatalogVehicle {
  id: string
  description: string
  model: string | null
  year: number | null
  image_url: string | null
  is_active: boolean
}

/**
 * Catálogo Oficina. **Sin `min_price_usd` ni `note`** —el piso de negociación y
 * las observaciones internas— y sin `sold_price_usd`. `price_usd` sí: es el
 * precio público, el mismo que ya muestra la card de `/vehiculos`.
 */
export interface GlobalSearchOfficeVehicle {
  id: string
  title: string
  brand: string
  model: string | null
  year: number | null
  price_usd: number | null
  status: string
  image_url: string | null
}

/**
 * Catálogo dealer: lo que la fila **muestra** y nada más (título, marca, modelo, año, portada). La RPC
 * `search_dealer_vehicles` devuelve más columnas (precio sugerido, dealer, tipo…), y `global-search.ts` las descarta
 * antes de que lleguen al navegador: el resultado de un buscador no es un listado. Sólo se ofrecen las **activas**
 * (una archivada se encuentra desde `/vehiculos?origen=dealer`).
 */
export interface GlobalSearchCatalogDealer {
  id: string
  title: string
  brand: string | null
  model: string | null
  year: number | null
  cover_url: string | null
}

/**
 * Una sección del panel.
 *
 * `failed` es **infraestructura, no alcance**: dice que esa consulta no se pudo
 * hacer, y no depende ni del término ni de quién busca. Por eso no es un canal
 * de existencia y se puede renderizar.
 *
 * ⚠️ Nunca renderizarlo como «hay resultados que no podés ver». Una sección
 * vacía porque el ámbito recortó y una vacía porque no hay nada tienen que ser
 * indistinguibles (§8.1), y `failed` no distingue entre esas dos: es un tercer
 * caso, el de «no se pudo consultar».
 */
export interface GlobalSearchSection<T> {
  items: T[]
  failed: boolean
}

export interface GlobalSearchResult {
  /**
   * `false` cuando el término no llegó al piso de caracteres y **no se consultó
   * nada**. Depende sólo de lo que el usuario tecleó, así que no filtra nada;
   * existe para que el panel distinga «escribí un poco más» de «sin
   * resultados», que son cosas distintas.
   */
  searched: boolean
  leads: GlobalSearchSection<GlobalSearchLead>
  vehicles: GlobalSearchSection<GlobalSearchVehicle>
  catalogChina: GlobalSearchSection<GlobalSearchCatalogVehicle>
  catalogOffice: GlobalSearchSection<GlobalSearchOfficeVehicle>
  catalogDealer: GlobalSearchSection<GlobalSearchCatalogDealer>
}
