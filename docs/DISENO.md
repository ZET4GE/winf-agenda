# WINF Agenda — Diseño UX/UI

Usuario único: Williams. No es organizado por naturaleza, usa el celular en la calle y su problema real es **salir a vender y hacer seguimiento**. La app tiene que decirle qué hacer ahora, no mostrarle todo.

## Principios
1. **Hoy primero.** La pantalla de inicio responde "¿qué hago ahora?" con 3 prioridades, no con listas infinitas.
2. **Capturar en 3 segundos.** Botón (+) siempre a mano, un solo campo de texto. Ordenar viene después (bandeja).
3. **Nada queda sin próxima acción.** Un prospecto sin próxima acción es un prospecto olvidado: mover de etapa exige acción y fecha.
4. **Un toque, un resultado.** Marcar hecha, hacer check-in, llamar, WhatsApp: todo a un toque, con respuesta inmediata (optimista).
5. **Didáctica.** Cada estado vacío explica qué es la sección y qué hacer; el microcopy habla como una persona.
6. **Mobile first, una mano.** Acciones principales abajo (zona del pulgar). Desktop suma sidebar y más columnas, no otra lógica.
7. **Sin culpa.** Lo atrasado se muestra como "para retomar", en ámbar, no en rojo alarma.

## Arquitectura de información
| Sección | Ruta | Pregunta que responde |
|---|---|---|
| Hoy | `/` | ¿Qué hago hoy? |
| Tareas | `/tareas` | ¿Qué tengo pendiente? |
| Captura (+) | sheet global | Anotar algo ya |
| Pipeline | `/pipeline`, `/pipeline/[id]` | ¿A quién visito / sigo? |
| Objetivos | `/objetivos` | ¿Voy bien con lo importante? |
| Bandeja | `/inbox` | Notas sueltas por ordenar (acceso desde Hoy y desde el menú "Más"/sidebar) |

## Navegación
- **Mobile (< 1024px):** barra inferior fija con 5 destinos: Hoy · Tareas · **(+) Captura** (botón central elevado, teal) · Pipeline · Objetivos. Respeta `safe-area-inset-bottom`. Cabecera superior mínima con logo, enlace a Bandeja (con contador) y salir.
- **Desktop (≥ 1024px):** sidebar fijo a la izquierda (logo WINF Agenda, los 5 destinos + Bandeja, botón "Captura rápida" con atajo `n`, salir abajo). Contenido con ancho máximo.
- Atajo `n` en desktop abre la captura (no se dispara si hay foco en un campo). `Esc` cierra sheets.

## Sistema visual
Solo modo oscuro. `color-scheme: dark`.

### Colores (tokens en `globals.css`, `@theme`)
| Token | Valor | Uso |
|---|---|---|
| `bg` | `#10181c` | fondo de la app |
| `surface` | `#1F2A30` | tarjetas (slate marca) |
| `surface-2` | `#27353c` | tarjetas elevadas, inputs |
| `line` | `#33444c` | bordes |
| `fg` | `#eaf1f3` | texto principal (contraste > 13:1) |
| `muted` | `#9fb2ba` | texto secundario (≥ 7:1 sobre surface) |
| `brand` | `#13B5A6` | acción primaria, foco, progreso (texto oscuro `#06201d` encima: 7:1) |
| `ok` | `#4ade80` | hecho, en ritmo |
| `warn` | `#fbbf24` | atrasado / para retomar |
| `danger` | `#f87171` | errores, perdido |
| `info` | `#60a5fa` | informativo |

Prioridades de prospecto: A = teal, B = azul, C = gris. Etapas y áreas usan los colores de `labels.ts`.

### Tipografía
Geist (sans) y Geist Mono para números/fechas cortas. Escala: 12 (meta) · 14 (secundario) · 16 (base, nunca menos en inputs: evita zoom iOS) · 20 (título de sección) · 28 (título de pantalla / saludo). Interlineado cómodo, `tabular-nums` en contadores.

### Espaciado y forma
Grilla de 4px. Padding de pantalla 16 (mobile) / 32 (desktop). Gap entre tarjetas 12. Radios: `rounded-xl` (12) tarjetas, `rounded-lg` (8) controles, `rounded-full` chips y barra. Bordes finos `line`, sin sombras pesadas (solo el botón (+) y los sheets).

### Estados
Hover: fondo +1 nivel. Presionado: `scale-[.98]`. Foco: anillo 2px `brand` con offset (`:focus-visible`). Deshabilitado: 50% opacidad + `cursor-not-allowed`. Cargando: texto "Guardando…" y botón deshabilitado. Movimiento: transiciones de 150ms; se respeta `prefers-reduced-motion`.

