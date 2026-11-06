/**
 * ¿El botón que abre un panel flotante sigue a la vista? Se recorta contra el viewport y contra cada
 * ancestro con `overflow` (el cuerpo de un Modal o de un Drawer hace scroll con `overflow-y-auto`, así
 * que el botón puede quedar tapado sin salir del viewport).
 *
 * Lo usan los paneles portados a `document.body` y posicionados contra su botón
 * (`DateTimePicker`, `CountryDialCodeSelect`): ante un `scroll` o un `resize` se reposicionan mientras
 * esto sea `true`, y se cierran cuando deja de serlo. Cerrarlos con cualquier scroll los hacía
 * desaparecer por un desplazamiento de unos píxeles que no le quitaba nada al campo.
 */
export function isTriggerVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect()
  let top = 0
  let bottom = window.innerHeight
  let left = 0
  let right = window.innerWidth
  for (
    let parent = el.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (overflowX === 'visible' && overflowY === 'visible') {
      continue
    }
    const clip = parent.getBoundingClientRect()
    top = Math.max(top, clip.top)
    bottom = Math.min(bottom, clip.bottom)
    left = Math.max(left, clip.left)
    right = Math.min(right, clip.right)
  }
  return (
    rect.bottom > top &&
    rect.top < bottom &&
    rect.right > left &&
    rect.left < right
  )
}
