# How long it takes to deliver a vacancy

Branch `feat/delivery-time`. Contract `docs/contracts/delivery-time-v1.md`. Drawing `design/delivery-time` (approved). After `odd/tasks/process-report.md`; then the report of clients and areas.

## Specs

- **S1** «cuanto tiempo tardan los reclutadores en entregar la vacante, No necesariamente en que que el candidato llegue a placement, si no en que cuente como entregado para el reclutador».
- **S2** «cuanto tardan en promedio, que tipo de vacante tardan mas, quien tarda menos, quien mas».
- **S3** «gradfica de aumento de tiempo o de disminucion del tiempo de entrega, comparacion de "reclutadores" fechas personalizdas».
- **S4** The drawing: each dot is a delivery and opens it; one or two people are compared in the chart; by area, level, template or client; where the time goes; what is not delivered yet.
- **S5** It works on a phone and in dark. To download.

## Tasks

- [x] T1 (S1-S4) API: `GET …/metrics/delivery-time`, tests first. In staging: #198 `b04d4477`.
- [x] T2 (S1-S5) Page `/empresa/metricas/entregas`, and its door from Métricas.
- [ ] T3 Walk in a production build with people in it (done), his yes, staging.

## Log

- **L1** (2027-01-01, verbatim) «un dato que yo se que es muy importante es cuanto tiempo tardan los reclutadores en entregar la vacante, No necesariamente en que que el candidato llegue a placement, si no en que cuente como entregado para el reclutador, y evidentemente todos los datos que vivan al rededor de eso, cuanto tardan en promedio, que tipo de vacante tardan mas, quien tarda menos, quien mas, gradfica de aumento de tiempo o de disminucion del tiempo de entrega, comparacion de "reclutadores" fechas personalizdas, etc..»
- **L2** (2027-01-01, verbatim, about the drawing) «2. Me gusta mucho.»
- **L3** (2027-01-02, evidence) T1: each rule has a unit test checked by breaking the code; `TestDeliveryTimeReport` over Postgres (a week paused, other company, recruiter 403). The calendar leaves out holidays. «Mediana a la meta» of a recruiter stays as it was: by commitment date and with paused days; tell him.
- **L4** (2027-01-01, evidence) T2 walked in a production build with the deliveries of the drawing: mouse, arrows, a finger, 390 to 1960 px, dark, owner, stakeholder and recruiter. Found by using it and fixed: the dots of the people were not drawn; the opened delivery broke in two lines; half a day was painted orange; who chose somebody below did not see the chart («Ver en la gráfica»); holes beside short cards. Against the drawing: four waiting instead of three; with one recruiter chosen the list of people goes away; twelve months unless dates are chosen.
