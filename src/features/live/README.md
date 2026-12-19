# Live

Modo de presentación para transmitir: marco, partículas, ventanas flotantes de cámara y de ruta de importación, y montos ocultos.

Es una capa de presentación transversal, sin página propia. Lo activa cualquier rol con `LiveToggle`, en el menú de perfil del
topbar. **No es un permiso**: oculta cosas en pantalla, no protege datos.

## Qué hay

- `LiveProvider` / `useLive()`: el contrato con el resto de la app, un booleano de contexto.
- `LiveToggle`: el único que enciende y apaga.
- `LiveFrame`, `LiveParticles`, `LiveRouteAnimation`, `LiveCameraOverlay` (con `LiveSettingsModal` y `LiveMarketing`): la puesta en
  escena, montada por `app/(dashboard)/layout.tsx` sólo con el modo encendido.

Sin `actions/`, `queries/` ni `lib/`: el estado vive en `src/lib/layout/`.

- `live.ts` (`getLiveMode`, server) y `live-actions.ts` (`setLiveMode`): una cookie. La action no revalida; el toggle llama
  `router.refresh()` y el layout propaga el valor, sin estado de cliente que se desincronice.
- `live-camera-store.ts`: zustand con `localStorage` para dispositivos, posición, tamaño, minimizados, switches de escenografía e
  inicio del cronómetro. Un campo nuevo que deba sobrevivir a un refresh va en `partialize`. El `MediaStream` **nunca** se persiste.

## Qué cambia con el modo encendido

- El menú se reduce a Cotizaciones y Vehículos (`liveNav()` en `lib/layout/nav.ts`), sea cual sea la perspectiva.
- Cada consumidor decide qué ocultar. Los componentes de cliente leen `useLive()`; las páginas de servidor, `getLiveMode()`.
- `LiveProvider` sólo existe en el grupo `(dashboard)`: en los demás layouts `useLive()` es siempre `false`.

## Ventanas flotantes

Trampas que ya costaron un bug; los comentarios del código dan el detalle.

- Arrastre y redimensión usan `usePointerGesture` / `useDragPosition` (`src/hooks/use-pointer-gesture.ts`): no reimplementarlos.
  Listeners en `window`, **no** `setPointerCapture` (la manija se mueve bajo el puntero y se pierde la captura), con `blur` de red
  de seguridad.
- Durante el gesto se escribe **al DOM por ref** y al store **una sola vez al soltar**.
- El reencaje dentro del viewport depende de `minimized`: la posición en la que cabe la pastilla puede dejar afuera a la ventana.
- Los botones dentro de una pastilla cortan `pointerdown` para no iniciar un arrastre.
- Las dos ventanas pueden apilarse: no hay esquive automático, a propósito.

### Cámara

- Al desmontar (salir de live) se cortan los tracks: sin cámara fantasma. Minimizar **no** los corta; el efecto que reasigna el
  stream al `<video>` depende de `minimized`.
- El medidor de micrófono escribe por ref en `requestAnimationFrame`, sin `setState` por frame, y no se conecta a la salida (eco).

### Ruta de importación

- «Redimensionar» es `transform: scale`, porque la escena está armada en píxeles absolutos. Como `scale` no cambia
  `offsetWidth`/`offsetHeight`, todo clamp multiplica por la escala (la pastilla no se escala).
- Escalar no remonta la escena; minimizar y restaurar sí reinicia el ciclo.
- Las 4 escenas comparten un keyframe de 18 s con `animationDelay`: sin `animation-fill-mode: backwards` se ven superpuestas, y sin
  el solape entre salida y entrada hay un parpadeo en cada corte.
- Con `prefers-reduced-motion` queda una sola escena estática.
- `aria-hidden` va sólo en la ilustración: la cabecera y la pastilla tienen controles enfocables.

## Marco y cronómetro

- `LiveFrame` es decorativo (`pointer-events: none`). Los tiempos de barridos y esquinas están desfasados a propósito; los colores
  del branding de Live no siguen el tema.
- El cronómetro «EN VIVO» arranca y para en `LiveToggle`, no al montar: salir y volver a entrar lo reinicia, un refresh no.
  `LiveFrame` sólo lo inicializa si lo encuentra vacío.

## Dependencias

- `@/lib/layout/{live,live-actions,live-shared,live-camera-store}` y `@/hooks/use-pointer-gesture`; estilos «Modo Live» en
  `app/globals.css`.
- `useLive()` lo consumen [`cotizaciones`](../cotizaciones/README.md) y [`vehiculos`](../vehiculos/README.md);
  `components/layout/topbar-app.tsx` monta el toggle.

## Puntos de extensión

- **Qué se oculta**: en el consumidor, no aquí.
- **Dato nuevo en la cámara**: `LiveAdvisor` (`live-marketing.tsx`) y su armado en `app/(dashboard)/layout.tsx`.
- **Switch nuevo de escenografía**: campo en el store (y en `partialize`) más una fila en `LiveSettingsModal`.
