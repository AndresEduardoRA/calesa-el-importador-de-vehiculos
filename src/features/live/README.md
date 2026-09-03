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
    ├── live-camera-overlay.tsx    # LiveCameraOverlay: ventana flotante mínima — video, fila de controles (encender/apagar, mic + medidor de 12 barras, ⚙), teléfono
    ├── live-settings-modal.tsx    # LiveSettingsModal: dispositivos + escenografía, todo lo que antes vivía dentro de la ventana
    ├── live-marketing.tsx         # LiveMarketing + tipo LiveAdvisor: nombre + redes, opcional (switch "Nombre y redes" del modal)
    └── live-particles.tsx         # LiveParticles: partículas de fondo, se apaga sola vía el store (switch "Brillos de fondo" del modal)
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
  `app/(dashboard)/layout.tsx` (Server Component) tenga que saberlo.

## Flujo de datos

`src/app/(dashboard)/layout.tsx` (fuera de esta feature) llama
`getLiveMode()`, envuelve todo el árbol en `<LiveProvider initialLive={live}>`,
arma el objeto `LiveAdvisor` inline a partir del `Profile` del usuario, y solo
si `live` es `true` monta `LiveParticles`/`LiveCameraOverlay` y agrega la
clase `live-cursor`. `LiveToggle` (en el topbar) llama `setLiveMode()` +
`router.refresh()`, que vuelve a ejecutar el layout server-side y propaga el
nuevo valor a `LiveProvider` — no hay estado de cliente que se pueda
desincronizar.

`useLive()` es el único punto de lectura para el resto de la app: un booleano
de contexto, sin datos adicionales.

## Componentes/hooks principales

- **`live-provider.tsx`** (`LiveProvider`/`useLive`) — el contrato que
  consume el resto del proyecto.
- **`live-camera-overlay.tsx`** (`LiveCameraOverlay`) — widget flotante
  arrastrable, reducido a lo esencial: preview de video, fila de controles
  (encender/apagar en ícono, control ancho de mic con medidor de 12 barras
  vía `AudioContext`/rAF — escritura directa a refs, sin `setState` por
  frame — y el botón ⚙ que abre `LiveSettingsModal`), y el teléfono del
  asesor (mono, grande, `tel:`, solo si `advisor.phone` existe). Debajo,
  opcional según `showMarketing`, `LiveMarketing`. Usa `live-camera-store.ts`
  (`@/lib/layout`) para el acceso a `MediaDevices` y a los flags de
  escenografía.
- **`live-settings-modal.tsx`** (`LiveSettingsModal`) — modal (`@/components/ui/modal`)
  con lo que antes vivía dentro de la ventana: sección "Dispositivos" (selects
  de cámara/mic, movidos tal cual desde el overlay) y "Escenografía" (los dos
  `Switch` de `showMarketing`/`showParticles`). Lee/escribe
  `useLiveCameraStore()` directamente, sin props desde `LiveCameraOverlay`.
- **`live-toggle.tsx`** (`LiveToggle`) — único punto de mutación (activar/
  desactivar), montado en `src/components/layout/topbar-app.tsx`.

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
  `showMarketing`). Pendiente explícitamente para más adelante: sección
  "Ventana" (tamaño/esquina) y el switch de la animación de ruta de
  importación.
