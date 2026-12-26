import { expect, it } from "vitest";
import unconfirmed from "./fixtures/unconfirmed-result.json";
import { comparisonLabel, fitLabel, importanceLabel, questionReason } from "./labels";
import { resultSchema } from "./model";

// Answered by the real API: the evaluation was turned on and answered before anybody said what the position needs.
it("reads the result of an evaluation without a confirmed profile", () => {
  const { latest_comparison: comparison } = resultSchema.parse(unconfirmed);
  expect(comparisonLabel(comparison.profile_version)).toBe("Perfil sin confirmar");
  expect(new Set(comparison.competencies.map(c => `${importanceLabel(c.importance)}, ${fitLabel(c, false)}`))).toEqual(new Set(["Importancia sin definir, sin perfil confirmado"]));
  expect(questionReason(comparison.guide[0])).toBe("Banda Medio · explorar con ejemplos de trabajo");
});
