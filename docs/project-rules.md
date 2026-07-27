# Reglas de Commits — Importadora CRM

Usamos [Conventional Commits](https://www.conventionalcommits.org/).

## Formato

```
<tipo>(<scope>): <descripción>
```

**Reglas:** minúsculas · verbo imperativo en español · sin punto final · ≤72 caracteres

---

## Tipos

| Tipo       | Uso                                      |
| ---------- | ---------------------------------------- |
| `feat`     | Nueva funcionalidad                      |
| `fix`      | Corrección de bug                        |
| `refactor` | Reestructurar sin cambiar comportamiento |
| `docs`     | Solo documentación                       |
| `style`    | Formato/indentación (sin lógica)         |
| `chore`    | Mantenimiento general                    |
| `build`    | Dependencias o build                     |
| `test`     | Tests                                    |
| `perf`     | Performance                              |
| `ci`       | Pipeline CI/CD                           |

---

## Scopes

`auth` · `cliente` · `inventario` · `leads` · `cotizador` · `agenda` · `notificaciones` · `usuarios` · `configuracion` · `analiticas` · `perfil` · `dashboard` · `proxy` · `db` · `ui` · `pwa` · `api`

---

## Ejemplos

```
feat(leads): agregar revelado de teléfono por RPC
fix(auth): redirigir a dashboard si sesión activa
refactor(proxy): migrar middleware a proxy según Next.js 16
docs: actualizar README y agregar CLAUDE.md
chore: actualizar .gitignore
```

---

## Cuerpo opcional

Para explicar el "por qué" cuando no es obvio:

```
refactor(proxy): migrar middleware a proxy según Next.js 16

Next.js 16 depreca middleware.ts y renombra la convención a proxy.ts.
Se optimiza el matcher para omitir prefetch requests y reducir
invocaciones en edge/cloud.
```
