import { expect, it } from "vitest";
import { deliveryHref, deliveryQuery, parseDelivery } from "./query";
import { LUCIA, RAFA, TEMPLATE } from "./testing";

const at = (query: string) => parseDelivery(new URLSearchParams(query));
it("keeps what was chosen in the address, and nothing that is not valid", () => {
  const query = `from=2026-10-01&to=2026-12-31&template=${TEMPLATE}&who=${LUCIA}%2C${RAFA}&by=level`;
  expect(deliveryHref(at(query))).toBe(`/empresa/metricas/entregas?${query}`);
  expect(at(`who=${LUCIA},${LUCIA},x,${RAFA},${TEMPLATE}`)).toEqual({ who: [LUCIA, RAFA] });
  expect(at("template=all&by=area&who=&from=ayer")).toEqual({});
});
it("looks at twelve months unless somebody chose dates, and asks without what only the screen needs", () => {
  expect(deliveryQuery(at(`who=${LUCIA}&by=level&template=none`), "2027-01-01").toString()).toBe("from=2026-02-01&to=2027-01-01&template=none");
  expect(deliveryQuery(at("from=2026-10-01&to=2026-12-31"), "2027-01-01").toString()).toBe("from=2026-10-01&to=2026-12-31");
});
