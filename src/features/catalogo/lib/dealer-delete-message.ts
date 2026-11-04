/**
 * El mensaje del borrado bloqueado (`docs/catalogo-dealer.md` §9): cuántas
 * cotizaciones nombran la ficha y qué hacer en su lugar. `count` es `null` si no
 * se pudo contar: el borrado igual está frenado, sólo que sin número.
 */
export function blockedDeleteMessage(count: number | null): string {
  const who =
    count == null || count <= 0
      ? 'Hay cotizaciones que usan'
      : count === 1
        ? '1 cotización usa'
        : `${count} cotizaciones usan`
  return `No se puede borrar: ${who} esta ficha. Archivala: sale de «Activas», no se ofrece para elegir y las cotizaciones guardadas siguen igual.`
}
