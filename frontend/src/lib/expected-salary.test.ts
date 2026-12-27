import { describe, expect, it } from "vitest";
import { EMPTY_SALARY, expectedSalarySchema, formatExpectedSalary, monthlyAmount, readSalary, salaryFromProfile, type ExpectedSalary } from "./expected-salary";

const said: ExpectedSalary = { amount: 32000, currency: "MXN", period: "monthly", basis: "net" };

describe("what the candidate types", () => {
  it.each([["32000", 32000], ["32,000", 32000], [" $32 000 ", 32000], ["1", 1], ["100,000,000", 100_000_000]])("%s is an amount", (amount, value) => {
    expect(readSalary({ ...EMPTY_SALARY, amount, basis: "net" })).toEqual({ value: { ...said, amount: value }, errors: {} });
  });
  it.each(["0", "100,000,001", "32.5", "-5", "treinta mil", "32k"])("%s is not", amount => {
    expect(readSalary({ ...EMPTY_SALARY, amount, basis: "net" })).toEqual({ value: null, errors: { amount: "Escribe una cantidad entre 1 y 100,000,000, sin centavos." } });
  });
  it("shares nothing, and asks for nothing, without an amount", () => {
    expect(readSalary({ ...EMPTY_SALARY, amount: "  ", basis: "gross" })).toEqual({ value: null, errors: {} });
  });
  it("needs to know if it is net or gross", () => {
    expect(readSalary({ ...EMPTY_SALARY, amount: "32000" })).toEqual({ value: null, errors: { basis: "Elige si es neto o bruto, o borra la cantidad." } });
  });
});

describe("the starting point", () => {
  it("is what the profile says", () => {
    expect(salaryFromProfile({ expected_salary: 480000, salary_currency: "usd", expected_salary_period: "annual", expected_salary_basis: "gross" })).toEqual({ amount: "480,000", currency: "USD", period: "annual", basis: "gross" });
    expect(salaryFromProfile({ expected_salary: 32000, salary_currency: "MXN" })).toEqual({ amount: "32,000", currency: "MXN", period: "monthly", basis: "" });
  });
  it.each([null, undefined, {}, { expected_salary: 0, salary_currency: "MXN" }, { expected_salary: null, salary_currency: "MXN" }, { expected_salary: 32000, salary_currency: "EUR" }])("is empty for %j", profile => {
    expect(salaryFromProfile(profile)).toEqual(EMPTY_SALARY);
  });
});

it("reads like a person says it, and by month", () => {
  expect(formatExpectedSalary(said)).toBe("$32,000 MXN al mes · Neto");
  expect(formatExpectedSalary({ amount: 480000, currency: "USD", period: "annual", basis: "gross" })).toBe("$480,000 USD al año · Bruto");
  expect(monthlyAmount(said)).toBe(32000);
  expect(monthlyAmount({ ...said, amount: 500000, period: "annual" })).toBe(41667);
  expect(monthlyAmount({ ...said, amount: 1, period: "annual" })).toBe(1);
  expect(expectedSalarySchema.safeParse({ ...said, basis: null }).success).toBe(false);
});
