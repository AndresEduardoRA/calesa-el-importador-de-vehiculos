---
# Mientras diga «borrador: si» (en el issue, la etiqueta cola:borrador) el orquestador no la lanza. Quítala cuando esté lista.
borrador: si
titulo: qué cambia, en una frase en infinitivo (va en el aviso y en el PR)
rama: feat/{{TEMA}}
# depende: T<n> (una tarea de esta cola) o <repo>:<rama> (un PR integrado; kit:<rama> es el kit), separadas por espacios; otra palabra
# (un marcador sin reemplazar) no se publica y deja la tarea trabada. Si el
# cuerpo nombra otra tarea («igual que T33», «usa lo de T33»), esa va aquí (`plan` avisa si falta).
depende:
# conflicto: llaves de área. `llaves-implicitas.txt` suma las de los registros compartidos (la base, la semilla) si la regex las ve
# en el título, el objetivo o las decisiones; si tu tarea toca uno que no ve, decláralo aquí.
conflicto:
planificar: no
# nivel: rapido | normal | capaz (el modelo de cada uno: NIVEL_* en config.env)
nivel: normal
effort: high
---

## Pedido de la persona

«Lo que pediste, con tus palabras.»

## Objetivo

Qué tiene que poder hacer quien usa el sistema al terminar.

## Decisiones ya tomadas

- Lo que ya decidiste (la sesión no pregunta: si falta una decisión, queda trabada y te avisa).
- Sin migración. (Si la tarea la necesita, escribe «lleva migración» y qué cambia en la base: sin esas palabras, la sesión que la
  necesite se traba. La migración la aplicas tú en el SQL Editor de producción con lo que trae el PR.)

## Anclajes

Features (`src/features/<feature>`), rutas, RPC o pantallas donde está lo que se toca.

## Estados no felices

Sin permiso · vacío · conflicto (`PT409`) · sin red.

## Verificación

Qué prueba deja verde la tarea (e2e del camino feliz, tests de `lib/`, `sql-parity`). Si toca interfaz, el PR lleva capturas antes y
después en 1280 y 390 px.
