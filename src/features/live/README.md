# Live

## Propósito

"Modo Live": un modo de presentación de pantalla completa (transmisión en
vivo/streaming) que superpone partículas decorativas, un marco visual, y un
overlay de cámara con los datos de contacto del asesor. Es una capa de
**presentación transversal**, no una feature de dominio con su propia página
— se activa/desactiva desde cualquier parte de la app vía un toggle en el
topbar y afecta cómo se ven otras features mientras está activo (oculta
montos exactos en `cotizaciones`/`vehiculos`, ver Dependencias).

## Estructura de carpetas

```
live/
└── components/
    ├── live-provider.tsx          # LiveProvider/useLive: Context boolean, sin estado propio
    ├── live-toggle.tsx            # LiveToggle: botón on/off del topbar
    ├── live-camera-overlay.tsx    # LiveCameraOverlay: ventana flotante mínima — video, fila de controles (encender/apagar, mic + medidor de 12 barras, ⚙, minimizar), teléfono; redimensionable (220-520px) y minimizable a pastilla
    ├── live-settings-modal.tsx    # LiveSettingsModal: dispositivos + ventana (esquinas) + escenografía, todo lo que antes vivía dentro de la ventana
    ├── live-marketing.tsx         # LiveMarketing + tipo LiveAdvisor: nombre + redes (IG/TikTok/YouTube/Facebook/X/WhatsApp/Web), opcional (switch "Nombre y redes" del modal)
    ├── live-particles.tsx         # LiveParticles: partículas de fondo, se apaga sola vía el store (switch "Brillos de fondo" del modal)
    └── live-frame.tsx             # LiveFrame: marco decorativo del viewport — borde+glow, 4 brackets de esquina desfasados, 4 barridos de borde, badge "EN VIVO" con cronómetro
```

**No hay `actions/`/`queries/`/`lib/` en esta feature a propósito**: toda la
persistencia (cookie del modo, selección de cámara/micrófono, escenografía)
vive fuera, en `src/lib/layout/`:

- `live.ts` (`getLiveMode`, `server-only`) / `live-actions.ts` (`setLiveMode`,
  `'use server'`) — mismo patrón que `perspective.ts`/`perspective-actions.ts`
  (cookie + `router.refresh()`, sin estado de cliente).
- `live-camera-store.ts` — store de `MediaDevices` (permisos, selección de
  cámara/mic) usado por `LiveCameraOverlay`/`LiveSettingsModal`. También
  persiste `showMarketing` (default `false`) y `showParticles` (default
  `true`), los dos switches de "Escenografía" del modal — `LiveParticles` lee
  `showParticles` directamente para poder apagarse sin que
  `app/(dashboard)/layout.tsx` (Server Component) tenga que saberlo. Y
  `width` (default `288`, clamp `[MIN_WIDTH, MAX_WIDTH]` = `[220, 520]`,
  exportadas del store) + `minimized` (default `false`) — tamaño/estado de
  la ventana flotante, misma persistencia que `position`. El viejo
  `open`/`close`/`reopen` (colapsado sin usar — el botón que llamaba a
  `close()` estaba comentado) se eliminó: `minimized` lo reemplaza.
  También persiste `streamStartedAt` (`number | null`, default `null`) —
  el inicio del cronómetro de "EN VIVO" que lee `live-frame.tsx`. Se
  arranca/para en `live-toggle.tsx` (el único punto de mutación real de
  `live`), no en el mount del marco: así "salir y volver a entrar reinicia
  el cronómetro" es determinístico y no depende de un efecto. Al estar en
  el `partialize`, sobrevive a un refresh (no a un cambio de `live`, que sí
  lo resetea). El mismo store trae el trío equivalente para la ventana
  flotante de `LiveRouteAnimation`: `routePosition` (`{x,y} | null`, default
  `null` — se resuelve contra el viewport real en el primer mount, ver
  abajo), `routeScale` (default `1`, clamp `[MIN_ROUTE_SCALE,
MAX_ROUTE_SCALE]` = `[0.8, 1.6]`, exportadas del store) y
  `routeMinimized` (default `false`).

## Flujo de datos

