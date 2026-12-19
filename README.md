# Importadora CRM

Sistema de gestión de una importadora de vehículos y repuestos en Bolivia (subastas de EE. UU., catálogos China, oficina y dealer).
**Next.js 16** (App Router), **React 19**, **Supabase** (Postgres, Auth, RLS, Storage) y **Tailwind CSS 4**. Interfaz en español,
montos en USD y BOB.

Toda la aplicación exige sesión salvo la portada (`/`), el login y las pantallas de invitación y recuperación de contraseña. El sitio
público y el portal del cliente viven en otro repo y leen de esta base: [docs/web-publica.md](docs/web-publica.md).

Qué resuelve cada parte: el índice de features de [CLAUDE.md](CLAUDE.md) y el `README.md` de cada una.

## Requisitos

- Node.js 24
- pnpm
- Docker, para el stack local de Supabase

## Puesta en marcha

El esquema vive en `supabase/migrations/`, no en un `schema.sql`: la línea base son los tres archivos aplastados
(`20261007120000` a `20261007120002`) y cada cambio posterior es una migración incremental. Las reglas están en
[.claude/rules/migraciones.md](.claude/rules/migraciones.md).

La CLI de Supabase es siempre la del repo (`pnpm exec supabase`), nunca la global ni `dlx`.

1. Instala dependencias y levanta Supabase (aplica las migraciones y los seeds de `supabase/seed/`):

   ```bash
   pnpm install
   pnpm exec supabase start
   ```

2. Crea `.env.local` con lo que imprime `pnpm exec supabase status`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54341
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY>
   SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

3. Arranca el servidor con `pnpm dev`.

4. Usuarios de prueba del seed: `owner@importadora.bo` y el resto de [supabase/seed/README.md](supabase/seed/README.md), con la
   contraseña `password123`.

Para trabajar en paralelo sin tocar esa base, cada worktree levanta su propio stack con `scripts/worktree/preparar.sh`
(«carriles», en las reglas de migraciones).

### Proyecto Supabase remoto

Producción la opera una persona, no una sesión de agente.

1. Vincula y aplica las migraciones:

   ```bash
   pnpm exec supabase link --project-ref TU-PROJECT-REF
   pnpm exec supabase db push
   ```

2. Pon en el entorno la URL y las llaves del proyecto.

3. **Primer usuario.** `db push` no corre los seeds y el alta es sólo por invitación: «Add user» desde el panel falla a propósito
   (`alta_solo_por_invitacion`) si nadie lo invitó. Para el primer dueño, siembra su invitación desde el SQL Editor y después crea
   el usuario **ya confirmado** (Authentication → Add user → _Auto Confirm User_): el perfil nace con el rol de la invitación.

   ```sql
   insert into public.team_invitations (email, role_id)
   select 'tu@correo.com', id from public.roles where "key" = 'owner';
   ```

   Del segundo en adelante, el dueño invita desde `/configuracion/equipo`.

## Estructura

```text
src/
  app/          Sólo rutas: (auth), (dashboard), (editor), (logistica), (china), (repuestos) y api/
  features/     El dominio, una carpeta por feature
  components/   UI de 2+ features
  lib/          Infraestructura sin dominio
  hooks/        Hooks genéricos
  types/        Tipos de la base
  proxy.ts      Qué rutas exigen sesión
```

## Seguridad

- La autorización vive en **RLS** y funciones `SECURITY DEFINER`. `createAdminClient()` (service role) se usa sólo en el servidor,
  para lo que la sesión del usuario no puede hacer (invitaciones, login, webhook de push).
- Los teléfonos de leads se leen enmascarados y se revelan por RPC.
- La red de regresión de permisos (RLS, RPC y roles medidos) está en [docs/rbac/](docs/rbac/README.md).

## Contribuir

Ramas, commits, ganchos y CI: [docs/FLUJO.md](docs/FLUJO.md). Decisiones vigentes: [docs/DECISIONES.md](docs/DECISIONES.md).
