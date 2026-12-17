#!/usr/bin/env bash
# Genera docs/MAPA.md: el índice del proyecto que la IA lee ANTES de explorar con grep. Viene del kit (que lo trae de calesa-app),
# adaptado a la arquitectura de ip: las features de `src/features/<feature>/` (CLAUDE.md › «Arquitectura por features»), cada una con
# su README.md, sus `actions` y sus `queries`; las rutas de `src/app`; y las tablas que crea cada migración.
#
#   bash scripts/mapa.sh           regenera docs/MAPA.md
#   bash scripts/mapa.sh --check   lo regenera también, y falla (exit 1) si una feature no tiene README.md, si no está en el índice
#                                  de features de CLAUDE.md, o si un archivo importa el barrel raíz de otra feature (`@/features/<x>`:
#                                  CLAUDE.md › «Dirección de dependencia entre features»)
#
# docs/MAPA.md no se versiona (está en .gitignore): dos PR en paralelo lo cambiarían y chocarían. Lo regeneran el hook Stop de
# Claude Code (verificar-al-terminar.sh), scripts/flujo/verificar.sh (--check) y la sesión que lo necesite.
# No escribe fechas a propósito: la salida es determinista. Se prueba en scripts/mapa.test.ts.
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."

SALIDA="docs/MAPA.md"
FEATURES="src/features"
MAX=10
MODO="${1:-generar}"

TMPD=$(mktemp -d)
trap 'rm -rf "$TMPD"' EXIT
: >"$TMPD/avisos"
# Los avisos van a un archivo porque muchas funciones corren dentro de $(...), en un subshell.
avisar() { echo "- $1" >>"$TMPD/avisos"; }

# La primera línea con texto del README de la feature (sin títulos ni comentarios).
proposito() {
  if [ -f "$1/README.md" ]; then
    awk 'NF && !/^#/ && !/^<!--/ && !/^\|/ {sub(/^> */,""); print; exit}' "$1/README.md"
  else
    avisar "\`$1\` no tiene README.md"
    echo "⚠️ sin README.md"
  fi
}

lista_corta() {
  awk -v max="$MAX" '{ if (NR<=max) out = out (NR>1?", ":"") "`" $0 "`" } END { if (NR>max) out = out ", +" (NR-max); print out }'
}

contar_archivos() { find "$1" -type f \( -name '*.ts' -o -name '*.tsx' \) | wc -l | tr -d ' '; }

# Los archivos de una carpeta de la feature (`actions/`, `queries/`), sin extensión ni tests; o el archivo suelto (`actions.ts`).
archivos_de() { # dir carpeta
  {
    if [ -f "$1/$2.ts" ]; then echo "$2.ts"; fi
    if [ -d "$1/$2" ]; then find "$1/$2" -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.*' | sed "s#^$1/$2/##"; fi
  } | sed -E 's/\.tsx?$//' | sort
}

# Las otras features que importa una (por submódulo: `@/features/<x>/...`) y el aviso si alguna importa el barrel raíz de otra.
dependencias() {
  local dir=$1 yo
  yo=$(basename "$dir")
  grep -rhoE "['\"]@/features/[a-z0-9_-]+(/[^'\"]*)?['\"]" "$dir" 2>/dev/null | tr -d "'\"" | sed 's#^@/features/##' |
    sort -u >"$TMPD/imports" || true
  while IFS= read -r imp; do
    [ -z "$imp" ] && continue
    local otra=${imp%%/*}
    [ "$otra" = "$yo" ] && continue
    [ "$imp" = "$otra" ] && avisar "\`$yo\` importa el barrel raíz de \`$otra\` (\`@/features/$otra\`): importa el submódulo concreto"
    echo "$otra"
  done <"$TMPD/imports" | sort -u | paste -sd, - | sed 's/,/, /g'
}

feature() {
  local dir=$1 n l deps
  n=$(basename "$dir")
  echo "### \`$n\`"
  echo "$(proposito "$dir") · $(contar_archivos "$dir") archivos"
  l=$(archivos_de "$dir" actions | lista_corta)
  [ -n "$l" ] && echo "- Actions: $l"
  l=$(archivos_de "$dir" queries | lista_corta)
  [ -n "$l" ] && echo "- Queries: $l"
  deps=$(dependencias "$dir")
  echo "- Usa de: ${deps:-ninguna otra feature}"
  grep -qE "^\| \[\`$n\`\]" CLAUDE.md 2>/dev/null || avisar "\`$n\` no está en el índice de features de CLAUDE.md"
  echo
}

rutas() {
  [ -d src/app ] || return 0
  find src/app -type f \( -name 'page.tsx' -o -name 'route.ts' \) | sort | while IFS= read -r f; do
    tipo="página"
    case "$f" in */route.ts) tipo="API" ;; esac
    ruta=$(echo "$f" | sed -E 's#^src/app##; s#/(page\.tsx|route\.ts)$##; s#/\([^)]*\)##g')
    echo "- \`${ruta:-/}\` — $tipo"
  done | sort
}

