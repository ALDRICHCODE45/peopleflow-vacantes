# Reemplazo de la «Racha»: ganchos con beneficio inmediato (investigación v2, 2026-12-19)

User (L7): «… hay que hacerlo de cierta forma que el usuario vea un beneficio y/o un "gancho" para que se quede aqui, ya sea
entretenido pero que al final de cuentas esta haciendolo para encontrar empleo». Descartada la meta semanal (C1).

## Lo que ya se puede calcular
- Cada vacante pública trae `requirements_profile` (idiomas con nivel, años mínimos, educación mínima), `seniority`,
  `skills_preview` (6) + `skills_total`, `location`, `work_mode`, `compensation`, `published_at`, `applicants` (bucket)
  (`backend/docs/public-jobs-v2.md:245-313`). El perfil del candidato tiene años, seniority, habilidades, educación,
  idiomas y sueldo esperado. La búsqueda ya filtra por «lo que tengo» (H5).
- El checklist del reclutador y sus marcas son privados: el «cumples N de M» usa los requisitos públicos.
- Postulaciones: Enviada/En proceso/Cerrada + `first_response_at` + mensajes. No hay evento «vieron tu CV».
- Resultados psicométricos ocultos al candidato a propósito (D7); el banco de contenido sí tiene textos por banda y
  preguntas STAR.

## Evidencia clave
- Get on Board muestra el encaje antes de postularse como nivel (Alto/Medio/Bajo, sin %), requisito por requisito
  (https://getonbrd.com/help/how-is-my-match-for-a-job-calculated). LinkedIn «How you match» igual.
- Ampliar y orientar la búsqueda aumenta entrevistas (Belot, Kircher & Muller, REStud 2019, RCT).
- La gente no se postula si no cumple el 100 % (Mohr, HBR 2014); el «60 % vs 100 %» de HP es un mito.
- Postularse temprano importa (Fradkin; Chicago Booth ~9 días).
- Dolor #1 en México: la espera sin respuesta (OCC 2025: 10 días promedio, 38 % > 2 semanas).
- Apps tipo «swipe» para empleo cerraron o fueron absorbidas; LinkedIn retiró sus insignias de habilidades en 2024.

## Propuestas (ordenadas)
1. **«Para ti esta semana»** (reemplaza la Racha): «7 vacantes nuevas que encajan con tu perfil desde el martes»; cada
   una con nivel de encaje (Alto/Medio/Bajo) y requisito por requisito (✓ inglés B2 · ✓ 2 años · ✗ SQL), «Publicada hace
   2 días · menos de 10 postulantes». Si falta un dato del perfil: «Completa X para ver tu encaje» y «Te falta 1 dato para
   encajar en +12 vacantes». v1 solo frontend.
2. **«Lo que pasó con tus postulaciones»**: eventos reales desde la última visita («Acme respondió en 2 días», «Pasaste a
   proceso», «Nuevo mensaje», «Prueba pendiente · vence el jueves»). Datos ya existen.
3. **«Tu perfil de trabajo + prepárate»**: después de la prueba, 2–3 fortalezas en lenguaje de trabajo y 3 preguntas
   STAR para practicar. Requiere revertir D7, actualizar el consentimiento y validar el uso psicométrico: spec aparte.

## Evitar
Llamas, «no pierdas tu racha», % exactos falsos, insinuar que la empresa ve el puntaje, rankings contra otros, empujar
volumen, cobrar «quién vio tu CV», swipe, mostrar marcas del checklist, notificaciones en cada visita (máx. un resumen
semanal), etiquetas psicométricas como veredicto.
