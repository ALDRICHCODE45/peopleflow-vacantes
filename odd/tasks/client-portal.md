# Full client portal (delivery 6)

The client sees their vacancies, how each one goes, what was agreed, the documents and how long it takes, without anybody writing a report.
Status: APPROVED by the user on 2026-12-28 (L3). Nothing is built yet. Drawings in `design/client-portal/`; vision in `docs/product/vision-procesos-y-portal.md`.
Pains it removes (user's words): «nadie nunca lo mando» (the daily report); «cuanto dijo el cliente al principio??», and everybody looking for it in emails.

## Specs (proposed)

- S1 — The home of the portal says first the only thing the client has to do, then their open vacancies, then the covered ones with how long each took.
- S2 — A vacancy is the path of its process in the client's words: Buscando, Revisando, Contigo, Entrevista, Contratado. The columns of the agency are grouped by their key; their internal names are never shown.
- S3 — Whoever was not presented yet has no name, employer, contact nor exact dates: profession, range of years and catalog skills. Names and CV appear only when the recruiter presents them, as today.
- S4 — «Lo que acordamos»: the recruiter writes it, the client confirms it with one tap or says «No es así». A new one about the same thing replaces the one before, which stays readable with its date.
- S5 — Documents: the client sees only those marked as shared, and may upload theirs. Internal ones never appear.
- S6 — «Cuánto ha tardado»: the days that depended on the agency and the days waiting for the client's answer.
- S7 — What the client sees is chosen in the template and adjusted in each vacancy. That names and CV wait for the presentation cannot be changed.
- S8 — One email on Mondays, only if something changed. No email carries names of candidates. Confirming is done in the page, never by opening a link.
- S9 — Everything is deduced from what the recruiter already does: only the agreements are written.

## Questions for the user (answered, L3: the recommendations stand)

- Q1 — Is this what he imagines for the portal?
- Q2 — «Cuánto ha tardado» also says how long the client took to answer. Off by default, so that each agency decides. Agree?
- Q3 — Showing people without their data: on by default, or off until the owner turns it on? With very few people, somebody could be recognised by their profession.
- Q4 — May the client upload documents, or only see?

## What exists (map of 2026-12-28)

- The portal: entry by link, session, sends, candidate, questions and interviews. No vacancies, documents, times nor agreements.
- Counts, times, coverage and delivery dates are computed for members only; nothing answers to a client's session.
- Documents have no «shared with the client»; agreements do not exist, and changes of a published vacancy keep no history of their fields.

## Tasks (after approval)

- [ ] T1 | S1-S9 | contract
- [ ] T2 | S1-S3, S6 | API: vacancies of a contact and their path
- [ ] T3 | S4 | agreements, both sides
- [ ] T4 | S5 | shared documents
- [ ] T5 | S7 | what the client sees, in the template and the vacancy
- [ ] T6 | S1-S6 | pages of the portal
- [ ] T7 | S8 | the emails

## Log

- L1 (user, 2026-12-28) «Ahora no puedo hermano me iré a dormir, que puedes hacer mientras duermo??». He was told that the proposal of this delivery would be drawn, and that nothing would be built.
- L2 (parent) Drawings made: 01 to 07 in `design/client-portal/`. A lawyer still has to read the view without personal data (LFPDPPP art. 2, V) before production.
- L3 (user, 2026-12-28) «1. me gusta.. [...] por ahora doy el visto bueno de todo, el portal, las automatizaciones, etc..». He did not answer Q2-Q4 one by one, so what was recommended to him stands: the times off by default, people without their data off by default, and the client may upload documents.
