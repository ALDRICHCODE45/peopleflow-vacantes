import { expect, it } from "vitest";
import { withHttps } from "./links";

it.each([
  ["linkedin.com/in/ana", "https://linkedin.com/in/ana"], [" www.ana.mx ", "https://www.ana.mx"], ["//ana.mx/x", "https://ana.mx/x"],
  ["https://ana.mx", "https://ana.mx"], ["http://ana.mx", "http://ana.mx"], ["javascript:alert(1)", "javascript:alert(1)"], ["  ", ""], ["no-es-un-enlace", "no-es-un-enlace"], ["ana@correo.mx: hola", "ana@correo.mx: hola"],
])("%s", (typed, sent) => expect(withHttps(typed)).toBe(sent));
