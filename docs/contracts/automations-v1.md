# Automations v1

When something happens to a person in a column, they move on alone or PeopleFlow proposes it. Specification: `odd/tasks/automations.md` (S1 to S9).

Related: [process-locks-v1](process-locks-v1.md) — when needs are pending, `auto` behaves as `propose` (K5).

## 1. Decisions

| | Decision |
| --- | --- |
| A1 | A rule belongs to **a column and the line that leaves it**: at most one per column. It never names another column: it moves to the one that follows at that moment. |
| A2 | It answers to **something that happens while the person is in that column**. Arriving with it already done does nothing, and neither does moving: a rule cannot set off another one, so there are no loops. |
| A3 | **A rule moves a person out of a column once.** Taken back by hand, or left there on purpose, they do not move alone again by it. |
| A4 | What happened is written in the transaction where it happens, only if there is a rule waiting for it. A worker acts later, and **looks again before acting**. |
| A5 | It acts **10 seconds after the last time it happened**, so that a mark made by mistake can be taken back. After a client's yes, the 10 minutes of always. |
| A6 | No rule discards, hires or reaches Placement. If the next column is Placement, the rule «no aplica aquí». |
| A7 | The result of a psychometric test is never looked at: only that it finished. |
| A8 | The move is the ordinary one, made by the system (`board.MutateAsSystem`): same history, same delivery, same psychometric test on arriving. |
| A9 | The client's yes keeps the place it has: `client.auto_advance`, chosen in each send. On is «Pasa solo»; off is «Te lo propone», which the inbox already does (`to_move`). It is not stored twice. |
| A10 | The owner writes them in the template; whoever may configure a vacancy turns them off or changes their mode there. A vacancy does not invent new ones. |
| A11 | A notice goes to the responsible of the vacancy or to its whole team, never to one person by name: a template is of the company, and that person may not be able to open the vacancy. **Differs from drawing 01**, which offered a name. |

## 2. In a template

Two optional keys in each column. Absent means nothing: a template without rules is byte by byte the one of today, so `schema_version` stays 1 and pages and API can be published in any order.

```jsonc
{ "key": "screening", "name": "Screening", "checklist": true, /* … */
  "advance": { "when": "checklist_done", "mode": "auto" },          // "auto" | "propose"
  "notice":  { "to": "responsible", "text": "Revisa su perfil" } }  // "responsible" | "team"
```

| `when` | Column | What happens |
| --- | --- | --- |
| `answers_wanted` | `new`, with some question that has a wanted answer | somebody applies, and all of those are answered with any of their wanted answers |
| `checklist_done` | any with `checklist` | a person marks a criterion, and every required one is met |
| `test_finished` | any with `psychometric` | the test finishes |
| `interview_done` | an interview in the column (column-questions-v1 §3), or `purpose: client_interview` of before | «¿Cómo fue?» is answered «Sí se hizo» |

- `advance`: never in `placement`, nor in a column followed by `placement`. In a `client_approval` column it is refused (A9).
- `notice`: any column but `new`. `text`: 1 to 120.
- Refused with the `field` and its path: `columns[1].advance` is `not_applicable` when the column lacks what the rule waits for.

## 3. In a vacancy

The copy keeps both keys in `settings.columns[stage id]`, plus `off: true` when somebody turned it off there. A replacement carries them as the rest of the settings.

`GET /job-drafts/{id}/process-template` adds `automations`, in the order of the board:

```jsonc
{ "stage_id": "…", "stage_name": "Screening", "next_name": "Screening OK",
  "kind": "advance", "when": "checklist_done", "mode": "auto", "enabled": true, "applies": true }
```

The answer also has `version`, of the settings. A notice has `to` and `text` instead of `when` and `mode`. `applies: false` when what it waits for is no longer there, or the next column is Placement.

The client's yes is one more, with `when: client_approved`. For it, off and `propose` are the same (A9): it comes back as `propose`, always enabled.

Their no is another kind, `return` (`column-questions-v1.md` §1): it goes back instead of on, and it is only turned on and off.