`src/app/(dashboard)/layout.tsx` (fuera de esta feature) llama
`getLiveMode()`, envuelve todo el árbol en `<LiveProvider initialLive={live}>`,
arma el objeto `LiveAdvisor` inline a partir del `Profile` del usuario, y solo
si `live` es `true` monta `LiveParticles`/`LiveFrame`/`LiveCameraOverlay` y
agrega la clase `live-cursor`. `LiveToggle` (en el topbar) llama
`setLiveMode()` + `router.refresh()`, que vuelve a ejecutar el layout
server-side y propaga el nuevo valor a `LiveProvider` — no hay estado de
cliente que se pueda desincronizar. El mismo `toggle()` de `LiveToggle`
también arranca/para `streamStartedAt` en `live-camera-store.ts` (ver abajo),
sincronizado con la transición real de encendido/apagado.

`useLive()` es el único punto de lectura para el resto de la app: un booleano
de contexto, sin datos adicionales.

## Componentes/hooks principales

- **`live-provider.tsx`** (`LiveProvider`/`useLive`) — el contrato que
  consume el resto del proyecto.
- **`live-camera-overlay.tsx`** (`LiveCameraOverlay`) — widget flotante
  arrastrable y redimensionable, reducido a lo esencial: preview de video
  (16:9, `aspect-video`), fila de controles (encender/apagar en ícono,
  control ancho de mic con medidor de 12 barras vía `AudioContext`/rAF —
  escritura directa a refs, sin `setState` por frame —, el botón ⚙ que abre
  `LiveSettingsModal`, y minimizar), y el teléfono del asesor (mono, grande,
  `tel:`, solo si `advisor.phone` existe). Debajo, opcional según
  `showMarketing`, `LiveMarketing`. Usa `live-camera-store.ts`
  (`@/lib/layout`) para el acceso a `MediaDevices` y a los flags de
  escenografía/tamaño.
  - **Arrastrar/redimensionar** (cabecera = drag, manija abajo a la derecha
    = resize, 220-520px): los dos gestos comparten `usePointerGesture`/
    `useDragPosition` (`src/hooks/use-pointer-gesture.ts`, genérico y fuera
    de la feature — pensado para reusarse en cualquier superficie
    arrastrable nueva, no solo esta) en vez de reimplementar cada uno su
    propio manejo de `pointermove`/`pointerup`. Escriben ancho/posición
    directo al DOM por ref durante el gesto (mismo patrón que el medidor de
    nivel) y lo persisten una sola vez al soltar — el drag ya no llama
    `setPosition()` en cada `pointermove` (el patrón que causó el bug de
    "captura silenciosa" antes de esta extracción). El hook usa listeners en
    `window`, no `setPointerCapture`: en resize porque el ancho cambia el
    alto del box (`aspect-video`) y la manija se mueve bajo el puntero en
    cada tick, lo que le hace perder el pointer capture al navegador a mitad
    de drag; en drag, para no mantener dos mecanismos de gesto distintos en
    el mismo componente. También desactiva `document.body.style.userSelect`
    mientras dura el gesto (arregla que arrastrar/redimensionar seleccionara
    el texto de la página debajo de la ventana) y agrega un listener de
    `blur` en `window` como red de seguridad — sin él, soltar el puntero
    fuera de la ventana del navegador dejaba el gesto sin terminar y la
    selección de texto deshabilitada para siempre.
  - **Minimizar/restaurar**: colapsa a una pastilla (punto "al aire" +
    medidor de 12 barras chico + teléfono + botón restaurar) sin cortar el
    stream ni apagar la cámara — reemplaza al viejo `open`/`close`/`reopen`.
    Al restaurar, el efecto que conecta `stream` al `<video>` depende
    también de `minimized` para reasignar el stream al nodo recién montado
    (la pastilla desmonta el `<video>`).
  - **La pastilla es arrastrable**, con el mismo `useDragPosition` que el
    header de la ventana expandida — un solo `onDragPointerDown`, sin un
    segundo hook: es la misma ventana, una sola `position` en el store, y
    `boxRef` ya apunta al nodo que esté montado en cada momento (pastilla o
    ventana), así que el clamp usa el tamaño correcto sin distinguir el caso
    a mano. Dos consecuencias que sí hubo que resolver a propósito:
    - Una `position` que cabe perfecto para la pastilla (chica) puede dejar
      la ventana expandida parcialmente afuera del viewport al restaurar. Lo
      resuelve el mismo efecto de reencaje que ya corría al montar/achicar
      el navegador (`clamp()` en el `useEffect` de arriba): depende de
      `minimized`, así que también se dispara justo al pasar de pastilla a
      ventana, mide el `boxRef` ya remontado (la ventana grande) y ajusta la
      posición si hace falta — no hizo falta lógica nueva, solo dejar que
      ese efecto ya cubría el caso.
    - El teléfono y el botón restaurar, adentro de la pastilla, cortan la
      propagación en su propio `pointerdown` (`e.stopPropagation()`) para
      que arrastrar desde ahí nunca inicie un gesto — un click simple (sin
      movimiento) les sigue llegando normal, confirmado con Playwright
      simulando un `pointerdown`+`pointerup` sin mover el mouse sobre cada
      uno.
    - **Decisión, no accidente**: si las pastillas de la cámara y de
      `LiveRouteAnimation` terminan en el mismo lugar, se apilan — no hay
      avoidance automático entre las dos. Mismo criterio que las ventanas
      expandidas (que tampoco se esquivan entre sí, ver el comentario de
      `pickCorner` más abajo): arrastrar cualquiera de las dos la saca de
      encima de la otra, y eso alcanza.
  - **Esquinas** (atajo desde el modal, `onPickCorner`): mide el DOM real
    (`boxRef`) para calcular la posición — vive en el overlay, no en el
    store, porque el store no debe depender de refs. Es solo un atajo de
    posición puntual: arrastrar después funciona igual que siempre.
