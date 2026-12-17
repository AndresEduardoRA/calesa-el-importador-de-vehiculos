#!/usr/bin/env bash
# Hook PreToolUse sobre Bash: bloquea lo que ninguna sesión de IA debería correr sola (exit 2 y el motivo por stderr,
# que es lo que Claude recibe). Lee la entrada con jq (`tool_input.command`, `cwd`). Se prueba en `bloquear-peligrosos.test.ts`.
#
#   Lo bloqueado:   lo irreversible (reset --hard, clean, checkout --, branch -D…), publicar en main (una sesión empuja sólo su rama,
#                   sin forzar, o una etiqueta nueva; main avanza por PR; la única excepción es el primer push de main de un repo nuevo,
#                   abajo en `primer_push_de_main`), cambiar dependencias y saltarse el candado de la base (`scripts/candado.sh`).
#   Lo remoto, entero (ip; docs/DECISIONES.md, 2026-12-17): la principal está enlazada a producción (supabase/.temp), así que ninguna
#                   forma de `supabase` que hable con el proyecto remoto corre desde una sesión, ni siquiera para leer: db push, link,
#                   --linked, --project-ref, --project-id, un --db-url que no sea 127.0.0.1/localhost, migration repair, secrets,
#                   functions deploy, config push, la cuenta (login, projects, branches…), y la CLI de Vercel en cualquier forma. Tampoco
#                   psql, pg_dump o curl contra *.supabase.co / *.supabase.com.
#   La base de la persona (el stack «ip» de supabase/config.toml, contenedores supabase_*_ip): un `supabase` directo usa config.toml,
#                   o sea ese stack, aun dentro de un worktree. Por eso de `supabase` sólo pasan `--version`, `help`, `migration new`
#                   y `functions new`; lo que usa un stack (start, stop, status, db, gen types, migration list|up…) corre sólo con el
#                   candado (`scripts/candado.sh`, que exporta el `.env.carril`) y en un carril, o por `pnpm db:*` y
#                   `scripts/worktree/con-carril.sh`, que lo exigen. Docker no ejecuta, para, borra ni arranca un contenedor
#                   supabase_*_ip, ni borra volúmenes (volume rm|prune, system prune, compose down -v).
#   Lo de ip:       pkill y killall (matan por nombre en toda la máquina, donde corren varios stacks; CLAUDE.md, «Stack y comandos»)
#                   y la clave de servicio (SUPABASE_SERVICE_ROLE_KEY) en un comando.
#   Dependencias:   la tarea con `permite: dependencias` (el orquestador la corre con ORQ_PERMITE=dependencias) sí corre
#                   `pnpm update` dentro de los rangos de package.json (sin --latest, -g, -i ni una versión) y `pnpm dedupe`. ORQ_PERMITE se
#                   lee del entorno del hook, que es el del proceso `claude`: un `ORQ_PERMITE=x pnpm …` escrito en el comando no cuenta.
#   El revisor:     su Bash es de sólo lectura (`solo-lectura.sh`) aunque la carpeta no esté confiada: los hooks del frontmatter de
#                   `.claude/agents/revisor.md` sólo corren con la carpeta confiada y `claude -p` (el orquestador) no la confía; los de
#                   settings sí corren y su entrada trae `agent_type`.
#
# Viene del kit (_herramientas/kit, que lo trae de calesa-app), con lo remoto cerrado del todo y las reglas de ip.
#
# Un comando se parte en segmentos (`&&`, `||`, `;`, `|`, `$(`, comillas invertidas, saltos de línea) y de cada uno se
# descartan los envoltorios (`VAR=x`, `sudo`, `npx`, `pnpm exec`, `bash -c`, `scripts/candado.sh <nombre> --`) hasta el comando
# de verdad. No entiende comillas: el texto de un mensaje que nombre una de estas órdenes también se bloquea (mejor sobrar que faltar).
set -uo pipefail

ENTRADA=$(cat)
CMD=$(printf '%s' "$ENTRADA" | jq -r '.tool_input.command // empty' 2>/dev/null)
CWD=$(printf '%s' "$ENTRADA" | jq -r '.cwd // empty' 2>/dev/null)
[ -z "$CMD" ] && exit 0
[ -z "$CWD" ] && CWD="$PWD"
# La herramienta (Bash o Monitor: el mismo hook, el mismo `command`) y si el Bash va en segundo plano (`bloquear-esperas.sh`).
HERRAMIENTA=$(printf '%s' "$ENTRADA" | jq -r '.tool_name // empty' 2>/dev/null)
SEGUNDO_PLANO=$(printf '%s' "$ENTRADA" | jq -r '.tool_input.run_in_background // false' 2>/dev/null)

