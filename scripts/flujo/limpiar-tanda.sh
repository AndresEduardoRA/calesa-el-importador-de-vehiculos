#!/usr/bin/env bash
# Deja la máquina como recién clonada más `pnpm i` al cerrar una tanda (scripts/orquestador/README.md › «El cierre de la tanda»): sólo
# `main` (al día con origin/main) y los worktrees de tareas vivas, sin artefactos de e2e ni respaldos viejos, sin ramas integradas y sin
# las ramas de capturas de las tareas terminadas. Lo llama `cierre-tanda.sh` al integrarse el cierre; también se corre a mano.
#
#   bash scripts/flujo/limpiar-tanda.sh [--en-seco] [--antes <epoch>]
#
# Idempotente: imprime una línea por cosa borrada con su tamaño y, la última, el total. `--en-seco` sólo cuenta. Borra SÓLO lo que se
# recupera con un comando o lo que ya está integrado:
#   · worktrees de .orquestador/worktrees/ de tareas integradas u omitidas y sin cambios sin commit (y los directorios sueltos que no
#     son worktree); nunca el de una tarea viva ni uno sucio;
#   · ramas integradas, locales y remotas (`limpiar-ramas.mjs`);
#   · las ramas `capturas/<ID>` de GitHub (scripts/flujo/capturas.mjs) de las tareas integradas u omitidas; las de una tarea viva o
#     que esta máquina no conoce, no;
#   · e2e-fallos/, test-results/, playwright-report/, test-salidas/, e2e-capturas/, .next/ y coverage/ del checkout principal;
#   · respaldos/: quedan los 2 más nuevos;
#   · de las tareas integradas u omitidas ANTES de `--antes` (el comienzo de la tanda que se cierra: la cerrada queda, la retro
#     siguiente compara contra ella), lo de .orquestador/estado/<id>/ salvo lo que dice cómo terminó (`estado`, `pr`, `integrado_en`…):
#     la spec sigue en cola/ y sin `estado` la tarea volvería a ser pendiente;
#   · `pnpm store prune`.
# El checkout principal queda en `main` con `git pull --ff-only`; con cambios sin commit o en otra rama, no se toca.
# ip: nunca llama a Supabase ni a ninguna base (ni la remota, que es producción, ni la local de la persona); no hay demo. Lo prueba
# `limpiar-tanda.test.ts`. Nunca `node_modules` del checkout principal ni `.env*`. Sin red o sin `gh` se salta lo remoto; un paso que falla no corta los demás
# (sale con 1 al final). Se prueba en `limpiar-tanda.test.ts`.
#
# Todo va en funciones y la última línea llama a `principal`: bash lee el archivo a medida que corre, y el `git pull` de adentro puede
# cambiar este mismo archivo.
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(dirname "$(git -C "$AQUI" rev-parse --path-format=absolute --git-common-dir)")"
DATOS="${ORQ_DATOS:-$REPO/.orquestador}"
EN_SECO=no
ANTES=""
FALLO=0
TOTAL=0
COSAS=0
SIN_RED=no

dice() { printf '  · %s\n' "$*"; }
falla() {
  printf '  ✗ %s\n' "$*"
  FALLO=1
}
tam() { du -sb -- "$1" 2>/dev/null | cut -f1; }
humano() { numfmt --to=iec --suffix=B "${1:-0}"; }
# Una cosa borrada (o que se borraría) con su tamaño.
borrado() { # bytes texto
  TOTAL=$((TOTAL + $1))
  COSAS=$((COSAS + 1))
  if [ "$EN_SECO" = si ]; then printf '  - se borraría %s · %s\n' "$(humano "$1")" "$2"; else printf '  ✓ borrado %s · %s\n' "$(humano "$1")" "$2"; fi
}
# Borra una carpeta o archivo suelto del repo, sólo si existe.
quitar() { # ruta texto
  [ -e "$1" ] || [ -L "$1" ] || return 0
  local n
  n=$(tam "$1")
  if [ "$EN_SECO" = no ]; then rm -rf -- "$1" || {
    falla "no pude borrar $2"
    return 0
  }; fi
  borrado "${n:-0}" "$2"
}

# ------------------------------------------------------------------------------------------------------------------ worktrees

estado_de_tarea() { local e; e=$(cat "$DATOS/estado/$1/estado" 2>/dev/null) && echo "$e"; }
terminada() { case "$1" in integrado | omitida) return 0 ;; *) return 1 ;; esac }

