# Interviews and calendar (delivery 3)

A recruiter puts a time to an interview in under a minute, everybody finds out without the recruiter chasing them, and no interview is forgotten afterwards.
Google Calendar is not part of this delivery: it comes later and is optional.

## Specs

- S1 — The recruiter chooses the day and the time. The days the client said they can (`availability_days` of the send) are suggested; nobody is forced to use them.
  - S1.1 — Any time is valid, to the minute. The hours shown are shortcuts; on the week the block follows the pointer in steps of 15 minutes, and «Otra hora» or «Escribir la hora» takes any other.
  - S1.2 — A time that overlaps another interview, or out of office hours, is warned about and allowed. Only the past is refused.
  - S1.3 — Any duration is valid, from 5 minutes to 12 hours. The ones shown are shortcuts; «Otra duración» takes hours and minutes and says when it ends.
  - S1.4 — Anybody with an email can be invited: the client's contacts and the recruiter are shortcuts, «Otra persona» takes a name and an email. That person is invited to this interview and nothing else: no access to the client's link.
- S2 — The candidate gets an email with the invitation, ready for their calendar, and answers «Confirmo» or «No puedo» without a password. It only goes out when the recruiter says so.
- S3 — The client's contact gets the same invitation by email and also sees the interview in their link, where they approve candidates.
  - S3.1 — Emails and calendar files to anybody who is not the candidate say only the candidate's first name, as client-approval D8 asks; the full name and the profile are behind the link.
- S4 — Reminders to the invited: an email the day before, and a short one half an hour before with the link or the address. Ten minutes before: the alarm that travels in the
  calendar invitation, and a notice inside PeopleFlow for the recruiter.
- S5 — After the interview the inbox asks «¿Cómo fue la entrevista?»: it took place, somebody did not come, or it changed date.
  - S5.1 — Answering closes the question and nothing else: the candidate stays in their stage. Scheduling another interview, moving and discarding are offered, never required.
  - S5.2 — If nothing moves in 7 business days, the rule of «Detenidos» that already exists brings them back; «Recordármelo antes» chooses a nearer day.
- S6 — A calendar with all the interviews: by week on a computer, by day on a phone.
- S7 — Moving or cancelling an interview tells other people, so it is always confirmed first, saying who will be told.
- S8 — The system never moves, discards or advances a candidate because of an interview: a person decides.

## Tasks

- [x] T1 | S1-S8 | drawings in `design/interviews/`, shown to the user | parent
- [x] T2 | S1-S8 | contract `docs/contracts/interviews-v1.md` | parent
- [x] T3 | S1, S5, S7 | slice 1: the API without emails | worker (tables, wiring), parent (the rest)
- [x] T4 | S2, S3, S4 | slice 2: emails, calendar file, links and the guest's endpoints | workers (first drafts), parent (calendar, rewrite of both, guest)
- [x] T5 | S2 | slice 3: the guest's page | parent
- [x] T6 | S1, S6, S7 | slice 4: calendar and form | parent
- [x] T7 | S4, S5 | slice 5: inbox and the notice ten minutes before | parent
- [x] T8 | S1, S3 | slice 6: where it starts (inbox, card, sheet), the client's link, the discard dialog | parent

## Log

- L1 (user, 2026-12-27, verbatim, to the proposal in five points: the recruiter chooses the hour; email to the candidate with «Confirmo» and «No puedo» without a password; the client gets it
  by email and in their link; a reminder the day before; «¿Cómo fue la entrevista?» in the inbox; and a calendar by week and by day):
  «Me parece perfecto, lo unico que agregaria un recordatorio media hora antes y 10 minutos antes de la entrevista.. o lo vez mucho?»
