# Interviews v1 (delivery 3)

Status: **agreed (2026-12-27)** for its behavior (`odd/tasks/interviews.md`, S1-S8); this document fixes how it is built.
Design: `design/interviews/`. Style follows `client-approval-v1.md` and `recruiter-inbox-v1.md`. Next migration: **00086**.

## One-screen summary

| Area | Decision |
| --- | --- |
| What it is | One time for one participation, with 1 to 10 guests. The interview lives in PeopleFlow; calendars hold a copy |
| Time | `starts_at` is an instant, `duration_minutes` 5 to 720. Any minute is valid; only the past is refused. Overlaps are told, never refused |
| Zone | Everything is said in `America/Mexico_City` («hora del centro de México»), as in the rest of the product. The calendar file carries UTC, so each calendar shows its own hour |
| Email | An outbox of its own with `due_at`, as `client_email_deliveries`: it is read every 5 seconds, so «30 minutes before» is exact enough. `notifications/schedule` runs every 15 minutes and by day: not used |
| Undo | Emails of a new interview wait 60 seconds. Taking it back before that sends nothing |
| Guest's link | One page for every guest, `/entrevista/{token}` → cookie → `/entrevista`, as `/evaluacion`. Opening it never answers |
| Calendar file | `text/calendar; method=REQUEST`, same `UID`, growing `SEQUENCE`; it lists only its own guest |
| After it | A question in the inbox. The answer never moves, discards or advances anybody |
| Names | An email or a calendar file to somebody who is not the candidate says only the candidate's first name (client-approval D8). The full name is behind the link |

## Decisions

| # | Spec | Decision |
| --- | --- | --- |
| E1 | S1 | Any recruiter who can open the vacancy may schedule, change, cancel and answer for an interview, as they move candidates. Same check and same codes as the board (`board.Mutate`) |
| E2 | S1 | Needs an active process and a participation that is not discarded. A paused vacancy still schedules. A participation may have several interviews, also at once |
| E3 | S1.4 | Guests: the candidate always; contacts of the vacancy's client; members of the company; anybody else by name and email. At most 10 |
| E4 | S1.4 | «Anybody else» is an open door to send emails with our name: at most 50 such guests per company and day, and the message of the recruiter is plain text |
| E5 | S2 | Addresses are read when each email is written, never stored in the outbox: company record of a manual candidate, account of an organic one, contact, member. Only «anybody else» stores its own |
| E6 | S2 | Somebody without an email cannot be told: the API says it (`guest_without_email`) and the screen says who, and lets the recruiter schedule without telling them |
| E7 | S2, L3 | The buttons of the email open the page with that answer ready to confirm. Only the `POST` of the page answers |
| E8 | S7 | A change of day, hour, duration, way or place raises `sequence` and sends one «changed» email per guest. It also asks everybody again, except when only the link of a video call changed: that is news, and nobody has to confirm it. A change of the message alone sends nothing |
| E9 | S7 | Cancelling sends one email to whoever had been told, and nobody else |
| E10 | S4 | Day before: 09:00 of the day before, only if the interview was scheduled or changed before that moment. Half hour: `starts_at − 30 min`, only if that is still to come. Whoever said «No puedo» gets neither |
| E11 | S4 | Ten minutes before: an alarm in the calendar file, and a notice in the app for whom the interview belongs to and for the members invited. It travels in the count that the app already asks for (§6): no email, nothing stored |
| E12 | S5 | `outcome`: `took_place`, `no_show`, `to_reschedule`. It can be undone. `to_reschedule` closes this one and puts the candidate back in «Por agendar» |
| E13 | S8 | Discarding somebody with an interview to come asks in the same dialog whether to cancel it. Without an answer the interview stays and the inbox says it |
| E14 | S6 | An interview belongs to who scheduled it while they can open the vacancy, else to the active responsible, else to the owners: the rule of the inbox (C1). The calendar shows what belongs to me and where I am invited |
| E15 | — | A video call without a link is allowed. The inbox asks for it from the day before; the half hour email then says that the link is on its way |

## 1. Data model

