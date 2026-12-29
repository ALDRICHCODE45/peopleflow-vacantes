# Ideas: pendientes, portal del cliente y automatizaciones

**Estado:** ideas en conversación (2026-12-24). Nada de esto está aprobado para construir.
**Continúa en:** [visión](vision-procesos-y-portal.md) y [arquitectura](../architecture/procesos-portal-y-automatizaciones.md).
Las citas son del dueño del producto, tal cual. Lo marcado como **propuesta** es del agente y falta decidirlo.

## La visión

- «nuestra ideologia sobre este sistema es darle a las empresaas una herramienta que se adapte a su proceso de negocio».
- «no quiero un simple todo-list, quiero algo que se sienta UNO con el proceso de reclutamiento».
- «algo que las empresas sientan que realmmente aporta valor y no algo que tienen que hacer».
- La apuesta: que un portal impecable conviva con todo lo que ya ofrece PeopleFlow. Hay sistemas con portal de clientes;
  que nadie tenga el conjunto es una convicción, no algo comprobado.

## Lo acordado

1. **Primero agencias de reclutamiento**; después, empresas que contratan para sí mismas.
2. **Flexible, no un molde.** «no quiero hacer este sistema como un sistema para la agencia en la que trabaje [...] tambien
   muchas otras agencias con distintas formas de trabajar».
3. **El sistema no pide que se reporte: lo deduce de lo que la persona hace en él.**

## Los dolores vistos de primera mano

| Dolor | Qué pasaba |
| --- | --- |
| Entrevistas olvidadas | Tienen muchas; las agendaban en Google Calendar |
| Clientes que no contestan | Hay que insistirles para que respondan sobre los candidatos |
| Reporte diario | «nadie nunca lo mando», o lo mandaban tarde y sin ganas |
| Acuerdos y documentos perdidos | Cinco meses después: «cuanto dijo el cliente al principio??», y todos buscando en correos |
| «Pensé que lo llamabas vos» | Dos reclutadores esperando que el otro contactara al candidato |
| Etapas sin mover | «hacian todooos los movimientos faltantes en un solo dia», y eso arruina las métricas |

## Las ideas

### 1. Pendientes que son parte del proceso

- Pendientes sobre candidatos y entre reclutadores, con roles: quién lo hace, quién lo revisa y quién lo valida si hace falta.
- Avisos en la app y por correo.
- Que también sirva para otras cosas fuera del reclutamiento, si la empresa quiere.
- **Propuesta:** el pendiente nace de un paso del proceso y se cierra solo cuando el paso ocurre. Una pantalla «Mi día» reúne lo
  que toca, y cada caso dice de quién depende: reclutador, cliente o candidato. El uso libre queda para el final.

### 2. Portal del cliente

- El cliente ve sus vacantes activas y cubiertas, cuánto tardó cada una y otros datos útiles.
- Documentos compartidos entre la empresa y el cliente.
- Candidatos activos **sin sus datos**. Al enviar uno para el visto bueno, el cliente ve sus datos y su CV.
- Avisos al cliente: «te mando este candidato para el visto bueno».
- Qué ve el cliente lo decide cada empresa.
- El cliente también puede ser un área interna. Se recuerda haber decidido dejar solo «Cliente» como solicitante; las reglas
  (`docs/recruitment-business-rules.md`, REQ-1) y la tabla `job_draft_requesters` todavía separan los dos tipos.
- **Propuesta:** acceso privado, nunca público, y el contacto del candidato oculto por defecto, para que no contraten por fuera
  de la agencia. Hay que revisar el permiso del candidato para compartir sus datos.

### 3. Automatizaciones

- La empresa configura cuándo se mueve un candidato solo y qué pasa cuando se mueve: correos, hacerlo visible para el cliente,
  agendar algo.
- El motivo: para nosotros mover una tarjeta es fácil, «pero ellos lo pueden ver de otra forma».
- «eso lo veo algo mas complejo y que tenemos que pensar aun mas [...] porque hay que pensar en grande».
- **Propuesta:** reglas de tres partes, «cuando pasa esto, si se cumple esto, hacé esto»:

  | Cuando | Si | Entonces |
  | --- | --- | --- |
  | El cliente da el visto bueno | La vacante sigue activa | Mover a «Entrevista» y pedir que se agende |
  | Se agenda una entrevista | Siempre | Invitar al candidato y avisar al reclutador antes |
  | Pasan 2 días sin respuesta del cliente | No hubo contacto | Enviarle un recordatorio |

- **Propuesta de cuidados:** cada regla puede *hacerlo sola*, *sugerirlo* o *solo avisar*; el historial dice qué regla movió al
  candidato y se puede deshacer; descartar, contratar y escribirle a alguien de fuera empiezan en «sugerir»; una regla no puede
  disparar otra sin límite; y se prueba antes de activarla.

### 4. Acuerdos con el cliente

- **Propuesta:** un lugar en la vacante con lo que se acordó, quién lo dijo y cuándo, para no buscarlo en correos.

### 5. Lo comercial

- Al llegar a placement: cuánto cobrará el candidato, cuánto paga el cliente, bruto o neto.
- Cómo se le cobra al cliente: días de crédito, esquema, fee, garantía e ingresos totales.
- **Propuesta:** guardar condiciones, cobros y garantía. Emitir facturas fiscales sería otro producto.

## Un proceso de ejemplo, no el molde

La agencia que se conoce por dentro: venta → levantamiento de información con el cliente → reunión con el reclutador → **perfil
muestra en 24 horas**, que el cliente confirma → búsqueda → validación interna → visto bueno del cliente → entrevista con el
cliente → fecha de ingreso → confirmación del primer día → **recién ahí, placement** → cobro y garantía.

