export type ActionResult = { ok?: boolean; error?: string }

/** Pestaña activa del listado, persistida en el searchParam `?tab=`. */
export type AgendaTab = 'upcoming' | 'past'
