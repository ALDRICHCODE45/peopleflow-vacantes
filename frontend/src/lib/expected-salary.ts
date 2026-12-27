import { z } from "zod";

/** What a candidate expects to earn, as it travels with one application (odd/tasks/application-expected-salary.md). */
export const SALARY_CURRENCIES = ["MXN", "USD"] as const;
export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];
export const EXPECTED_SALARY_PERIODS = ["monthly", "annual"] as const;
export type ExpectedSalaryPeriod = (typeof EXPECTED_SALARY_PERIODS)[number];
export const SALARY_BASES = ["net", "gross"] as const;
export type SalaryBasis = (typeof SALARY_BASES)[number];

export const SALARY_BASIS_LABELS: Readonly<Record<SalaryBasis, string>> = { net: "Neto (lo que recibes)", gross: "Bruto (antes de impuestos)" };
export const BASIS_SHORT: Readonly<Record<SalaryBasis, string>> = { net: "Neto", gross: "Bruto" };
const PER: Readonly<Record<ExpectedSalaryPeriod, string>> = { monthly: "al mes", annual: "al año" };

export const MAX_EXPECTED_SALARY = 100_000_000;
export const expectedSalarySchema = z.object({
  amount: z.number().int().min(1).max(MAX_EXPECTED_SALARY), currency: z.enum(SALARY_CURRENCIES), period: z.enum(EXPECTED_SALARY_PERIODS), basis: z.enum(SALARY_BASES),
}).strict();
export type ExpectedSalary = z.infer<typeof expectedSalarySchema>;

const units = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
export const formatUnits = (amount: number) => units.format(amount);

/** «$32,000 MXN al mes · Neto» */
export const formatExpectedSalary = (value: ExpectedSalary) => `$${formatUnits(value.amount)} ${value.currency} ${PER[value.period]} · ${BASIS_SHORT[value.basis]}`;

export const monthlyAmount = (value: ExpectedSalary) => value.period === "annual" ? Math.max(1, Math.round(value.amount / 12)) : value.amount;

/** The form as typed. `amount` empty is «I would rather not say». */
export const salaryDraftSchema = z.object({ amount: z.string(), currency: z.enum(SALARY_CURRENCIES), period: z.enum(EXPECTED_SALARY_PERIODS), basis: z.enum(SALARY_BASES).or(z.literal("")) });
export type SalaryDraft = z.infer<typeof salaryDraftSchema>;
export const EMPTY_SALARY: SalaryDraft = { amount: "", currency: "MXN", period: "monthly", basis: "" };

type ProfileSalary = { expected_salary?: number | null; salary_currency?: string | null; expected_salary_period?: string | null; expected_salary_basis?: string | null };
/** The starting point: what the profile says, when an application can carry it. */
export function salaryFromProfile(profile: ProfileSalary | null | undefined): SalaryDraft {
  const currency = SALARY_CURRENCIES.find(item => item === profile?.salary_currency?.trim().toUpperCase());
  if (!profile?.expected_salary || !currency) return EMPTY_SALARY;
  return {
    amount: formatUnits(profile.expected_salary), currency,
    period: EXPECTED_SALARY_PERIODS.find(item => item === profile.expected_salary_period) ?? "monthly",
    basis: SALARY_BASES.find(item => item === profile.expected_salary_basis) ?? "",
  };
}

function parseAmount(raw: string): number | null {
  const clean = raw.replace(/[$,\s]/g, "");
  if (!/^\d+$/.test(clean)) return null;
  const amount = Number(clean);
  return amount >= 1 && amount <= MAX_EXPECTED_SALARY ? amount : null;
}

export type SalaryErrors = { amount?: string; basis?: string };
/** `value` is null when nothing is shared; `errors` is empty when the draft can go on. */
export function readSalary(draft: SalaryDraft): { value: ExpectedSalary | null; errors: SalaryErrors } {
  if (!draft.amount.trim()) return { value: null, errors: {} };
  const amount = parseAmount(draft.amount);
  const errors: SalaryErrors = {
    ...(amount === null ? { amount: "Escribe una cantidad entre 1 y 100,000,000, sin centavos." } : {}),
    ...(draft.basis ? {} : { basis: "Elige si es neto o bruto, o borra la cantidad." }),
  };
  return { value: amount !== null && draft.basis ? { amount, currency: draft.currency, period: draft.period, basis: draft.basis } : null, errors };
}