- **`live-frame.tsx`** (`LiveFrame`) — marco decorativo del viewport, montado
  y gateado igual que `LiveParticles` (mismo gate `mounted` vía
  `useSyncExternalStore`, sin `setState` en el mount). Reemplaza por completo
  al `.live-frame` anterior (un anillo con gradiente cónico que giraba, sin
  brackets ni badge — no coincidía con el mockup de este rediseño). Todo
  dentro va con `pointer-events: none` heredado del contenedor, sin
  excepciones — es puramente decorativo. Render: borde+glow estático
  (`.live-frame-border`, sin animación); 4 barridos de borde (un wrapper
  `overflow:hidden` por lado + una barra de gradiente que se mueve, timings
  desfasados a propósito: arriba 7s, abajo 9s/2.5s de retraso, izquierda
  11s/1.2s, derecha 13s/4s — duración/delay van inline por instancia, un solo
  par de keyframes `live-sweep-x`/`live-sweep-y`); 4 brackets de esquina (SVG
  inline, un solo keyframe `live-bracket-pulse` de 4.5s, delay inline `0/.9/
1.8/2.7s`); badge "EN VIVO" fijo abajo-izquierda con punto rojo pulsante
  (`live-badge-dot-pulse`, 1.6s — keyframe propio, no el `animate-pulse` de
  Tailwind que ya usa el resto del proyecto para puntos "al aire", porque el
  mockup pide una cadencia distinta) y el cronómetro.
  - **Cronómetro**: aislado en un subcomponente (`LiveBadgeTimer`) con su
    propio hook `useElapsedLabel` — mismo patrón que la línea de "ahora" de
    `week-view.tsx` (`useSyncExternalStore` con un `setInterval` como
    `subscribe`, snapshot de servidor `null`), adaptado a 1s en vez de 60s.
    Aislarlo en su propio componente evita que el segundero re-renderice el
    borde/brackets/barridos del marco.
  - **`prefers-reduced-motion`**: los brackets y el punto quedan sólidos
    (`animation: none`, opacidad de reposo); los barridos —que son puro
    movimiento, sin versión estática con sentido— se ocultan en vez de
    quedar congelados a mitad de recorrido. Es la primera regla de
    `prefers-reduced-motion` en el repo (no existía ninguna antes),
    acotada a estas clases nuevas.
- **`live-settings-modal.tsx`** (`LiveSettingsModal`) — modal (`@/components/ui/modal`)
  con lo que antes vivía dentro de la ventana: "Dispositivos" (selects de
  cámara/mic, movidos tal cual desde el overlay), "Ventana" (las 4 esquinas,
  vía la prop `onPickCorner`) y "Escenografía" (los dos `Switch` de
  `showMarketing`/`showParticles`). Todo lo demás lee/escribe
  `useLiveCameraStore()` directamente, sin props desde `LiveCameraOverlay`.
- **`live-toggle.tsx`** (`LiveToggle`) — único punto de mutación (activar/
  desactivar), montado en `src/components/layout/topbar-app.tsx`.
