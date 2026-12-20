# Planes y precios de PeopleFlow — investigación (2026-12-19)

Pedido (L8): «mis socios me dijeron que hiciera mi propuesta yo mismo sobre los planes que podria haber, que ofrece cada plan, etc.. ayudame a pensarlo.» Incluye la investigación pendiente de Get on Board para empresas.

## Planes y precios de PeopleFlow: qué cobra Get on Board, qué cobra la competencia y qué propongo

Fuentes consultadas el **19 de diciembre de 2026**. Los precios son de lista y los publica cada empresa. Las cifras de terceros van marcadas como tales. No modifiqué ningún archivo.

**Qué tiene PeopleFlow hoy** (según `design/ui-audit/copy/feature-inventory.md`):
- **Para empresas:**
  - Asistente para crear la vacante y publicarla en la bolsa.
  - Sitio de empleo por empresa con más de 13 secciones.
  - Pipeline de candidatos y preguntas de filtro.
  - Checklist de requisitos con evaluación automática.
  - Prueba psicométrica IPIP-60 MX.
  - Documentos, equipo por vacante, roles (dueño, reclutador, stakeholder), métricas, exportación a CSV, bitácora y reemplazos.
  - Solicitantes por vacante: área interna o cliente.
  - Base de talento interna.
- **Lo que no existe:** IA, puntaje en porcentaje, agenda de entrevistas, ofertas, facturación ni 2FA.
- **Lo que queda pendiente:** la búsqueda en Talento PeopleFlow por parte de los reclutadores está planeada como un segundo alcance, separado de la base interna (`odd/discovery/recruitment-business-rules.md:211-216`, `odd/tasks/team-and-org-candidates-ui.md:43`). Hoy solo existe que el candidato deje su CV sin registrarse.

---

## 1. Get on Board: todo lo que le ofrece a quien contrata

**Posicionamiento.** Se presenta como marketplace de talento tech en LatAm con ATS incluido:
- «1,600,000+ tech professionals», sin cobro por contratación (*success fees*), «100% software-based».
- Sin licencias por usuario: equipo ilimitado en todos los planes.
- Fuentes: https://www.getonbrd.com/employers y https://www.getonbrd.com.mx/free-ats. *Las cifras de usuarios son del propio proveedor.*

### 1.1 Precios (USD, sin impuestos), según https://www.getonbrd.com/pricing

**Pago por vacante:**
- **US$150 por empleo.** Publica la vacante, la destaca e incluye el filtrado con IA.
- **Boost:** +US$120 por vacante.
- Solo con tarjeta, sin cargos recurrentes.

**Suscripciones.** Cada plan tiene versión con y sin Boost, y pago mensual, trimestral o anual. El anual ahorra «40%» y hay 15% de descuento el primer periodo.

| Plan | Anual (US$/mes) | Trimestral | Mensual | Vacantes con IA / destacadas | Contactos de la base de talento al mes | Boosts al mes |
|---|---|---|---|---|---|---|
| Growth | 250 (3,000/año) | 367 | 460 | 5 / 5 | 200 | 0 |
| Growth Boost | 330 | 467 | 580 | 5 / 5 | 200 | 1 |
| Scale | 375 | 550 | 670 | 10 / 10 | 300 | 0 |
| Scale Boost | 525 | 700 | 870 | 10 / 10 | 300 | 3 |
| Recruiter | 500 | 633 | 800 | 15 / 15 | 500 | 0 |
| Recruiter Boost | 690 | 883 | 1,100 | 15 / 15 | 500 | 5 |
| Corporate | 758 (anual) | – | – | 30 / 30 | 1,000 | 0 |
| Corporate Boost | 928 | – | – | 30 / 30 | 1,000 | 10 |
| Unlimited | 1,008 | – | – | ilimitadas | 2,000 | 0 |
| Unlimited Boost | 1,248 | – | – | ilimitadas | 2,000 | 20 |
| Plan a medida | Con ventas | | | | | |