```text
interviews              id (from the browser: idempotency), company_id, vacancy_id, participation_id, scheduled_by,
                        starts_at, duration_minutes, mode (video|in_person|phone), place ≤ 500 null, message ≤ 1000 null,
                        status (scheduled|cancelled), cancel_message ≤ 500 null, cancelled_by, cancelled_at,
                        outcome null, outcome_by, outcome_at, sequence int, version bigint, content_hash, created_at, updated_at
interview_guests        id, interview_id, kind (candidate|contact|member|other), contact_id null, user_id null,
                        name null, email null (both only for `other`),
                        response (pending|confirmed|declined), responded_at, note ≤ 500 null, can_days date[] , can_part (morning|afternoon|any) null,
                        leaves_process bool, removed_at null
interview_links         id, guest_id, token_sha256 unique, created_at (how long it works is read from the interview)
interview_emails        id (also the Message-ID), interview_id, guest_id, kind, sequence, said_starts_at (the hour it said, to cross it out later), dedupe_key unique, status, skip_reason,
                        due_at, lease_until, attempts, provider_message_id, sent_at, created_at
```

- Every table is scoped by `company_id` directly or through `interviews`. `CHECK`s hold the ranges and that each `kind` of guest has exactly its own columns.
- `interview_emails.kind`: `invitation`, `changed`, `cancelled`, `day_before`, `soon`, `nudge`. `dedupe_key` = interview, guest, kind, sequence; for `nudge`, the day instead; one `cancelled` per guest.
- «Told» is said of a guest: an `invitation`, a `changed` or a `nudge` of theirs was sent, or is being sent right now.
- `skip_reason`: `cancelled`, `changed`, `declined`, `removed`, `no_address`, `suppressed`, `answered`, `too_late`, `recipient_gone`.
- Purge, with the clean-up that already runs every hour: links 30 days after the interview, emails after 180 days (never before the interview is 30 days past), name and email of `other` 180 days after the interview.

## 2. Recruiter's endpoints

All under `requireRecruiter`; a stakeholder gets `403`. Errors keep the envelope and the codes of the board; new ones are named here.

| Route | What |
| --- | --- |
| `POST /v2/me/company/job-drafts/{vacancy}/interviews` | `{id, participation_id, starts_at, duration_minutes, mode, place?, message?, guests: {contact_ids[], user_ids[], others: [{name, email}]}}` → `201`. The same `id` with the same content → the same answer; with another → `409 interview_exists`. `tell_without_email: true` accepts that somebody has no email; without it, `409 guest_without_email` with `data.guests` |
| `PATCH …/interviews/{id}` | The same fields and `version` → `200`. `409 interview_changed` with `data.current`, the interview as it is now; `409 interview_closed` once it started, was cancelled or answered |
| `DELETE …/interviews/{id}` | Takes back one that has told nobody yet → `204`; later → `409 interview_already_told` |
| `POST …/interviews/{id}/cancel` | `{version, message?}` → `200` |
| `PUT …/interviews/{id}/outcome` | `{version, outcome}`; `outcome: null` undoes it → `200`. Only once it has started: `409 interview_not_started` |
| `POST …/interviews/{id}/nudge` | `{guest_id}` → `202`. One a day per guest, and none while the invitation is about to leave: `409 already_reminded` |
| `GET …/job-drafts/{vacancy}/interviews?participation_id=` | Those of one candidate, newest first. Without `participation_id`, those of the vacancy that are to come or that nobody has said how they went, the oldest first: what its board shows |
| `GET /v2/me/company/interviews?from=&to=` | At most 45 days → `{items, to_schedule, now, me}` |
| `GET /v2/me/company/interviews/candidates?q=` | Who can be invited: `{items: [{vacancy, client, candidate}]}`, at most 20 active candidates of the vacancies they may open, by name or vacancy, without accents; the last to apply first |

`Interview` = `{id, vacancy: {id, title}, client: {…}|null, candidate: {participation_id, full_name, active}, starts_at, duration_minutes, mode, place, message, status, outcome, sequence, version, mine, guests: [{id, kind, contact_id, user_id, me, name, email, response, responded_at, note, can_days, can_part, leaves_process, told}], scheduled_by_name, can: {change, cancel, outcome}}`.
A discarded candidate is refused with `409 candidate_discarded`; the interview they already had can only be cancelled. Overlaps are computed by the page from what the calendar already has: they are a hint, not a rule.

**`to_schedule`** — `{vacancy, client, candidate, reason, client_days, client_note, since}`. Somebody waits for a time while they are active in an open vacancy, and

- `approved`: the client approved them in the last 30 days, no interview was scheduled since (a cancelled one does not count), and they changed stage at most once since: the approval's own move,
  or the one the recruiter made because of it. `client_days` are the batch's `availability_days` still to come; or
