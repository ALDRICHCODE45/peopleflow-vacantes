# Talento landing inventory (source for the unified marketing site)

Sent by the peopleflow-repository (talento) session on 2026-12-14 for `https://talento.staging.peopleflow.tech/`
(branch `main`). Spanish (Mexico), «tú». Partners are reviewing copy in a spreadsheet; changes will be relayed.

## Meta

- title «PeopleFlow…»; description «Deja tu CV gratis en PeopleFlow. Revisa tus datos y permite que reclutadores te
  contacten cuando busquen un perfil como el tuyo.»

## Sections

0. **Navbar (sticky):** Geist wordmark «PeopleFlow» image (`public/brand/peopleflow-geist-{dark,light}.webp`, 1025×186);
   «Vacantes» → `app…/vacantes` (same tab); light/dark toggle; CTA «Subir mi CV ›» → `/sube-tu-cv/` (today `#carga`).
1. **Hero:** eyebrow «PEOPLEFLOW · PARA QUIEN QUIERE UN EMPLEO MEJOR»; h1 «Mereces un gran empleo.» / «Mereces ser
   encontrado.» (second line violet gradient); subtitle «Deja que nosotros y el algoritmo encontremos el mejor empleo
   para ti.»; primary CTA «Sí, quiero que me encuentren ›» → upload flow; secondary «Cómo funciona» → `#como`; note «✓
   Gratis · Te toma unos minutos». Visual: grainy violet gradient (React Bits «Grainient», WebGL) growing to the top
   right; staggered entrance.
2. **Cómo funciona (6-card bento, micro-animations):** eyebrow «CÓMO FUNCIONA»; h2 «Tu perfil, listo para que te
   encuentren»; lead «Sin buscar vacante por vacante. Sube tu CV, revisa tus datos y quedas en la base de talento de
   PeopleFlow. Cuando un reclutador busque un perfil como el tuyo, podrá contactarte.» Cards (title / text / visual):
   1. «Gratis para ti» / «No pagas nada por estar en la base.» / big «$0».
   2. «Rápido» / «Subes tu CV y revisas tus datos en unos minutos.» / three progress bars with «Unos minutos».
   3. «Leemos tu CV por ti» / «Llenamos el formulario con lo que encontramos. Tú corriges lo que haga falta.» / CV mock
      with a «Tú» cursor.
   4. «Así de simple» / «Quedas en la base de talento de PeopleFlow.» / card «Subiste tu CV · PDF máximo 5 MB» with the
      checklist «Leemos tus datos / Revisas y corriges / Guardas tu perfil / Listo para reclutadores».
   5. «Todos los perfiles cuentan» / «Del almacén a la dirección general.» / lucide icon network (warehouse, truck,
      stethoscope, briefcase, people).
   6. «Tu contacto, protegido» / «Solo lo ven reclutadores con acceso. Puedes pedir que borremos tus datos.» / locked
      toggles «Correo» and «Teléfono».
3. **Vacantes abiertas (dynamic):** eyebrow «VACANTES ABIERTAS»; h2 «Empleos que te están esperando»; subtitle
   «Algunas vacantes publicadas en PeopleFlow. Elige una y postúlate.»; up to 10 cards from `GET /v2/jobs?limit=10`:
   title, company (logo if https), `location_label`, mode (Presencial/Remoto/Híbrido), public salary (es-MX, «$18,000 –
   $22,000 MXN al mes»), «Publicada el 1 de diciembre»; card → `app…/vacantes/<id>`; «Ver todas las vacantes» →
   `app…/vacantes`. With 0 jobs or an API failure the section is not shown. Build-time in the unified site.
4. **Sube tu CV:** moves to `/sube-tu-cv/` on talento; only its CTA matters here. Header copy: eyebrow «SUBE TU CV»; h2
   «Tu lugar en la base, en unos minutos»; «Toma unos minutos. Nada se guarda hasta que lo confirmes.»; «Paso 1 de 3».
5. **Closing:** big interactive wordmark «PeopleFlow» («People» ink, «Flow» violet; per-glyph outline/guides on hover,
   `FinalWordmark`/TechText); «Tu lugar en la base de talento te está esperando.»; CTA «Subir mi CV ›» with «Gratis · Te
   toma unos minutos»; violet corner gradient.
6. **Footer:** logo + tagline «Mereces un gran empleo. Mereces ser encontrado.»; PARA TI: «Cómo funciona», «Subir mi CV»,
   «Vacantes»; LEGAL: «Términos y condiciones» → `/terminos`, «Aviso de privacidad» → `/privacidad` (drafts, pending
   lawyers); year.

## Palette (dark default, light toggle)

- Dark: background `#0c0912`, panel `#15121f`, raised `#1a1626`, ink `#f6f2ff`, soft ink `#a79fbf`, border `#262233`,
  hero/decorative accent `#b266ff`, notice bg `#171226` / border `#403251`.
- Light: background `#faf9fc`, panel `#fff`, raised `#f4f1fa`, ink `#17131f`, soft ink `#6b6480`, border `#e6e1ef`,
  hero accent `#9336ea`, decorative `#8b3dff`, notice bg `#f3edff` / border `#d9c8f7`. Text on accent `#fff`.

## Typography

- Geist variable (`public/fonts/geist-variable.woff2`, OFL) for headings, body and wordmark; h2 letter-spacing −0.035em,
  weight 550. Inter and Space Grotesk are legacy fallbacks.

## Brand messages to keep

- «Mereces ser encontrado» / «Sí, quiero que me encuentren» (leave your CV once and opportunities find you); free for the
  candidate; «Nada se guarda hasta que lo confirmes», «Tú corriges lo que haga falta» (candidate in control); «Tu
  contacto, protegido» (only recruiters with access; deletion on request); «Del almacén a la dirección general» (every
  profile counts).