**Incluido en todos los planes** (https://www.getonbrd.com/plans/compare):
- ATS con usuarios ilimitados.
- Superpower AI: resúmenes de candidatos, filtros inteligentes y cuestionarios con puntaje generados por IA.
- Acceso a la base de talento (Talent Database) y servidor MCP para buscar desde Claude, ChatGPT o Cursor.
- Integración con LinkedIn Basic Jobs.
- API e integración con Lever, Greenhouse y Ashby.
- Métricas y reportes.
- Sitio de empleo corporativo.

**Solo desde Recruiter en adelante:**
- Exportar a CSV.
- Reportes avanzados.
- Soporte VIP o prioritario y capacitación de 1 hora.
- Facturación por factura y pago por transferencia (solo en EE. UU., Chile y Perú).
- Fuentes: https://www.getonbrd.com/help/what-are-the-benefits-of-subscription-plans y https://www.getonbrd.com/help/what-payment-methods-can-i-use

### 1.2 Cómo funciona por dentro

**Publicar es gratis, pero la vacante queda «bloqueada»:**
- Dura 7 días en línea y solo muestra una vista previa de cada candidato, sin datos de contacto ni CV.
- «Desbloquear» equivale a comprar la publicación. Da acceso a los contactos, a la mensajería, al pipeline y a las notas.
- Un desbloqueo es permanente y la vacante pagada queda 4 meses en línea.
- Las vacantes de una suscripción se desbloquean solas mientras el plan esté activo.
- Fuentes: https://www.getonbrd.com/help/what-is-an-unlock-or-purchase-a-publication y …/how-long-does-a-job-post-stay-live

**Al vencer el plan:**
- Las vacantes se despublican y los procesos se bloquean.
- No hay reembolsos.
- Para exportar a CSV antes de perder el acceso hace falta el plan Recruiter o superior.
- Fuentes: …/what-happens-once-my-subscription-plan-has-expired y …/what-happens-when-i-cancel-the-automatic-renewal-of-a-subscription

**Boost:**
- 14 días de máxima visibilidad.
- Hasta 200 invitaciones a perfiles compatibles de la base de talento.
- Actualiza la fecha de la vacante; no está disponible en vacantes de más de 3 meses.
- Fuente: …/how-can-i-boost-my-job

**Base de talento y créditos:**
- Buscar es gratis para cualquier empresa.
- Desbloquear un contacto o invitar a alguien cuesta un crédito.
- La cuota es por cuenta, se renueva cada mes y no se acumula.
- Ver a quien se postuló a una vacante desbloqueada no consume créditos.
- El tablero sugiere hasta 50 perfiles por vacante; invitarlos sí consume créditos.
- Fuentes: …/what-is-talent-database y …/what-are-the-suggestions-that-appear-on-my-process-kanban-board

**Match:**
- Usa «cientos de señales», incluidos contratados y descartados en procesos anteriores.
- Corre en Boost y en las búsquedas de la base de talento.
- Fuente: …/how-does-the-get-on-board-matching-algorithm-work-to-find-tech-talent

**Moderación editorial:** cada vacante, y cada edición, pasa por revisión antes de publicarse (de minutos a horas). Fuente: …/are-jobs-posted-automatically-or-do-they-go-through-a-review-process

**Mantener la vacante activa:**
- Si nadie del equipo revisa el proceso, la avisan a los 15 días y la despublican a los 21.
- La fecha solo se puede actualizar en vacantes destacadas (Pin o Boost) con plan activo.

**Sitio de empleo:**
- Personalizable con color de marca, imagen de fondo, video de YouTube, descripción larga y título.
- Los candidatos pueden seguir a la empresa para recibir alertas.
- Se puede incrustar con HTML en el sitio propio.
- Más simple que el de PeopleFlow, que tiene más de 13 secciones. Fuente: …/how-can-i-improve-my-careers-page

**Roles:** dueño, responsable de cobros, reclutador, «Recruitment Partner» (para externos) e Insights Pro. Sin límite de usuarios. Fuente: …/what-is-the-difference-between-user-roles-in-a-company-account

**Datos salariales (Insights Pro):** producto aparte, sin precio público; se cotiza. Fuente: …/get-on-board-vs-standalone-ats

**Headhunting:** no lo vende. Se compara contra las agencias que cobran «15% to 25% of annual salary per hire» (https://www.getonbrd.com/employers).

**Pagos y facturación en México:**
- Tarjeta procesada por Stripe en EE. UU., con recibo o factura de EE. UU. como compra internacional.
- Solo cobra IVA en Chile (19%).
- **No vi CFDI mexicano.** Fuentes: …/how-can-i-get-an-invoice-after-subscribing-to-a-plan y …/why-is-a-vat-iva-tax-charged-on-my-get-on-board-purchase

**Hueco de evidencia:** no encontré una página sobre su comunidad o newsletter como canal para atraer candidatos. Solo hay ajustes de alertas por correo para el candidato (en el índice de https://www.getonbrd.com/help) y el seguimiento al sitio de empleo.

**Qué aprender de Get on Board:**
- Publicar gratis, pero cobrar por acceder a los candidatos.
- Planes por número de vacantes, no por usuario.
- Créditos mensuales que no se acumulan para la base de talento.
- Exportar e informes avanzados como palanca para subir de plan.
- Su debilidad para el mercado mexicano: precios en USD, solo tarjeta y sin CFDI.

---

## 2. Tabla de precios de la competencia

Tipo de cambio supuesto: **≈ $18 MXN/USD**. No lo verifiqué; es solo para dar orden de magnitud.

| Producto | Modelo de cobro | Precio | Gratis | Fuente |
|---|---|---|---|---|
| **OCC** | Por vacante, 60 días | Clásica $1,599 + IVA; Destacada $1,949 + IVA; Premium $2,419 + IVA. Un blog de OCC de jun-2026 dice $1,499 / $1,799 / $2,119, así que hay discrepancia | Primera vacante gratis, con los primeros 5 postulados | occ.com.mx/empresas/precios; recluta.occ.com.mx/blog/precio-de-una-vacante-occ |
| OCC: qué incluye | – | Búsqueda ilimitada de CV; 15 créditos de contacto por vacante; candidatos sugeridos; usuarios ilimitados. Paga con tarjeta, PayPal, efectivo (7-Eleven, Farmacias del Ahorro) o SPEI; factura con la Constancia de Situación Fiscal antes de pagar | – | supportcenter.occ.com.mx …41245658049553 |
| **Computrabajo MX** | Paquetes | Sin precio público en MX. «Desde $804 + IVA», según un tercero (postulaciones.mx) | Publicación gratis con funciones limitadas | recursos.computrabajo.com/informacion-packs |
| **Bumeran MX** | Por aviso | Sin precio público. Según Betterteam: Simple ≈ $799, Destacado ≈ $1,043, Superdestacado ≈ $3,480 | 5 avisos gratis al mes, 30 días, primeras 15 postulaciones | bumeran.com.mx/productos/gratis |
| **Indeed MX** | Pago por clic o por postulación iniciada | Mínimo de $40 MXN diarios (vía búsqueda; la página dio error 403) | Hasta 3 empleos gratis al mes, 30 días | mx.indeed.com/…/determinación-de-precios… (no verificado directamente) |
| **LinkedIn** | Pago por clic en vacantes; Recruiter Lite por usuario | Vacantes: presupuesto diario o total, sin pago por clic fijo. Recruiter Lite ≈ US$170 al mes (≈ $3,000 MXN), según un resumen de búsqueda | Publicación básica | linkedin.com/help/…/a519464; …/a417251 |
| **Torre** | Freemium | Vacantes ilimitadas gratis; pagos por Boost, sourcing y headhunting | Sí | torre.ai/faqs (vía búsqueda) |
| **Postulaciones.mx** (competidor mexicano nuevo) | Plan mensual | Desde $199 MXN al mes con vacantes ilimitadas | Vacantes ilimitadas y 150 análisis de CV con IA | postulaciones.mx/publicar-vacantes-gratis |
| **Breezy HR** | Tarifa fija por empresa | Bootstrap gratis (1 vacante); Startup US$157; Growth US$273; Business US$439 al mes (anual) | Sí | marketing.breezy.hr/pricing |
| **Manatal** | Por usuario | US$15 / 35 / 55 por usuario al mes (anual); el Professional tiene hasta 15 vacantes | Prueba gratuita | manatal.com/pricing |
| **Zoho Recruit** | Por usuario y vacantes activas | Gratis con 1 vacante; Standard ≈ US$25, Enterprise ≈ US$50 (vía búsqueda); agencias: portal para clientes como complemento | Sí | zoho.com/recruit/pricing.html |
| **Workable** | Por tamaño de empresa | Desde US$299 al mes (1 a 20 empleados); pruebas de evaluación como complemento, US$59 al mes | Prueba | workable.com/pricing |
| **Tellent Recruitee** | Cotización | Start con 5 vacantes, ≈ US$292 al mes según terceros | No | recruitee.com/pricing; sprad.io |
| **Teamtailor** | Cotización | ≈ US$3,000–5,000 al año para pymes, según terceros | – | teamtailor.com/en/pricing |
| **Greenhouse / Lever** | Cotización por plantilla | Mediana US$26.6k / US$15.4k al año según Vendr, vía HeroHunt (terceros) | No | herohunt.ai/blog/recruiting-software-pricing-2026 |
| **Recruit CRM** (agencias) | Por usuario + créditos | Pro ≈ US$95, Business ≈ US$135 por usuario según Capterra; incluye portal para el cliente que contrata | – | recruitcrm.io/pricing |
| **Loxo** (agencias) | Por usuario | Core desde US$149 por usuario al mes (anual) | – | loxo.co/pricing |
| **Factorial / Buk / Humand** | Por empleado (suite de RR. HH.) | Factorial desde $80.10 MXN por empleado al mes (reclutamiento se cotiza aparte); Buk con cotizador; Humand ≈ US$4 por usuario según G2 | – | factorial.mx/plan-de-precios; buk.mx/precios |

### Pruebas psicométricas en México (para ponerle precio a IPIP-60 MX)

- **PsicoCheck:** $120 por candidato. Ilimitado: $1,500 al mes o $8,950 al año, IVA incluido.
- **Kadra:** de $490 a $690 por evaluación.
- **Lumina:** $200 + IVA por evaluación.
- **Psicotest:** $2,485 por 10 candidatos.
- Fuente de las cuatro anteriores: https://psicocheck.com.mx/blog/precios-pruebas-psicometricas-mexico/ — *comparativa publicada por un competidor, PsicoCheck.*
- **PsicoSmart:** paquetes de $40 a $65 por prueba (100 a 500 pruebas), IVA incluido; plan anual desde $9,600 (https://psico-smart.com/precios/).
- **Psicometricas.mx:** individual $1,999 + IVA; ilimitado $3,899 + IVA. Emite CFDI 4.0 (https://psicometricas.mx/precios-paquetes).
- **Evaluar.com:** se cotiza.
- **Rango de mercado:** de $40 a $690 por evaluación, con el centro entre $120 y $250.

---

## 3. Tres formas de armar los planes

**Principio rector:** hoy el tráfico de la bolsa /vacantes de PeopleFlow es desconocido. Cobrar por publicar, como OCC, exige tener audiencia. Lo que PeopleFlow sí tiene y vale dinero es la **herramienta**: pipeline, checklist, psicométrica, sitio de empleo, equipo y métricas. Por eso propongo **publicar gratis siempre** (así entran vacantes a la bolsa) y **cobrar por la capacidad de operar**.

Todos los precios son **sin IVA**.

### Opción A: por vacantes activas, usuarios ilimitados (modelo Get on Board / Breezy) — **la recomendada**

| | **Gratis** | **Esencial** | **Profesional** | **Agencia** |
|---|---|---|---|---|
| Precio mensual | $0 | $599–899 | $1,799–2,499 | $3,999–5,999 |
| Precio anual (≈ 2 meses gratis) | – | $5,990–8,990 | $17,990–24,990 | $39,990–59,990 |
| Vacantes activas | 2 | 5 | 15 | 40 o más |
| Usuarios | Dueño + 1 | Ilimitados | Ilimitados | Ilimitados |
| Publicar en la bolsa, asistente, ciclo de vida, compartir | ✓ | ✓ | ✓ | ✓ |
| Pipeline, preguntas de filtro, descarte con motivo | ✓ | ✓ | ✓ | ✓ |
| Checklist de requisitos y comparar candidatos | Básico | ✓ | ✓ | ✓ |
| Sitio de empleo `/empresas/[slug]` | Básico (hero, vacantes, valores) | Completo | Completo + SEO, tipografías, video | Completo |
| IPIP-60 MX incluidas al mes | 3 | 15 | 50 | 150 |
| Stakeholders de solo lectura | – | ✓ | ✓ | ✓ |
| Documentos con versiones | ✓ | ✓ | ✓ | ✓ |
| Métricas y dashboard | Básico | ✓ | ✓ por reclutador | ✓ |
| Exportar a CSV, bitácora | – | – | ✓ | ✓ |
| Base de talento interna, ingreso manual, duplicados | ✓ | ✓ | ✓ | ✓ |
| Solicitantes (clientes), entrega con meta y fecha compromiso, crédito de colocación, reemplazos | – | – | Áreas internas | **Clientes ilimitados** |
| Soporte | Correo | Correo | Prioritario | Prioritario + capacitación |
| *Futuro:* búsqueda en Talento PeopleFlow, IA, agenda, 2FA | – | complemento | créditos | créditos |

**Complementos:**
- Paquetes de IPIP-60 MX: 10 por $990 y 50 por $3,490, que equivalen a unos $70–99 por evaluación, debajo de PsicoCheck ($120) y Lumina ($232).
- Vacantes extra: $149 por vacante activa al mes.
- *Futuro:* créditos para contactar perfiles de Talento PeopleFlow.

**Por qué esta opción:**
- Es fácil de explicar.
- No castiga invitar a jefes de área (el rol stakeholder ya existe).
- Las agencias pagan por volumen.

**Cómo queda frente a la competencia:**
- Esencial en $599–899 está por debajo de **una sola** vacante clásica de OCC ($1,599 + IVA) y de Breezy Startup (≈ $2,800 MXN).
- Profesional en $1,799–2,499 queda por debajo de Get on Board Growth (≈ $4,500 MXN al mes con pago anual), que sí trae audiencia e IA.
- Agencia en $3,999–5,999 cuesta lo que 1 o 2 usuarios de Recruit CRM o Loxo, pero con usuarios ilimitados.

### Opción B: por usuario (modelo Manatal / Zoho)

- Gratis: 1 usuario, 1 vacante.
- Pro: $299–399 por usuario al mes.
- Agencia: $599–799 por usuario al mes, con vacantes ilimitadas y clientes.
- Pruebas por créditos.

**Ventaja:** es el modelo que ya conocen las agencias (Manatal, Recruit CRM, Loxo) y los ingresos crecen con el equipo.

**Desventajas:**
- Desincentiva invitar colaboradores y stakeholders, que es parte del valor del producto.
- Exige medir y cobrar asientos, lo que pesa más en el sistema de cobro.
- No encaja bien con empresas pequeñas que tienen un solo reclutador y muchas vacantes.

### Opción C: publicación pagada + ATS gratis (modelo OCC / Get on Board de pago por vacante)

- ATS gratis e ilimitado.
- Cobro por vacante publicada en la bolsa: Normal $499 y Destacada $899, por 60 días.
- Pruebas aparte.

**Ventaja:** cobra donde el mercado mexicano ya acostumbra pagar.

**Desventaja:** **depende de que la bolsa traiga candidatos**, lo cual hoy no está demostrado, y frena la oferta de vacantes en la bolsa en pleno lanzamiento. Además, «destacar» exigiría construir un ranking pagado que no existe. Conviene reservarla para cuando PeopleFlow tenga métricas propias de postulaciones por vacante (ver `market-numbers.md`, «Número propio»).

### Estrategia para el lanzamiento (con cualquier opción)

- **Etapa 1, de 3 a 6 meses:** todo el plan Profesional gratis para las primeras N empresas y agencias («Fundadores»), con el precio fundador asegurado al empezar a cobrar. Kadra usa la misma mecánica.
- **Publicar en la bolsa: siempre gratis e ilimitado**, sin bloquear contactos. Así se llena /vacantes y se le gana a OCC (1 gratis), Indeed (3 al mes) y Bumeran (5 al mes con 15 postulaciones).
- **Al cobrar, no bloquear datos ya capturados.** Al bajar de plan, que las vacantes queden en solo lectura y se puedan exportar. Get on Board bloquea los procesos al vencer el plan; para un mercado que desconfía, conviene diferenciarse.

---

## 4. Riesgos

1. **No existe infraestructura de cobro.** «Plan y facturación» aparece como «Próximamente». Falta todo:
   - pasarela de pago;
   - suscripciones;
   - límites por plan en el backend (vacantes activas, pruebas);
   - qué pasa al bajar de plan o con la vacante 6 cuando el plan permite 5;
   - prorrateos.
   
   **Recomendación:** para cobrar a los primeros clientes, usar enlaces de pago y transferencia SPEI manual antes de construir la suscripción automática.
2. **CFDI 4.0.** Las empresas mexicanas lo exigen para deducir:
   - OCC timbra con la Constancia de Situación Fiscal, antes de pagar y en el momento del pago.
   - Psicometricas.mx también emite CFDI 4.0.
   - Get on Board no lo emite, y eso es una ventaja para PeopleFlow si lo resuelve.
   
   Hace falta un proveedor autorizado de timbrado (PAC), manejo de régimen fiscal, uso del CFDI y complementos de pago en pagos diferidos. *Esto último es mi inferencia; no lo verifiqué en el SAT.*
3. **IVA del 16%.** El mercado B2B mexicano publica «+ IVA» (OCC, Lumina, Psicometricas.mx); conviene usar la misma convención. ISR y la retención de plataformas deben revisarse con un contador (no verificado).
4. **Métodos de pago.** OCC acepta tarjeta, PayPal, efectivo y SPEI. Cobrar solo con tarjeta, como Get on Board, excluye a muchas pymes.
5. **Valor de la bolsa sin probar.** Cobrar por publicar o destacar antes de tener tráfico arriesga la oferta de vacantes.
6. **Talento PeopleFlow.** Venderlo como complemento exige tener la búsqueda para reclutadores, que todavía no existe, y una base de consentimiento para contactar a los candidatos. Conviene revisión legal sobre la Ley Federal de Protección de Datos Personales (LFPDPPP); no la verifiqué.
7. **Copy falso en la landing** («screening con IA», «−68 %»). Cobrar con promesas que no existen genera reembolsos y pérdida de confianza. Hay que corregirlo antes de publicar precios.
8. **Validez de la psicométrica.** IPIP-60 MX se presenta como «hipótesis». Si se cobra por evaluación, el contrato y el reporte deben dejar claro que no es un diagnóstico clínico.

---

## 5. Preguntas abiertas para los socios

1. ¿Quién es el cliente principal en los primeros 12 meses: empresas que contratan directo o agencias? Eso define si el ancla es el plan Profesional o el Agencia.
2. ¿Se cobra por vacantes activas (opción A, mi recomendación) o por usuario (opción B)?
3. ¿Cuántas empresas «Fundadoras» gratis y por cuánto tiempo? ¿Con precio asegurado?
4. ¿La publicación en /vacantes se mantiene gratis para siempre, o se monetiza «Destacar» cuando haya tráfico? ¿Con qué métrica se decide (postulaciones por vacante)?
5. ¿La psicométrica se incluye por plan, se vende en paquetes o ambas cosas? ¿Precio objetivo por evaluación entre $70 y $120?
6. ¿Talento PeopleFlow será un complemento pagado con créditos de contacto, como Get on Board u OCC? ¿Cuándo se construye la búsqueda para reclutadores y con qué consentimiento de los candidatos?
7. Facturación: ¿qué razón social factura, qué PAC se usa, qué pasarela (tarjeta + SPEI + efectivo)? ¿Se cobra de forma manual al inicio?
8. Al vencer o bajar de plan: ¿solo lectura y exportación garantizada, o bloqueo como Get on Board?
9. ¿Se ofrece pago anual con descuento (el mercado usa entre 15% y 40%)? ¿Habrá reembolsos? Get on Board no los da.
10. ¿Se agrega en el futuro un servicio humano (headhunting o reclutamiento por éxito, entre 15% y 25% del salario anual) o PeopleFlow se queda solo como software?

**Lo que no pude confirmar:**
- Las páginas de precios de Computrabajo MX, Indeed MX y Breezy dieron error 403 o no muestran montos; uso cifras de terceros o de resúmenes de búsqueda, marcadas en la tabla.
- Hay discrepancia en los precios de OCC entre su página de precios y su blog.
- Recruiter Lite en MXN no está verificado.
- Insights Pro de Get on Board no tiene precio público.
- No encontré cómo atrae Get on Board a sus candidatos (comunidad o newsletter).