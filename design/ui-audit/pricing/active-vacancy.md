# ¿Qué es una «vacante activa» para cobrar? (2026-12-19)

Pregunta del usuario (L14): «?Que consideramos una vacante activa? ? que tenga el status publicada? el usuario podra subir
candidatos manualmente a la vacante aunque la vacante este en "pausada" o algun otro estado y poder seguir un proceso normal
… sin necesidad de pagar por la vacante activa??»

## Cómo funciona hoy (código del backend)
Una vacante tiene dos ejes: **publicación** (borrador, publicada, pausada, cerrada) y **proceso** (activo, terminado).
Lo único que bloquea el trabajo es que el **proceso esté terminado**; la publicación solo decide qué ve el candidato.

| Estado | Se ve en /vacantes y recibe postulaciones | Alta manual, pipeline, checklist, psicométricas, entrega | Métricas de pipeline / avisos |
|---|---|---|---|
| Borrador (nunca publicada) | No | No (solo configurar) | No |
| Publicada | Sí | Sí | Sí |
| Reemplazo privado | No | Sí | Sí (cuenta como publicada) |
| Pausada | No | **Sí, completo** | Sí |
| Cerrada, proceso sigue | No | **Sí, completo** | No (sale de métricas y avisos) |
| Cerrada, proceso terminado | No | No (solo lectura, documentos) | Solo históricas |

Evidencia: `board/manual_create.go:81-93`, `draftstore/lifecycle_effects.go:27-35` (`requireActiveProcess` solo rechaza
«terminado»), `psychometric_invitations_context.go:14-21`, `docs/vacancy-lifecycle.md`. Se puede reabrir un proceso
terminado (salvo cerrado como «cubierta», que pide un reemplazo).

**Consecuencia:** si se cobra por «publicada», una empresa pausa o cierra-y-continúa y sigue operando todo gratis. Hoy la app
usa «activa» con tres significados distintos (dashboard = publicada; stakeholders = publicada; carga de trabajo = proceso
activo).

## Recomendación: cobrar por «proceso abierto»
**Vacante activa = vacante con el proceso abierto** (`process_status = 'active'`): publicada, pausada, cerrada-continuando
o reemplazo privado. No cuentan: borradores y procesos terminados (archivo de solo lectura, para siempre).

Por qué: cobra justo por lo que diferencia a PeopleFlow (operar el proceso: pipeline, checklist, pruebas, métricas), no por
el anuncio; pausar o cerrar no sirve para esquivar el plan; ya existe una consulta casi igual (carga de trabajo).

## Reglas propuestas para cada caso
1. **Cuándo se consume cupo:** al **publicar por primera vez** y al **reabrir** un proceso terminado. Pausar, reanudar y
   cerrar-continuando no cambian el conteo (ya era activa).
2. **Cuándo se libera:** al **terminar el proceso** (cerrar como cubierta, cancelada u otra con «terminar»).
3. **Reemplazos («no se sostuvo»):** gratis. Hoy iniciar un reemplazo termina el proceso original en la misma operación, así
   que el conteo no sube: funciona como garantía.
4. **Al llegar al límite:** se bloquea solo abrir procesos nuevos (publicar, reabrir) con un mensaje claro y la opción de
   terminar uno o subir de plan. **Nunca** se bloquea operar los procesos ya abiertos.
5. **Al bajar de plan con más procesos abiertos que el nuevo cupo:** los existentes siguen operando; no se pueden abrir
   nuevos hasta quedar por debajo. Datos y exportación siempre disponibles (diferencia contra Get on Board).
6. **Procesos pausados por meses:** siguen contando. Para no castigar al cliente: aviso «Lleva 60 días sin movimientos ·
   Terminar proceso» y un botón fácil para terminar (hoy no hay cierre automático; no lo proponemos automático).
7. **Borradores:** ilimitados y gratis.

## Tensión con «llenar la bolsa»
Con esta regla, cada vacante publicada usa cupo. Si la prioridad es poblar /vacantes en el lanzamiento, opciones:
- **A.** Plan Gratis con más procesos abiertos (p. ej. 3–5) pero sin funciones avanzadas (psicométricas, métricas por
  reclutador, exportar) — el ATS completo es lo que se paga.
- **B.** Programa «Fundadores» (plan Profesional gratis 3–6 meses) como única palanca.
- **C.** Ambas.

## Preguntas para decidir
1. ¿Aprobamos «proceso abierto» como la unidad del plan?
2. ¿Los reemplazos son gratis (garantía) como se propone?
3. ¿Cuántos procesos abiertos en el plan Gratis, y con qué funciones?
4. ¿Aviso a los 60 días sin movimientos, o en otro plazo?
5. ¿Qué pasa con cerrar como «cancelada» para liberar cupo y reabrir después? (Propuesta: permitido; reabrir vuelve a
   consumir cupo.)