`PUT /job-drafts/{id}/automations/{stage_id}/{advance|notice}` — `{ version, enabled, mode? }`, and it answers as the `GET`. Whoever may configure the vacancy, also when it is published; not when it is finished. Another version: 409 `process_settings_changed` with the current ones in `data.current`. One that the vacancy does not have: 404. It counts for what happens from then on, and leaves `VacancyAutomationAdjusted` in the audit.

## 4. What it did

```text
automation_runs  id, company_id, process_id, participation_id, stage_id, trigger, mode, due_at,
                 outcome (moved | proposed | skipped), reason, history_id, acted_at,
                 answered (accepted | dismissed | undone), answered_by, answered_at, created_at
```

- One **live** row per person, column and trigger (partial unique index over the ones that are waiting, moved or proposed): the same thing twice is one row. A `skipped` one lets it try again.
- The worker takes the ones due, oldest first, with the locks in the order of always (vacancy, process, participation).
- `skipped` says why: `already_moved`, `discarded`, `not_met`, `turned_off`, `not_applicable`, `vacancy_closed`. Nobody sees it as an error.
- It keeps ids and closed values only. No names, answers or results.

`checklist_done` needs the server to know what the page knows today: each criterion with its mark, else its automatic evaluation (`frontend/src/features/vacancy-checklist/evaluate.ts`). The server has the same evaluator (`checklist.Evaluate`), and **both run the same file of cases** in their tests, `checklist-evaluation-cases.json`. A checklist without anything required never finishes: its rule says `applies: false`. Only a mark sets it off, never a change of the profile: a person of the agency is always the last to look.

| | |
| --- | --- |
| `POST /job-drafts/{id}/automation-runs/{run_id}/accept` | moves a proposed one, as the person who presses. It moved meanwhile: 409 `automation_already_solved` |
| `POST /job-drafts/{id}/automation-runs/{run_id}/dismiss` | «Dejarla aquí»: not asked again (A3) |
| `POST /job-drafts/{id}/automation-runs/{run_id}/undo` | takes back a moved one, only if nothing happened to that person since: else 409 `automation_cannot_undo`. It does not take back an email, a test already sent, nor a delivery already counted |

All three: owner or recruiter who can open the vacancy, and 204. The same request twice answers the same. One that did nothing is a 404.

## 5. Where it is seen

- **Inbox**, `proposed:<run_id>`: while nothing else has happened to the person. `proposal: { run_id, trigger, next_stage: { id, name } }`. In «Por decidir». For an interview it takes the place of `interview_next`: one interview asks for one thing at a time. Once accepted it is in `done`, with `moved`.
- **Inbox**, `arrived:<vacancy_id>:<stage_id>`: who came into a column with a notice, all of them in one matter, with its `text`. In «Por decidir». It ends when they leave the column or with `POST /job-drafts/{id}/arrivals/done` `{ participation_ids }` (1 to 200; 204, and twice is once), which ends it for everybody it told. Postponed, the next one to come brings it back. Whoever has been there too long is only in `stalled`.
- An arrival is written when it happens (`automation_arrivals`), with the text that the column had then: turning a notice on tells nothing about whoever was already there.
- **Where the last mark was made**: the page looks 17 seconds after the last mark of somebody who meets everything required, if their column has that rule on. It reads the board again, and says what happened with «Deshacer», or asks right there what is proposed. Answering how an interview went says beforehand what the rule will do.
- **Notifications**: none, on purpose. The bell would say the same matter that is already in the inbox, with its count in the menu.
- **History**: the entry of the move has `automation: { run_id, trigger, can_undo }`, absent in any other. «Pasó en automático a …», with its reason and «Deshacer» while it can be undone.
- **Metrics**: a move of the system counts as any other. Nothing changes.

## 6. Order of building

1. Rules in the template, the copy and the vacancy (§2, §3). Nothing acts yet, and no page writes them.
2. The worker with `answers_wanted`, `test_finished` and `interview_done`, its undo and the history (§4).
3. The evaluator of the checklist on the server, and `checklist_done`.
4. `proposed` and `arrived` in the inbox (§5).
5. The map; then the configuration of a vacancy, the inbox and the history.

The map is last of what matters: until it is there nobody can write a rule, so each part can be published alone.
