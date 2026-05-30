# CLAUDE.md — Importadora CRM

## Stack

- **Next.js 16** (App Router, `src/` layout) con **TypeScript**
- **Supabase**: Postgres + Auth + RLS + Storage
- **Tailwind CSS v4**
- **pnpm** como gestor de paquetes

## Flujo de trabajo

**GitHub flow**: rama por feature → PR a `main` → merge cuando CI pasa.

- Commits: Conventional Commits en español. Ver [docs/project-rules.md](docs/project-rules.md).
- Formato: `<tipo>(<scope>): <descripción en imperativo, minúsculas, sin punto>`
- Ejemplo: `feat(auth): redirigir a dashboard si sesión activa`

## Convenciones clave

### Proxy (Next.js 16)

Next.js 16 renombró `middleware.ts` → `proxy.ts` y la función `middleware` → `proxy`. El archivo activo es `src/proxy.ts`. No crear ni referenciar `middleware.ts`.

### Supabase

- Cliente de servidor: `createClient()` desde `@/lib/supabase/server`
- Sesión/proxy: `updateSession()` desde `@/lib/supabase/session`
- **Nunca usar la service-role key en la app**
- Cambios de estado, vinculaciones, pagos y auditoría van por **RPC**, no escrituras directas a tablas
- Autorización real vive en **RLS** y funciones `SECURITY DEFINER`

### Portal de clientes

`/cliente/*` usa JWT propio (`src/lib/client-session.ts`), separado de la sesión de Supabase. El proxy gate en `src/proxy.ts` maneja ambos flujos.

### Rutas

| Grupo | Descripción |
|---|---|
| `(auth)` | Login asesores (`/auth/panel`) y clientes (`/auth/login`) |
| `(public)` | Inventario y asesores — acceso anónimo |
| `(app)` | Panel protegido por sesión Supabase |
| `auth/` | Callback y signout de Supabase (sin grupo) |
| `cliente/` | Portal de clientes (JWT propio) |

### Seguridad

- Teléfonos de leads: sólo por RPC `get_lead_phone(s)`; la lista usa la vista `leads_safe`
- Las páginas de login redirigen a `/dashboard` si el usuario ya tiene sesión activa

## Lo que no hacer

- No usar `middleware.ts` — está deprecado en Next.js 16
- No escribir directamente a tablas para operaciones que tienen RPC (estados, pagos, roles, bloqueos)
- No exponer la service-role key en código cliente ni en variables `NEXT_PUBLIC_*`
- No agregar lógica de negocio al proxy — es sólo para auth gate y redirect
