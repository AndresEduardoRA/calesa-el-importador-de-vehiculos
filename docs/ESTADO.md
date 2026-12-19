# Estado

> Cómo está el producto hoy. **60 líneas como máximo.** No es un registro: se edita sólo cuando cambia el estado. Qué existe en el
> código lo dice `docs/MAPA.md`; lo que falta, `docs/PENDIENTES.md`; cómo se trabaja, `docs/FLUJO.md`. Las versiones anteriores, en el
> tag `docs-hasta-2026-12`.

**Última actualización:** 2026-12-19

## Funcionando en `main`

- CRM de una importadora de vehículos y repuestos: 21 features en `src/features/`, cada una con su `README.md`.
- Cotizador de cuatro orígenes (USA, China, Oficina y Compra dealer USA) con tarjetas y vistas para compartir.
- Flujos por origen con requisitos y roles por transición, logística y aduana, repuestos, vencimientos de documentos y pagos.
- Acceso sólo por invitación, recuperación de contraseña, roles aditivos y bloqueo de usuarios también en la API.
- Stack: Next.js 16, React 19, Supabase, TypeScript `strict`, pnpm 11, Node 24 (`engines` admite desde 22.12).

## Base

- Esquema: tres archivos aplastados (`20261007120000` a `20261007120002`) y 39 migraciones encima, hasta `20261106131000`. La
  historia anterior al aplastado está en `test/sql-parity/historial-migraciones/`.
- La base local de la principal (puertos 54340–54349) es de la persona; cada sesión usa la de su carril.

## En marcha

- Primera tanda del orquestador (`PARALELO=2`), con `DEPS_MENSUAL` y `KIT_SEMANAL` apagados.

## Sin confirmar en producción (espera a la persona)

- **Ningún doc confirma que las 39 migraciones estén aplicadas.** Antes de aplicar, comprobar qué versión tiene producción:
  `docs/despliegue-repuestos.md` dice `20260922120000`, pero la semilla leída de producción el 2026-10-07 sugiere una posterior.
- 16 de esas migraciones no tienen bloque en la guía de despliegue (SQL, consulta de control y vuelta atrás): `20261008110000`,
  `130000`, `140000`, `150000`, `160000`, `161000`, `170000`, `180000`, `190000`, `200000`, `210000`, `220000`, `20261009120000`,
  `20261010120000`, `20261031130000`, `20261031140000` (las `1xxxxx` sueltas son del 2026-10-08).
- `vehicle_notes` (`20261008100000`) figura como no aplicada; el catálogo dealer, como sin desplegar.
- Construido y sin confirmar allí: catálogo, cotizador, pareja y precios dealer; invitación y recuperación; bloqueo de API.
- A mano: panel de Auth, `importar:precios-dealer`, auditorías de `anon` y de orígenes y la medición A3.

## Siguiente

- **Para la persona:** desplegar y resolver lo marcado «(decide la persona)» en `docs/PENDIENTES.md`.
- **Para una sesión:** lo que la persona pida, o lo de `docs/PENDIENTES.md`.
