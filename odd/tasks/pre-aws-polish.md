# Pre-AWS polish: sticky toast, «ya te postulaste», application flow redesign

Problems the user found while testing the production preview, to fix before the AWS phase. Branch
`fix/pre-aws-polish` (from main).

## Specs

- **S1** Sticky toast, verbatim (L1): «en la parte inferior derecha, aparece una notificacion: "La vacante esta
  publicada" y te lo paso porque esa notificaicon NUNCA se quito, llevaba esa notificacion mas de 10 minutos y no se
  quitaba, hay que revisar eso porque ahora que recuerdo, ese error ya tiene bastante» → toasts dismiss on their own
  (and can be closed); find why this one never does.
- **S2** Already applied, verbatim (L1): «estando en el perfil del candidato, yo ya estoy postulado a esta vacante, y el
  estado es "En proceso" y cuando entro de nuevo al detalle de la vacante, me sigue apareciendo "Postularme" pero
  realmente ya me postule, deberia decirme que ya me postule, me sigues (la mejor manera de ponerlo, no lo se pero hay
  que ponerlo)» → the vacancy detail shows that the candidate already applied (and its status) instead of
  «Postularme», with a way to see the application.
- **S3** Application flow UI, verbatim (L1): «la UI del proceso de postulacion se me hace malisimaa, parece que la hicimos
  al apuro, hay que hacerla bien hermano..» → redesign of /vacantes/[jobId]/postular (Datos → CV → Preguntas →
  Resumen), design directions first.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| P1 | S1 | Diagnose and fix the sticky toast | |
| P2 | S2 | «Ya te postulaste» state on the vacancy detail (and wherever «Postularme» shows) | |
| P3 | S3 | Application flow design directions (`design/application-flow/`), then implementation | |

## Log

- **L1** (2026-11-28) User, verbatim: «Bien hermano, todo funciona muy bien, lo probe todo y la verdad es que muy bien,
  felicidades. ahora, antes de pasar a AWS, quisiera atacar ciertas problematicas que he encontrado en el sistema y
  que quisiera tener arregladas antes de pasar a AWs. la primera: si te fijas en la imagen, en la parte inferior
  derecha, aparece una notificacion: "La vacante esta publicada" y te lo paso porque esa notificaicon NUNCA se quito,
  llevaba esa notificacion mas de 10 minutos y no se quitaba, hay que revisar eso porque ahora que recuerdo, ese error
  ya tiene bastante, solamente que no te lo habia comentado. otra cosa: estando en el perfil del candidato, yo ya
  estoy postulado a esta vacante, y el estado es "En proceso" y cuando entro de nuevo al detalle de la vacante, me
  sigue apareciendo "Postularme" pero realmente ya me postule, deberia decirme que ya me postule, me sigues (la mejor
  manera de ponerlo, no lo se pero hay que ponerlo). y otra cosa: la UI del proceso de postulacion se me hace
  malisimaa, parece que la hicimos al apuro, hay que hacerla bien hermano..» Screenshots: /empresa/equipo with a red
  «La vacante está publicada» toast bottom-right; candidate on /vacantes/01a13ce2…/ (Software Developer, Trust People
  Company) still showing «Postularme»; /vacantes/01a13ce2…/postular with a plain «Postularme» header, «Datos → CV →
  Preguntas → Resumen» text stepper, a thin progress bar and a «Datos» card with name and email.
