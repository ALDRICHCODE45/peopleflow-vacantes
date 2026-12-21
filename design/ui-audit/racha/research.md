# «Racha» con beneficio real — investigación (2026-12-19)

User (L1): «la "racha" hay que pensarse mejor, teber un sistema de racha que el usuario realmente le vea un beneficio».

## Hoy
Solo en el dashboard del candidato: `frontend/src/features/candidate/dashboard/insights.ts:16-33` cuenta semanas
consecutivas (lunes–domingo, 12 semanas) con al menos una postulación, a partir de `applied_at` de la página cargada
(sin historial de eventos; API ≤ 50 por página). Se muestra en `charts.tsx:174-180` (llama, «N semanas seguidas», 12
puntos). El backend no tiene concepto de racha. Problema: premia volumen (insumo), castiga el descanso y no desbloquea ni
predice nada. Empresa: no hay racha; existen `attention.stalled`, `overdue`, `due_this_week`, días por etapa.

## Evidencia (resumen)
- Duolingo (datos propios): la flexibilidad (streak freeze) ayuda; usan aversión a la pérdida a propósito.
  https://blog.duolingo.com/how-duolingo-streak-builds-habit/ , https://blog.duolingo.com/improving-the-streak/
- Rachas rotas bajan el compromiso posterior (JCR, no verificado); Ofcom/FTC sobre patrones oscuros.
- Búsqueda de empleo: planificar sube postulaciones 15 %, ofertas 30 % (Abel et al., AEJ 2019, resumen); intensidad ≠
  resultado y la fatiga baja la calidad; desconectar ayuda.
- Postularse temprano importa (Fradkin, Management Science; Chicago Booth ~9 días). https://www.bu.edu/articles/2025/looking-for-jobs-on-indeed-or-linkedin
- Respuesta a candidatos: Talent Board (resentimiento +75 % en 2021), Greenhouse (52–61 % ghosting), insignia
  «Responsive Employer» de Indeed (>51 % de respuesta).
Reglas: medir resultados, no volumen; cadencia semanal con descanso; sin llamas ni pérdida; cada número apunta a un
beneficio o a la siguiente acción.

## Propuestas
Candidato:
- C1 «Ritmo de la semana»: meta que elige la persona (1–5 postulaciones o apagada) + «semana de descanso» que no rompe
  nada; «8 de 12 semanas con plan cumplido». Datos: meta en el perfil (o localStorage en v1).
- C2 «A tiempo»: «3 de tus 4 postulaciones fueron en los primeros 3 días de la vacante»; en guardadas «Publicada hace 2
  días · buen momento». Datos: `published_at` de la vacante en las postulaciones (backend).
- C3 «Lo que ve la empresa + respuestas»: perfil 10/12 con lo que falta + «2 de 5 empresas ya respondieron · ~3 días».
  Datos: ya existen (`first_response_at`, ProfileGap).
Reclutador:
- R1 «Ningún candidato sin respuesta > N días»: «Respondiste al 92 % de los nuevos en ≤ 2 días hábiles (30 d)» + quién
  espera más. Datos: métrica nueva en el backend (de la misma historia que `first_response_at`).
- R2 «Empresa que responde»: insignia pública «Suele responder en 2 días» si cumple el umbral. Datos: R1 por empresa +
  campo público + decisión de umbrales.
- R3 «Pipeline en movimiento»: «Esta semana moviste 14 candidatos · 3 llevan > 5 días en Evaluación». Datos: ya existe
  lo de estancados; «movidos esta semana» derivable del historial.
