# Estilo visual: "Estilo Linear" + colores WINF

Referencia: https://es.profitizebuild.com/design-systems/estilo-linear (inspirado en Linear). Reemplaza el sistema visual anterior de DISENO.md; la arquitectura de información y las pantallas siguen igual.

Idea: un panel de mando a medianoche. Casi negro, letras blancas precisas, y un solo color de acento: el turquesa del logo WINF.

## Fondos (peldaños, de abajo hacia arriba)
| Token | Hex | Uso |
| --- | --- | --- |
| vacio | #08090A | Fondo de toda la página |
| carbono | #0F1011 | Tarjetas, barra superior, sidebar, sheets |
| obsidiana | #161718 | Paneles dentro de tarjetas, inputs |
| grafito | #23252A | Botones discretos, hover, filas activas |

## Texto
- Títulos #FFFFFF · cuerpo y botones "niebla" #D0D6E0 · secundario #8A8F98.
- Nada de texto de color en el cuerpo.

## Acentos
- **Turquesa WINF #0ECDD4** (sacado del logo): reemplaza al verde limón. Solo en el botón principal de cada pantalla (texto #08090A sobre turquesa) y en el marcador de la pestaña o ítem activo. Uno por pantalla.
- Filete #23252A: bordes de 1 px entre partes, en lugar de sombras.
- Apoyo, en dosis chicas y nunca como botón: verde pulso #27A644 (hecho, en ritmo), iris #6366F1 (etiquetas de categoría), ámbar #F2A93B y rojo #EB5757 solo para vencido/atrasado.
- Slate WINF #1F2A30 solo dentro del logo o fondos de marca, no en la UI.

## Tipografía
- Inter (paquete local, sin Google Fonts). Títulos peso 510, letter-spacing -0.02em. Cuerpo 400. Destacado 590. Nunca negrita (700).
- JetBrains Mono 400, chica, para códigos, atajos (⌘K, n), fechas cortas, contadores y prioridades A/B/C.
- Escala: 28/20/15/13/12 px. Cuerpo 14 px en desktop, 15 px en móvil.

## Formas y movimiento
- Radios: 6 px botones e inputs, 12 px tarjetas y sheets.
- Sin sombras, sin degradados en botones, tarjetas o textos.
- Transiciones 150–200 ms, ease-out, sin rebote. En hover el borde se aclara un tono (#2E3036); nada crece ni salta. Entradas: fade + 4 px de subida.

## Logo
- `public/brand/logowinf-original.png` (fondo #0C1821). Se usan versiones con fondo transparente: `logo-horizontal.png` (sidebar y login) e `isotipo.png` (red de nodos, para móvil, ícono de la app y favicon).

## Reglas rápidas
- Haz: fondo casi negro, tarjetas un peldaño más claras, filetes de 1 px, un solo botón turquesa por pantalla, etiquetas chicas en mono.
- Evitá: negritas pesadas, degradados, segundo color de botón, esquinas muy redondas, íconos de colores, emojis.
