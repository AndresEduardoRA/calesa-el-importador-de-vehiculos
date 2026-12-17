#!/usr/bin/env bash
# Deja el worktree de un carril listo para trabajar, con su propio stack de Supabase, sin pisar a la principal, a otro carril ni a otro
# proyecto. Idempotente. Se corre en el worktree del carril, nunca en la principal. Viene del kit (scripts/worktree/preparar.sh),
# adaptado a ip: el proyecto y los puertos salen del manifiesto (.proyecto/proyecto.yaml) y de supabase/config.toml.
#
#   bash scripts/worktree/preparar.sh [<carril>]
#
# Sin carril: el que ya tenía este worktree (su .env.carril); si no, la primera letra libre entre a, b y c.
#
# 1) `pnpm install` si falta y la CLI fijada (package.json: supabase 2.109.1). 2) `.env.carril`: project_id `cli-ip-crm-<carril>` y sus
# puertos (scripts/lib/stack-local.mjs). 3) `supabase start` del carril, sin Studio, imgproxy ni logs. 4) `.env`, por lista blanca: lo de
# Supabase sale de `supabase status` del carril y lo demás son valores de prueba (scripts/lib/env-de-prueba.mjs). El `.env` de la
# principal NO se lee: puede apuntar a producción o tener claves de apibara, DeepSeek, VAPID o WhatsApp. Nada se imprime. 5) La base
# del carril, reseteada (`pnpm db:reset`, que exige el carril). Si algo falla desde 3), baja el stack y suelta la letra.
# Quitarlo: scripts/worktree/quitar.sh.
set -euo pipefail
RAIZ=$(git rev-parse --show-toplevel)
cd "$RAIZ"
falta() { echo "✗ $1" >&2; exit 64; }

if [ "$(git rev-parse --path-format=absolute --git-dir)" = "$(git rev-parse --path-format=absolute --git-common-dir)" ]; then
  falta "esto es la principal: preparar.sh va en el worktree de un carril (git worktree add, el orquestador u Orca)."
fi

# Un .env.local o un .env.development/.env.production en el carril se cargarían por encima del .env de prueba (Next los lee después):
# podrían ser copias de la principal y apuntar a producción. No se borran ni se leen: se dice y se para.
for f in .env.local .env.development .env.development.local .env.production .env.production.local; do
  [ ! -e "$f" ] || falta "hay un $f en el carril: Next lo cargaría encima del .env de prueba. Bórralo (no viene de este script) y vuelve a correr."
done

# 1) Dependencias, antes que nada: elegir el carril y lo de abajo corren node con paquetes del repo (pnpm las enlaza desde el store).
[ -d node_modules ] || pnpm install --frozen-lockfile --prefer-offline >/dev/null
SUPABASE="$RAIZ/node_modules/.bin/supabase"
FIJADA=$(node -p "require('./package.json').devDependencies.supabase")
[ -x "$SUPABASE" ] || falta "no está la CLI de Supabase del repo (node_modules/.bin/supabase): corre pnpm install."
TIENE=$("$SUPABASE" --version 2>/dev/null | head -n 1)
[ "$TIENE" = "$FIJADA" ] || falta "la CLI de Supabase del repo es «$TIENE» y package.json fija «$FIJADA»: corre pnpm install."
echo "✓ dependencias (CLI de Supabase $TIENE)"

