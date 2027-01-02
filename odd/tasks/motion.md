# The interface moves with sense

Branch `feat/motion`. He reviews it in the morning in a production build: **nothing is merged before his yes**. Sources: the reel of `ideas/ui-motion` (memory 18371), Emil Kowalski's guides (emilkowal.ski, `emilkowalski/skills`), the View Transitions guides of React, Next and MDN.

## Specs

- **S1** «hicieras un recorrido por toda la aplicacion para mejorar la ux con el reel que te pase [...] no te quedes solo con ese reel, investiga mucho mas de eso y patrones similares o mejores y aplicalos».
- **S2** The reel: crossfade between tabs without a cut; the title of a card travels to the view it opens; in a dock the icon near the cursor grows softly; what is around is blurred so that the important thing stands out.
- **S3** Every movement has one reason: answer to the touch, say where something comes from, make a change legible, or avoid a jump. What is done a hundred times a day barely moves; what is started with the keyboard does not.
- **S4** Nothing waits for an animation: the thing is usable at once, under 300 ms (panels a little more). Only `transform` and `opacity`, no library. With reduced motion everything stays still.
- **S5** It lives in shared pieces, so a new screen has it without asking: `src/components/motion/` and the tokens of `globals.css`.

## Tasks

- [x] T1 Tokens, press of the buttons, floating lists from their button, windows and panels, blur behind.
- [x] T2 Tabs and segmented controls: the mark travels and the content crosses.
- [x] T3 Changing page: the menu answers at once and the page comes in softly.
- [x] T4 The title that travels (candidate, vacancy, client).
- [x] T5 Lists that settle (board, inbox, notifications, columns, steps) and things that unfold.
- [x] T6 Counters, bars and charts.
- [x] T7 The dock of the map.
- [x] T8 Walk of the whole app, `design/system.md`, build for him.

## Log

- **L1** (2027-01-01, verbatim) «mientras duermo me gustaria que hicieras un recorrido por toda la aplicacion para mejorar la ux con el reel que te pase (bueno, el texto del reel que te pase), pero no te quedes solo con ese reel, investiga mucho mas de eso y patrones similares o mejores y aplicalos, manana cuando me despierte me dices como fue todo, que se hizo y lo reviso, sale?»
- **L2** (2027-01-02) Filmed slowly and looked at, each movement at a time (`lab3/mov.mjs`), and used at its real speed (`lab3/mov_uso.mjs`, `lab3/rap.mjs`). Found and fixed: the name of the vacancy and the count of the bell blinked between pages; who was moved flew to where the column was before the board slid; two quick tabs could be applied in the wrong order; the piece of the dock got over its neighbours; from the table of talent nothing travelled.
- **L3** At rest, 30 pages in two sizes look the same as the published build (`lab3/igual.mjs`).
- **L4** Found on the way, older than this and published apart (#202): changing page fast left Métricas with an error.
- **L5** Left still on purpose: the bars of the dashboard, the order of the filter questions and of the sections of the site (they have their own drag), anything with the keyboard, numbers that count up from zero, pages that slide, and sounds.
- **L6** Slices: the branch is one behaviour in small commits, over the 400 lines; it goes as one pull request after his yes, because its pieces are used by every screen at once.
- **L7** (user, 2027-01-02) «Me encanta, adelante con los pasos recomendados.» Published with #203.
