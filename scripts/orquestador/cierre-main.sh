# shellcheck shell=bash
# Antes de cerrar la tanda, `main` en verde de punta a punta (README.md › «El cierre de la tanda»): una vez por sha de main dispara
# `ci.yml` por workflow_dispatch, que en ip corre siempre el e2e completo (chromium y movil, en 8 bloques; el `ci.yml` de ip no tiene
# entradas: `.github/workflows/ci.yml` › job `cambios`) y mira esa corrida en las vueltas siguientes. En rojo
# encola, una vez por sha, la tarea urgente de dejarlo verde (plantillas/main-en-rojo.md, `cierre: verificar`: no cuenta como tarea de
# la tanda); al integrarse, main cambia de sha y la próxima vuelta quieta vuelve a disparar. La corrida en curso, en estado/.cierre-run:
# «<sha> <id | -> <epoch del disparo>». Lo carga orquestador.sh con `source`, después de cierre-tanda.sh; lo llama cierre_de_tanda.

# Una corrida disparada que no aparece en la lista en este tiempo se vuelve a disparar (GitHub perdió el dispatch).
CIERRE_BUSCAR_S=3600

enlace_corrida() { # la URL de la corrida de .cierre-run
  local sha id t
  read -r sha id t <"$EST/.cierre-run" 2>/dev/null || true
  echo "https://github.com/$REPO_GH/actions/runs/${id:-}"
}

# 0 main está verde en ese sha; 3 todavía no (recién disparada, en curso o roja); 1 GitHub no respondió.
main_en_verde() { # sha
  local sha=$1 r_sha="" r_id="" r_t="" j
  [ -f "$EST/.cierre-run" ] && read -r r_sha r_id r_t <"$EST/.cierre-run"
  if [ "$r_sha" != "$sha" ]; then
    disparar_ci "$sha"
    return
  fi
  if [ "$r_id" = - ]; then
    r_id=$(buscar_corrida "$sha" "$r_t") || return 1
    if [ -z "$r_id" ]; then
      if [ $(($(date +%s) - ${r_t:-0})) -ge "$CIERRE_BUSCAR_S" ]; then
        rm -f "$EST/.cierre-run"
        log "la verificación de main (${sha:0:7}) no aparece en Actions: la vuelvo a disparar"
      fi
      return 3
    fi
    echo "$sha $r_id $r_t" >"$EST/.cierre-run"
  fi
  j=$(ghc run view "$r_id" --json status,conclusion) || return 1
  [ "$(jq -r .status <<<"$j")" = completed ] || return 3
  [ "$(jq -r .conclusion <<<"$j")" = success ] && return 0
  main_en_rojo "$sha" "$r_id" || return 1
  return 3
}

disparar_ci() { # sha — 3 disparada; 1 GitHub no respondió
  local sha=$1 t id
  ghc workflow run ci.yml --ref main >/dev/null || return 1
  t=$(date +%s)
  id=$(buscar_corrida "$sha" "$t") || id=""
  echo "$sha ${id:--} $t" >"$EST/.cierre-run"
  log "verifico main (${sha:0:7}) antes de cerrar la tanda: e2e en chromium y movil por workflow_dispatch${id:+ (corrida $id)}"
  avisar "Verifico main antes de cerrar la tanda" "La cola quedó quieta: corre el e2e en chromium y movil sobre main (${sha:0:7}); en verde, el cierre entra a la cola." low mag
  return 3
}

buscar_corrida() { # sha epoch-del-disparo → el id de la corrida (o nada); 1 si GitHub no respondió
  local salida
  salida=$(ghc run list --workflow ci.yml --event workflow_dispatch --branch main --limit 20 \
    --json databaseId,headSha,createdAt) || return 1
  jq -r --arg sha "$1" --argjson t "${2:-0}" '[.[] | select(.headSha == $sha)
    | select((.createdAt | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) >= $t - 120)] | sort_by(.createdAt) | last | .databaseId // empty' \
    <<<"$salida"
}