if [ "$(printf '%s' "$ENTRADA" | jq -r '.agent_type // empty' 2>/dev/null)" = revisor ]; then
  printf '%s' "$ENTRADA" | bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/solo-lectura.sh" || exit $?
fi

bloquear() {
  printf '%s\n' "$1" >&2
  exit 2
}

# La clave de la app del orquestador y el token de GitHub (`bloquear-secretos.sh`), y las esperas que sondean (`bloquear-esperas.sh`;
# por eso el hook corre sobre `Bash|Monitor`, settings.json). Vienen de calesa-app. Sin uno de los dos al lado, el hook no sabe qué
# dejar pasar: bloquea todo.
SECRETOS="$(dirname "${BASH_SOURCE[0]}")/bloquear-secretos.sh"
# shellcheck source=bloquear-secretos.sh
. "$SECRETOS" 2>/dev/null || bloquear "Falta $SECRETOS (las reglas de secretos del hook): sin él no corre nada."
revisar_secretos
ESPERAS="$(dirname "${BASH_SOURCE[0]}")/bloquear-esperas.sh"
# shellcheck source=bloquear-esperas.sh
. "$ESPERAS" 2>/dev/null || bloquear "Falta $ESPERAS (las reglas de esperas del hook): sin él no corre nada."
revisar_esperas

# --- Sobre el comando entero (lo de siempre) ---
case "$CMD" in
  *"--no-verify"*) bloquear "Nunca git commit --no-verify: si un hook falla, el problema es el código." ;;
  *"supabase db push"*) bloquear "supabase db push contra el proyecto remoto lo corre una persona, con --dry-run primero." ;;
  *"supabase db reset --linked"*) bloquear "db reset --linked borra la base remota." ;;
  *"rm -rf /"* | *"rm -rf ~"* | *"rm -rf .."*) bloquear "rm -rf fuera del proyecto." ;;
  *"npm i -g"* | *"npm install -g"* | *"pnpm add -g"*) bloquear "Nada global: contamina la máquina del usuario." ;;
  *"SUPABASE_SECRET_KEY"* | *"sb_secret_"* | *"SUPABASE_SERVICE_ROLE_KEY"*)
    bloquear "No imprimas ni manipules la clave secreta o de servicio desde Bash: en un carril la escribe scripts/lib/env-de-prueba.mjs." ;;
  *"@next/codemod"*) bloquear "Un codemod de Next reescribe el código y las dependencias: lo decide una persona." ;;
esac