## Componentes
`src/components/ui`: **Button** (primary/secondary/ghost/danger, tamaños md 44px / sm 36px / icon), **Card**, **Badge** (tono por color), **Sheet** (diálogo accesible: en mobile sube desde abajo, en desktop panel lateral; `role=dialog`, `aria-modal`, foco atrapado, Esc, restaura foco), **Input / Textarea / Select / Field** (label siempre visible), **Progress** (barra con marca de ritmo esperado), **EmptyState** (ícono, título, explicación, acción).
Dominio (`src/components`): **AppShell/Nav**, **QuickCapture**, **TaskRow** (check optimista), **TaskSheet**, **TasksView**, **ProspectCard**, **PipelineBoard**, **MoveStageSheet**, **ProspectActions** (llamar/WhatsApp), **InteractionForm**, **GoalCard**, **KrCheckin**, **GoalForm**, **InboxList**, **Section**.

## Pantallas (wireframes)

### Hoy `/`
```
Buenas, Williams            [Bandeja 3]
jueves 4 de diciembre
┌ Tus 3 prioridades ───────────────┐
│ ○ Llamar a Hotel Constantino      │  (tareas doing + vencidas + hoy, máx 3)
│ ○ Armar propuesta web Rock&Rouge  │
│ ○ …                               │
└───────────────────────────────────┘
⚠ Para retomar (vencidas) …
▸ Para hoy …
▸ Prospectos con acción hoy  [Llamar] [WhatsApp]
▸ Objetivos atrasados  (barra + marca)
▸ Alertas  (getAlerts)
Bandeja: 3 notas sin ordenar →
```
Si todo está vacío: "Día despejado" + sugerencia: visitá 3 prospectos A.

### Tareas `/tareas`
Chips de área arriba (Todas, Comercial, …). Grupos: En curso · Para hacer · Esperando · Hechas (colapsada). Cada fila: check 44px, título, fecha relativa, área, vínculo (objetivo/prospecto). Tocar fila abre sheet de edición; botón "Nueva tarea" arriba a la derecha.

### Objetivos `/objetivos`
Secciones Corto / Mediano / Largo plazo. Tarjeta: título, área, "por qué", KRs con barra (relleno = progreso, marca = ritmo esperado; ámbar si va atrasado) y botón "Check-in" (sheet con valor + nota). Botones "Nuevo objetivo" y "Agregar resultado clave".

### Pipeline `/pipeline`
Barra: búsqueda + chips de prioridad A/B/C. Kanban horizontal con scroll y snap (columna 280px); desktop muestra varias. Columna: nombre de etapa + contador. Tarjeta: prioridad, empresa, localidad, próxima acción con fecha (ámbar si venció), selector "Mover a…" que abre sheet pidiendo próxima acción y fecha.

### Ficha `/pipeline/[id]`
Cabecera: empresa, prioridad, etapa, localidad. Botones grandes **Llamar** (`tel:`) y **WhatsApp** (`wa.me`). Bloques: Próxima acción, Necesidad, Evidencia, Qué ofrecer, Contacto/web. Formulario "Registrar" (visita/llamada/WhatsApp/mail/nota + resumen + resultado). Historial en línea de tiempo. Tareas vinculadas.

### Bandeja `/inbox`
Lista de notas capturadas (origen, hora). Por nota: **Convertir en tarea** (sheet con título prellenado) o **Descartar**. Vacía: "Bandeja en cero".

## Estados vacíos (microcopy)
- Tareas: "Todavía no hay tareas. Anotá lo próximo que tengas que hacer, aunque sea chico."
- Pipeline: "Acá viven las empresas a las que querés venderle. Cargá la primera y definí qué vas a hacer con ella."
- Etapa vacía: "Sin empresas en esta etapa."
- Objetivos: "Un objetivo es lo que querés lograr. Los resultados clave son los números que te dicen si vas bien."
- Bandeja: "Bandeja en cero. Todo lo que anotes con (+) aparece acá para ordenarlo después."
- Hoy sin nada: "Día despejado. ¿Y si visitás a dos prospectos A?"

## Microcopy
Voseo rioplatense, frases cortas, verbos de acción. "Anotá", "Probá", "Guardar", "Mover a…", "Para retomar" (no "vencida"), "Sin próxima acción: ¿qué vas a hacer?". Errores: qué pasó + qué hacer ("No se pudo guardar. Probá de nuevo").

## Accesibilidad
- Contraste AA mínimo en todo texto (los tokens superan 4.5:1; el texto secundario ≥ 7:1).
- Toques ≥ 44×44px (checks, botones, ítems de nav, chips con padding).
- Foco visible siempre (`:focus-visible`), orden de tab lógico, sheets con foco atrapado y retorno de foco.
- Estados nunca solo por color: ícono o texto acompañan (p. ej. "Atrasado").
- `aria-live` para confirmaciones; `aria-current="page"` en la navegación; labels reales en formularios; `prefers-reduced-motion`.
- Zoom permitido (no se bloquea `user-scalable`).
