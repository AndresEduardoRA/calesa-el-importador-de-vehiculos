# Tarea: vistas dedicadas por perspectiva de rol

## Objetivo

3 roles reales: advisor, admin, owner (enum user_role; RLS usa get_my_role()).
Hoy las páginas usan `if (profile.role === 'admin')` inline. Migrar a VISTAS DEDICADAS por perspectiva.

## Contexto del proyecto (ya existe, reusar)

- Rol/usuario server: `getCurrentProfile()` en `src/lib/auth.ts` (cacheada con React cache()).
  También `requireProfile()` y `requireRole()`. Supabase server en `src/lib/supabase/server.ts`.
- Layout: `src/app/(app)/layout.tsx` es Server Component; resuelve `profile` y lo pasa a
  `<Sidebar profile={...}/>` (src/components/sidebar.tsx) y `<TopbarApp/>`.
- Nav config: array `NAV` + `visibleNav(role)` (mismo archivo del sidebar).
- zustand ya instalado (no usar en esta tarea). cookies() solo se usa en supabase/server.ts.
- Server actions usan revalidatePath; client components usan router.refresh().

## Reglas duras

- Solo UI. NO tocar SQL/RLS/policies/actions. El rol REAL manda en la base de datos.
- Perspectiva = presentacional. owner→[advisor,admin,owner]; admin→[advisor,admin]; advisor→[advisor].
- Fuente de verdad de la perspectiva = COOKIE (leíble en server components). NO localStorage/zustand aquí.
- Cambiar perspectiva = set cookie + router.refresh(). Sin flash.
- Clamp: si la cookie pide una perspectiva no permitida por el rol real → usar el rol real.
- La perspectiva se resuelve en el LAYOUT (para sidebar/switcher) y en cada PAGE (para elegir vista).
  Reusar getCurrentProfile() (ya cacheada), no re-consultar profiles.

## Patrón

- `src/lib/perspective.ts`:
  - tabla ALLOWED por rol; tipo Perspective = UserRole.
  - `getPerspective()` server: lee cookie + getCurrentProfile(), aplica clamp, retorna perspectiva.
  - helper para setear la cookie (server action o route handler, lo que sea más simple).
- Switcher (tabs sobre el sidebar): client component. Escribe cookie + router.refresh().
  Tabs según rol real: advisor→sin tabs; admin→[Asesor,Admin]; owner→[Asesor,Admin,Dueño].
- `visibleNav()` recibe la PERSPECTIVA activa, no el rol real.
  BUG a corregir: `roles:["admin","owner","admin"]` (admin duplicado) → `["admin","owner"]`.
- `page.tsx` (server) resuelve perspectiva → renderiza <XxxAdvisorView/>|<XxxAdminView/>|<XxxOwnerView/>.
  Mover la lógica de los `if(profile.role===...)` a la vista correcta. Extraer subcomponentes compartidos
  para no duplicar. Si el data fetching difiere por perspectiva (dashboard), separarlo por vista.

## NO hacer (aún)

- NO modo live. NO instalar nada. NO refactorizar páginas fuera del piloto.

## Estilo

Cambios mínimos y localizados. Reusar componentes UI actuales. TypeScript estricto. Rama feat/perspectivas.