# La rama de una carpeta ($1 vacío = el cwd de la sesión; relativa = contra el cwd). Vacío si no hay rama (HEAD suelto).
rama_de() {
  local d="${1:-}"
  case "$d" in
    '') d="$CWD" ;;
    /*) ;;
    *) d="$CWD/$d" ;;
  esac
  git -C "$d" symbolic-ref --quiet --short HEAD 2>/dev/null
}

# Hay un argumento que no es una opción ni el valor de una (`--filter web`, `--dir x`): un paquete.
hay_posicional() {
  local t saltar=0
  for t in "$@"; do
    if [ "$saltar" = 1 ]; then saltar=0; continue; fi
    case "$t" in
      --filter | -F | --dir | -C | --prefix | --registry | --store-dir | --reporter | --loglevel) saltar=1 ;;
      -*) ;;
      *) return 0 ;;
    esac
  done
  return 1
}

# Una sesión empuja sólo la rama en la que está (la de su PR), sin forzar ni borrar, y nunca main: main avanza al integrarse el PR
# (docs/FLUJO.md). `cd x && git push` cambiaría de rama sin que el hook lo vea: se rechaza. Una etiqueta nueva (`git push origin
# refs/tags/<nombre>`) sí se empuja, desde cualquier rama: no mueve ninguna.
# El primer push de main de un repo recién creado (la skill semilla-a-repo, docs/semillas/LECCIONES.md › «GitHub»): sólo
# `git [-C <carpeta>] push [-u|--set-upstream|-q] origin main`, desde main, a un `origin` que existe y no tiene main todavía
# (`ls-remote --exit-code` sale con 2). Sin red, sin remoto, con main ya publicado o con cualquier otra forma, no hay excepción:
# tampoco con una variable `GIT_*`, un `git -c`, más de un `-C` o una URL de push distinta de la de origin (el ls-remote miraría
# otro remoto que el push).
primer_push_de_main() {
  local dir="$1" t d rc=0 pos=()
  shift
  case "$CMD" in *GIT_* | *" -c "* | *" -C "*" -C "*) return 1 ;; esac
  for t in "$@"; do
    case "$t" in
      -u | --set-upstream | -q | --quiet) ;;
      -*) return 1 ;;
      *) pos+=("$t") ;;
    esac
  done
  [ "${#pos[@]}" = 2 ] || return 1
  [ "${pos[0]}" = origin ] || return 1
  [ "${pos[1]}" = main ] || return 1
  case "$dir" in
    '') d="$CWD" ;;
    /*) d="$dir" ;;
    *) d="$CWD/$dir" ;;
  esac
  [ "$(git -C "$d" remote get-url --push origin 2>/dev/null)" = "$(git -C "$d" remote get-url origin 2>/dev/null)" ] || return 1
  GIT_TERMINAL_PROMPT=0 timeout 30 git -C "$d" ls-remote --exit-code --heads origin main >/dev/null 2>&1 || rc=$?
  [ "$rc" = 2 ]
}

revisar_push() {
  local dir="$1"
  shift
  local pos=() t rama
  for t in "$@"; do
    case "$t" in
      --all | --mirror | --tags | --delete | -d | --prune | -f | --force* | --no-verify)
        bloquear "git push $t: sólo se empuja la rama propia, sin forzar, sin borrar y sin etiquetas." ;;
      -*) ;;
      *) pos+=("$t") ;;
    esac
  done
  if printf '%s' "$CMD" | grep -qE '(^|[[:space:];&|])cd[[:space:]]'; then
    bloquear "git push junto a un cd: el hook no ve en qué rama queda. Usa git -C <carpeta> push."
  fi
  if [ "${#pos[@]}" = 2 ] && [[ "${pos[1]}" =~ ^refs/tags/[A-Za-z0-9._/-]+$ ]]; then
    return 0
  fi
  rama=$(rama_de "$dir")
  case "$rama" in
    '') bloquear "git push sin una rama (HEAD suelto o fuera de un repo): no se sabe qué se publica." ;;
    main)
      primer_push_de_main "$dir" "$@" && return 0
      bloquear "git push desde main: main avanza por PR (docs/FLUJO.md). Trabaja en tu rama y empújala." ;;
  esac
  case "${#pos[@]}" in
    0 | 1) ;;
    2)
      [ "${pos[1]}" = HEAD ] || [ "${pos[1]}" = "$rama" ] ||
        bloquear "git push sólo de la rama actual («$rama»; sin ':', 'refs/', '+' ni otra rama): se pidió «${pos[1]}»."
      ;;
    *) bloquear "git push con más de un refspec: sólo origin <tu rama>." ;;
  esac
}

revisar_git() {
  local dir="" sub="" i=0 t n
  while [ "$i" -lt "${#A[@]}" ]; do
    t="${A[$i]}"
    case "$t" in
      -C) dir="${A[$((i + 1))]:-}"; i=$((i + 2)) ;;
      -c | --git-dir | --work-tree | --namespace | --exec-path) i=$((i + 2)) ;;
      -*) i=$((i + 1)) ;;
      *) sub="$t"; i=$((i + 1)); break ;;
    esac
  done
  local R=("${A[@]:$i}")
  case "$sub" in
    commit)
      for t in "${R[@]}"; do
        [ "$t" = -n ] && bloquear "Nunca git commit -n (--no-verify): si un hook falla, el problema es el código."
      done ;;
    reset)
      for t in "${R[@]}"; do
        [ "$t" = --hard ] && bloquear "git reset --hard descarta sin poder deshacer cualquier cambio rastreado sin commitear. Para guardar antes, un commit temporal o git stash push -u -m <etiqueta>; para ir a otro commit sin descartar nada, git checkout <sha>."
      done ;;
    clean) bloquear "git clean borra lo no rastreado sin pasar por el historial: ya se llevó docs/rediseno/uploads/ una vez, y ni un -n antes protege, porque el siguiente puede ser el real. Para guardar lo no rastreado, git stash push -u -m <etiqueta>." ;;
    checkout)
      for t in "${R[@]}"; do
        case "$t" in
          -- | -f | --force | .*) bloquear "git checkout $t descarta cambios: se respalda y se restaura con cp." ;;
        esac
      done ;;
    restore)
      local staged=0 worktree=0
      for t in "${R[@]}"; do
        case "$t" in --staged | -S) staged=1 ;; --worktree | -W) worktree=1 ;; esac
      done
      { [ "$staged" = 1 ] && [ "$worktree" = 0 ]; } || bloquear "git restore descarta cambios del árbol (sólo vale --staged)." ;;
    switch)
      for t in "${R[@]}"; do
        case "$t" in -f | --force | --discard-changes) bloquear "git switch $t descarta cambios." ;; esac
      done ;;
    branch)
      local borrar=0 forzar=0
      for t in "${R[@]}"; do
        case "$t" in
          -D) bloquear "git branch -D borra una rama sin comprobar que esté integrada." ;;
          --delete) borrar=1 ;;
          --force) forzar=1 ;;
          -[a-zA-Z]*)
            case "$t" in *D*) bloquear "git branch -D borra una rama sin comprobar que esté integrada." ;; esac
            case "$t" in *d*) borrar=1 ;; esac
            case "$t" in *f*) forzar=1 ;; esac ;;
        esac
      done
      [ "$borrar" = 1 ] && [ "$forzar" = 1 ] && bloquear "git branch --delete --force borra una rama sin comprobar que esté integrada." ;;
    stash)
      n="${R[0]:-}"
      case "$n" in drop | clear) bloquear "git stash $n borra lo guardado, que puede ser de otra sesión." ;; esac ;;
    push) revisar_push "$dir" "${R[@]}" ;;
  esac
}

revisar_gh() {
  local sub="${A[0]:-}" sub2="${A[1]:-}"
  case "$sub $sub2" in
    "workflow run") bloquear "gh workflow run gasta minutos de CI y lo dispara una persona." ;;
  esac
  if [ "$sub" = api ] && printf '%s' "$ARGS" | grep -qE '/dispatches'; then
    bloquear "gh api …/dispatches dispara un flujo de trabajo: lo hace una persona."
  fi
}

# Este árbol es un carril: un worktree (no la principal) con su `.env.carril` (scripts/worktree/preparar.sh). Lo mismo que
# `exigir_carril` de scripts/lib/carril.sh, que además lo comprueban `pnpm db:*` y con-carril.sh al correr.
es_carril() {
  local raiz dir comun
  raiz=$(git -C "$CWD" rev-parse --show-toplevel 2>/dev/null) || return 1
  [ -f "$raiz/.env.carril" ] || return 1
  dir=$(git -C "$raiz" rev-parse --path-format=absolute --git-dir 2>/dev/null) || return 1
  comun=$(git -C "$raiz" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  [ "$dir" != "$comun" ]
}

revisar_supabase() {
  local sub="${A[0]:-}" sub2="${A[1]:-}"
  # Lo remoto, en cualquier subcomando y para leer también.
  case "$ARGS" in
    *" --linked"* | *" --project-ref"* | *" --project-id"*)
      bloquear "supabase contra el proyecto remoto (--linked, --project-ref, --project-id): en ip lo corre una persona, también para leer." ;;
    *" --workdir"*) bloquear "supabase --workdir cambia de proyecto (y de config.toml): no se usa desde una sesión." ;;
  esac
  if [[ "$ARGS" == *" --db-url"* ]] && ! [[ "$ARGS" =~ --db-url[=[:space:]]+postgres(ql)?://[^[:space:]@/]*@(127\.0\.0\.1|localhost)[:/] ]]; then
    bloquear "supabase --db-url sólo contra 127.0.0.1 o localhost: la base remota la toca una persona."
  fi
  case "$sub $sub2" in
    "--version "* | "-v "* | "help "* | "--help "* | "-h "* | "migration new" | "functions new") return 0 ;;
    "db push" | "migration repair" | "functions deploy" | "functions delete" | "config push" | "db pull")
      bloquear "supabase $sub $sub2 cambia o lee el proyecto remoto: lo hace una persona." ;;
  esac
  case "$sub" in
    link | unlink | login | logout | secrets | projects | orgs | branches | backups | sso | domains | vanity-subdomains | \
      network-bans | network-restrictions | ssl-enforcement | postgres-config | encryption | snippets | services | bootstrap)
      bloquear "supabase $sub toca el proyecto remoto, la cuenta o el enlace de la principal con producción: lo hace una persona." ;;
  esac
  # Lo que usa un stack local: con el candado (exporta el `.env.carril`) y en un carril. Sin eso, `supabase` lee config.toml y
  # trabaja sobre el stack «ip», el de la persona.
  if [ "$CON_CANDADO" != 1 ]; then
    bloquear "supabase $sub $sub2 directo usa el stack de config.toml, el de la persona: en un carril, por pnpm db:reset, gen:types o test:e2e, scripts/candado.sh o scripts/worktree/con-carril.sh (start|stop|status)."
  fi
  if printf '%s' "$CMD" | grep -qE '(^|[[:space:];&|])cd[[:space:]]'; then
    bloquear "supabase junto a un cd: el hook no ve en qué árbol queda. Córrelo desde el carril."
  fi
  if printf '%s' "$CMD" | grep -qE 'SUPABASE_[A-Z_]*(PROJECT_ID|PORT)='; then
    bloquear "El stack de supabase sale del .env.carril del árbol: no se fija a mano (SUPABASE_PROJECT_ID, SUPABASE_*_PORT)."
  fi
  es_carril || bloquear "supabase $sub $sub2 con el candado sólo en un carril: aquí sería el stack de la persona (la principal)."
  case "$sub $sub2" in
    "start "* | "stop "* | "status "* | "db reset" | "db lint" | "db diff" | "db start" | "test db" | "functions serve") return 0 ;;
    # Éstas apuntan al remoto si no se les dice lo contrario: sólo con --local (o un --db-url local, ya revisado arriba).
    "gen types" | "migration list" | "migration up" | "migration down" | "db dump" | "inspect "* | "storage "* | "seed "*)
      [[ "$ARGS" == *" --local"* || "$ARGS" == *" --db-url"* ]] && return 0
      bloquear "supabase $sub $sub2 sin --local apunta al proyecto remoto: agrégale --local." ;;
  esac
  bloquear "supabase $sub $sub2: no está entre lo local que una sesión corre (start, stop, status, db reset|lint|diff, gen types --local…)."
}

# Docker: la base de la persona (los contenedores supabase_*_ip y sus volúmenes) no se ejecuta, para, borra ni arranca desde una
# sesión. Leer (ps, inspect, logs) sí; y los contenedores de un carril (supabase_*_cli-ip-crm-a…) son del carril.
revisar_docker() {
  local sub="${A[0]:-}" sub2="${A[1]:-}" t
  case "$sub $sub2" in
    "volume rm" | "volume remove" | "volume prune" | "system prune" | "container prune" | "image prune" | "builder prune")
      bloquear "docker $sub $sub2 borra volúmenes o contenedores de toda la máquina, también la base de la persona y la de otros proyectos." ;;
  esac
  if [ "$sub" = compose ] && [[ "$ARGS" == *" down "* ]] && [[ "$ARGS" =~ \ (-v|--volumes)\  ]]; then
    bloquear "docker compose down -v borra los volúmenes: lo hace una persona."
  fi
  [ "$sub" = container ] && sub="$sub2"
  case "$sub" in
    exec | rm | stop | kill | start | restart | pause | unpause | update | rename | cp | commit | attach | run)
      for t in "${A[@]}"; do
        [[ "$t" =~ ^supabase_[a-z_]+_ip$ ]] &&
          bloquear "docker $sub $t: es la base local de la persona (el stack «ip»). Un carril tiene la suya (supabase_*_cli-ip-crm-<carril>)."
      done ;;
  esac
}

# Un permiso que el orquestador le dio a esta sesión (`permite:` de la spec → ORQ_PERMITE, separados por espacio o coma).
permite() {
  local p=${ORQ_PERMITE:-}
  [[ " ${p//,/ } " == *" $1 "* ]]
}

# `pnpm update` de la tarea de dependencias: dentro de los rangos de package.json. Sólo las opciones de esta lista (pnpm acepta una
# opción larga abreviada, `--lat` es `--latest`: una lista negra no alcanza). --latest (-L), global (-g), interactivo (-i),
# `--workspace` o una versión pedida (`zod@4`) salen de los rangos: eso lo decide una persona.
revisar_update_permitido() {
  local t
  for t in "$@"; do
    case "$t" in
      --recursive | --depth | --depth=* | --dev | --prod | --no-optional | --no-save | --dir | --dir=* | --filter | --filter=* | \
        --workspace-root | --yes | --stream | --use-stderr | --aggregate-output | --color | --no-color | --silent | \
        --loglevel | --loglevel=* | --reporter=* | --help) ;;
      --*) bloquear "pnpm update $t: con «permite: dependencias» sólo valen las opciones que no salen de los rangos de package.json (sin --latest, --global, --interactive ni --workspace)." ;;
      -[DCPrwyhF]*) [[ "$t" =~ ^-[DCPrwyhF]+$ ]] || bloquear "pnpm update $t (-L, -g o -i) sale de los rangos de package.json: lo decide una persona." ;;
      -*) bloquear "pnpm update $t (-L, -g o -i) sale de los rangos de package.json: lo decide una persona." ;;
      ?*@*) bloquear "pnpm update $t pide una versión: sólo dentro de los rangos de package.json." ;;
    esac
  done
}

# Un subcomando de pnpm que cambia dependencias o corre otro comando (`exec`): no es el valor de una opción.
subcomando_que_importa() {
  case "$1" in add* | up* | remove | rm | uninstall | un | i | install | dedupe | exec | dlx | x) return 0 ;; esac
  return 1
}

revisar_pnpm() {
  local i=0 sub k=0
  # Las opciones del principio no esconden el subcomando: `pnpm -r update`, `pnpm --filter web add zod`, `pnpm --store-dir /x add`.
  # Una opción sin `=` se lleva la palabra siguiente como valor, salvo que sea otra opción o un subcomando que importa.
  while [ "$i" -lt "${#A[@]}" ]; do
    case "${A[$i]}" in
      --*=*) i=$((i + 1)) ;;
      -*)
        if [[ "${A[$((i + 1))]:--}" == -* ]] || subcomando_que_importa "${A[$((i + 1))]}"; then i=$((i + 1)); else i=$((i + 2)); fi
        ;;
      *) break ;;
    esac
  done
  sub="${A[$i]:-}"
  local R=("${A[@]:$((i + 1))}")
  case "$sub" in
    # `pnpm -r exec pnpm add zod`: lo que corre exec se revisa como un comando más.
    exec | dlx | x)
      while [[ "${R[$k]:-}" == -* ]]; do k=$((k + 1)); done
      [ "$k" -lt "${#R[@]}" ] && revisar_segmento "${R[*]:$k}"
      ;;
    up | update | upgrade)
      if permite dependencias; then
        revisar_update_permitido "${R[@]}"
      else
        bloquear "pnpm $sub cambia dependencias: se verifican y las decide una persona (la tarea de dependencias lo corre con «permite: dependencias»)."
      fi ;;
    add* | up*) bloquear "pnpm $sub cambia dependencias: se verifican y las decide una persona." ;;
    remove | rm | uninstall | un) bloquear "pnpm $sub cambia dependencias: lo decide una persona." ;;
    i | install)
      hay_posicional "${R[@]}" && bloquear "pnpm $sub <paquete> cambia dependencias: lo decide una persona." ;;
    dedupe)
      [[ " ${R[*]} " == *" --check "* ]] || permite dependencias ||
        bloquear "pnpm dedupe reescribe pnpm-lock.yaml: lo hace la tarea de dependencias (permite: dependencias)." ;;
    next) [ "${R[0]:-}" = upgrade ] && bloquear "next upgrade lo decide una persona." ;;
  esac
}

revisar_segmento() {
  local W=() t
  # Sin comillas: `bash -c 'git clean -fd'` y `git commit -m "x"` se leen igual que sin ellas.
  read -ra W <<<"${1//[\"\']/}"
  # Una redirección (`> f`, `2>/dev/null`, `>> f`, `< f`) no es un argumento: se descarta con su archivo.
  local L=("${W[@]}") saltar=0
  W=()
  for t in "${L[@]}"; do
    if [ "$saltar" = 1 ]; then saltar=0; continue; fi
    if [[ "$t" =~ ^[0-9]*(\>\>?|\<)$ ]]; then saltar=1; continue; fi
    [[ "$t" =~ ^[0-9]*(\>\>?|\<). ]] && continue
    W+=("$t")
  done
  revisar_secretos_del_segmento "${W[@]}"
  CON_CANDADO=0
  while :; do
    [ "${#W[@]}" -eq 0 ] && return 0
    case "${W[0]}" in
      '') W=("${W[@]:1}") ;;
      [A-Za-z_]*=*) W=("${W[@]:1}") ;;
      sudo | env | command | nohup | time | exec | xargs) W=("${W[@]:1}") ;;
      npx | bunx)
        W=("${W[@]:1}")
        while [ "${#W[@]}" -gt 0 ] && [[ "${W[0]}" == -* ]]; do W=("${W[@]:1}"); done ;;
      pnpm | npm)
        case "${W[1]:-}" in
          exec | dlx | x)
            W=("${W[@]:2}")
            while [ "${#W[@]}" -gt 0 ] && [[ "${W[0]}" == -* ]]; do W=("${W[@]:1}"); done ;;
          playwright | supabase | vercel | next | ncu) W=("${W[@]:1}") ;;
          *) break ;;
        esac ;;
      *candado.sh)
        CON_CANDADO=1
        t=1
        while [ "$t" -lt "${#W[@]}" ] && [ "${W[$t]}" != -- ]; do t=$((t + 1)); done
        W=("${W[@]:$((t + 1))}") ;;
      bash | sh | zsh)
        if [[ "${W[1]:-}" == -*c* ]]; then
          W=("${W[@]:2}")
        elif [[ "${W[1]:-}" == *candado.sh ]]; then
          W=("${W[@]:1}")
        else
          break
        fi ;;
      *) break ;;
    esac
  done
  local cmd="${W[0]##*/}"
  A=("${W[@]:1}")
  ARGS=" ${A[*]:-} "
  case "$cmd" in
    git) revisar_git ;;
    gh) revisar_gh ;;
    supabase) revisar_supabase ;;
    pnpm) revisar_pnpm ;;
    npm | yarn)
      case "${A[0]:-}" in
        add) bloquear "$cmd add cambia dependencias: lo decide una persona." ;;
        i | install) hay_posicional "${A[@]:1}" && bloquear "$cmd ${A[0]} <paquete> cambia dependencias: lo decide una persona." ;;
      esac ;;
    vercel | vc) bloquear "vercel despliega o cambia el proyecto remoto: lo hace una persona." ;;
    docker) revisar_docker ;;
    pkill | killall)
      bloquear "$cmd mata por nombre o patrón en TODOS los procesos de la máquina, no sólo los de este proyecto: aquí corren varios stacks Next.js/Supabase en paralelo y un pkill amplio ya mató el proceso equivocado (CLAUDE.md, «Stack y comandos»). Mata el PID exacto que capturaste al arrancarlo, o acota por puerto: lsof -ti:<PUERTO> | xargs kill, con el puerto de ESTE proyecto." ;;
    psql | pg_dump | pg_dumpall | pg_restore | curl | wget | http)
      case "$ARGS" in
        *.supabase.co* | *pooler.supabase*) bloquear "$cmd contra el proyecto remoto de Supabase: lo hace una persona." ;;
      esac ;;
    ncu)
      for t in "${A[@]}"; do
        case "$t" in -u | --upgrade) bloquear "ncu -u reescribe las versiones de package.json: lo decide una persona." ;; esac
      done ;;
    next) [ "${A[0]:-}" = upgrade ] && bloquear "next upgrade lo decide una persona." ;;
    playwright)
      if [ "${A[0]:-}" = test ] && [ "$CON_CANDADO" = 0 ] && [[ "$ARGS" != *" --list "* ]]; then
        bloquear "playwright test usa la base local, que es de una a la vez: pasa por el candado (pnpm test:e2e | test:e2e:completo)."
      fi ;;
    node)
      if [ "$CON_CANDADO" = 0 ] && printf '%s' "${A[0]:-}" | grep -qE '(^|/)scripts/(e2e-completo|carreras|medir-listado|sembrar-volumen)\.mjs$'; then
        bloquear "${A[0]} usa la base local, que es de una a la vez: corre por su script de pnpm (candado) o por scripts/candado.sh."
      fi ;;
  esac
  return 0
}

A=()
ARGS=""
CON_CANDADO=0
# `2>&1` y `&>` llevan un `&` que no separa comandos: se reducen antes de partir.
SEGMENTOS=$(printf '%s' "$CMD" | sed -E 's/[0-9]*[<>]&[0-9-]*//g; s/&>>?/>/g' | sed -E 's/(&&|\|\||;|\||`|\$\(|\(|\)|&)/\n/g')
while IFS= read -r segmento; do
  revisar_segmento "$segmento"
done <<<"$SEGMENTOS"
exit 0
