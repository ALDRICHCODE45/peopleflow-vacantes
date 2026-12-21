# Vacantes marketing inventory (source for the unified marketing site)

Explorer report, 2026-12-14, `frontend/src/` unless noted. Copy is quoted exactly; «employer / candidate» pairs come
from one component (`components/marketing/EmployerLanding.tsx`, `CandidateLanding.tsx` = `<EmployerLanding candidate/>`).

## Routes

- `/` → employer landing (`app/(marketing)/page.tsx`): title «PeopleFlow para empresas»; description «Publica vacantes y
  llega a candidatos. Cada postulación entra directo a tu pipeline: screening con IA, scoring, entrevistas y decisiones del
  equipo en un solo lugar.»
- `/candidatos` → candidate variant: title «Tu siguiente paso profesional | PeopleFlow»; description «Explora vacantes,
  conoce a las empresas y da tu siguiente paso profesional con PeopleFlow.»; skip link «Ir al contenido».
- `/para-candidatos` → permanent redirect to `/candidatos`.
- `/terminos`, `/aviso-de-privacidad` (`app/(public)/…`, noindex): `LegalDraftPage` drafts (headings only; banner
  «Texto provisional: el texto legal definitivo se publicará antes del lanzamiento.»). No `/privacidad` route.
- No employer marketing at `/empresas` (that path is the dynamic careers sites `/empresas/[slug]`). No OG image or
  favicon in `app/`.

## Sections (employer / candidate)

1. **Hero** (WebGL `HeroAurora`): eyebrow «Ecosistema de reclutamiento» / «PeopleFlow para candidatos»; H1 «Publica.
   Recibe. Contrata.» / «Explora. Postúlate. Avanza.»; body «Publica tus vacantes en la bolsa de trabajo, recibe
   postulaciones y gestiona cada candidato en tu pipeline. La bolsa y el ATS, conectados de punta a punta.» / «Encuentra
   oportunidades, presenta lo que sabes hacer y sigue tus postulaciones. Tu búsqueda y tu siguiente paso profesional, en
   un mismo lugar.»; CTAs employer «Empezar gratis» → `/empresa/registro`; candidate «Explorar vacantes» → `/vacantes`,
   «Ingresar a mi perfil» → `/candidato/login`. Pipeline visual (desktop SVG stage, mobile stepper): employer «Nueva
   vacante · 24 · +21», «Screening · 8 · IA + filtros», «Entrevista · 3 · Agendadas», «Contratado · 1 · Oferta
   enviada»; candidate «Explora · 01 · A tu manera», «Postúlate · 02 · Presenta tu perfil», «En revisión · 03 · Conoce la
   etapa», «Próximo paso · 04 · Continúa tu camino». Stats employer «−68%» tiempo por vacante · «100%» del pipeline,
   siempre visible · «1» solo lugar para todo el equipo; candidate «Explora» oportunidades a tu manera · «Postúlate» con
   tu experiencia al frente · «Avanza» con tus procesos en un solo lugar.
2. **Two systems `#soluciones`:** eyebrow «Un ecosistema, dos sistemas» / «Tu búsqueda, conectada»; H2 «La bolsa de
   trabajo y tu ATS, conectados.» / «Las oportunidades y tu talento, conectados.»; body «Publica una vacante en la bolsa y
   cada postulación entra sola a tu pipeline. Bolsa y ATS, el mismo ecosistema de principio a fin.» / «Conoce lo que
   ofrece cada vacante y dale contexto a tu experiencia. De explorar oportunidades a presentar tu perfil, sin perder el
   hilo.»; card A «Bolsa de trabajo» (badge «Sistema A» / «Explora»): «Publica vacantes y llega a candidatos. Ellos
   buscan, filtran y se postulan desde tu bolsa pública.» / «Busca oportunidades, compara sus condiciones y conoce a las
   empresas antes de postularte.», bullets «Publicación de vacantes en minutos», «Postulaciones self-service», «Página de
   marca empleadora» / «Filtros para enfocar tu búsqueda», «Modalidad y requisitos a primera vista», «Un espacio para
   conocer a cada empresa»; connector «fluye a» / «conecta con», «en tiempo real» / «tu siguiente paso»; card B «ATS ·
   Pipeline» / «Tu perfil · Tu trayectoria» (badge «Sistema B» / «Preséntate»): «Cada postulación entra directo a tu
   pipeline. Screening con IA, scoring, entrevistas y decisiones del equipo, todo en un solo lugar.» / «Reúne tu
   experiencia, habilidades y preferencias. Dale a cada empresa una mejor idea de lo que puedes aportar.», bullets
   «Screening con IA y scoring automático», «Pipeline por etapas con drag & drop», «Coordinación y decisiones del equipo»
   / «Tu experiencia y habilidades en contexto», «Tu formación y preferencias de trabajo», «Un lugar para consultar tus
   postulaciones».