# Las tablas de `public` que crea cada migración, en orden alfabético dentro de cada una.
tablas() {
  [ -d supabase/migrations ] || return 0
  find supabase/migrations -type f -name '*.sql' | sort | while IFS= read -r f; do
    # shellcheck disable=SC2016 # las comillas invertidas son markdown, no una expansión
    t=$(grep -hoiE 'create table( if not exists)? +"?public"?\."?[a-z0-9_]+' "$f" |
      sed -E 's/.* //; s/"//g; s/^public\.//' | sort -u | sed 's/.*/`&`/' | paste -sd ',' - | sed 's/,/, /g' || true)
    if [ -n "$t" ]; then printf -- "- \`%s\`: %s\n" "$(basename "$f")" "$t"; fi
  done
}

reglas() {
  [ -d .claude/rules ] || return 0
  for f in .claude/rules/*.md; do
    [ -f "$f" ] || continue
    globs=$(awk '/^paths:/{p=1;next} p && /^ *- /{gsub(/^ *- *|"/,""); printf "%s`%s`", (n++?", ":""), $0; next} p{exit}' "$f")
    echo "- \`$(basename "$f")\` → ${globs:-siempre}"
  done
}

generar() {
  echo "# Mapa del proyecto"
  echo
  echo "<!-- Generado por scripts/mapa.sh. No editar a mano: edita el README.md de la feature y regenera. -->"
  echo
  echo "Léelo antes de buscar con grep. Cada feature tiene su \`README.md\` (propósito, estructura, flujo de datos,"
  echo "dependencias); la arquitectura y la capa de datos están en \`CLAUDE.md\`."
  echo
  echo "## Features (\`$FEATURES/\`)"
  echo
  for d in "$FEATURES"/*/; do [ -d "$d" ] && feature "${d%/}"; done
  r=$(rutas)
  [ -n "$r" ] && printf '## Rutas\n\n%s\n\n' "$r"
  t=$(tablas)
  [ -n "$t" ] && printf '## Tablas (supabase/migrations)\n\n%s\n\n' "$t"
  g=$(reglas)
  [ -n "$g" ] && printf '## Reglas que se cargan solas (.claude/rules)\n\n%s\n\n' "$g"
  if [ -s "$TMPD/avisos" ]; then
    printf '## ⚠️ Pendientes del mapa\n\n'
    sort -u "$TMPD/avisos"
  fi
}

generar >"$TMPD/mapa.md"
AVISOS_TXT=$(sort -u "$TMPD/avisos")

mkdir -p docs
cp "$TMPD/mapa.md" "$SALIDA"

if [ "$MODO" = "--check" ]; then
  if [ -n "$AVISOS_TXT" ]; then
    echo "✗ El mapa tiene pendientes:" >&2
    echo "$AVISOS_TXT" >&2
    exit 1
  fi
  exit 0
fi

echo "✓ $SALIDA ($(wc -l <"$SALIDA" | tr -d ' ') líneas)"
[ -n "$AVISOS_TXT" ] && { echo "$AVISOS_TXT" >&2; }
exit 0
