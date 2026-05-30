# Importadora CRM

Sistema de gestión para una importadora de vehículos (subastas EE. UU. → patio en Bolivia). Construido con **Next.js 16 (App Router)**, **Supabase** (Postgres + Auth + RLS) y **Tailwind CSS v4**. Interfaz en español, montos en **USD / BOB** con dólar oficial y paralelo.

## Características

- **Inventario de vehículos**: alta/edición, imagen, subasta con fecha de cierre, estados configurables y vinculación con clientes.
- **Leads**: vista `leads_safe` con teléfono enmascarado, revelado por RPC; seguimiento, recordatorios, compartir con asesores, contraseña de portal.
- **Cotizador**: cálculo en vivo de fees, CIF, GA/ICE/IVA, póliza y gastos fijos desde constantes editables. Guarda cotizaciones vinculadas a vehículo/lead.
- **Agenda**: eventos del equipo con estados.
- **Notificaciones en tiempo real**: `postgres_changes` + marca como leído por RPC.
- **Usuarios** (admin/dueño): roles y bloqueo vía `set_user_role` / `set_user_blocked`.
- **Configuración** (dueño): constantes del cotizador y flujos de estado (vehículos + leads).
- **Analíticas** (dueño): métricas de los últimos 30 días vía `get_analytics`.
- **Páginas públicas**: inventario y asesores (lectura anónima por RLS).
- **Portal de clientes**: acceso por JWT propio; vista de vehículos, cotizaciones y pagos.

## Requisitos

- Node.js 20+
- pnpm
- Proyecto Supabase

## Puesta en marcha

1. Ejecuta el esquema completo en el SQL Editor de Supabase (`supabase/schema.sql`).

2. Copia `.env.example` a `.env.local`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=tu-anon-key
   SUPABASE_PROJECT_ID=tu-project-id
   ```

3. Instala y arranca:

   ```bash
   pnpm install
   pnpm dev
   ```

4. **Primer usuario.** Regístrate en `/auth/panel`. El trigger `handle_new_user` crea el perfil con rol `advisor`. Para ser dueño:

   ```sql
   update public.profiles set role = 'owner' where email = 'tu@correo.com';
   ```

## Estructura

```text
src/
  app/
    (auth)/       Login de asesores y clientes
    (public)/     Inventario y asesores públicos
    (app)/        Panel protegido (dashboard, vehiculos, leads, cotizador,
                  agenda, notificaciones, usuarios, configuracion,
                  analiticas, perfil)
    auth/         Callback y signout de Supabase
    cliente/      Portal de clientes (JWT propio)
  components/     UI y componentes cliente
  lib/            supabase/, auth, client-session, quote, nav, utils
  types/          database.ts (tipos generados del esquema)
  proxy.ts        Proxy de Next.js 16 (auth gate + JWT gate)
```

## Seguridad

- Toda la autorización vive en **RLS** y funciones `SECURITY DEFINER`; nunca se usa la service-role key en la app.
- Teléfonos de leads: `get_lead_phone(s)` RPC; lista usa `leads_safe` (máscara).
- Cambios de estado, vinculaciones, pagos y bloqueos van por RPC para auditoría y notificaciones.
- El portal de clientes usa un JWT separado (`client-session.ts`), no la sesión de Supabase.

## Notas del cotizador

La fórmula vive en `src/lib/quote.ts`. Los coeficientes (GA, IVA, ICE, seguro, flete, gastos fijos, póliza, utilidad) se leen de `app_settings`. Las cotizaciones guardan los valores `computed_*` al momento de generarse.

## Contribuir

Ver [docs/project-rules.md](docs/project-rules.md) para convenciones de commits (Conventional Commits en español) y flujo de trabajo (GitHub flow).