main_en_rojo() { # sha id — la tarea urgente, una vez por sha; 1 si GitHub no respondió
  local sha=$1 id=$2 f t caidos verificar cortados corte="" dicho="cayó"
  [ "$(cat "$EST/.cierre-rojo" 2>/dev/null)" = "$sha" ] && return 0
  caidos=$(caidos_crudos "$id")
  verificar=$(node "$ORQ/caidos.mjs" <<<"$caidos") || return 1
  cortados=$(cortados_de "$id")
  if [ -n "$cortados" ]; then
    corte="**La corrida se cortó sin terminar** (fuera de tiempo, o cancelada) en $cortados: de esos jobs no hay caídos ni verde."
    dicho="se cortó sin terminar en $cortados (¿fuera de tiempo?)"
  fi
  f="$EST/main-en-rojo-${sha:0:7}.md"
  t=$(<"$ORQ/plantillas/main-en-rojo.md")
  t=${t//'{{SHA_CORTO}}'/${sha:0:7}}
  t=${t//'{{SHA}}'/$sha}
  t=${t//'{{CORRIDA}}'/https://github.com/$REPO_GH/actions/runs/$id}
  t=${t//'{{ID_CORRIDA}}'/$id}
  t=${t//'{{CORTE}}'/$corte}
  t=${t//'{{VERIFICAR}}'/$verificar}
  printf '%s\n' "${t//'{{CAIDOS}}'/$(en_lista "$caidos")}" >"$f"
  publicar_entrada "$f" || return 1
  if [ -n "$PUBLICADA" ]; then
    echo "$sha" >"$EST/.cierre-rojo"
    log "$PUBLICADA: main en rojo en ${sha:0:7} (corrida $id): la tarea urgente de dejarlo verde, a la cola; el cierre espera${cortados:+; la corrida $dicho}"
    avisar "main en rojo: el cierre de la tanda espera" "El e2e de main (${sha:0:7}) $dicho: $PUBLICADA, urgente, en la cola." high warning "$(enlace_issue "$PUBLICADA")"
  elif [ -f "$f.error" ]; then
    echo "$sha" >"$EST/.cierre-rojo"
    log "✗ la tarea de main en rojo no se publica: plantillas/main-en-rojo.md no se lee ($(cat "$f.error"))"
  fi
}

# Cuántos caídos se escriben en la lista de una spec; los demás quedan en una línea (el comando de la verificación los lleva todos).
CAIDOS_TOPE=20

caidos_de() { en_lista "$(caidos_crudos "$1")"; } # id → los caídos de la corrida, como lista de Markdown

en_lista() { # líneas → lista de Markdown, con tope
  local l n=0
  while IFS= read -r l; do
    n=$((n + 1))
    [ "$n" -gt "$CAIDOS_TOPE" ] || echo "- $l"
  done <<<"$1"
  [ "$n" -le "$CAIDOS_TOPE" ] || echo "- … y $((n - CAIDOS_TOPE)) más (en los artefactos de la corrida)"
}

# Los caídos de la corrida, uno por línea: los `caidos.txt` de sus artefactos (como scripts/flujo/noche.mjs) o, si no hay, sus jobs
# caídos.
caidos_crudos() { # id
  local dir lista=""
  dir=$(mktemp -d)
  if ghc run download "$1" --pattern 'e2e-bloque-*' --dir "$dir" >/dev/null 2>&1; then
    lista=$(find "$dir" -name caidos.txt -exec cat {} + 2>/dev/null | sed '/^$/d' | sort -u)
  fi
  rm -rf "$dir"
  [ -n "$lista" ] || lista=$(ghc api "repos/{owner}/{repo}/actions/runs/$1/jobs?per_page=100" \
    --jq '.jobs[] | select(.conclusion == "failure" or .conclusion == "cancelled" or .conclusion == "timed_out") | "job «\(.name)»"' 2>/dev/null)
  [ -n "$lista" ] || lista="(la corrida no dejó nombres: mira sus artefactos)"
  echo "$lista"
}

# Los jobs que la corrida no terminó (cancelados o fuera de tiempo), en una línea, o nada: con los dos proyectos un bloque puede pasar
# su `timeout-minutes`, y ése no deja `caidos.txt`.
cortados_de() { # id
  ghc api "repos/{owner}/{repo}/actions/runs/$1/jobs?per_page=100" \
    --jq '[.jobs[] | select(.conclusion == "cancelled" or .conclusion == "timed_out") | "«\(.name)»"] | join(", ")' 2>/dev/null
}
