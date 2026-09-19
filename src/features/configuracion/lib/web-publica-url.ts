/**
 * URL del sitio público (`elimportadordevehiculos.com`) — NO la de este
 * panel (`NEXT_PUBLIC_SITE_URL`, que apunta al CRM). No hay una constante en
 * código a propósito (mentiría en un entorno de prueba): sin la variable,
 * `null`, y el editor de guías no monta "Copiar la URL pública" ni "Abrir en
 * el sitio" (`guias-plan.md` §0, decisión 3).
 */
export const WEB_PUBLICA_URL =
  process.env.NEXT_PUBLIC_WEB_PUBLICA_URL?.replace(/\/+$/, '') || null