- **`live-route-animation.tsx`** (`LiveRouteAnimation`) — ventana flotante
  hermana de `LiveCameraOverlay` (mismo mecanismo de arrastre/escala/
  minimizado, mismo `partialize` en `live-camera-store.ts`) con un loop de
  18s de 4 escenas encadenadas (subasta ganada → cruzando el mar → aduana →
  entregado), montada en `app/(dashboard)/layout.tsx` junto con `LiveFrame`/
  `LiveCameraOverlay` (mismo gate `mounted` vía `useSyncExternalStore`) y con
  su propio switch ("Animación de la ruta de importación",
  `showRouteAnimation` en `live-camera-store.ts`, default `true`). Cada
  escena es `.live-route-scene` con `animationDelay` inline (`0/4.5/9/13.5s`
  sobre el mismo `@keyframes live-route-scene` de 18s en `globals.css`) —
  `animation-fill-mode: backwards` en esa clase es lo que evita que las 4
  escenas se vean superpuestas mientras cada una espera su turno (sin eso,
  durante el delay el navegador muestra el estilo base del elemento en vez
  del `0%` del keyframe). El tramo de salida del `@keyframes` (`21%→27%`)
  se solapa a propósito con la entrada de la siguiente escena (que arranca
  justo en el `25%`, porque el delay de cada una coincide con el largo del
  tramo visible) — un crossfade corto en vez de un corte exacto, para que
  las dos curvas `ease-in-out` no lleguen a opacidad 0 al mismo tiempo (eso
  se veía como un parpadeo a negro real de ~100ms en cada corte; remedido
  con un piso de opacidad combinada de ~0.16 en el punto más bajo de cada uno
  de los 4 cortes, verificado simulando la curva `cubic-bezier(.42,0,.58,1)`
  de `ease-in-out` — lejos de 0, no vuelve a aparecer el parpadeo). Colores
  literales a propósito, no sigue el tema (mismo criterio que el resto del
  branding de Live) — el chrome nuevo (header/manija/pastilla) también usa
  colores literales para no desentonar.
  - **Arrastrar/escalar/minimizar**: igual que la cámara, con dos
    diferencias de fondo. (1) La escena está armada con posiciones
    absolutas en píxeles (recalcular ese layout es rehacer el dibujo), así
    que agrandar/achicar no cambia un ancho real — es un `transform: scale`
    inline sobre la tarjeta entera (`transformOrigin: 'top left'`,
    `routeScale` en el store, clamp `[MIN_ROUTE_SCALE, MAX_ROUTE_SCALE]` =
    `[0.8, 1.6]` — el piso deja el rótulo del header en ~7.6px, todavía
    legible), manejado con `usePointerGesture` inline sobre la manija
    inferior-derecha. La escena nunca se remonta durante el gesto (mismo
    árbol de React, solo cambia un estilo), así que sus animaciones CSS
    siguen corriendo sin salto — confirmado con Playwright leyendo
    `element.getAnimations()[0].currentTime` durante un drag de resize: el
    tiempo avanza monótono, nunca vuelve a ~0. (2) Como un `transform:
scale` no cambia `offsetWidth`/`offsetHeight` (tamaño de layout), el
    clamp contra el viewport —tanto al arrastrar (`useDragPosition`, que
    ahora acepta un `scale` opcional para esto) como al reencajar en un
    resize del navegador— multiplica el tamaño de layout por `routeScale`
    para clampear contra el tamaño _visual_ real, no el de layout.
    `routePosition` arranca en `null` (el store no puede conocer `window` al
    definir su estado inicial) y el componente resuelve un default —esquina
    inferior derecha, con el tamaño visual ya escalado— la primera vez que
    hay `window` disponible, quedando persistido desde ahí. Solo el header
    (`pointer-events: auto`, drag) y la manija (ídem, resize) reciben
    punteros — la ilustración sigue con el `pointer-events: none` heredado
    de `.live-route-animation`, nunca intercepta un clic de la app de abajo
    (confirmado con `elementFromPoint` sobre el centro de la escena).
  - **Minimizar/restaurar**: pastilla (`routeMinimized`) con el mismo
    idioma visual que la de `LiveCameraOverlay` — punto + etiqueta + botón
    restaurar, misma familia de clases (`rounded-full`/borde/sombra) — dos
    ventanas flotantes hermanas no podían minimizarse distinto. Tampoco al
    arrastrarse: mismo `onDragPointerDown` que el header de la tarjeta
    expandida, misma `position`; el botón restaurar corta la propagación en
    su propio `pointerdown` para que arrastrar desde ahí no dispare un
    gesto, un click simple lo sigue restaurando. El `scale` que
    `useDragPosition` recibe para el clamp es condicional
    (`routeMinimized ? 1 : routeScale`) porque, a diferencia de la cámara
    (mismo tamaño real en las dos ramas), la pastilla nunca lleva
    `transform: scale` — solo la tarjeta expandida. Se apila con la
    pastilla de `LiveCameraOverlay` si terminan en el mismo lugar — sin
    avoidance automático, mismo criterio que las dos ventanas expandidas.
    A diferencia de la cámara (que además corta y reconecta un
    `MediaStream`), acá minimizar no tiene otro estado que preservar:
    restaurar simplemente remonta la escena en 0% del ciclo — el único caso
    donde SÍ se reinicia la animación, a propósito (el requisito de "no
    reiniciar" es solo sobre agrandar/achicar, no sobre
    minimizar/restaurar). Restaurar desde una posición de pastilla que
    dejaría la tarjeta grande parcialmente afuera del viewport se resuelve
    igual que en la cámara: el mismo efecto de reencaje depende de
    `routeMinimized`, así que se dispara al pasar de pastilla a tarjeta y
    mide el `boxRef` ya remontado (la tarjeta grande, con su `routeScale`)
    para reclampear si hace falta.
  - El `aria-hidden` que antes envolvía toda la tarjeta se movió a
    `.live-route-scenes` (la ilustración, genuinamente decorativa) — ya no
    puede envolver el header/manija/pastilla, que ahora tienen controles
    enfocables (`aria-hidden` sobre un ancestro de un elemento enfocable es
    inválido).

