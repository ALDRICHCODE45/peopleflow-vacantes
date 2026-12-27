# Toasts

Better toasts for the whole app, on the primitive of Base UI that is already installed. Read until `## Log`.

## Specs

- S1 (user) «quisiera mejorar los toasts que hoy usa la aplicacion, estamos usando toasts que no están mal, pero para el nivel de ui que ya tiene peopleflow creo que pueden ser muy mejorables y personalizables»
- S2 (user) «aquí si no me pidas que escoja entre los dibujos, implementa el que mas recomiendes»
- S3 (parent) One door, `notifyActionResult`, and one host, `AppToaster`. Every notice shows its whole text at once, its action as a real button and an X always there. It waits while somebody reads it (pointer or keyboard), closes with Escape or by swiping, and never covers the bar of actions of the page or of a side panel.
- S4 (parent) The same key changes the notice in place, and an action that takes its time says so until it becomes its result. A notice about a person carries their initials.
- S5 (parent) No new library: Sileo goes away.

## Tasks

- T1 The host, the door, the styles and their tests (S3 to S5).
- T2 The messages about a person (S4), and the texts that repeated or contradicted themselves.
- T3 Rules, `design/system.md`, walk on a phone and a computer, light and dark, axe.

## Log

- L1 (user, 2026-12-27) «Bien, cuando despierte hablamos bien de ello, ahora ya tengo mucho sueño, pero antes de dormir recorde que me no te dije algo: quisiera mejorar los toasts que hoy usa la aplicacion, estamos usando toasts que no están mal, pero para el nivel de ui que ya tiene peopleflow creo que pueden ser muy mejorables y personalizables.. te dejo trabajando en ello, aquí si no me pidas que escoja entre los dibujos, implementa el que mas recomiendes»
- L2 (parent) «Personalizables» was read as: each notice adapts to what happened (its kind, whom it is about, its action), not as a setting for each user. To confirm with the user.
- L3 (parent) A notice of something going on («Subiendo…») was written and taken out: no screen needs it, their buttons and dialogs already say it.
- L4 (parent) Notices are all open, three at most. A pile that opens on hover would hide an error behind a later success, and a phone has no hover.
- L5 (parent) Walking them without connection showed «Actualizamos el tablero» over «No pudimos actualizar el tablero»: the title now says that the change could not be confirmed.
