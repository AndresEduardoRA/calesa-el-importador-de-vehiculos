# shellcheck shell=bash
# Un rojo que cae en `main` y no es de la rama (README.md › «Un rojo ajeno en main»): un e2e, o un test del Nivel 1 (`scripts/**`, `src/**`:
# guardas, Vitest). La sesión de arreglo no lo arregla ni se traba, termina con
# `RESULTADO: AJENO — <spec>.spec.ts:<línea> [<proyecto>] — <evidencia>` o `RESULTADO: AJENO — <archivo>.test.ts[:<línea>] — <evidencia>`
# y el orquestador hace el resto sin que nadie conteste:
#   1. `ajeno_de_la_sesion`: la tarea queda `esperando_ci` con lo que dijo la sesión (`ajeno_spec`, `ajeno_proyecto`, `ajeno_evidencia`)
#      y el intento de arreglo no se gasta (no cuenta para MAX_ARREGLOS; MAX_AJENOS acota los AJENO de una tarea).
#   2. `ajeno_resolver`: si no hay una tarea viva de la cola para ese spec (el archivo, con cualquier línea), crea la urgente desde
#      plantillas/e2e-roto-en-main.md (rama `fix/e2e-main-<slug>`, `cierre: verificar`); suma su T<m> al `depende` de la tarea que la
#      encontró y la deja esperando (`espera_a`). Una urgente por spec: dos tareas con el mismo spec, en líneas distintas, esperan a la
#      misma, y la línea nueva se suma a su evidencia (un comentario en su issue: `ajeno_sumar_linea`).
#      Sin red, la tarea sigue esperando y `vigilar_prs` lo reintenta en la vuelta siguiente.
#   3. `esperar_al_arreglo_de_main` (en cada vuelta de `vigilar_prs`): mientras la urgente no se integre, el rojo del PR no abre sesión;
#      al integrarse, la rama se pone al día con main sin sesión (`poner_al_dia_sin_sesion`, el merge local en su worktree limpio) y
#      vuelve a esperar al CI. Sin worktree limpio, o si después cae otra cosa, sigue el camino de siempre (la sesión de arreglo trae
#      main). Nunca la puesta al día por la API de GitHub: es el arreglo de un rojo ajeno en main, no una de rutina.
#   Un test (`.test.ts`) sigue el mismo camino con tres diferencias (`ajeno_resolver`): antes de crear nada mira el CI de main (si la
#   punta de `origin/main` ya está en verde el arreglo se integró mientras tanto: la rama se pone al día sin sesión, y si no se puede o la
#   rama ya tenía todo main, no es ajeno y va el arreglo de siempre; si el CI de main sigue corriendo, espera); la urgente que ya lo
#   arregla puede ser la de main en rojo (`main-en-tanda.sh`, `cierre-main.sh`); y si hace falta crearla, sale de
#   plantillas/main-en-rojo-en-tanda.md con el archivo y la evidencia (y marca el sha como encolado: main-en-tanda no abre otra).
#   Una trabada que dice que cae igual en main y nombra un PR se reintenta sola al integrarse ese PR (`ajeno_reintentar_trabadas`).
#   La urgente (`cierre: verificar`) que llega cuando ya no hay nada que arreglar termina con `RESULTADO: SIN_CAMBIOS — <evidencia>`:
#   queda `omitida`, su issue se cierra con la evidencia y quien la esperaba se pone al día como si se hubiera integrado
#   (`sin_cambios_de_la_sesion`). Sin evidencia, o en una tarea que no es de verificar, es una trabada.
# Lo carga orquestador.sh con `source`; usa sus `EST`, `WTS`, `ORQ`, `PREVIO`, `log`, `avisar`, `campo`, `cuerpo`, `ids`, `spec_de`,
# `estado_de`, `est_get`, `est_set`, `est_del`, `num`, `sumar`, `urgente`, `ghr`, `ghc`, `comentar`, `con_issues`, `dep_lista`, `trabar`,
# `a_arreglar`, `reintentar_tarea`, `REPO` y `publicar_entrada`, y `poner_al_dia_sin_sesion` de sin-sesion.sh.

