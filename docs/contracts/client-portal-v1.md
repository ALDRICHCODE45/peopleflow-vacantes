# Client portal v1 (delivery 6)

The client sees how their vacancies go, what was agreed and the documents, without anybody writing a report. Specification: `odd/tasks/client-portal.md` (S1 to S9). It extends `client-approval-v1.md`: same links, same session, same limits (§6).

## 1. Decisions

| | Decision |
| --- | --- |
| P1 | **Nobody sees a vacancy until somebody shares it with them.** A contact sees the vacancies where they were added: by receiving candidates, by being asked to confirm an agreement, or by hand. A client may have a confidential one, and not every contact must know. |
| P2 | Taking a contact out of a vacancy hides it from them. The candidates that they already received stay as today: that is withdrawn in its own place. |
| P3 | The path has five stops and **comes from facts, not from the names of the columns** (§3). The internal names, the substates and the notes never leave. |
| P4 | A name appears only if that person was presented to that client and was not withdrawn. The frozen name of the send is used, never the one of today. |
| P5 | Without their data (off by default): professional title without what follows a separator, range of years, and **only the skills that the vacancy asks for**. With fewer than 3 people in a stop, only the number. No dates, places, employers nor photographs. |
| P6 | Whoever the client said no to is not counted any more. |
| P7 | An agreement is confirmed by a contact who may decide. Once confirmed nobody edits it: another one about the same thing takes its place **when it is confirmed**, and until then the one before still counts. |
| P8 | Only documents of the vacancy may be shared, never those of a candidate. Each one is shared by hand. What the client uploads is always shared, and only the agency takes it away. |
| P9 | What the client sees is `client.portal` in the template and in the copy of the vacancy. A vacancy from before has none: it shows nothing new until somebody turns it on. |
| P10 | The days are natural and counted by the server. «Esperando tu respuesta» are the days in which some candidate was waiting for them. |
| P11 | One email on Mondays at 9:00, Mexico City, only if something changed for that contact. No email names candidates, nor says what an agreement about money says. |
| P12 | Opening a link never confirms anything: mail filters open every link. |

## 2. What the client sees

```jsonc
"client": { /* … */ "portal": { "progress": true, "people": false, "agreements": true, "documents": true, "times": false } }
```

- Optional in a definition, and absent is these values: a template without it is byte by byte the one of today, so `schema_version` stays 1. The copy writes it always.
- `people` needs `progress`. Turning `progress` off turns `people` off.
- `GET /job-drafts/{id}/process-template` brings it in `settings.client.portal`, absent in a vacancy from before.
- `PUT /job-drafts/{id}/client-view` — `{ version, progress, people, agreements, documents, times }`, by whoever configures the vacancy. Another version: 409 `process_settings_changed`.

## 3. The path

Each active person is in one stop, the first that applies:

| Stop | Who |
| --- | --- |
| `hired` «Contratado» | in Placement |
| `with_you` «Contigo» | their last send to this client, of those not withdrawn, has no answer |
| `advancing` «Entrevista» | the client approved them, or their column is `client_interview` or `in_process` |
| `searching` «Buscando» | in `new` |
| `reviewing` «Revisando» | any other |

Rejected by the client and discarded: in none (P6); somebody who was hired anyway counts as hired. A vacancy paused or finished keeps its path.

The client of a vacancy is its requester, so an internal area has the same portal. If the requester changes, the contacts of the one before see nothing more of it.

## 4. Data

```text
vacancy_client_contacts  vacancy_id, contact_id  PK; company_id, added_by null (the system), added_at, removed_at null
client_agreements        id (from the browser), company_id, vacancy_id, client_id, topic, text 1..280, status,
                         asked_by, asked_at, decided_by_contact null, decided_at null, dispute 1..500 null, replaced_by null
                         -- unique (vacancy_id, topic) where status='waiting' and topic<>'other'; the same where 'confirmed'
client_access_links      purpose gains 'portal' and 'agreement'; batch_id null for them
placement_documents      shared_at null, shared_by null, uploaded_by_contact null   -- participation_id null whenever shared
```

- `topic`: `salary`, `schedule`, `requirements`, `openings`, `start_date`, `guarantee`, `other`. `status`: `waiting`, `confirmed`, `disputed`, `replaced`, `withdrawn`.
- The migration adds to each vacancy the contacts who already received candidates in it. Receiving candidates again shares it again with whoever had been taken out.
- Audit, with ids and closed values only: `ClientVacancyShared`, `ClientVacancyUnshared`, `ClientViewChanged`, `AgreementAsked`, `AgreementAnswered`, `AgreementWithdrawn`, `DocumentShared`, `DocumentUnshared`. The text of an agreement is never in it.