**Propuesta:** probar cada diseño contra tres agencias distintas: una chica donde una persona hace todo, una mediana con ventas y
reclutadores separados, y una de volumen. Hablar con dos o tres agencias reales antes de construir.

## Reglas para no perderse en la configuración (propuesta)

1. Funciona sin tocar nada: todo trae un valor recomendado.
2. Se empieza desde una plantilla y se cambia solo lo que no encaja.
3. Se configura en capas: empresa, luego cliente, luego vacante.
4. Una opción nueva entra cuando dos agencias distintas la necesitan.

## Lo que ya existe y ayuda

- Eventos de auditoría, historial de etapas, equipos con responsable y colaboradores, documentos, métricas y notificaciones.
- **Un antecedente de automatización:** entrar a una etapa ya puede invitar al candidato a una evaluación
  (`docs/contracts/psychometric-tests-v1.md`, «Automatic invitations»).
- «Necesita atención» ya detecta entregas vencidas y candidatos detenidos.

## Lo que habría que cambiar

- Un cliente hoy es solo un tipo y un nombre: faltan contactos, condiciones y permisos.
- El pipeline se configura por vacante y admite 3 columnas propias como máximo: poco para procesos distintos por empresa.
- No hay agenda de entrevistas ni conexión con Google Calendar.
- Dos reglas vigentes limitan las automatizaciones: agregar a un candidato no le avisa a nadie (INT-3) y nadie se descarta solo
  por no cumplir requisitos (INT-22).

## Orden propuesto (sin decidir)

1. Visto bueno del cliente por enlace, con recordatorios.
2. Entrevistas con Google Calendar.
3. Pasos configurables, automatizaciones y «Mi día».
4. Portal completo.
5. Condiciones comerciales y cobros.

## Preguntas que ya se respondieron (2026-12-24)

- Al aprobar el cliente, el candidato avanza solo y se puede deshacer. Descartar y contratar nunca se hacen solos.
- Las automatizaciones de la empresa las crea el dueño; el responsable las apaga o ajusta en su vacante.
- El solicitante sigue siendo cliente o área interna, y los dos pueden usar el portal.
- El cliente entra con un enlace por correo, sin contraseña.

## Preguntas abiertas

- ¿Quién valida, y en qué pasos?

## Segunda ronda: automatizaciones conectadas con otras aplicaciones (2026-12-28)

**Estado:** idea en conversación. El dueño del producto la soñó y quiso platicarla: «OJO, esto solo son ideas». Nada aprobado para construir.

Sus palabras: «visualize un sistema de automatizaciones profundo.. conectado con otras aplicaciones, lo que sone fue una automatizacion, en
la que pudiera decidir documentos necesarios pasar de un estado a otro, mensajes automaticos en linkedin, en whatsapp [...] "Cuando se
postule un nuevo candidato, siempre entra a "Nuevos" antes de que pase a "Screening" debe tener si o si su cv, datos del candidato, su
nombre, su expectativa salaria, la vacante no sigue su proceso sin que haya estos documentos en la vacante, "contrato", etc.. cuando pase a
cierta etapa, se le manda un mensaje por linkedin, (otra cosa que tengo pensado en conectar las vacantes para poder publicarlas en linkedin,
occ (si se puede), en indeed, en linkedin pero como publicacion, compu trabajo (si se puede), etc..) mandar un mensaje final por whatsapp al
candidato, etc.. tambien llego a mi mente la idea de conectar drive, decir: "quiero que cuando lleguen estos documentos, conecto mi cuenta
de drive y los mando a esta carpeta, automaticamente, solo estos, o solo estos».

Son cuatro cosas distintas. Lo que se encontró el 2026-12-28 (hay que confirmarlo con cada empresa antes de prometerlo):

| Idea | ¿Se puede? | Fuente |
| --- | --- | --- |
| Lo necesario para pasar de columna (CV, sueldo esperado, documentos, contrato) | Sí, y no depende de nadie | Es nuestro |
| Mensaje de WhatsApp al candidato | Sí: con permiso de la persona, plantillas aprobadas por Meta y un costo por mensaje | whatsappbusiness.com/es-la/policy |
| Guardar documentos en Drive | Sí. El permiso `drive.file` solo ve lo que se elige o se crea, y no pide la auditoría de seguridad | developers.google.com/workspace/drive/api/guides/api-specific-auth |
| Publicar en Indeed | Con su aprobación. No aceptan sistemas en beta ni clientes en periodo de prueba | docs.indeed.com/legal-terms/job-sync |
| Vacantes en LinkedIn | Cerrado a socios nuevos; remiten a Apply Connect, que también se solicita | learn.microsoft.com/linkedin/talent/job-postings/api/overview |
| Publicación en LinkedIn con el enlace de la vacante | Sí, desde la cuenta que cada reclutador conecte | learn.microsoft.com/linkedin/consumer/integrations/self-serve/share-on-linkedin |
| Mensajes automáticos por LinkedIn | No. Prohíben automatizarlos, y restringen la cuenta | linkedin.com/legal/user-agreement, linkedin.com/help/linkedin/answer/a1341543 |
| OCC y Computrabajo | Hay integración comercial, sin documentación pública: hay que pedirla | amipci.occ.com.mx, empresa.mx.computrabajo.com |
| Google Empleos | Sí, y las vacantes públicas ya llevan los datos que pide | `frontend/src/features/jobs/seo/job-posting.ts` |

**Lo que respondió el mismo día** (todavía nada aprobado para construir):

- Los candados se pueden saltar: quien es responsable escribe por qué y queda en el historial. «si, estoy de acuero con tu recomendacion».
- PeopleFlow le pide solo al candidato lo que le falta, y no el reclutador: «Si, justamente, lo segundo es lo que lo hace mas valioso».