CARRIL="${1:-}"
# El carril de un worktree, de su .env.carril (sin archivo, nada: con pipefail, un sed sobre un archivo que falta cortaría el guion).
carril_de() { [ -f "$1/.env.carril" ] || return 0; sed -n 's/^CARRIL=//p' "$1/.env.carril" | head -n 1; }
# Elegir la letra y escribir `.env.carril` va bajo un candado común a todos los worktrees del repo: dos preparar.sh a la vez verían
# libre la misma letra y chocarían en `supabase start`.
exec 9>"$(git rev-parse --path-format=absolute --git-common-dir)/carriles.lock"
flock -w 120 9 || falta "otro preparar.sh retiene el candado de los carriles hace más de 2 min."
[ -n "$CARRIL" ] || CARRIL=$(carril_de "$RAIZ")
if [ -z "$CARRIL" ]; then
  usados=$(git worktree list --porcelain | sed -n 's/^worktree //p' | while IFS= read -r dir; do carril_de "$dir"; done)
  for letra in a b c; do
    grep -qx "$letra" <<<"$usados" || { CARRIL=$letra; break; }
  done
  [ -n "$CARRIL" ] || falta "los tres carriles (a, b y c) están en uso: quita uno con scripts/worktree/quitar.sh en su worktree."
fi

# 2) .env.carril (falla con la lista de carriles si éste no es uno de los conocidos).
node --input-type=module -e "
import { writeFileSync } from 'node:fs'
import { variablesDelCarril, DESFASES_DE_LOS_CARRILES, baseDelRepo, proyectoDelRepo } from './scripts/lib/stack-local.mjs'
const carril = process.argv[1]
const v = variablesDelCarril(proyectoDelRepo(), carril, DESFASES_DE_LOS_CARRILES, baseDelRepo())
const lineas = Object.entries(v).map(([k, x]) => k + '=' + String(x))
writeFileSync('.env.carril', '# Carril ' + carril + ': lo escribe scripts/worktree/preparar.sh. No se edita a mano.\nCARRIL=' + carril + '\n' + lineas.join('\n') + '\n')
" "$CARRIL" || falta "no pude escribir .env.carril (arriba, por qué)."
flock -u 9 # con `.env.carril` escrito, la letra ya cuenta como usada para el próximo
# shellcheck source=../lib/carril.sh
source scripts/lib/carril.sh
exigir_carril "preparar.sh" # el .env.carril que quedó no es el de la principal (project_id y puerto de la base)
echo "✓ carril $CARRIL: stack $SUPABASE_PROJECT_ID, API $SUPABASE_API_PORT, base $SUPABASE_DB_PORT, app $PUERTO_APP, e2e $E2E_PORT"

# 3) El stack del carril. Si algo de aquí en adelante falla, se baja el stack y se suelta la letra (lo de quitar.sh): un carril a
# medio preparar dejaba su Supabase arriba y su letra tomada.
sb() { "$SUPABASE" "$@" 2> >(grep -v -i -E 'new version|recommend updating|^We recommend' >&2); }
soltar_al_fallar() {
  local codigo=$?
  [ "$codigo" = 0 ] && return 0
  echo "✗ preparar.sh cayó ($codigo): bajo el stack $SUPABASE_PROJECT_ID y suelto el carril $CARRIL." >&2
  "$SUPABASE" stop --no-backup >/dev/null 2>&1 || true
  rm -f .env.carril .env
}
trap soltar_al_fallar EXIT
if sb status >/dev/null 2>&1; then
  echo "✓ stack $SUPABASE_PROJECT_ID ya estaba arriba"
else
  sb start -x studio,imgproxy,logflare,vector >/dev/null
  echo "✓ stack $SUPABASE_PROJECT_ID arriba"
fi

# 4) .env por lista blanca: lo de Supabase, del stack del carril; lo demás, de prueba. Falla si la URL no es la de este stack.
sb status -o env | node scripts/lib/env-de-prueba.mjs --estado -
echo "✓ .env"

# 5) La base del carril, desde cero (migraciones y seed de supabase/seed/).
pnpm --silent db:reset >/dev/null 2>&1 || pnpm --silent db:reset >/dev/null
echo "✓ base del carril reseteada"
trap - EXIT
echo
echo "Listo. App: pnpm dev (http://localhost:$PUERTO_APP) · e2e: pnpm test:e2e <spec> (puerto $E2E_PORT) · quitar: bash scripts/worktree/quitar.sh"
