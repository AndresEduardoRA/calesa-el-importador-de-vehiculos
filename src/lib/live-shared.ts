// Client-safe: constantes del Modo Live compartidas entre server y cliente.
// (Sin `server-only` ni imports de servidor, para poder importarse desde ambos.)

export const LIVE_COOKIE = "live";

// Convención de valor de la cookie: "1" = ON, cualquier otro valor = OFF.
export const LIVE_ON = "1";
export const LIVE_OFF = "0";
