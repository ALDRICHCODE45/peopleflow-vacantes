# Avatars for the team

Whoever works in a company has a face in PeopleFlow: one of a gallery or one made by pieces. Candidates never do. Nothing changes for whoever does not choose one: their initials.

## Specs

- S1 (user, verbatim): «muchas veces en los sistemas la gente no quiere subir una foto de perfil (creo que seria interesante poder tener tu foto de perfil para los reclutadores, no para los candidatos, en mexico creo que eso esta ya prohibido) y no la suben, pero en peopleflow2 agregue una alternativa en donde el usuario podia elegir entre una serie de "avatars" disponibles». Only members of a company; a candidate is always initials.
- S2 (user, verbatim): «lo unico que no me encanta es que no haya mas opciones))): me encataria que hubiera mucha mas varidad.» 168 to choose (128 people of Pixitoons, 20 toons and 20 animals of Softfolk) and eight backgrounds; and «Armar el mío» by pieces, where each option is seen on one's own avatar.
- S3 Approved with the prototype (`design/avatars/_src/prototype`): it opens from one's name, down on the left; «Elegir uno» / «Armar el mío»; «Cambiarle algo» takes one of the people to the pieces; «Sorpréndeme», «Otra combinación»; the initials are the first option and the way back; on a phone it comes from below.
- S4 It is seen wherever the team is: the bell, the inbox, the questions of the approval, the team of the company and of a vacancy, the board («Espera a Olga»), the history. Not in the portal of the client nor in any email.
- S5 Pixitoons is added with his permission («2. si.»): code MIT, images CC0, made with image models. Its files are served from our own site.
- S6 The photo comes later; what is built here must serve for it (one small picture per person, checked and written again by the server).

## Tasks

- [ ] T1 | S1 S6 | API: one's avatar, the faces of a company, the picture of a made one
- [ ] T2 | S2 S5 | the gallery and the engine in the pages
- [ ] T3 | S3 | the dialog, from one's name
- [ ] T4 | S4 | where it is seen
- [ ] T5 | S1-S5 | walked in a production build, and shown to him

## Log

- L1 (user, 2026-12-31) «Mientras se hace eso.. estaba pensando en algo, algo que implemente en el sistema peopleflow2 [...] que opinas de agregar algo asi en este sistema?» His avatars look like Apple's Memoji, whose licence allows only personal, non-commercial use: not used here, and told to him.
- L2 (user, 2026-12-31) The order: «Si hermano, me parece ese orden, a ver los avatares.» Drawing: `design/avatars/` (01 to 04). «Me encanta!! De hecho lo unico que no me encanta es que no haya mas opciones))): me encataria que hubiera mucha mas varidad.»
- L3 (user, 2026-12-31) After the prototype: «Jajaja esta increible 1. si, 2. si.» (build it so; add Pixitoons).