# `RESULTADO: AJENO — <archivo>:<línea> [<proyecto>] — <evidencia>`: el archivo con su ruta y la evidencia son obligatorios; la línea,
# sólo la de un spec (un `.test.ts` puede ir sin ella). Grupos: 1 archivo, 2 spec|test, 4 línea, 5 proyecto, 6 evidencia.
AJENO_FORMA='^RESULTADO: AJENO — ([A-Za-z0-9_./-]+\.(spec|test)\.ts)(:([0-9]+))?( \[[A-Za-z0-9_-]+\])? — (.+)$'
# Cuántos AJENO puede decir una tarea antes de trabarse: si el spec sigue cayendo tras integrarse su urgente, algo no cierra.
MAX_AJENOS=${MAX_AJENOS:-3}
# Tras ponerse al día, GitHub todavía muestra unos minutos el rojo de la punta vieja (segundos).
AJENO_VENTANA_S=600

# spec línea → el nombre de la rama y del archivo: `e2e/plantilla-postgrest.spec.ts` 59 → `plantilla-postgrest-59`.
ajeno_slug() {
  echo "$(ajeno_slug_base "$1")-$2"
}

# spec → el nombre del spec en kebab, sin línea: `e2e/plantilla-postgrest.spec.ts` → `plantilla-postgrest`.
ajeno_slug_base() {
  local s=${1#./}
  s=${s#e2e/}
  s=${s%.spec.ts}
  s=$(tr '[:upper:]' '[:lower:]' <<<"$s" | sed -E 's/[^a-z0-9]+/-/g; s/^-+|-+$//g')
  echo "${s:-spec}"
}

# Algo de la cola (viva o no) con esa rama.
ajeno_rama_usada() {
  local otra
  for otra in $(ids); do [ "$(campo "$(spec_de "$otra")" rama)" = "$1" ] && return 0; done
  return 1
}

# `<archivo>[:<línea>]` → 0 si es un test del Nivel 1 (`.test.ts`) y no un spec de e2e.
ajeno_es_test() { [[ "$1" == *.test.ts || "$1" == *.test.ts:* ]]; }

# `<archivo>[:<línea>]` → AJ_ARCHIVO y AJ_LINEA (vacía si no la lleva).
ajeno_partes() {
  if [[ "$1" =~ ^(.+):([0-9]+)$ ]]; then
    AJ_ARCHIVO=${BASH_REMATCH[1]}
    AJ_LINEA=${BASH_REMATCH[2]}
  else
    AJ_ARCHIVO=$1
    AJ_LINEA=""
  fi
}

# id archivo línea → imprime la tarea viva de la cola que ya arregla ese rojo. Un spec: una de su rama (`fix/e2e-main-<slug del spec>-<línea>`
# con cualquier línea, y su `-<n>`), o una urgente que nombra `<spec>:<cualquier línea>` (la del e2e de la noche, la de main en rojo): una
# urgente por spec, no por línea (dos líneas del mismo spec casi siempre tienen la misma causa). Un test: una urgente que nombra el
# archivo, o la de main en rojo que ya está encolada para un sha (`fix/main-rojo-<sha>` de main-en-tanda.sh, `fix/main-en-rojo-<sha>` del
# cierre): main en rojo ya tiene quien lo arregla, y sus caídos son los jobs, no los archivos.
ajeno_urgente_viva() {
  local propia=$1 otra f rama aguja="$2:" ramas="" sha re_rama="" re_aguja="" base
  if ajeno_es_test "$2"; then
    aguja=$2
    sha=$(cut -c1-7 "$EST/.main-rojo-encolado" 2>/dev/null)
    [ -z "$sha" ] || ramas="fix/main-rojo-$sha"
    sha=$(cut -c1-7 "$EST/.cierre-rojo" 2>/dev/null)
    [ -z "$sha" ] || ramas="$ramas fix/main-en-rojo-$sha"
  else
    base=$(ajeno_slug_base "$2")
    re_rama="^fix/e2e-main-$base-[0-9]+(-[0-9]+)?$"
    re_aguja="$(sed -E 's#[][\\.^$*+?(){}|/]#\\&#g' <<<"$2"):[0-9]"
  fi
  for otra in $(ids); do
    [ "$otra" = "$propia" ] && continue
    case "$(estado_de "$otra")" in integrado | omitida) continue ;; esac
    f=$(spec_de "$otra") || continue
    rama=$(campo "$f" rama)
    if [ -n "$rama" ]; then
      [[ " $ramas " == *" $rama "* ]] && { echo "$otra"; return 0; }
      [ -n "$re_rama" ] && [[ "$rama" =~ $re_rama ]] && { echo "$otra"; return 0; }
    fi
    if urgente "$f"; then
      if [ -n "$re_aguja" ]; then
        cuerpo "$f" | grep -qE -- "$re_aguja" && { echo "$otra"; return 0; }
      else
        cuerpo "$f" | grep -qF -- "$aguja" && { echo "$otra"; return 0; }
      fi
    fi
  done
  return 1
}

# id T<m> spec línea proyecto evidencia → la urgente viva de un spec aún no sabe de esta línea: se la suma a su evidencia con un
# comentario en su issue (una vez por línea), para que la arregle también. Sin línea en su cuerpo ni en un comentario anterior.
ajeno_sumar_linea() {
  local id=$1 m=$2 spec=$3 linea=$4 proyecto=$5 evidencia=$6 f vistas evid
  [ -n "$linea" ] || return 0
  f=$(spec_de "$m") || return 0
  grep -qF -- "$spec:$linea" <<<"$(cuerpo "$f")" && return 0
  vistas="$EST/$m/ajeno_lineas"
  mkdir -p "$EST/$m"
  grep -qxF -- "$spec:$linea" "$vistas" 2>/dev/null && return 0
  evid=$(tr '\r\n' '  ' <<<"$evidencia" | cut -c1-600)
  comentar "$m" "$id vio también \`$spec:$linea\` (${proyecto:-chromium}) caído en main: es el mismo spec, arréglalo aquí también. Evidencia: $evid" >/dev/null || return 0
  echo "$spec:$linea" >>"$vistas"
}

# id spec línea proyecto evidencia → imprime T<m>, la urgente nueva. 1: GitHub no respondió (se reintenta); 2: la plantilla no se lee o la
# cola no está en los issues (no hay con qué crearla).
ajeno_crear_urgente() {
  local id=$1 spec=$2 linea=$3 proyecto=$4 evidencia=$5 slug n=1 t f pr evid
  con_issues || return 2
  slug=$(ajeno_slug "$spec" "$linea")
  while ajeno_rama_usada "fix/e2e-main-$slug"; do
    n=$((n + 1))
    slug="$(ajeno_slug "$spec" "$linea")-$n"
  done
  pr=$(est_get "$id" pr)
  evid=$(tr '\r\n' '  ' <<<"$evidencia" | cut -c1-600)
  f="$EST/e2e-roto-$slug.md"
  t=$(<"$ORQ/plantillas/e2e-roto-en-main.md")
  t=${t//'{{SLUG}}'/$slug}
  t=${t//'{{SPEC}}'/$spec}
  t=${t//'{{LINEA}}'/$linea}
  t=${t//'{{PROYECTO}}'/${proyecto:-chromium}}
  t=${t//'{{TAREA}}'/$id}
  t=${t//'{{PR}}'/$pr}
  printf '%s\n' "${t//'{{EVIDENCIA}}'/$evid}" >"$f"
  publicar_entrada "$f" || return 1
  if [ -n "${PUBLICADA:-}" ]; then
    echo "$PUBLICADA"
    return 0
  fi
  [ -f "$f.error" ] && log "✗ la tarea del e2e roto en main no se publica: plantillas/e2e-roto-en-main.md no se lee ($(cat "$f.error"))"
  return 2
}

# → imprime «<sha> <estado> <conclusión> <corrida>» del CI del push a la punta de `origin/main` (`-` donde no hay: sin corrida para esa
# punta todavía). 1 si no hay origin/main o GitHub no respondió.
ajeno_main_ci() {
  local sha j
  sha=$(git -C "$REPO" rev-parse -q --verify origin/main 2>/dev/null) || return 1
  j=$(ghc run list --workflow ci.yml --event push --branch main --limit 10 --json databaseId,headSha,status,conclusion 2>/dev/null) || return 1
  jq -r --arg sha "$sha" '[.[] | select(.headSha == $sha)] | first // {} | [$sha, (.status // "-"), (.conclusion // "-"), (.databaseId // "-" | tostring)] | join(" ")' <<<"$j"
}

# id archivo [sha-del-PR] → mira el CI de main para un test ajeno. 0: ya se atendió (se puso al día, o va el arreglo de siempre); 1: sigue
# cayendo en main (deja AJENO_MAIN_SHA y AJENO_MAIN_CORRIDA); 2: no se sabe todavía (sin red, o el CI de esa punta sigue corriendo: el
# arreglo pudo integrarse hace minutos y crear otra urgente sería duplicarlo).
ajeno_test_ya_pasa() {
  local id=$1 archivo=$2 sha=${3:-} ci estado conclusion pr rc=0
  ci=$(ajeno_main_ci) || return 2
  read -r AJENO_MAIN_SHA estado conclusion AJENO_MAIN_CORRIDA <<<"$ci"
  [ "$estado" = "-" ] || [ "$estado" = completed ] || return 2
  [ "$conclusion" = success ] || return 1
  # El test ya pasa en la punta de main: la rama se pone al día sin sesión.
  pr=$(est_get "$id" pr)
  [ -n "$sha" ] || sha=$(git -C "$WTS/$id" rev-parse HEAD 2>/dev/null || true)
  ajeno_al_dia "$id" "$pr" "$sha" || rc=$?
  if [ "$rc" = 0 ]; then
    est_set "$id" espera_sha "$sha"
    est_set "$id" espera_hasta $(($(date +%s) + AJENO_VENTANA_S))
    ajeno_olvidar "$id"
    log "$id: $archivo ya pasa en main (${AJENO_MAIN_SHA:0:7}): el PR #$pr se puso al día sin abrir una sesión; vuelve a esperar al CI"
    comentar "$id" "\`$archivo\` ya pasa en main: puse la rama al día sin abrir sesión y vuelvo a esperar al CI." >/dev/null
  elif [ "$rc" = 1 ]; then
    a_arreglar "$id" "El PR #$pr cayó en \`$archivo\`, que ya pasa en main (CI de ${AJENO_MAIN_SHA:0:7} en verde), pero no pude poner la rama al día sin sesión (sin worktree limpio, o un choque). Trae main (\`git fetch origin && git merge origin/main\`), vuelve a correrlo y arréglalo si sigue cayendo."
  else
    a_arreglar "$id" "El PR #$pr cayó en \`$archivo\` y el CI de main (${AJENO_MAIN_SHA:0:7}) está en verde con la rama ya al día con main: no es ajeno, cae por esta rama. Arréglalo."
  fi
  return 0
}

# id archivo línea evidencia → imprime T<m>, la urgente de dejar verde main por un test (plantillas/main-en-rojo-en-tanda.md, con el sha y
# la corrida de `ajeno_test_ya_pasa`). Marca el sha como encolado: `main_rojo_en_tanda` no abre otra. Mismos códigos que
# `ajeno_crear_urgente`.
ajeno_crear_urgente_test() {
  local id=$1 archivo=$2 linea=$3 evidencia=$4 sha=${AJENO_MAIN_SHA:-} f t evid caido
  con_issues || return 2
  [ -n "$sha" ] || return 2
  ajeno_rama_usada "fix/main-rojo-${sha:0:7}" && return 2
  evid=$(tr '\r\n' '  ' <<<"$evidencia" | cut -c1-600)
  caido="- \`$archivo${linea:+:$linea}\` (test del Nivel 1, lo vio $id en el PR $(est_get "$id" pr)): $evid"
  f="$EST/test-roto-${sha:0:7}.md"
  t=$(<"$ORQ/plantillas/main-en-rojo-en-tanda.md")
  t=${t//'{{SHA_CORTO}}'/${sha:0:7}}
  t=${t//'{{SHA}}'/$sha}
  if [ "${AJENO_MAIN_CORRIDA:--}" = "-" ]; then
    t=${t//'{{CORRIDA}}'/(la punta de main todavía no tiene corrida)}
  else
    t=${t//'{{CORRIDA}}'/https://github.com/$REPO_GH/actions/runs/$AJENO_MAIN_CORRIDA}
  fi
  t=${t//'{{ID_CORRIDA}}'/${AJENO_MAIN_CORRIDA:--}}
  printf '%s\n' "${t//'{{CAIDOS}}'/$caido}" >"$f"
  publicar_entrada "$f" || return 1
  if [ -n "${PUBLICADA:-}" ]; then
    echo "$sha" >"$EST/.main-rojo-encolado"
    echo "$PUBLICADA"
    return 0
  fi
  [ -f "$f.error" ] && log "✗ la tarea del test roto en main no se publica: plantillas/main-en-rojo-en-tanda.md no se lee ($(cat "$f.error"))"
  return 2
}

# id T<m> → suma m al `depende` de la spec de id (sin repetirlo). El espejo sube el cambio al issue.
ajeno_sumar_depende() {
  local f tmp
  f=$(spec_de "$1") || return 1
  [[ " $(campo "$f" depende) " == *" $2 "* ]] && return 0
  tmp=$(mktemp)
  awk -v d="$2" '
    NR == 1 { print; next }
    !fin && $0 == "---" { if (!visto) print "depende: " d; fin = 1; print; next }
    !fin && /^depende:/ { visto = 1; v = $0; sub(/^depende:[ \t]*/, "", v); print (v == "" ? "depende: " d : $0 " " d); next }
    { print }' "$f" >"$tmp" && cat "$tmp" >"$f"
  rm -f "$tmp"
}

# clave → «test roto en main» o «e2e roto en main» (lo que dicen el log, el aviso y `plan`).
ajeno_que() { if ajeno_es_test "$1"; then echo "test roto en main"; else echo "e2e roto en main"; fi; }

# id → olvida la espera (lo que dijo la sesión y la urgente de la que se esperaba).
ajeno_olvidar() {
  local k
  for k in ajeno_spec ajeno_proyecto ajeno_evidencia espera_a; do est_del "$1" "$k"; done
}

# id [sha-del-PR] → la tarea espera a la urgente de su `ajeno_spec`: la busca o la crea, la suma a su `depende` y avisa. 0 si ya espera a
# una (o se trabó, o ya se atendió: un test que ya pasa en main); 1 si GitHub no respondió: sigue esperando y se reintenta en la vuelta
# siguiente.
ajeno_resolver() {
  local id=$1 clave spec linea m rc=0 aviso que="e2e roto en main" es_test=""
  clave=$(est_get "$id" ajeno_spec)
  ajeno_partes "$clave"
  spec=$AJ_ARCHIVO
  linea=$AJ_LINEA
  [ -z "$(est_get "$id" espera_a)" ] || return 0
  if ajeno_es_test "$clave"; then
    es_test=si
    que="test roto en main"
    ajeno_test_ya_pasa "$id" "$spec" "${2:-}" || rc=$?
    [ "$rc" != 0 ] || return 0
    if [ "$rc" = 2 ]; then
      log "$id: $clave cae en la rama; el CI de main todavía no dice si también cae ahí: sigue esperando y reintento en la vuelta siguiente"
      return 1
    fi
    rc=0
  fi
  if m=$(ajeno_urgente_viva "$id" "$spec" "$linea"); then
    aviso="ya la arregla $m"
    [ -n "$es_test" ] || ajeno_sumar_linea "$id" "$m" "$spec" "$linea" "$(est_get "$id" ajeno_proyecto)" "$(cat "$EST/$id/ajeno_evidencia" 2>/dev/null)"
  else
    if [ -n "$es_test" ]; then
      m=$(ajeno_crear_urgente_test "$id" "$spec" "$linea" "$(cat "$EST/$id/ajeno_evidencia" 2>/dev/null)") || rc=$?
    else
      m=$(ajeno_crear_urgente "$id" "$spec" "$linea" "$(est_get "$id" ajeno_proyecto)" "$(cat "$EST/$id/ajeno_evidencia" 2>/dev/null)") || rc=$?
    fi
    if [ "$rc" = 1 ]; then
      log "$id: no pude crear la tarea del $que ($clave): sigue esperando y reintento en la vuelta siguiente"
      return 1
    fi
    if [ "$rc" != 0 ]; then
      ajeno_olvidar "$id"
      trabar "$id" "El CI del PR $(est_get "$id" pr) cae en $clave, que también cae en main, pero no pude crear su tarea urgente (la cola no está en los issues o su plantilla no se lee). Evidencia: $(cat "$EST/$id/ajeno_evidencia" 2>/dev/null)"
      return 0
    fi
    aviso="creé $m"
  fi
  ajeno_sumar_depende "$id" "$m"
  est_set "$id" espera_a "$m"
  log "$id: espera a $m ($que: $clave; $aviso)"
  avisar "$id espera a $m" "$id espera a $m ($que: $spec)" low hourglass "$(enlace_issue "$m")"
  comentar "$id" "el rojo de este PR es \`$clave\`, que también cae en main y la rama no toca: espero a $m, que lo arregla, y después pongo la rama al día con main sin abrir sesión." >/dev/null
  return 0
}

# id línea → 0 si dejó a la tarea esperando (una sesión de arreglo dijo AJENO); 1 si no vale: deja en AJENO_MOTIVO el motivo para trabarla.
ajeno_de_la_sesion() {
  local id=$1 linea=$2 spec fila tipo proyecto evidencia veces
  AJENO_MOTIVO=""
  if [ "${PREVIO:-}" != por_arreglar ] || [ -z "$(est_get "$id" pr)" ]; then
    AJENO_MOTIVO="La sesión dijo AJENO (${linea#RESULTADO: AJENO — }) sin ser un arreglo de un PR: sólo un arreglo con su PR puede esperar a main."
    return 1
  fi
  if ! [[ "$linea" =~ $AJENO_FORMA ]]; then
    AJENO_MOTIVO="La sesión dijo AJENO sin «<spec>:<línea>» válido ($linea): va RESULTADO: AJENO — <spec>.spec.ts:<línea> [<proyecto>] — <evidencia>, o <archivo>.test.ts[:<línea>] para un test del Nivel 1. Se trata como trabada."
    return 1
  fi
  spec=${BASH_REMATCH[1]#./}
  tipo=${BASH_REMATCH[2]}
  fila=${BASH_REMATCH[4]}
  proyecto=${BASH_REMATCH[5]# \[}
  proyecto=${proyecto%\]}
  evidencia=${BASH_REMATCH[6]}
  if [ "$tipo" = spec ] && [ -z "$fila" ]; then
    AJENO_MOTIVO="La sesión dijo AJENO sin «<spec>:<línea>» válido ($linea): un spec de e2e lleva su línea. Se trata como trabada."
    return 1
  fi
  if [ "$tipo" = test ]; then
    proyecto=""
    if ! [[ "$spec" =~ ^(scripts|src)/ ]] || [[ "$spec" == *..* ]] || ! git -C "$REPO" cat-file -e "origin/main:$spec" 2>/dev/null; then
      AJENO_MOTIVO="La sesión dijo AJENO con un archivo que no existe en origin/main o no es de scripts/ ni src/ ($spec): sólo vale un test real del Nivel 1. Se trata como trabada. Evidencia: $evidencia"
      return 1
    fi
  fi
  veces=$(num "$id" ajenos)
  if [ "$veces" -ge "$MAX_AJENOS" ]; then
    AJENO_MOTIVO="Ya se esperó $veces veces a un rojo roto en main y el PR $(est_get "$id" pr) sigue sin integrarse. Último: $spec${fila:+:$fila} — $evidencia"
    return 1
  fi
  sumar "$id" ajenos
  # El arreglo no se gastó: la causa no es de la tarea.
  veces=$(num "$id" arreglos)
  [ "$veces" -le 0 ] || est_set "$id" arreglos $((veces - 1))
  est_set "$id" ajeno_spec "$spec${fila:+:$fila}"
  est_set "$id" ajeno_proyecto "$proyecto"
  printf '%s\n' "$evidencia" >"$EST/$id/ajeno_evidencia"
  est_del "$id" espera_a
  est_del "$id" espera_sha
  est_del "$id" espera_hasta
  est_del "$id" motivo_retomar
  est_set "$id" estado esperando_ci
  log "$id: la sesión de arreglo dice que $spec${fila:+:$fila} cae también en main: espera a su tarea urgente"
  ajeno_resolver "$id" || true
  return 0
}

# id línea → 0 si la urgente queda `omitida` (la sesión dijo `RESULTADO: SIN_CAMBIOS — <evidencia>`: el spec ya pasa en main); 1 si no vale:
# deja en SIN_CAMBIOS_MOTIVO el motivo para trabarla. Vale sólo en una tarea `cierre: verificar` (las urgentes de main), con evidencia (el
# comando corrido sobre `origin/main`) y sin nada propio en su rama (cambios sin commitear o commits sin integrar: eso sería perder
# trabajo). Quien la esperaba la ve omitida y se pone al día con main en la vuelta siguiente (`esperar_al_arreglo_de_main`).
sin_cambios_de_la_sesion() {
  local id=$1 linea=$2 evidencia
  SIN_CAMBIOS_MOTIVO=""
  evidencia=${linea#RESULTADO: SIN_CAMBIOS}
  evidencia=${evidencia# — }
  if [ "$(campo "$(spec_de "$id")" cierre)" != verificar ]; then
    SIN_CAMBIOS_MOTIVO="La sesión dijo SIN_CAMBIOS (${evidencia:-sin evidencia}) en una tarea que no es de verificar (sin «cierre: verificar»): sólo una urgente de main puede terminar sin cambio. Se trata como trabada."
    return 1
  fi
  if [[ "$linea" != "RESULTADO: SIN_CAMBIOS — "* ]] || [ -z "${evidencia//[[:space:]]/}" ]; then
    SIN_CAMBIOS_MOTIVO="La sesión dijo SIN_CAMBIOS sin evidencia ($linea): va RESULTADO: SIN_CAMBIOS — <el comando corrido sobre origin/main y lo que dio>. Se trata como trabada."
    return 1
  fi
  if git -C "$WT" rev-parse -q --verify HEAD >/dev/null 2>&1 &&
    { [ -n "$(git -C "$WT" status --porcelain 2>/dev/null)" ] ||
      [ "$(git -C "$WT" rev-list --count origin/main..HEAD 2>/dev/null || echo 0)" -gt 0 ]; }; then
    SIN_CAMBIOS_MOTIVO="La sesión dijo SIN_CAMBIOS pero la rama tiene cambios o commits sin integrar: o se publican o se descartan. Evidencia: $evidencia"
    return 1
  fi
  est_set "$id" estado omitida
  est_set "$id" sin_cambios "$(date '+%F %T')"
  est_del "$id" motivo_retomar
  quitar_worktree "$id"
  log "$id: SIN_CAMBIOS: no hay nada que arreglar, queda omitida ($evidencia)"
  if con_issues && [ -n "$(est_get "$id" issue)" ]; then
    comentar "$id" "no hay nada que arreglar: queda omitida y quien la esperaba se pone al día con main. Evidencia: $evidencia" >/dev/null
    cerrar_issue_de "$id" || log "$id: no se pudo cerrar el issue: se reintenta en la vuelta siguiente"
  fi
  avisar "$id omitida (sin cambios)" "$id: ${evidencia:0:200}" low white_check_mark "$(enlace_issue "$id")"
  return 0
}

# id pr json-del-pr → 0 si esta vuelta ya está resuelta para el PR (espera a la urgente, o recién puesto al día y GitHub todavía muestra
# el rojo de la punta vieja); 1 si el rojo (o el verde) se atiende como siempre.
esperar_al_arreglo_de_main() {
  local id=$1 j=$3 sha m rc
  sha=$(jq -r .headRefOid <<<"$j")
  if [ -z "$(est_get "$id" ajeno_spec)" ]; then
    [ -n "$sha" ] && [ "$(est_get "$id" espera_sha)" = "$sha" ] && [ "$(date +%s)" -lt "$(num "$id" espera_hasta)" ] && return 0
    return 1
  fi
  if [ -z "$(est_get "$id" espera_a)" ]; then
    ajeno_resolver "$id" "$sha" || return 0
    [ "$(estado_de "$id")" = esperando_ci ] || return 0
    # Un test que ya pasaba en main: la rama se puso al día (o va su arreglo) y ya no espera a nadie.
    [ -n "$(est_get "$id" ajeno_spec)" ] || return 0
  fi
  m=$(est_get "$id" espera_a)
  dep_lista "$m" || return 0 # sigue esperando: `plan` dice a quién
  # La urgente se integró (o la persona la dio por hecha): la rama se pone al día con main y vuelve a esperar al CI.
  est_set "$id" espera_sha "$sha"
  rc=0
  ajeno_al_dia "$id" "$2" "$sha" || rc=$?
  if [ "$rc" = 0 ]; then
    est_set "$id" espera_hasta $(($(date +%s) + AJENO_VENTANA_S))
    ajeno_olvidar "$id"
    log "$id: $m integrada: el PR #$2 se puso al día con main sin abrir una sesión; vuelve a esperar al CI"
    return 0
  fi
  [ "$rc" = 1 ] && log "$id: $m integrada pero no pude poner al día el PR #$2 sin sesión: sigue el camino de siempre"
  # Ya al día, sin worktree limpio o con un choque (que atiende vigilar_prs): lo que caiga ahora se atiende como siempre.
  ajeno_olvidar "$id"
  est_del "$id" espera_sha
  return 1
}

# id pr sha → 0 puesta al día (hay una punta nueva en camino); 1 no se pudo (sin worktree limpio o con un choque); 2 la rama ya
# tenía todo main.
ajeno_al_dia() {
  local id=$1 pr=$2 sha=$3
  poner_al_dia_sin_sesion "$id" "$pr" || return 1
  [ "$(git -C "$WTS/$id" rev-parse HEAD 2>/dev/null)" != "$sha" ] && return 0
  return 2
}

# id → « · espera a T<m> (e2e roto en main|test roto en main: <spec>:<línea>; <estado de T<m>>)» para `plan` y `estado`, o nada.
linea_de_espera() {
  local m
  m=$(est_get "$1" espera_a)
  [ -n "$m" ] || { [ -n "$(est_get "$1" ajeno_spec)" ] && echo " · espera crear la tarea del $(ajeno_que "$(est_get "$1" ajeno_spec)") ($(est_get "$1" ajeno_spec))"; return 0; }
  echo " · espera a $m ($(ajeno_que "$(est_get "$1" ajeno_spec)"): $(est_get "$1" ajeno_spec); $m está $(estado_de "$m"))"
}

# id pr → una trabada cuyo motivo dice que cae igual en main y nombra el PR que se acaba de integrar (la red de seguridad de las que se
# trabaron antes de que `RESULTADO: AJENO` aceptara un test): se reintenta sola, una vez por tarea, con el motivo de la trabada y el
# aviso de que main ya trae el arreglo.
ajeno_reintentar_trabadas() {
  local propia=$1 pr=$2 otra motivo
  for otra in $(ids); do
    [ "$otra" != "$propia" ] || continue
    [ "$(estado_de "$otra")" = trabada ] || continue
    [ -z "$(est_get "$otra" reintento_por_main)" ] || continue
    motivo=$(cat "$EST/$otra/trabada.md" 2>/dev/null) || continue
    grep -qiE '(igual|también)( (cae|falla|caen))? (en|sobre) (origin/)?main|(cae|caen|falla) en main' <<<"$motivo" || continue
    grep -qE "(#|PR |pull/)$pr([^0-9]|$)" <<<"$motivo" || continue
    est_set "$otra" reintento_por_main "$pr"
    printf 'El PR #%s, que arreglaba el rojo de main que trabó esta tarea, ya se integró. Trae main (git fetch origin && git merge origin/main), vuelve a correr lo que cayó y termínala. Lo que la trabó:\n\n%s\n' "$pr" "$motivo" >"$EST/$otra/motivo.md"
    reintentar_tarea "$otra" "El PR #$pr, que arreglaba el rojo de main que la trabó, ya se integró: ponla al día con main y termínala."
    log "$otra: trabada por un rojo que cae igual en main; el PR #$pr que lo arregla se integró: se reintenta sola ($(estado_de "$otra"))"
    avisar "$otra se reintenta sola" "El PR #$pr arregló main: $otra sigue" low arrows_counterclockwise "$(enlace_issue "$otra")"
  done
  return 0
}
