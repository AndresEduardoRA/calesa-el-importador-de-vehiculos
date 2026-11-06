# Importadora CRM

Sistema de gestión para una importadora de vehículos (subastas EE. UU. → patio en Bolivia). Construido con **Next.js 16 (App Router)**, **Supabase** (Postgres + Auth + RLS) y **Tailwind CSS v4**. Interfaz en español, montos en **USD / BOB** con dólar oficial y paralelo.

## Características

- **Inventario de vehículos**: alta/edición, imagen, subasta con fecha de cierre, estados configurables y vinculación con clientes.
- **Leads**: vista `leads_safe` con teléfono enmascarado, revelado por RPC; seguimiento, recordatorios, compartir con asesores.
- **Cotizador**: cálculo en vivo de fees, CIF, GA/ICE/IVA, póliza y gastos fijos desde constantes editables. Guarda cotizaciones vinculadas a vehículo/lead.
- **Agenda**: eventos del equipo con estados.
- **Notificaciones en tiempo real**: `postgres_changes` + marca como leído por RPC.
- **Usuarios** (admin/dueño): rol base y roles adicionales vía `rbac_grant_role` / `rbac_revoke_role`, bloqueo vía `set_user_blocked`.
- **Configuración** (dueño): constantes del cotizador y flujos de estado (vehículos + leads).
- **Logística**: documentos, gastos, embarques y nacionalización por vehículo.
- **Roles y permisos**: roles dinámicos aditivos sobre los tres de sistema; ver [docs/rbac/](docs/rbac/README.md).

> **Toda la aplicación exige sesión.** No hay páginas públicas ni portal de
> clientes: se eliminaron del frontend en `c74af7b` y su infraestructura de base
> de datos en la migración `20260806230000`. Lo único que se sirve sin
> autenticar es la portada (`/`) y el login.

## Requisitos

- Node.js 20+
- pnpm
- Proyecto Supabase

## Puesta en marcha

**El esquema vive en `supabase/migrations/`, no en un `schema.sql`.** La línea
base es `20260731090000_remote_schema.sql` y todo cambio posterior es una
migración incremental; el detalle está en
[supabase/migrations/README.md](supabase/migrations/README.md).

### Local

1. Instala dependencias y levanta Supabase. `supabase start` aplica las
   migraciones y los seeds de `supabase/seed/`:

   ```bash
   pnpm install
   supabase start
   ```

   Usa la CLI de Supabase **instalada** (`supabase --version`; hoy 2.109.1), no
   `pnpm dlx supabase`: sin versión fija, `dlx` resuelve la última y su
   `db reset` deja `anon` con privilegios de tabla que las migraciones no
   pretenden, lo que rompe `pnpm verify:leaks` y `scripts/rbac-smoke.sh`
   (ver `scripts/env-guard.sql` y `docs/DECISIONES.md`, 2026-10-02).

2. Copia `.env.example` a `.env.local` y completa con lo que imprime
   `supabase status`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54341
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY de `supabase status`>
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

3. Arranca el servidor:

   ```bash
   pnpm dev
   ```

4. **Usuarios de prueba.** El seed crea seis cuentas con la contraseña
   `password123`: `owner@`, `admin@`, `asesor1@`, `asesor2@`, `asesor3@` y
   `bloqueado@`, todas `@importadora.bo`. Entra con `owner@importadora.bo`.
   Para volver al estado canónico en cualquier momento:
   `supabase db reset`.

### Contra un proyecto Supabase remoto

1. Vincula y aplica las migraciones:

   ```bash
   pnpm dlx supabase link --project-ref TU-PROJECT-REF
   pnpm dlx supabase db push
   ```

2. `.env.local` con la URL y la publishable key del proyecto (y
   `SUPABASE_PROJECT_ID` si vas a usar `pnpm gen:types`).

3. **Primer usuario.** `db push` no corre los seeds, y desde el 2026-11-06 el alta es **sólo por invitación**: crear un usuario
   desde el panel de Supabase («Add user») falla a propósito (`alta_solo_por_invitacion`) si nadie lo invitó. Para el primer
   dueño, siembra su invitación por SQL (SQL Editor, como `postgres`) y después crea el usuario **ya confirmado** (Authentication →
   Add user → _Auto Confirm User_): el perfil nace en el acto con el rol de la invitación.

   ```sql
   insert into public.team_invitations (email, role_id)
   select 'tu@correo.com', id from public.roles where "key" = 'owner';
   ```

   Del segundo en adelante, el dueño invita desde `/configuracion/equipo`.

## Estructura

```text
src/
  app/
    page.tsx      Portada pública (única página sin sesión además del login)
    (auth)/       Login
    (dashboard)/  Panel protegido (dashboard, vehiculos, leads, cotizaciones,
                  oportunidades, logistica, agenda, notificaciones, actividad,
                  usuarios, configuracion, perfil)
    (editor)/     Editor de compartir cotización
    auth/         Callback y signout de Supabase
    bloqueado/    Pantalla para cuentas bloqueadas
    api/          Rutas de servidor (push, share, sw, build-id)
  features/       El dominio, una carpeta por feature (ver CLAUDE.md)
  components/     UI compartida por 2+ features (ui/, layout/)
  lib/            supabase/, layout/, dates, utils
  hooks/          Hooks genéricos compartidos
  types/          database.ts (tipos generados del esquema)
  proxy.ts        Proxy de Next.js 16 (auth gate)
```

La organización del dominio está en [CLAUDE.md](CLAUDE.md), con el índice de las
features y el `README.md` de cada una.

## Seguridad

- Toda la autorización vive en **RLS** y funciones `SECURITY DEFINER`; nunca se usa la service-role key en la app.
- Teléfonos de leads: `get_lead_phone(s)` RPC; lista usa `leads_safe` (máscara).
- Cambios de estado, vinculaciones, pagos y bloqueos van por RPC para auditoría y notificaciones.
- La única sesión es la de Supabase; `proxy.ts` → `lib/supabase/session.ts` decide qué rutas no la exigen.
- La red de regresión de permisos (baseline medido de RLS, RPC y roles) está en [docs/rbac/](docs/rbac/README.md).

## Notas del cotizador

La fórmula vive en `src/lib/quote.ts`. Los coeficientes (GA, IVA, ICE, seguro, flete, gastos fijos, póliza, utilidad) se leen de `app_settings`. Las cotizaciones guardan los valores `computed_*` al momento de generarse.

## Contribuir

Ver [docs/project-rules.md](docs/project-rules.md) para convenciones de commits (Conventional Commits en español) y flujo de trabajo (GitHub flow).
