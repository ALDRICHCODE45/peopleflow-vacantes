# The interface moves with sense

Branch `feat/motion`. He reviews it in the morning in a production build: **nothing is merged before his yes**. Sources: the reel of `ideas/ui-motion` (memory 18371), Emil Kowalski's guides (emilkowal.ski, `emilkowalski/skills`), the View Transitions guides of React, Next and MDN.

## Specs

- **S1** «hicieras un recorrido por toda la aplicacion para mejorar la ux con el reel que te pase [...] no te quedes solo con ese reel, investiga mucho mas de eso y patrones similares o mejores y aplicalos».
- **S2** The reel: crossfade between tabs without a cut; the title of a card travels to the view it opens; in a dock the icon near the cursor grows softly; what is around is blurred so that the important thing stands out.
- **S3** Every movement has one reason: answer to the touch, say where something comes from, make a change legible, or avoid a jump. What is done a hundred times a day barely moves; what is started with the keyboard does not.
- **S4** Nothing waits for an animation: the thing is usable at once, under 300 ms (panels a little more). Only `transform` and `opacity`, no library. With reduced motion everything stays still.
- **S5** It lives in shared pieces, so a new screen has it without asking: `src/components/motion/` and the tokens of `globals.css`.

## Tasks

- [ ] T1 Tokens, press of the buttons, floating lists from their button, windows and panels, blur behind.
- [ ] T2 Tabs and segmented controls: the mark travels and the content crosses.
- [ ] T3 Changing page: the menu answers at once and the page comes in softly.
- [ ] T4 The title that travels (candidate, vacancy, client).
- [ ] T5 Lists that settle (board, inbox, notifications, columns, steps) and things that unfold.
- [ ] T6 Counters, bars and charts.
- [ ] T7 The dock of the map.
- [ ] T8 Walk of the whole app, `design/system.md`, build for him.

## Log

- **L1** (2027-01-01, verbatim) «mientras duermo me gustaria que hicieras un recorrido por toda la aplicacion para mejorar la ux con el reel que te pase (bueno, el texto del reel que te pase), pero no te quedes solo con ese reel, investiga mucho mas de eso y patrones similares o mejores y aplicalos, manana cuando me despierte me dices como fue todo, que se hizo y lo reviso, sale?»