- L2 (parent, 2026-12-27) Answered: not too much, but spread out so that nobody gets three emails about the same thing: S4. The user can still ask for the three emails.
- L3 (parent) The buttons of the email open a page with the two answers instead of answering by themselves: mail filters open the links on their own, and would confirm for the person.
- L4 (parent, 2026-12-27) T1 drawn in `design/interviews/`: 01 schedule with your day beside it (recommended), 02 schedule by touching the week (alternative), 03 calendar, 04 and 05 on a phone,
  06 emails and notices, 07 what the candidate sees, 08 what the client sees, 09 the inbox. Waiting for the user.
- L5 (user, 2026-12-27, verbatim, on the drawings): «Me gusta todo, me gusta mucho, sin embargo.. hay dos preguntas que me surgen aqui.. 1. ?Los horarios son todos fijos?? es decir, si la entrevista (o lo que
  sea) no sera en alguno de los horarios disponibles del calendario, que tal si es a las 12:15 por ejemplo? 2. Veo que en la bandeja en la pregunta de ?Como fue tu entrevista? despues de clickar en la opcion
  de: "Se hizo" pregunta: "Que sigue con brenda?" y solo hay dos opciones, descartar y avanzar, pero que pasa si no es ninguna de las dos, que pasa si se va a mantener en ese estado mientras otras cosas pasen..»
- L6 (parent) Both were gaps of the drawing: S1.1, S1.2, S5.1 and S5.2, drawn again in 01 to 05 and 09. Schedule with 01; the week of 02 stays for moving one that exists.
- L7 (user, 2026-12-27, verbatim, on «Cuánto dura»): «Bien, y de nuevo aqui: [captura] y si dura mas?? por lo demas, me gusta mucho.» → S1.3. The parent looked for the same mistake in the rest
  of the form and found one more, who can be invited: S1.4. Rule for the build: a list of shortcuts always has a way to write another value.
- L8 (parent) The drawings are approved («por lo demas, me gusta mucho»). The user did not answer whether the calendar also holds calls and meetings: it starts with interviews only.
- L9 (parent) The drawing 06 said that the client's invitation carries the full name of the candidate. That contradicts D8 of the first delivery, approved by the user: corrected in S3.1.
- L10 (parent) The reminders do not use `notifications/schedule` (every 15 minutes, by day) but an outbox with its own hour, like the client's emails: half an hour before is exact.
- L11 (parent) The worker's half of T3 said «completed» with a calendar that always answered empty, no names, database errors ignored and no test of permissions. The parent rewrote it. Rule: a report is read
  against the contract, not against its own tests.
- L12 (parent) Fixed while building: writing the missing link of a video call asks nobody to confirm again (E8); «Por agendar» forgets an approval after 30 days or when the candidate is moved on.
- L13 (parent) T3 evidence: external review approved (four notes, none blocking), independent verification with nothing to correct, backend unit and integration suites. The integration suite found one more
  pinned count of audit types; it was corrected and the audit and interview tests rerun. For slice 2: `told` becomes real and gates `TakeBack`; give the union of «Por agendar» an explicit order.
- L14 (parent) T4: both workers said «complete» with green tests. The outbox never sent a reminder scheduled more than three days ahead, did not tell whoever was taken out, forgot whoever was added without
  moving the hour, lost the second nudge and let old links die when the interview moved later. The letters had an answer that could not be pressed and nothing of the drawing. Both rewritten, a test for each.
- L15 (parent) Found on the way, already in staging: a vacancy called «¡Urgente!!» broke the emails to the client (reminder, new link, reply), because `!!` and `**` are the marks of the style. Fixed with its test.
- L16 (parent) Departures from drawing 06, to tell the user: «hasta las 11:15» next to the duration; the first word of the name in the greeting; the row «entrevista.ics» is not drawn, the mail program shows it.
- L17 (user, 2026-12-27, after using the page in the demo) «Me encanta lo que veo en la demo.»
- L18 (parent) T5: departures from drawing 07, told to the user: «Otro día» beside the six days; after saying no they read what they said and can still say yes; leaving the process does not cancel the interview, the
  recruiter does (S8). A page left open asks again when they come back to it, so nobody confirms an hour that moved.