## Dependencias

- **`@/lib/layout/live.ts`, `live-actions.ts`, `live-camera-store.ts`** — toda
  la lógica de estado real de esta feature vive ahí, no en
  `src/features/live/`.
- Consumida (`useLive()`) por **`vehiculos`**
  (`vehicle-list/vehicles-list-client.tsx`) y **`cotizaciones`** (9 archivos
  entre `usa/`, `china/`, `list/` y componentes raíz) para ocultar
  montos/moneda mientras el modo live está activo — dependencia real de
  solo lectura, ninguna de esas features se tocó desde aquí.

## Puntos de extensión

- **Cambiar qué se oculta/muestra en modo live**: no se toca esta feature —
  cada consumidor decide qué ocultar leyendo `useLive()` (ver `cotizaciones`/
  `vehiculos`).
- **Nuevo dato en el overlay de cámara**: `LiveAdvisor` (`live-marketing.tsx`)
  - el armado inline en `app/(dashboard)/layout.tsx`.
- **Cambiar la persistencia del modo** (hoy cookie): `@/lib/layout/live.ts` /
  `live-actions.ts`, fuera de esta carpeta.
- **Nueva sección/switch en `LiveSettingsModal`**: agregar el campo al store
  (`live-camera-store.ts`, con su entrada en `partialize`) y una fila más en
  la sección correspondiente del modal — no toca `LiveCameraOverlay` salvo
  que el switch controle algo que se renderiza en la ventana misma (como hoy
  `showMarketing`).
- **Cambiar el marco decorativo**: `live-frame.tsx` + la sección "Modo Live —
  branding" de `globals.css`. Los timings de barridos/brackets están
  hardcodeados a propósito (vienen del mockup, desfasados entre sí) — no
  extraerlos a props sin que alguien lo pida explícitamente.
- **Nueva superficie arrastrable/redimensionable** (en esta feature o en
  otra): reusar `usePointerGesture`/`useDragPosition` de
  `src/hooks/use-pointer-gesture.ts` tal cual, no reimplementar el manejo de
  `pointerdown`/`pointermove`/`pointerup` — ver `live-camera-overlay.tsx`
  para el caso solo-drag con ancho real (`useDragPosition`) y el caso
  drag+resize por ancho (`usePointerGesture` inline, con `TState` propio); y
  `live-route-animation.tsx` para el caso donde "redimensionar" es un
  `transform: scale` en vez de un ancho — mismo `useDragPosition`, pasándole
  el `scale` vigente para que el clamp use el tamaño visual, no el de
  layout.
