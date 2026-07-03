# Proyecto: CRM importación de vehículos (Next.js App Router + Supabase)

## Estado actual (YA IMPLEMENTADO — no rehacer)

- 3 roles reales: advisor, admin, owner (enum user_role; RLS usa get_my_role()).
- Sistema de PERSPECTIVAS ya en uso (feature completa y mergeada):
  - `src/lib/perspective.ts`: `getPerspective()` (cookie + getCurrentProfile + clamp), tabla ALLOWED,
    tipo Perspective = UserRole. owner→[advisor,admin,owner]; admin→[advisor,admin]; advisor→[advisor].
  - `src/lib/perspective-actions.ts`: `setPerspective()` ("use server", set cookie).
  - `src/components/perspective-switcher.tsx`: tabs (null para advisor).
  - Las pages resuelven perspectiva con getPerspective() y ramifican la UI por ella (no por profile.role).
  - La perspectiva es SOLO UI (presentacional). El rol REAL manda en la BD vía RLS.

## Contexto del proyecto (reusar, no reinventar)

- Rol/usuario server: `getCurrentProfile()` en `src/lib/auth.ts` (cacheada con React cache()).
  También `requireProfile()` y `requireRole()`. Supabase server en `src/lib/supabase/server.ts`.
- Layout: `src/app/(app)/layout.tsx` es Server Component; resuelve profile + perspectiva y los
  pasa a `<Sidebar/>` (src/components/sidebar.tsx) y `<TopbarApp/>` (src/components/topbar-app.tsx).
- Nav: array `NAV` + `visibleNav(perspective)` en el archivo del sidebar.
- zustand instalado (v5). cookies() se usa vía supabase/server.ts y en los resolvers de cookie.
- Server actions usan revalidatePath; client components usan router.refresh().

## Reglas duras (aplican a TODO)

- Solo UI/cliente. NO tocar SQL/RLS/policies/actions. El rol REAL manda en la BD.
- Cambiar estado por cookie = set cookie + router.refresh(). Sin flash (leer server-side).
- Distinguir identidad de perspectiva: `profile.id === x.created_by` y `<RoleBadge role={profile.role}/>`
  son IDENTIDAD (rol/usuario real) y NO deben usar perspectiva ni live.
- Cambios mínimos y localizados. Reusar componentes UI actuales. TypeScript estricto.

---

# TRABAJO ACTIVO — Feature: Modo Live (transmisión)

## Qué es

Toggle booleano ORTOGONAL a la perspectiva (live ON encima de cualquier perspectiva).
Objetivo: transmitir en redes sin filtrar datos sensibles, con cámara/branding/animaciones.

## Arquitectura (dos capas, no mezclar)

- ON/OFF de live = COOKIE (mismo patrón que getPerspective). Server la lee para recortar sidebar
  y enmascarar server-side. Toggle = set cookie + router.refresh(). Sin flash.
  Resolver: `getLiveMode()` en src/lib/live.ts; `setLiveMode()` en su propio "use server".
- Runtime cámara/animaciones = ZUSTAND (puro cliente, NO cookie): stream, deviceId cam/mic,
  posición del recuadro arrastrable (persist localStorage OK, es UX efímera).
- Client components leen live vía `<LiveProvider>` (context inicializado con el valor server en
  el layout → sin flash) y hook `useLive()`. Server components usan getLiveMode() directo.
- Live lo activa CUALQUIER rol.

## Sidebar en live

Nav REDUCIDO propio (no el normal filtrado): Vehículos, Cotizaciones, Catálogo China
(con sus subrutas/formularios, respetando roles). Fuera de live: sidebar normal.
Live restringe ADEMÁS de la perspectiva.
NOTA: el botón de acción rápida a /cotizaciones/nuevo es GLOBAL (todos los roles y modos,
live o no), no exclusivo de live.

## La cámara vive en el LAYOUT

Overlay montado en (app)/layout.tsx, stream en el store → persiste al navegar dentro de live.

## Enmascarado en live (FASE 2, aún no) — reglas

Aplica en cotizaciones y catálogo china (las rutas con datos que se muestran en cámara):

- Ocultar símbolos de moneda ($, Bs, etc.) en las celdas tipo Excel (TikTok baneó por moneda).
- /cotizaciones/[id]: ocultar comentarios.
- /cotizaciones (lista): ocultar botón preventa/venta, asignar/quitar cliente, toggle "mostrar en bolivianos".
- /cotizaciones/nuevo: cotizar siempre en paralelo (blue); renombrar celda "valor tabla MSRP/FOB";
  mover "factor DP gasolina" a configuración avanzada.
- Catálogo China: mismas reglas equivalentes.
- Los teléfonos de leads/clientes NO son preocupación (esas rutas no están en el sidebar live).

## Branding / marketing (FASE 3, aún no)

- Estilos en globals.css; logos en public/img/logo-text.png y logo-text-dark.png.
- Zona de marketing: datos del ASESOR AUTENTICADO (el que transmite), leídos de la tabla `profiles`
  — verificar qué columnas existen (full_name, phone, y demás campos disponibles) y mostrar los
  relevantes como CTA. Esto es SU propio contacto (identidad), no dato sensible.
- Cámara webcam flotante arrastrable + selección de dispositivos; logo pulsante, partículas,
  cursor custom, bordes animados.
