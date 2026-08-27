-- Nuevo valor de log_action para el RPC de la fase "configuración" del
-- sistema de "visto" (ver 20260827020001_update_visited_ttl_rpc.sql).
--
-- Va en su propio archivo porque ALTER TYPE ... ADD VALUE no puede usarse en
-- la misma transacción en la que se define/usa el valor nuevo (Postgres,
-- desde PG12: se puede agregar el valor dentro de una transacción, pero no
-- usarlo hasta que esa transacción haya cerrado). Cada archivo de migración
-- corre en su propia transacción, así que el RPC que lo usa va en el
-- siguiente archivo.
ALTER TYPE public.log_action ADD VALUE 'visited_ttl_updated';
