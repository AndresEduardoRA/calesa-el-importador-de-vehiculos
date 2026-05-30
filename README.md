# Importadora CRM

Sistema de gestión para una importadora de vehículos (subastas en EE. UU. → patio en Bolivia). Construido con **Next.js 15 (App Router)**, **Supabase** (Postgres + Auth + RLS) y **Tailwind CSS v4**. Toda la interfaz está en español y los montos manejan **USD / BOB** con dólar oficial y paralelo.

## Características

- **Inventario de vehículos**: alta/edición, imagen, subasta con fecha de cierre, estados configurables y vinculación con clientes.
- **Leads (prospectos y clientes)**: vista `leads_safe` con teléfono enmascarado, revelado por RPC solo si tienes acceso; seguimiento, recordatorios, compartir con asesores, adquirir leads inactivos y contraseña de portal.
- **Cotizador de importación**: cálculo en vivo de fees, transferencia, CIF, GA/ICE/IVA, póliza y gastos fijos a partir de constantes editables. Guarda cotizaciones vinculadas a vehículo/lead.
- **Agenda**: eventos del equipo con estados.
- **Notificaciones en tiempo real**: suscripción a `postgres_changes`, marca como leído vía RPC.
- **Usuarios** (admin/dueño): roles y bloqueo mediante RPC `set_user_role` / `set_user_blocked`.
- **Configuración** (dueño): edición de constantes del cotizador y de los flujos de estado (estados + transiciones) de vehículos y leads.
- **Analíticas** (dueño): métricas de los últimos 30 días vía RPC `get_analytics`.
- **Páginas públicas**: inventario y asesores (lectura anónima permitida por RLS).

## Requisitos

- Node.js 18.18+ (recomendado 20+)
- Un proyecto de Supabase

## Puesta en marcha

1. **Crea el proyecto en Supabase** y, en el SQL Editor, ejecuta el archivo de esquema completo (`supabase_schema.sql`). Esto crea tablas, vistas, funciones RPC, políticas RLS, triggers y el bucket de avatares.

2. **Variables de entorno**. Copia `.env.example` a `.env.local` y completa:

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://TU-PROYECTO.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=tu-anon-key
   SUPABASE_PROJECT_ID=tu-project-id
   ```

3. **Instala dependencias y arranca**:

   ```bash
   npm install
   npm run dev
   ```

   Abre <http://localhost:3000>

4. **Primer usuario**. Regístrate en `/register`. El trigger `handle_new_user` crea el perfil con rol `advisor`. Para convertirte en **dueño**, ejecuta en Supabase:

   ```sql
   update public.profiles set role = 'owner' where email = 'tu@correo.com';
   ```

   Luego podrás abrir **Configuración** para definir estados, transiciones y las constantes del cotizador.

## Notas sobre el modelo de costos

El esquema guarda los valores `computed_*` de cada cotización, pero la **fórmula** vive en la app (`src/lib/quote.ts`) y es totalmente transparente y comentada. Todos los coeficientes (GA, IVA, ICE, seguro, flete, gastos fijos, póliza, utilidad) se leen de `app_settings`, editables en **Configuración**. Ajústalos para que reflejen tu contabilidad real antes de usar las cotizaciones con clientes.

## Estructura

```
src/
  app/
    (auth)/          Login y registro
    (public)/        Inventario y asesores públicos
    (app)/           Panel protegido (dashboard, vehiculos, leads, cotizador,
                     agenda, notificaciones, usuarios, configuracion,
                     analiticas, perfil)
    auth/            Callback y signout
  components/        UI y componentes cliente
  lib/               supabase/, auth, quote, utils, nav
  types/             database.ts (tipos del esquema)
```

## Seguridad

- Toda la autorización vive en **RLS** y funciones `SECURITY DEFINER`; la app nunca usa la service-role key.
- Los teléfonos de leads se obtienen por `get_lead_phone(s)`; la lista usa la vista `leads_safe` que enmascara según acceso.
- Cambios de estado, vinculaciones, pagos y bloqueos pasan por RPC para registrar historial, auditoría y notificaciones.

---

Generado como andamiaje listo para producción. Revisa las políticas, constantes y textos antes de desplegar.
