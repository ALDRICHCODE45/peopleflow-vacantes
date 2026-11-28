// node design/application-flow/_src/build.mjs → writes the three artboards and design.json next to _src/.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { page } from "./shared.mjs";
import * as d1 from "./d1.mjs";
import * as d2 from "./d2.mjs";
import * as d3 from "./d3.mjs";

const out = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirs = [d1, d2, d3];
for (const d of dirs) writeFileSync(join(out, d.file), page({ title: d.title, file: d.file, states: d.states, render: d.render, extraCss: d.css }));

const design = {
  title: "Flujo de postulación · /vacantes/[jobId]/postular",
  brief: "P3 · S3 (odd/tasks/pre-aws-polish.md, L1: «la UI del proceso de postulacion se me hace malisimaa, parece que la hicimos al apuro»). Tres direcciones para rediseñar la postulación del candidato dentro del shell con barra lateral, con datos reales del código (wizard.tsx, cv-picker.tsx, model.ts, feedback.ts, country-gate.tsx): Datos de solo lectura desde la cuenta y el perfil con «Editar perfil», CV de la biblioteca (nombre, formato, peso, fecha, en uso) o subida con FileField (PDF o .docx, 5 MB, 10 CVs), preguntas de opción única (ChoiceList) y abiertas (contador, límite open_answer_max_length = 2000), todas obligatorias, revisión con «Editar» por sección y envío idempotente. Estados: Enviada, sin respuesta del servidor (Reintentar sin duplicar), vacante cerrada (vacancy_not_accepting_applications) y ya postulado (already_applied). Vacante: Software Developer · Trust People Company · $50,000 MXN quincenal neto · Remoto (México) · Tiempo completo; candidata Valeria Mendoza. Escritorio 1440 y teléfono 390 × 844 en cada estado, claro y oscuro (control «Oscuro»), interactivos (botones del artboard y del producto cambian de estado). Solo tokens de design/system.md; sin superficie oscura (formulario).",
  feature: "odd/tasks/pre-aws-polish.md",
  artboards: [
    { file: d1.file, title: d1.title + " · S3", tradeoff: "La más rápida de llenar y la más honesta sobre el tamaño de la tarea: todo cabe en una página (3 secciones), nada se esconde detrás de «Continuar», y el panel derecho es a la vez resumen, «Editar» por sección y el único «Enviar». El CV sugerido llega elegido, así que quien solo confirma termina en dos clics. A cambio la página es larga en el teléfono (la revisión pasa a una hoja inferior), los errores se descubren al final (resumen de errores con enlaces) y con muchas preguntas la página crecería sin pasos que la dividan.", width: 1440, height: 2100 },
    { file: d2.file, title: d2.title + " · S3", tradeoff: "La más cercana a lo que hay (mismos cuatro pasos y la misma lógica de validación por paso), así que es la más barata de construir, pero con un stepper real (nombre y estado de cada paso, pasos hechos navegables), una tarjeta por paso con encabezado y pie claros, la vista previa del CV elegido y la vacante siempre a la derecha con lo que ya elegiste. A cambio son cuatro pantallas para una tarea corta, el CV no se elige solo (como hoy, hay que tocarlo) y en el teléfono la vacante se reduce a una tira.", width: 1440, height: 1700 },
    { file: d3.file, title: d3.title + " · S3", tradeoff: "La más amable en el teléfono: una decisión por pantalla con letra grande, filas de 64 px y el botón fijo abajo; en escritorio, el mapa lateral deja saltar a cualquier pantalla ya hecha y la revisión permite editar cada respuesta por separado. A cambio es la que más toques pide (6 pantallas con 3 preguntas, y crece con cada pregunta), se pierde la vista de conjunto hasta «Revisar» y en escritorio deja mucho espacio vacío alrededor de una sola pregunta.", width: 1440, height: 1500 },
  ],
};
writeFileSync(join(out, "design.json"), JSON.stringify(design, null, 2) + "\n");
console.log("built", dirs.map(d => d.file).join(", "));