- L19 (parent) T6: departures from drawings 01 to 05, told to the user: taken hours are crossed out and can be chosen (S1.2); the weekend shows only when it has something or is today; an interview that changes also takes
  or loses guests; on a phone there are arrows for the week. The address of the client and the phone of the candidate are not filled in: the API does not give them here.
- L20 (parent) «Agendar entrevista» finds any active candidate through its own search: the talent base may be restricted by the owner and does not say in which process somebody is.
- L21 (user, 2026-12-27, after using the calendar in the demo) «Me encanta hermano, lo unico que le agregaria es la capacidad para cambiar el calendario a la fecha que yo quiera de forma mas rapida, como pasa con el
  calendar de shadcn (pero creo que lo podemos hacer mejor jeje) que pueda seleccionar el mes me sigues? incluso el Año para saltar rapidamente a los dias de ese mes, porque se vuelve tedioso ir mes por mes hasta el
  mes que quieres.. me sigues?» Done: the title of the month opens the twelve months of any year in the same place, with arrows beside it; on a phone it opens from the title of the week.
- L22 (parent) Slices 4 and 5: #138, #139 (calendar) live in staging; the user asked for a jump to any month and year and approved it («Me encanta hermano»). #140: the inbox API. Two rules decided while drawing it: «Detenidos» counts its 7 business days from the moment somebody says how the interview went, and what today's interview lacks is a matter of today. Whoever organizes an interview and comes to it is not asked to confirm.
- L23 (parent) Beyond the drawing 09: «Falta el enlace» is solved with one field in the inbox itself; «¿Qué sigue con…?» is the item of «Recordármelo antes»; the undo of a new interview is in the foot, because on a phone the bar covered «Siguiente pendiente»; the notice takes its own room on a phone.
- L24 (parent) T8 in three deliveries: #142 the API of the client's link (external review approved with one suggestion, independent verification of its six points without problems), the screens of that link, and
  scheduling from the board, the sheet and the inbox. Beyond the drawing 08: only what asks for an answer or is about to start is a card, the rest is one line, because eleven interviews pushed the candidates out of
  the screen. An interview shows in the portal 60 seconds after it is scheduled, as its email. Discarding offers to cancel the interview, unchecked: without it the inbox reminds them (E13).
- L25 (parent) Somebody with an interview to come is no longer «Lleva N días sin moverse» on the board, as in the inbox. The rule of «stalled» of the server did not change.
- L26 (user, 2026-12-27, after using the demo with everything) «Si, publicalo todo, me gusta, lo unico que me llamo la atencion es que no me gusta nada esta barra con tabs en la ficha del candidato, es muy larga y se sale
  del ancho completo del sheet, como lo arreglamos?» #140 to #144 merged and live in staging (e281a3e5). The sections of the sheet: #145, one row on a computer and rows of three on a phone, without counts.
- L27 (parent) Open: the calendar file with a real Gmail and Outlook in staging (S2), by the user, before it is used with real people; end-to-end tests of the interviews.
- L28 (parent) The end-to-end tests of L27 are #147, live in staging. Walking a replacement found that ending the process of a vacancy left its interviews standing: reminders kept leaving, the inbox said nothing and the API refused to cancel them. #149: they can be cancelled and answered for, never changed; the inbox tells them (`interview_left` with `process_finished`), and the board of a finished vacancy opens them.
- L29 (user, 2026-12-27, in staging) «Estoy intentando agregar el correo en "otra persona" y lo agrego, pero cuando abro de nuevo el panel de cambio, aparece asi [without the person].. y nunca me llego el correo a esa nueva persona que agregue.» What was written in «Otra persona» only counted after pressing «Agregar»: saving closed the form without it and without a word. Now whoever is written is invited, the foot says so before saving, and somebody half written stops it. RULE: saving never throws away what is written on the screen. The same mistake was in the send to the client (a new contact, which has its own «Agregar») and in the substates.