- `no_show`, `to_reschedule`: that is how their last interview went, and nobody moved them since; or
- `column`: the column where they are has an interview and they do not have it (column-questions-v1 §3.2). Then `with` (`recruiter`, `client`, `both`) and `stage` (`{id, name}`) say which; both are null for the other reasons.

Whose it is follows E14, with the sender of the batch or whoever scheduled as its author. Nothing is stored: moving the candidate on takes them out, so an agency that schedules by phone is not told for ever.

## 3. Guest's endpoints

Public, with the token in a header, the rate limits of the portal and the same answer for unknown and expired (`404 not_found`), also when the contact was turned off, the member left or the agency is not active. The header is `X-PF-Interview-Link`.
The link works until 24 hours after the interview ends, as many times as needed; a change of time does not break it.

| Route | What |
| --- | --- |
| `GET /v2/interview` | What this guest may see: agency, recruiter's name, vacancy title, client's name, when, how, place, message, their own answer, `state` (`open`, `cancelled`, `past`; for whoever was taken out it is `cancelled`, without place, message or people), `can_answer` (until it starts), and who else comes (names, no emails). For `other` guests the candidate is only a first name |
| `POST /v2/interview/confirm` | `{sequence}` → `200` with the same view; saying it again changes nothing. `409 interview_closed` once it started or was cancelled. An older `sequence` → `409 interview_changed`: nobody confirms an hour that no longer exists |
| `POST /v2/interview/decline` | `{sequence, days: [], part?, note?, leaves_process?}` → `200`. Only `sequence` is required; up to 14 days, from today to 180 days ahead |
| `GET /v2/interview/calendar` | The `.ics` of this guest; `409 interview_closed` when there is nothing to attend |

`leaves_process` only for the candidate, and it moves nobody (S8): it is told to the recruiter.
The page is `(public)/entrevista`. `[token]/route.ts` moves the secret to a cookie and redirects with a **relative** `Location` to `/entrevista?enlace={link id}&respuesta=si|no`; `noindex`, `no-store`.
There is one `HttpOnly` cookie per link, `pf_entrevista_{link id}`, limited to `/entrevista`: two interviews open in two tabs never answer for each other. The link id is a digest and opens nothing.
`respuesta` only chooses the first screen, and leaves the address once they answer. The browser asks to `/entrevista/api/{link id}/{now|confirm|decline|calendar}`, relayed with the secret in the header.

## 4. Emails

| Kind | When | To |
| --- | --- | --- |
| `invitation` | 60 s after scheduling | everybody told |
| `changed` | 60 s after a change (E8) | who had been told, unless they declined and are not asked again; who had not gets `invitation`; whoever is removed gets `cancelled` |
| `cancelled` | at once | whoever had been told |
| `day_before` | 09:00 of the day before, never on the day itself | whoever has not declined; asks for the answer if it is missing |
| `soon` | 30 min before | whoever has not declined; one button: the link, the map, or who calls and to which number |
| `nudge` | when the recruiter asks | one guest without an answer |

Signed by the recruiter with the agency's logo and `Reply-To` their address, through `ClientRenderer` and the same sender. Before sending, the row is checked against the
interview: cancelled, changed (`sequence`), declined, removed or late → skipped with its reason. `invitation`, `changed` and `cancelled` carry the calendar file.

Whoever scheduled and then left the agency signs no more: «Tu reclutador», without `Reply-To`.

**Calendar file.** `BuildRaw` gains one optional part, `text/calendar; charset=utf-8; method=REQUEST|CANCEL` inside `multipart/alternative`; without it the bytes of today's emails do not change (pinned by a test).
`UID` = `interview-{id}@{sender domain}`, `SEQUENCE` = the seconds between the interview and the email being queued, so that every file is newer than the one before, also for somebody taken out and invited again, UTC times, `ORGANIZER` = the recruiter, one `ATTENDEE` with `RSVP=FALSE`, `VALARM` 10 minutes before, text escaped and folded as RFC 5545 asks.
**To check in staging with a real Gmail and a real Outlook, before the pages are published:** that a change moves the same event, that a cancellation removes it, and what their own «Sí / No» buttons do.

## 5. Audit

`InterviewScheduled`, `InterviewChanged`, `InterviewCancelled` (also one taken back), `InterviewOutcomeRecorded`, `InterviewAnswered` (slice 2) (actor: candidate, client contact, member or system). Ids, enums and instants; never a name, an address, a place or a note.

