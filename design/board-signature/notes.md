# Firma de la bolsa — notas (L21)

## Fuentes React Bits (consultadas 2026-12-18, `DavidHDev/react-bits@957dd1c3`)

| Componente | Archivos | Dependencias (`public/r/*-CSS.json`) | Tamaño |
|---|---|---|---|
| Side Rays | `src/content/Backgrounds/SideRays/SideRays.{jsx,css}`, TS: `src/ts-default/Backgrounds/SideRays/SideRays.{tsx,css}`, presets `src/demo/Backgrounds/presets/SideRays.js` | `[]` — WebGL2 directo (`#version 300 es`), sin ogl ni three | JSX 16,5 KB (5,4 KB gz); minificado 11,3 KB / 4,6 KB gz |
| Web Threads | `src/content/Backgrounds/WebThreads/WebThreads.{jsx,css}`, TS: `src/ts-default/Backgrounds/WebThreads/WebThreads.{tsx,css}`, presets `src/demo/Backgrounds/presets/WebThreads.js` | `[]` — WebGL2 directo, sin ogl ni three | JSX 22,7 KB (7,2 KB gz); minificado 16,0 KB / 6,4 KB gz |

Los dos son solo WebGL2: no tienen respaldo WebGL1 (la aurora del sitio usa WebGL1).

**Licencia** (`LICENSE.md` del repo, textual): «MIT + Commons Clause License Condition v1.0 — Copyright (c) 2026 David Haz».
Permite usar, copiar, modificar, fusionar, publicar y distribuir el software «as part of an application, website, or
product», conservando el aviso de copyright y de permiso. Commons Clause: se puede usar con fines comerciales
«so long as you do not sell, sublicense, or redistribute the components themselves-whether alone, in a bundle, or as a
ported version». Usarlo dentro de /vacantes está permitido; publicar el port como paquete o plantilla no. Conservar el
aviso de copyright en el archivo del componente.

## Ports en los artboards

`_src/fx-siderays.js` y `_src/fx-webthreads.js`: shader, mapeo de props, resorte del puntero, intro, foco, pulsos y
reglas de pausa sin cambios; solo se reemplaza el envoltorio React. Desviaciones: semilla fija de tiempo/fase
(`data-seed`) para capturas repetibles; `loseContext()` al desmontar (el artboard re-monta al cambiar «Movimiento»);
Web Threads ignora el puntero con movimiento reducido. `_src/fx-aurora.js`: shader de `marketing/src/scripts/aurora/gl.ts`
literal, constantes y paletas de `core.ts`, compuerta de `mount.ts` (fotograma fijo → sondeo → 30 fps).

Los hex `#FFC46B`, `#96C8FF` (Side Rays), `#5227FF`, `#FF9FFC`, `#000000` (Web Threads) que reporta el chequeo de tokens son
los valores por defecto del código original; cada artboard los reemplaza por la escalera violeta, nunca se pintan.

## Self-check (`node _src/audit.mjs`, resultado en `audit/checks.json`, `audit/contrast.json`, `audit/bench.json`)

- Sin URLs externas, `<link>` ni `@import` (logos y fotogramas fijos embebidos como bytes); scripts parsean; 0 errores de
  consola (01 muestra 4 avisos «GPU stall due to ReadPixels» del sondeo de la aurora, igual que el sitio).
- axe WCAG 2.1 A/AA: 0 violaciones en los cinco. Ids únicos. Sin «ilustrativa / de ejemplo». Sin desborde a 390.
- Contraste del texto sobre cada efecto (texto oculto, píxeles reales bajo cada caja, 3 instantes): 0 fallas.
  Con los valores por defecto de Web Threads el título caía a 1:1; ver la máscara de 05.
- Movimiento reducido: aurora sin WebGL (fotograma fijo); Side Rays y Web Threads un solo fotograma. Web Threads
  original sigue pidiendo `requestAnimationFrame` a 60 Hz sin dibujar (medido: 240 llamadas/s con cuatro instancias).
- Objetivos < 40 px: los segmentos de Modalidad a 390 miden 38 px de alto (pista de 44 px), igual que en producción hoy.
- Fuentes: pila `"Geist"`, `"Geist Mono"` + sistema (regla del canvas: sin fuentes embebidas). En esta máquina Geist no está
  instalada, así que las capturas usan Noto Sans; en producción la bolsa ya carga Geist y Geist Mono.