3. **Bento:** H2 «Todo el proceso, bajo tu control» / «Tu siguiente paso, a tu manera»; body «Desde la vacante hasta la
   contratación, cada etapa es visible, medible y tuya.» / «Lo que buscas, lo que sabes hacer y las oportunidades que te
   interesan. Dale a tu búsqueda un lugar propio.»; cards «Pipeline visible» / «Tus postulaciones, a la vista» («Mira a
   cada candidato avanzar por tus etapas en tiempo real. Sin hojas de cálculo, sin cajas negras.» / «Consulta las
   oportunidades a las que te postulaste y la etapa de cada proceso desde tu perfil.»; candidate disclaimer «Vista
   ilustrativa de las etapas, no son postulaciones reales.»), «Screening con IA» / «Tu experiencia cuenta» («La IA filtra
   y ordena los mejores perfiles. La decisión final siempre es tuya.» / «Presenta tu trayectoria, tus habilidades y tu
   formación. Tu perfil habla de lo que puedes aportar.»), «Tu equipo, coordinado» / «Conoce a tu próximo equipo»
   («Comentarios, evaluaciones y decisiones en un solo lugar. Todos alineados, sin correos perdidos.» / «Explora las
   empresas y lo que están construyendo. Una buena decisión empieza por conocer tus opciones.»). CSS-only illustrations.
4. **Showcase `#producto`:** eyebrow «El producto» / «De la búsqueda al siguiente paso»; H2 «Tu tablero, en acción» /
   «Tu búsqueda, en acción»; body «Arrastra candidatos entre etapas, deja comentarios y decide en equipo. Todo el proceso
   en una sola vista.» / «Explora una vacante, presenta tu perfil y sigue tu camino. Así se conectan los pasos de tu
   búsqueda en PeopleFlow.»; fake board (employer: Sofía Ramírez, Diego Herrera, Valeria Cruz; Mateo Gómez 92%, Camila
   Ríos 87%; Andrés Vega «Mié · 15:00», Lucía Peña «Jue · 11:30»; Javier Solís «Oferta aceptada»).
5. **Closing `#empezar`:** H2 «Empieza a ver todo tu proceso» / «Tu siguiente paso empieza aquí»; body «Publica tu
   primera vacante en la bolsa y sigue cada postulación en tu pipeline. Sin tarjeta, sin fricción.» / «Empieza por
   explorar. Cuando encuentres una oportunidad que te interese, conoce los detalles y muestra lo que puedes aportar.»
6. **Footer:** tagline «De la vacante publicada en la bolsa al candidato contratado en tu pipeline — un solo ecosistema.»
   / «De encontrar una oportunidad a dar tu siguiente paso. Tu talento y tu búsqueda, en un solo lugar.»; columns
   Producto (Bolsa de trabajo, Pipeline, Cómo funciona), Tu empresa (Registrar empresa, Ingresar), PeopleFlow (Para
   candidatos) / Explora (Vacantes, Cómo funciona, Oportunidades), Tu perfil (Ingresar a mi perfil, Tu siguiente paso),
   PeopleFlow (Para empresas, Para candidatos); «© 2026 PeopleFlow — Todos los derechos reservados.»; Aviso de privacidad,
   Términos.

## Navbar

- Marketing: logo → `/`; Vacantes, Producto, Soluciones, Para candidatos; «Ingresar» menu (Candidato → `/candidato/login`,
  Empresa → `/empresa/login`; logged in «Mi cuenta»); theme toggle; CTA «Empezar gratis». Candidate: Vacantes, «Cómo
  funciona», «Oportunidades», «Para empresas»; CTA «Explorar vacantes». Mobile disclosure «Abrir menú» / «Cerrar menú».

## Brand assets and fonts

- Wordmarks `frontend/public/brand/peopleflow-{light,dark}.webp` (1584×396), isotypes `peopleflow-mark-{light,dark}.png`
  (500×500), email logos. Rendered with `next/image` (Astro needs `<img>`/`astro:assets`).
- Clash Display 500/600/700 (`public/fonts/clash-display-*.woff2`, license files) for display headings; JetBrains Mono
  variable (OFL) for eyebrows/badges; Inter via `next/font` (Astro: self-host, e.g. @fontsource).

## Weight (why it is slow)

- `HeroAurora` client island with `ogl` WebGL shaders and a rAF loop; `PeopleFlowNavbar` client (ThemeToggle with Base UI
  dropdown); `IngresarMenu` wraps `IdentitySessionProvider` (next-auth `SessionProvider` + `loadMeAction` per visit — the
  only dynamic data); `AppToaster` and the theme bootstrap on every page; prototype job fixtures bundled for two candidate
  cards; 702-line `reference-landing.css` on top of Tailwind; backdrop blur and fixed glow layers. Original static
  reference: `design/landing-preview/index.html`.
