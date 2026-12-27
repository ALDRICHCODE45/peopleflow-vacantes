import * as React from "react";
import { createRoot } from "react-dom/client";
import { AppToaster } from "../../../src/components/feedback/app-toaster";
import { dismissActionResult, notifyActionResult, type ActionResultOptions } from "../../../src/components/feedback/notify";
import { Button } from "../../../src/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "../../../src/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetTitle, SheetTrigger } from "../../../src/components/ui/sheet";
import { Skeleton } from "../../../src/components/ui/skeleton";
import { Spinner } from "../../../src/components/ui/spinner";
import "../../../src/app/globals.css";

// Browser-only verification fixture, never a product route or a persistence claim.
const long = "ElNombreDeUnArchivoSinEspaciosQueNadieEsperabaQueFueraTanLargoPeroQueAlgunDiaLlega.pdf";
const examples: Record<string, ActionResultOptions> = {
  "Listo": { key: "done", type: "success", title: "Cambios guardados" },
  "Con explicación": { key: "done", type: "success", title: "Sitio publicado", description: "Las personas que visiten tu dirección ya pueden ver esta versión." },
  "Con regreso": { key: "undo", type: "success", title: "Sección eliminada", action: { title: "Deshacer", onClick: () => { document.title = "Deshecho"; } } },
  "Error": { key: "error", type: "error", title: "No hubo respuesta del servidor", description: "Tus cambios siguen aquí. Es seguro volver a intentar.", reference: { status: 500, code: "internal_error", at: "2026-12-27T17:58:46" }, action: { title: "Reintentar", onClick: () => undefined } },
  "Advertencia": { key: "warning", type: "warning", title: "Se guardó, con una salvedad", description: "Dos correos no salieron." },
  "Información": { key: "info", type: "info", title: "No había nada que guardar" },
  "Persona": { key: "person", type: "success", person: "Renata Íñiguez Ávila", title: "Renata pasó a Screening OK", action: { title: "Deshacer", onClick: () => undefined } },
  "Texto larguísimo": { key: "long", type: "warning", title: `Se subió ${long}`, description: `${long} ${"y una explicación que tampoco termina ".repeat(4)}`, action: { title: "Una acción con un nombre bastante largo", onClick: () => undefined } },
};
const button = (name: string) => <Button key={name} variant="outline" onClick={() => notifyActionResult(examples[name])}>{name}</Button>;

function FeedbackFixture() {
  return (
    <main className="flex min-h-dvh flex-col gap-6 bg-background p-6 text-foreground">
      <h1>Verificación de notificaciones</h1>
      <div className="flex flex-wrap gap-2">
        {Object.keys(examples).map(button)}
        <Button variant="outline" onClick={() => notifyActionResult({ key: "slow", type: "success", title: "Entrevista agendada", person: "Renata Íñiguez Ávila", description: "Renata, mañana a las 13:00.", action: { title: "Deshacer", onClick: () => new Promise(done => setTimeout(done, 1500)).then(() => notifyActionResult({ key: "slow", type: "success", person: "Renata Íñiguez Ávila", title: "Deshecho", description: "Nadie recibió nada." })) } })}>Regreso que tarda</Button>
        <Button variant="outline" onClick={() => dismissActionResult("undo")}>Quitar el del regreso</Button>
        <Dialog><DialogTrigger render={<Button variant="outline" />}>Abrir diálogo</DialogTrigger><DialogContent><DialogTitle>Un diálogo</DialogTitle><DialogDescription>Con un aviso encima.</DialogDescription>{button("Error")}</DialogContent></Dialog>
        <Sheet><SheetTrigger render={<Button variant="outline" />}>Abrir panel</SheetTrigger><SheetContent><SheetTitle>Un panel</SheetTitle><SheetDescription>Con su pie de acciones.</SheetDescription>{button("Persona")}<SheetFooter><Button className="min-h-12">Guardar</Button></SheetFooter></SheetContent></Sheet>
      </div>
      <section aria-busy="true" aria-label="Contenido pendiente" className="flex flex-col gap-3">
        <span role="status" className="sr-only">Cargando contenido</span>
        <Skeleton aria-hidden="true" className="h-6 w-40" />
        <Skeleton aria-hidden="true" className="h-20 w-full" />
      </section>
      <Spinner aria-label="Procesando prueba" />
      <AppToaster />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<FeedbackFixture />);
