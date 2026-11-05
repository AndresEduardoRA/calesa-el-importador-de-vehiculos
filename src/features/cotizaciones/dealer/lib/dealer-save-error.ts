/**
 * El mensaje de un error de la base al guardar una Compra dealer USA.
 *
 * El único que hay que traducir es `23503` sobre `quotes_dealer_vehicle_fkey`: la
 * ficha vinculada ya no existe (un `dealer_vehicle_id` viejo en un enlace, o una ficha
 * borrada mientras se cotizaba). Sin esto el asesor leería «violates foreign key
 * constraint». Cualquier otro error pasa con su mensaje.
 */
export function dealerSaveErrorMessage(error: {
  code?: string | undefined
  message: string
}): string {
  if (
    error.code === '23503' &&
    error.message.includes('quotes_dealer_vehicle_fkey')
  ) {
    return 'La ficha del catálogo dealer ya no existe: elegí otra o desvinculala para guardar.'
  }
  return error.message
}
