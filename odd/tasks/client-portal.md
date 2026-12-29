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

## Tasks

- [x] T1 | S1-S9 | contract `docs/contracts/client-portal-v1.md`
- [x] T2 | S1-S3, S6, S7 | API 1: who sees each vacancy, `client.portal`, home and vacancy | commit d49037c0, one slice: the setting and the reading prove each other
- [ ] T3 | S1-S3, S6, S7 | pages: home, vacancy, and «Lo que ve tu cliente» in the template and the vacancy
- [ ] T4 | S4 | agreements: API, both pages, inbox and email
- [ ] T5 | S5 | shared documents, both sides
- [ ] T6 | S8 | the summary of Mondays

## Log

- L1 (user, 2026-12-28) «Ahora no puedo hermano me iré a dormir, que puedes hacer mientras duermo??». He was told that the proposal of this delivery would be drawn, and that nothing would be built.
- L2 (parent) Drawings made: 01 to 07 in `design/client-portal/`. A lawyer still has to read the view without personal data (LFPDPPP art. 2, V) before production.
- L3 (user, 2026-12-28) «1. me gusta.. [...] por ahora doy el visto bueno de todo, el portal, las automatizaciones, etc..». He did not answer Q2-Q4 one by one, so what was recommended to him stands: the times off by default, people without their data off by default, and the client may upload documents.
- L4 (parent, 2026-12-28) Contract written. Not in the drawings, to tell the user: a contact sees a vacancy only when somebody shares it with them (a client may have a confidential one); with fewer than 3 people in a stop only the number is said; and an agreement counts until the new one is confirmed.
- L5 (parent, 2026-12-28) The first draft of T2 by a worker was not kept: it put the setting outside `client`, failed in a vacancy without its own columns, took «Contigo» from the column and not from the send, showed the title that had been sent of people without their data, asked once per vacancy and hid errors. The reading was written again (`clientportal/vacancies.go`) and the setting was corrected by another worker. Found on the way: internal areas are requesters with contacts too, so the portal is also theirs.
- L6 (parent, 2026-12-28) Open for T3: somebody added by hand has no way in until an email brings them a link (they arrive with T4 and T6). The page must say it, or give the recruiter a link to send.
- L7 (parent, 2026-12-28) T2 checked by an independent verifier: the eleven rules met. Two conditions had no test (a send that was withdrawn, a guest of another client): added, and each test fails without its condition.
- L8 (parent, 2026-12-28) T2 is #167 (`d140673d`), in staging. T3 built on `feat/portal-pages`: `/portal/vacantes` is where the client comes back to, `/portal/vacantes/{id}` one vacancy, the section «Lo que ve tu cliente» in the configuration of a vacancy (`features/client-view`) and its panel in the template, inside «Lo que pasa con tu cliente». Different from the drawings, to tell the user: «A quiénes te presentamos» in each vacancy, so that a page is never empty and every answer has a way back (`GET /v2/portal/batches` says now the vacancy); the preview beside the switches of 06 is not there; agreements and documents say «Muy pronto». A contact added by hand is told as «Todavía no entra. Su enlace le llega con los candidatos que le mandes» (L6), until T4 brings a link.
