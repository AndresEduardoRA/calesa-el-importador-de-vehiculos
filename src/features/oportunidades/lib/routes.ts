/**
 * El embudo no tiene ruta propia: es una vista de `/leads`. Centralizado acá
 * porque lo navegan varios componentes de la feature y el param es fácil de
 * olvidar (sin `?vista=` se cae a la vista lista).
 *
 * Para `revalidatePath` usar `/leads` a secas: el revalidado es por ruta, los
 * searchParams no participan.
 */
export const OPPORTUNITIES_PATH = '/leads?vista=oportunidades'
