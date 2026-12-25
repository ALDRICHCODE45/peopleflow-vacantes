# Client approval: screen design

Interactive artboards for delivery 1 of `docs/architecture/procesos-portal-y-automatizaciones.md` (client approval by link).
Design only: no application code. Artboards live in `design/client-approval/`, built from `design/client-approval/_src/`.

## Specs

- S1 — User, verbatim: «realiza las propuestas de diseño basadas en ux/ui moderna, con patrones modernos, si es necesario realiza una investigación».
- S2 — User, verbatim: «recuerda que la version mobile es sumamente importante, muchas personas (y mas los clientes empresas) van a ingresar principalmente desde el celular».
- S3 — User, verbatim: «Quiero todos los detalles bien abordados, micro interacciónes, en fin, hay que meterle cariño».
- S4 — Decisions D1–D4 of the architecture document (advance on approval with undo, email link without password, client or internal area, owner creates automations).

## Tasks

- [x] T1 | S1-S4 | inline | shared source (tokens, data, client views) and three client directions at 390 px
- [x] T2 | S2-S4 | inline | entry, expired link and edge cases; desktop version
- [x] T3 | S1,S3,S4 | inline | recruiter: send to client and follow-up in the pipeline; emails
- [x] T4 | S1-S4 | inline | visual check at 360/390/1280/1440, light and dark, keyboard, reduced motion; report
- [x] T5 | S1-S3, L8-L10 | inline | live preview, larger conversation, stage picker, inbox (09, 10) and calendar (11, 12)

## Log

L1 — User request (2026-12-24), verbatim: «Si hermano, arranca con las pantallas pero va a ser dificil lo de mostrársela a dos o tres agencias, realiza las propuestas de diseño basadas en ux/ui moderna, con patrones modernos, si es necesario realiza una investigación, recuerda que la version mobile es sumamente importante, muchas personas (y mas los clientes empresas) van a ingresar principalmente desde el celular. Quiero todos los detalles bien abordados, micro interacciónes, en fin, hay que meterle cariño, me sigues?»
L2 — Showing the screens to agencies is not a gate: the user said it will be hard. The user, who worked in one, tests the prototype instead.
L3 — Research: approval is never a swipe (accidental); undo instead of confirmation dialogs; mail apps open links in their own browser with separate cookies, so opening the same email again must always lead somewhere useful; the link page needs an explicit button because mail scanners open links.
L4 — Artboards in `design/client-approval/`: 01 group first (recommended), 02 one at a time, 03 one continuous read, 04 entry and edge cases (13), 05 the 01 on a computer, 06 send to client, 07 the answer in the pipeline, 08 emails. Rebuild with `node design/client-approval/_src/build.mjs`.
L5 — Checks: full flow driven in Chromium at 390 px (01-03), 1280 px (05) and 1440/390 px (06, 07) without script errors; axe WCAG A/AA without violations at 390 and 1440 px, light and dark; no horizontal page overflow from 320 to 1440 px. Not checked: a real iPhone or Android, a screen reader, the Geist font (artboards use the system font).
L6 — «En parte» was removed: the vacancy checklist only knows met, not met and unknown. Proposed scope additions are in the architecture document, section 7.1, pending the user's approval.
L7 — User, verbatim: «si, apruebo las 4, pero una duda, en donde esta lo que tengo que aprobar? y que es eso? es decir, que flujo es? que parte del flujo representa?». Approved: the 10-minute window, asking without deciding, sending moves to the client stage, the first contact to answer decides. Still open: which client direction (01, 02 or 03).
L8 — User chose direction 01. Verbatim: «me gusta la 01 del as primeras 3»; on the preview: «ese apartado de "lo que vera laura" no esta pulido, hay errores en la ui»; on the inbox: «que el reclutador tenga todos sus pendientes, su bandeja para responder sin necesidad de abrir la vacante, buscar el candidato, abrir el mensaje, leerlo»; on the sample profile: «eso era algo de la agencia en la que trabaje.. como lo vamos a integrar aqui??». Answer: the sample profile leaves delivery 1 and becomes an optional template step.
L9 — User, verbatim: «que tambien ofrezca una opcion de pasarla a otra etapa, obviamente segun su pipeline o configuraciones, se podra o no se podra».
L10 — User, verbatim: «construir un calendario que se conecte opcionalmente con google calendar, en el que puedas observar tus pendientes de reclutamiento, tus entrevistas agendadas», with https://github.com/list-jonas/shadcn-ui-big-calendar as reference. It is a style layer over react-big-calendar (MIT); no dependency was installed.
L11 — User approved the whole design (01, 04-12), verbatim: «mi visto bueno lo doy». Implementation is tracked in `odd/tasks/client-approval.md`.