## 5. The portal

Behind the session of today. A vacancy that is not theirs, or of another company, is a 404.

| | |
| --- | --- |
| `GET /v2/portal/home` | `{ waiting: { people, batches: [{ id, vacancy_title, people, due_at }], agreements }, vacancies: [Vacancy], covered: [{ id, title, days }] }` |
| `GET /v2/portal/vacancies/{id}` | the same vacancy with its stops open, agreements, documents and times |
| `POST /v2/portal/agreements/{id}/confirm` · `/dispute` | `{ note }` in a dispute. 204; twice the same is once. Answered by another: 409 `agreement_already_answered`. Withdrawn: 409 `agreement_withdrawn`. Who may not decide: 403 |
| `GET /v2/portal/documents/{id}/file` | the current version of a shared one |
| `POST /v2/portal/vacancies/{id}/documents` | one file, the formats and size of `placement-vacancy-documents-v1` (D8); up to 20 by the client in each vacancy: 409 `document_limit_reached` |

```jsonc
// Vacancy
{ "id": "…", "title": "Coordinador de Logística", "openings": 1, "hired": 0, "since": "2026-12-08", "target_date": "2027-01-22",
  "contact": { "name": "Daniela Ríos", "email": "…" },               // the responsible; the email is the Reply-To of today
  "path": { "searching": 24, "reviewing": 6, "with_you": 3, "advancing": 1, "hired": 0 } }   // null when progress is off
```

- `hired` is null when progress is off. `covered` has the finished vacancies with everybody hired, the last 20, and only those that show their progress. One that finished without that is in no list, and still opens by its address. `waiting` has only what this contact received, in vacancies that are not finished.
- `stops` is null when progress is off. `with_you`, `advancing` and `hired` list `{ submission_id, batch_id, name, title, interview_at }` of who was presented: the rest are only in the number of the path. The two ids are null for a contact who did not receive that send, because they may not open it. `interview_at` is the next one where somebody of this client is invited, from the minute in which its invitation leaves.
- `searching` and `reviewing` list `{ title, years, skills[] }` only with `people` (P5), at most 12, in an order that changes every day and says nothing of who came first. Null when they are not shown, also with fewer than 3. The skills are at most 4, written as the vacancy asks for them.
- `years` is one of `0-1`, `1-3`, `3-5`, `5-8`, `8-10`, `10+`.
- `times`: `{ ours, yours }`, null when it is off. They add up to the days from the publication to today, or to its close. A send answered the same day took none.
- What is off is null and never an empty list: «nothing yet» and «not shown» are different things.

## 6. The recruiter

Under `/v2/me/company/job-drafts/{id}`, for whoever may work in the vacancy.

| | |
| --- | --- |
| `GET /client` | `{ contacts: [{ id, full_name, can_decide, sees, last_seen_at }], view, version, agreements: [Agreement] }` |
| `PUT /client/contacts/{contact}` | `{ sees }`. Only contacts of the client of that vacancy |
| `POST /agreements` | `{ id, topic, text }` → 201. It is asked to every contact who sees the vacancy and may decide; nobody: 409 `agreement_without_contact`. One waiting about the same thing is replaced |
| `DELETE /agreements/{agreement}` | only while it waits → 204 |
| `PUT /documents/{document}/sharing` | `{ shared }` → 200 |

- A dispute is a matter of the inbox, `agreement:<id>`, in «Por hacer», until a new one is asked or it is withdrawn. A confirmation is said in the history of the agreements and asks for nothing.
- A document that the client uploads is `client_document:<id>` in the inbox until somebody opens it or says «Hecho».

## 7. Emails

Same sender, queue and rules as `client-approval-v1` §8.

| | |
| --- | --- |
| `agreement` | «Confirma en qué quedaron». It says the topic and the text, except for `salary`, that is read in the page. One minute after it is asked; one reminder two days later |
| `summary` | «Así van tus {n} vacantes». What waits for them, and a line per vacancy with numbers. Its own unsubscribe |

## 8. Privacy

- `CLIENT_SUBMISSIONS_ENABLED` governs `people` too: off, it is never in an answer whatever the settings say.
- An integration test lists the exact keys of every answer of the portal, as the one of `client-approval-v1` §6.3.
- A lawyer still has to read P5 before production (LFPDPPP art. 2, V).

## 9. Order of building

1. Who sees each vacancy, `client.portal`, home and vacancy (API).
2. Their pages, and «Lo que ve tu cliente» in the template and in the vacancy.
3. Agreements: API, both pages, inbox and email.
4. Shared documents.
5. The summary of Mondays.
