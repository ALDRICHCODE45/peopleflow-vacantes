# Inventario de funciones reales y revisión del copy actual (2026-12-19)

Fuente: lectura de código (frontend /tmp/pf-chrome@origin/main, backend router.go). Resumen del explorador T1.

## Empresas — existe hoy
- Vacante en asistente de 5 pasos (borrador, «Preguntas de filtro» en el paso 4); publicación en la bolsa PeopleFlow con
  JSON-LD y enlace al sitio de empleo; menú de compartir.
- Ciclo de vida: pausar, reanudar, cerrar con motivo (Cubierta/Cancelada/Otro), terminar proceso, reabrir, historial.
- Sitio de empleo por empresa `/empresas/[slug]`: 13+ secciones (hero, historia, valores, beneficios, cifras, proceso,
  galería, testimonios, video, oficinas, vacantes, FAQ, cierre; v2: equipo, logos, áreas, video en hero), colores,
  tipografías, SEO, vista previa en vivo, deshacer, reordenar, publicar/despublicar.
- Pipeline con arrastrar y soltar (candidatos y columnas), columnas propias, hasta 50 subestados en «En proceso»,
  descarte con motivo + comentario interno + mensaje opcional al candidato, recuperar descartados, historial completo.
- Entrega: columna de corte, meta de candidatos y fecha compromiso en días hábiles (LFT art. 74).
- Preguntas de filtro (evaluadas o informativas), filtrables en el tablero; respuestas en la ficha.
- Checklist de requisitos (años, seniority, educación, idioma, habilidad, ubicación, respuesta, manual), obligatorio o
  deseable, evaluado automáticamente contra el perfil con reglas fijas («Obligatorios 3/4»); ordenar y filtrar por ajuste;
  aviso antes de mover con un obligatorio sin cumplir; comparar candidatos lado a lado.
- Prueba psicométrica IPIP-60 MX (60 reactivos, 7 competencias laborales, bandas Bajo/Medio/Alto), perfil del puesto,
  envío automático al entrar a una etapa, vencimiento y recordatorios; resultado comparado con la vacante + guía de
  entrevista STAR copiable; el producto lo llama «hipótesis», no veredicto.
- Documentos por vacante y por candidato (PDF, Word, Excel, JPG, PNG ≤ 10 MB) con versiones.
- Equipo por vacante: responsable + colaboradores, reasignación con motivo, plazos, crédito de colocación.
- Miembros y roles (dueño / reclutador / stakeholder); stakeholders de solo lectura por invitación.
- Dashboard y métricas por vacante y por reclutador; exportaciones CSV; bitácora de auditoría (solo dueño).
- Notificaciones en la app y por correo con preferencias por tipo.
- Procesos de reemplazo ligados a la vacante original.
- Base de talento interna (postulantes + ingresos manuales) con filtros, detección de duplicados y exportación.
- Ingreso manual de candidatos con CV y detección de duplicados.
- Solicitantes (área interna o cliente) por vacante.

**No existe:** IA, puntaje en porcentaje, agenda de entrevistas, ofertas, hilo de comentarios por candidato, facturación.
**Apagado o «Próximamente»:** preguntas de filtro a nivel empresa, 2FA, «Plan y facturación», sección CTA de talento.
**Sin confirmar:** vacantes ordinarias privadas (solo vi privadas en reemplazos); actualización «en tiempo real».

## Candidatos — existe hoy
- Búsqueda gratuita con filtros: texto, estado y municipio, modalidad, jornada, tipo de contrato, área, sueldo, seniority,
  idiomas, años de experiencia, educación; paginación.
- Detalle con requisitos, sueldo, enlace al sitio de la empresa, vacantes relacionadas, compartir.
- Postulación en 4 pasos (Datos → CV → Preguntas → Resumen), CV de la biblioteca o nuevo (PDF/DOCX ≤ 5 MiB), sin perder la
  vacante al registrarse.
- Seguimiento: Enviada / En proceso / Cerrada + mensajes de la empresa (no ve las etapas internas).
- Guardadas, perfil, biblioteca de CV, notificaciones en la app y por correo, prueba psicométrica con cuenta o por enlace.
- Talento PeopleFlow (sistema aparte): dejar el CV sin registro.

## Copy actual: frases falsas o a medias
Empresas (`marketing/src/pages/index.astro` y componentes): «screening con IA, scoring, entrevistas» (meta :22),
«Screening · IA + filtros» (:29), «Entrevista · Agendadas» (:30), «Contratado · Oferta enviada» (:31), «−68 %» (:54),
«Screening con IA y scoring» (:71), «Comentarios, evaluaciones y decisiones» (:72, parcial), PreviewCard con «Screening
con IA 92 % / 87 %», «Entrevista · Mié 15:00», «Oferta aceptada» (:97-100), TwoSystems «Screening con IA, scoring…»
(:22, :25), ValueProps «Screening con IA. La IA filtra y ordena» (:63-64), BoardShowcase con porcentajes (:21-60).
Vagas: «100 % del pipeline, siempre visible», «1 solo lugar», «Publicación en minutos».
Candidatos (`candidatos.astro`): «En revisión · Conoce la etapa» (:30-31), «Consulta la etapa de cada proceso» (:73),
chips «En revisión / Postulada / Próximo paso» (:95-113) — el candidato ve Enviada / En proceso / Cerrada.
