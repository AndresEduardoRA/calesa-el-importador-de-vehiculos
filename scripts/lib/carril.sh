# shellcheck shell=bash
# Se carga con `source`: exporta las variables de `.env.carril` de este worktree (lo escribe scripts/worktree/preparar.sh en un carril:
# el project_id y los puertos de su stack de Supabase, de la app y del e2e). Una variable que ya viene en el entorno manda.
# En la principal no hay `.env.carril` y no hace nada: queda lo de `supabase/config.toml`. Lo mismo en JS: scripts/lib/stack-local.mjs.
cargar_carril() {
  local raiz archivo linea clave valor
  raiz=$(git rev-parse --show-toplevel 2>/dev/null) || raiz=$PWD
  archivo="$raiz/.env.carril"
  [ -f "$archivo" ] || return 0
  while IFS= read -r linea || [ -n "$linea" ]; do
    [[ "$linea" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || continue
    clave=${BASH_REMATCH[1]}
    valor=${BASH_REMATCH[2]}
    [ -n "${!clave+x}" ] || export "$clave=$valor"
  done <"$archivo"
}
cargar_carril

# El candado de la base de ESTE stack (scripts/candado.sh), sin `.lock` ni `.info`: uno por puerto de la base, así cada carril tiene
# el suyo y dos carriles corren un e2e a la vez. La principal usa el de config.toml.
ruta_del_candado() {
  echo "$1/candado-base-${SUPABASE_DB_PORT:-principal}"
}

# La base de la principal (project_id «ip» de supabase/config.toml, 54340 a 54349) es de la persona: no se resetea, no se para con
# --no-backup y no se escribe desde una sesión. Lo que la cambia entera (db reset, el demo, `supabase stop --no-backup`, `supabase
# start` de un carril) corre sólo si ESTE árbol es un carril de verdad; si no, sale con 64 y dice por qué. Comprueba las cuatro cosas,
# no sólo el archivo: un `.env.carril` copiado o escrito a mano con el project_id de la principal no alcanza.
#   exigir_carril <qué se quiere correr>
exigir_carril() {
  local que="${1:-esto}" raiz config propio dir comun
  raiz=$(git rev-parse --show-toplevel 2>/dev/null) || raiz=$PWD
  dir=$(git -C "$raiz" rev-parse --path-format=absolute --git-dir 2>/dev/null) || dir=""
  comun=$(git -C "$raiz" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || comun=""
  no_es_carril() {
    echo "✗ $que corre sólo en un carril (un worktree preparado con scripts/worktree/preparar.sh): $1." >&2
    echo "  La base de la principal es de la persona: no se resetea ni se para con --no-backup desde aquí." >&2
    exit 64
  }
  [ -f "$raiz/.env.carril" ] || no_es_carril "no hay .env.carril en $raiz"
  [ -n "$dir" ] && [ "$dir" != "$comun" ] || no_es_carril "$raiz es la principal, no un worktree"
  config="$raiz/supabase/config.toml"
  propio=$(sed -n 's/^project_id[[:space:]]*=[[:space:]]*"\(.*\)"[[:space:]]*$/\1/p' "$config" 2>/dev/null | head -1)
  [ -n "${SUPABASE_PROJECT_ID:-}" ] || no_es_carril "el carril no tiene SUPABASE_PROJECT_ID"
  [ "$SUPABASE_PROJECT_ID" != "$propio" ] || no_es_carril "el project_id es «$propio», el de la principal"
  local base_principal
  base_principal=$(sed -n '/^\[db\][[:space:]]*$/,/^\[/{s/^port[[:space:]]*=[[:space:]]*\([0-9]*\).*/\1/p}' "$config" 2>/dev/null | head -1)
  [ -n "${SUPABASE_DB_PORT:-}" ] || no_es_carril "el carril no tiene SUPABASE_DB_PORT"
  [ "$SUPABASE_DB_PORT" != "${base_principal:-54342}" ] || no_es_carril "el puerto de la base es el de la principal ($SUPABASE_DB_PORT)"
  unset -f no_es_carril
}