## 6. Inbox and notice

New type `interview` («Entrevistas»), id `{kind}:{interview id}`. An interview asks for one thing at a time, the first that applies; each closes itself when the fact happens, and `Posponer` works as in the rest:

| Kind | Appears | Closes |
| --- | --- | --- |
| `interview_how` | when it ends, without an outcome | any outcome, or somebody moved, discarded or interviewed them again after it |
| `interview_left` | it is still to come and the candidate is out of the process (E13), or the process of the vacancy ended (`interview.process_finished`) | cancelled, or it ends |
| `interview_declined` | somebody said «No puedo» | changed or cancelled |
| `interview_no_link` | 24 h before, a video call without a link | the link is written, or it starts |
| `interview_unconfirmed` | 24 h before, somebody without an answer, other than whoever reads | they answer, or it starts |
| `interview_next` | only for whoever asked for it («Recordármelo antes», S5.2), on the day they chose | somebody moved, discarded or interviewed them again |

- Whose it is: E14. `at` is when it ended, when they declined, 24 h before it (or midnight of its day, or when it was scheduled, whichever is later), or the day chosen.
- The item brings `interview: {id, starts_at, duration_minutes, mode, place, guests: [{name, kind, response, responded_at, note, me}]}`; null in every other type. `types` gains `interview`. `q=` also finds who comes.
- A finished process shows nothing else of its interviews. They can still be cancelled and answered for (`outcome`), never changed: `candidate.active` is false in them.
- `interview_next` is born by postponing it: `PUT inbox/interview_next:{interview id}/snooze` once the outcome is `took_place`. Bringing it back shows it now.
- Whoever has an interview to come, or one that nobody has said how it went, is not `stalled`; nor are they until 7 business days, or the limit of their column (process-templates-v1 §5), after somebody said it (S5.2). The badge of the board keeps counting the days in the stage.
- «Hechos» shows the answered ones for 14 days: kind `interview_how`, `done.result` = the outcome.

`GET inbox/count` gains `next_interview: {id, vacancy_id, candidate_name, starts_at, mode, place}|null`: the next one that starts within 15 minutes, that belongs to them or where they are invited and have not said no, also when they cannot open the vacancy. The app shows the notice at ten.
The pages ignore a key and count a kind that they do not know (`odd/tasks/tolerant-reads.md`), so the API may go first.

## 7. In the client's portal

Behind the session of the portal (`X-PF-Portal-Session`, client-approval-v1 §6): a contact sees and answers their own interviews without looking for the email. `interviews/guest` serves it with the same reads and rules as the link; `cmd/api` joins the two.

| Request | Answer |
| --- | --- |
| `GET /v2/portal/interviews` | `{items: [{id, submission_id\|null, batch_id\|null, …the interview of §3}]}`: where they are invited, to come or going on, the nearest first, at most 50. One appears 60 seconds after they were invited, as its email |
| `POST /v2/portal/interviews/{id}/confirm` | §3 `confirm`. 200 with the same item |
| `POST /v2/portal/interviews/{id}/decline` | §3 `decline` |

- `submission_id` is the last send of that candidate that this contact received and was not withdrawn: from there the page opens the profile. Null when they only know the candidate from the interview.
- 404 `not_found` for an interview that is not theirs, or that they were taken out of. The other codes are those of §3. A contact who only looks (`can_decide: false`) answers too: it is their time.
- Cancelled, answered for (`outcome`) and finished ones leave the list. Whoever holds the email still reads there that it was cancelled.

## 8. Slices

Each one is a pull request or a short chain, green, walked in the demo before the pages that use it are published.

1. **API, without emails**: migration 00086, `internal/features/interviews`, the recruiter's endpoints, audit. Nothing uses it yet.
2. **Emails and guest**: calendar part in `BuildRaw`, outbox, links, guest's endpoints, reminders.
3. **Guest's page**: `/entrevista`, on a phone first.
4. **Calendar and form**: `/empresa/calendario`, schedule, change, cancel, outcome.
5. **Inbox and notice**: four kinds, the notice ten minutes before.
6. **Where it starts and where it is seen**: «Agendar» from the inbox, the card and the sheet; the client's portal; the discard dialog.

## 9. Not in this version

Google Calendar and Outlook connected to the account; creating the video call; several times for the candidate to choose; calls and meetings that are not interviews; repeated or panel interviews; reminders by WhatsApp or SMS; a zone per company.