worktrees() {
  local wts="$DATOS/worktrees" d id e n registrados
  [ -d "$wts" ] || return 0
  [ "$EN_SECO" = si ] || git -C "$REPO" worktree prune >/dev/null 2>&1
  registrados=$(git -C "$REPO" worktree list --porcelain | sed -n 's/^worktree //p')
  for d in "$wts"/*; do
    [ -d "$d" ] || continue
    id=$(basename "$d")
    e=$(estado_de_tarea "$id" || true)
    if grep -Fxq -- "$(cd "$d" && pwd -P)" <<<"$registrados" && [ -e "$d/.git" ]; then
      terminada "$e" || continue # de una tarea viva (o desconocida): no se toca
      if [ -n "$(git -C "$d" status --porcelain 2>/dev/null)" ]; then
        dice "dejo el worktree de $id ($e): tiene cambios sin commit"
        continue
      fi
      # ip: el carril (su pila de Supabase) no se baja desde aquí, para que este guion no llame nunca a Supabase. Lo baja el
      # orquestador al integrarse la tarea; si quedó uno, lo dice y deja el worktree.
      if [ -f "$d/.env.carril" ]; then
        dice "dejo el worktree de $id ($e): su carril sigue levantado (bash scripts/worktree/quitar.sh en él, y vuelve a correr esto)"
        continue
      fi
      n=$(tam "$d")
      if [ "$EN_SECO" = no ]; then
        git -C "$REPO" worktree remove --force "$d" >/dev/null 2>&1 || {
          falla "no pude quitar el worktree de $id"
          continue
        }
      fi
      borrado "${n:-0}" "worktree de $id ($e)"
    else
      # Un directorio que no es worktree. El de una tarea viva, o uno recién creado que aún no la tiene, se deja.
      if terminada "$e" || { [ -z "$e" ] && [ -n "$(find "$d" -maxdepth 0 -mmin +60)" ]; }; then
        quitar "$d" "directorio suelto de worktrees/$id"
      fi
    fi
  done
  [ "$EN_SECO" = si ] || git -C "$REPO" worktree prune >/dev/null 2>&1
}

# ----------------------------------------------------------------------------------------------------------- main y las ramas

main_al_dia() {
  local rama
  if ! git -C "$REPO" fetch --prune -q origin 2>/dev/null; then
    SIN_RED=si
    dice "sin red (o sin origin): salto main y las ramas"
    return 0
  fi
  rama=$(git -C "$REPO" branch --show-current)
  if [ "$rama" != main ]; then
    dice "el checkout principal está en ${rama:-un commit suelto}, no en main: no lo toco"
  elif [ -n "$(git -C "$REPO" status --porcelain)" ]; then
    dice "el checkout principal tiene cambios sin commit: no lo toco"
  elif [ "$EN_SECO" = si ]; then
    dice "main se pondría al día con origin/main (git pull --ff-only)"
  elif git -C "$REPO" pull --ff-only -q origin main 2>/dev/null; then
    dice "main al día con origin/main"
  else
    falla "git pull --ff-only no pudo poner main al día (¿commits locales que origin no tiene?)"
  fi
}

ramas() {
  local salida
  local -a banderas=()
  [ "$SIN_RED" = no ] || return 0
  if ! command -v gh >/dev/null 2>&1; then
    dice "sin gh: salto las ramas"
    return 0
  fi
  if [ "$EN_SECO" = si ]; then banderas=(--en-seco); fi
  if salida=$(cd "$REPO" && node "$AQUI/limpiar-ramas.mjs" "${banderas[@]}" 2>&1); then
    dice "$salida"
  else
    falla "limpiar-ramas: $(tail -n 1 <<<"$salida")"
  fi
}

# -------------------------------------------------------------------------------------------- artefactos, respaldos y estado

artefactos() {
  local a
  for a in e2e-fallos test-results playwright-report test-salidas e2e-capturas .next coverage; do quitar "$REPO/$a" "$a/"; done
}

respaldos() {
  local r i
  local -a todos=()
  [ -d "$REPO/respaldos" ] || return 0
  # El glob ya viene ordenado; quedan los 2 últimos (los más nuevos).
  for r in "$REPO"/respaldos/*; do
    [ -e "$r" ] && todos+=("$(basename "$r")")
  done
  for ((i = 0; i < ${#todos[@]} - 2; i++)); do quitar "$REPO/respaldos/${todos[i]}" "respaldos/${todos[i]}"; done
}

# El epoch en que terminó una tarea, como `terminada_en` de cierre-tanda.sh.
terminada_en() { # id
  local f est="$DATOS/estado/$1"
  for f in "$(cat "$est/integrado_en" 2>/dev/null)" "$(cat "$est/issue_cerrado" 2>/dev/null)"; do
    [ -n "$f" ] && date -d "$f" +%s 2>/dev/null && return 0
  done
  stat -c %Y "$est/estado" 2>/dev/null || echo 0
}

estados_viejos() {
  local d id f n sobran
  [[ "$ANTES" =~ ^[0-9]+$ ]] || {
    dice "sin --antes: no toco .orquestador/estado/"
    return 0
  }
  for d in "$DATOS"/estado/T[0-9]*; do
    [ -d "$d" ] || continue
    id=$(basename "$d")
    terminada "$(estado_de_tarea "$id" || true)" || continue
    [ "$(terminada_en "$id")" -lt "$ANTES" ] || continue
    sobran=()
    for f in "$d"/* "$d"/.[!.]*; do
      [ -e "$f" ] || [ -L "$f" ] || continue
      case "$(basename "$f")" in estado | pr | issue | issue_cerrado | integrado_en | cierre_hecho | aviso_kit*) ;; *) sobran+=("$f") ;; esac
    done
    [ "${#sobran[@]}" -gt 0 ] || continue
    n=$(du -cb -- "${sobran[@]}" 2>/dev/null | tail -n 1 | cut -f1)
    if [ "$EN_SECO" = no ]; then rm -rf -- "${sobran[@]}" || {
      falla "no pude podar estado/$id"
      continue
    }; fi
    borrado "${n:-0}" "estado/$id (${#sobran[@]} archivos de una tanda anterior)"
  done
}

tienda_de_pnpm() {
  local ruta antes despues
  command -v pnpm >/dev/null 2>&1 || {
    dice "sin pnpm: salto el store"
    return 0
  }
  if [ "$EN_SECO" = si ]; then
    dice "se correría pnpm store prune"
    return 0
  fi
  ruta=$(cd "$REPO" && pnpm store path 2>/dev/null)
  antes=$([ -n "$ruta" ] && tam "$ruta" || echo 0)
  if (cd "$REPO" && pnpm store prune >/dev/null 2>&1); then
    despues=$([ -n "$ruta" ] && tam "$ruta" || echo 0)
    if [ "${antes:-0}" -gt "${despues:-0}" ]; then
      borrado $((antes - despues)) "store de pnpm (pnpm store prune)"
    else
      dice "store de pnpm podado (nada que liberar)"
    fi
  else
    falla "pnpm store prune falló"
  fi
}

# ------------------------------------------------------------------------------------------------------------ las capturas

# Las ramas `capturas/<ID>` del remoto (las sube scripts/flujo/capturas.mjs, una por tarea que toca interfaz): se borran las de las
# tareas terminadas. Una sesión no puede borrar una rama (el hook lo bloquea): lo hace este guion, que corre el orquestador.
capturas() {
  local ref rama id e
  [ "$SIN_RED" = no ] || return 0
  while read -r _ ref; do
    [ -n "$ref" ] || continue
    rama=${ref#refs/heads/}
    id=${rama#capturas/}
    e=$(estado_de_tarea "$id" || true)
    if ! terminada "$e"; then
      dice "dejo la rama $rama: ${e:+la tarea está $e}${e:-esta máquina no conoce la tarea}"
      continue
    fi
    if [ "$EN_SECO" = si ]; then
      borrado 0 "rama $rama ($e)"
    elif git -C "$REPO" push -q origin --delete "$rama" 2>/dev/null; then
      borrado 0 "rama $rama ($e)"
    else
      falla "no pude borrar la rama $rama"
    fi
  done < <(git -C "$REPO" ls-remote --heads origin 'capturas/*' 2>/dev/null)
}

principal() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --en-seco) EN_SECO=si ;;
      --antes) shift && ANTES="${1:-}" ;;
      *)
        echo "uso: limpiar-tanda.sh [--en-seco] [--antes <epoch>]" >&2
        return 2
        ;;
    esac
    shift
  done
  echo "limpiar-tanda: $([ "$EN_SECO" = si ] && echo 'en seco, no se borra nada' || echo 'limpiando')"
  worktrees
  main_al_dia
  ramas
  capturas
  artefactos
  respaldos
  estados_viejos
  tienda_de_pnpm
  echo "limpiar-tanda: $([ "$EN_SECO" = si ] && echo 'se liberarían' || echo 'liberé') $(humano "$TOTAL") en $COSAS cosas$([ "$FALLO" = 0 ] || echo ' (con fallos)')"
  return "$FALLO"
}

principal "$@"; exit "$?"
