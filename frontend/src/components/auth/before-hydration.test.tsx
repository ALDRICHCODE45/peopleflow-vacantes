import * as React from "react";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), signUp: vi.fn(), requestReset: vi.fn() }));
vi.mock("next-auth/react", () => ({ signIn: auth.signIn, getSession: vi.fn() }));
vi.mock("@/lib/auth/sign-up/actions", () => ({ signUpAction: auth.signUp }));
vi.mock("./sign-in/navigate", () => ({ navigateTo: vi.fn() }));

import { SignInForm } from "./sign-in/SignInForm";
import { SignUpForm } from "./sign-up/SignUpForm";

const PASSWORD = "Altavista#2026";
let root: Root | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  window.sessionStorage.clear();
  auth.signIn.mockReset().mockReturnValue(new Promise(() => {}));
  auth.signUp.mockReset().mockReturnValue(new Promise(() => {}));
  host = document.body.appendChild(document.createElement("div"));
});
afterEach(async () => { await act(async () => root?.unmount()); host.remove(); cleanup(); });

const field = (name: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const button = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;

/** The server HTML, with what the person typed before React ran. */
function serve(form: React.ReactElement, typed: Record<string, string>) {
  host.innerHTML = renderToString(form);
  for (const [name, value] of Object.entries(typed)) field(name).value = value;
}
const hydrate = (form: React.ReactElement) => act(async () => { root = hydrateRoot(host, form); });

it("sign-in: cannot be submitted by the browser itself, and keeps what was typed", async () => {
  const form = <SignInForm audience="employer" callbackUrl="/empresa/dashboard" socialProviders={[]} />;
  serve(form, { email: "laura@empresa.mx", password: PASSWORD });
  // A disabled submit button is what stops the browser from sending the form on Enter.
  expect(button()).toBeDisabled();
  await hydrate(form);
  expect(button()).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));
  expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("password", expect.objectContaining({ email: "laura@empresa.mx", password: PASSWORD }));
});

it("sign-up: cannot be submitted by the browser itself, and keeps what was typed", async () => {
  const form = <SignUpForm audience="candidate" />;
  serve(form, { name: "Ximena Ruiz", email: "ximena@correo.com", password: PASSWORD });
  field("terms").checked = true;
  expect(button()).toBeDisabled();
  await hydrate(form);
  expect(button()).toBeEnabled();
  await act(async () => { fireEvent.click(button()); });
  expect(auth.signUp).toHaveBeenCalledTimes(1);
  expect(field("name")).toHaveValue("Ximena Ruiz");
  expect(field("terms")).toBeChecked();
});
