import * as React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signIn: vi.fn(), getSession: vi.fn(), assign: vi.fn() }));
vi.mock("next-auth/react", () => ({ signIn: auth.signIn, getSession: auth.getSession }));
vi.mock("./navigate", () => ({ navigateTo: auth.assign }));

import { SignInForm, type SignInFormProps } from "./SignInForm";
import { PASSWORD_RESET_EMAIL_KEY, PENDING_EMAIL_KEY, PENDING_ORIGIN_KEY, VERIFIED_EMAIL_KEY } from "./pending-email";

const PASSWORD = "Fixture#Pass2026";
const GOOGLE = { id: "google" as const, identityProvider: "Google" };
const MICROSOFT = { id: "microsoft" as const, identityProvider: "Microsoft" };
const LINKEDIN = { id: "linkedin" as const, identityProvider: "LinkedIn" };

function renderForm(props: Partial<SignInFormProps> = {}) {
  return render(<SignInForm audience="employer" callbackUrl="/empresa/dashboard" socialProviders={[]} {...props} />);
}

function fill(email = "laura@empresa.mx", password = PASSWORD) {
  fireEvent.change(screen.getByLabelText(/^Correo/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: password } });
}

it("says on the keyboard that Enter signs in", () => {
  renderForm();
  expect(screen.getByLabelText("Contraseña")).toHaveAttribute("enterkeyhint", "go");
});

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));

beforeEach(() => {
  auth.signIn.mockReset().mockResolvedValue({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/dashboard" });
  auth.assign.mockReset();
  auth.getSession.mockReset().mockResolvedValue(null);
  window.sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("sign-in form fields (artboard 01 · Ingresar)", () => {
  it("renders labelled email and password fields with password-manager hints and the audience copy", () => {
    const { container } = renderForm();
    const email = screen.getByLabelText("Correo corporativo");
    const password = screen.getByLabelText("Contraseña");
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(email).toHaveAttribute("placeholder", "tu@empresa.com");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(container.querySelector("form")).toHaveAttribute("novalidate");
    // The form never posts natively: no action, no GET query with the password.
    expect(container.querySelector("form")).not.toHaveAttribute("action");
    cleanup();
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    expect(screen.getByLabelText("Correo")).toHaveAttribute("placeholder", "tu@correo.com");
  });

  it("S6f: «¿Olvidaste tu contraseña?» keeps an invitation return path, never the default or an unsafe one", () => {
    const invitation = "/empresa/invitacion/q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
    renderForm({ callbackUrl: invitation });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", `/empresa/recuperar?callbackUrl=${encodeURIComponent(invitation)}`);
    cleanup();
    renderForm({ callbackUrl: "/empresa/equipo" });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", `/empresa/recuperar?callbackUrl=${encodeURIComponent("/empresa/equipo")}`);
    cleanup();
    renderForm({ callbackUrl: "https://evil.example/empresa" });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/empresa/recuperar");
    cleanup();
    renderForm({ audience: "candidate", callbackUrl: "/candidato/postulaciones" });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/candidato/recuperar");
  });

  it("links «¿Olvidaste tu contraseña?» to the audience's recovery route", () => {
    renderForm();
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/empresa/recuperar");
    cleanup();
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/candidato/recuperar");
  });

  it("shows and hides the password with a pressed toggle button that names its action", () => {
    renderForm();
    const password = screen.getByLabelText("Contraseña");
    const toggle = screen.getByRole("button", { name: "Mostrar contraseña" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAttribute("aria-controls", password.id);
    expect(toggle).toHaveAttribute("type", "button");
    fireEvent.click(toggle);
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Ocultar contraseña" })).toHaveAttribute("aria-pressed", "true");
  });

  it("gives every control at least a 44 px target", () => {
    renderForm({ socialProviders: [GOOGLE] });
    for (const name of ["Mostrar contraseña", "Ingresar", "Continuar con Google"]) {
      expect(screen.getByRole("button", { name }).className).toMatch(/(?:min-h|h|size)-(?:11|12)\b/);
    }
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).className).toMatch(/min-h-11/);
  });
});

describe("password submit", () => {
  it("submits through NextAuth's password provider without redirect and lands on the callback URL", async () => {
    renderForm({ callbackUrl: "/empresa/equipo" });
    fill("  laura@empresa.mx ");
    submit();
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("password", {
      redirect: false, email: "laura@empresa.mx", password: PASSWORD, callbackUrl: "/empresa/equipo",
    }));
    await waitFor(() => expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/equipo"));
  });

  it("hides the password again on submit and never writes it to storage or the URL", async () => {
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    submit();
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute("type", "password");
    await waitFor(() => expect(auth.assign).toHaveBeenCalled());
    expect(String(auth.assign.mock.calls[0]?.[0])).not.toContain(PASSWORD);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(PASSWORD);
  });

  it("shows «Ingresando…», keeps the fields read-only and ignores a second submit while pending", async () => {
    let resolve!: (value: unknown) => void;
    auth.signIn.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { container } = renderForm({ socialProviders: [GOOGLE] });
    fill();
    submit();
    const busy = screen.getByRole("button", { name: /Ingresando/ });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(container.querySelector("form")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeDisabled();
    fireEvent.click(busy);
    fireEvent.submit(container.querySelector("form")!);
    expect(auth.signIn).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: false, error: "invalid_credentials", status: 401, url: null }));
    expect(screen.getByRole("button", { name: "Ingresar" })).not.toHaveAttribute("aria-disabled");
  });

  it("asks for the missing field locally, tied to it, focusing the first one, without calling NextAuth", () => {
    renderForm();
    submit();
    const email = screen.getByLabelText("Correo corporativo");
    const password = screen.getByLabelText("Contraseña");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(password).toHaveAttribute("aria-invalid", "true");
    expect(document.getElementById(email.getAttribute("aria-describedby")!.split(" ")[0]!)).toHaveTextContent("Escribe tu correo.");
    expect(document.getElementById(password.getAttribute("aria-describedby")!.split(" ")[0]!)).toHaveTextContent("Escribe tu contraseña.");
    expect(email).toHaveFocus();
    expect(auth.signIn).not.toHaveBeenCalled();
  });
});

describe("error mapping and copy", () => {
  async function failWith(result: unknown, props: Partial<SignInFormProps> = {}) {
    auth.signIn.mockResolvedValue(result);
    renderForm(props);
    fill();
    submit();
    return waitFor(() => screen.getByRole("alert"));
  }

  it("shows the generic «Correo o contraseña incorrectos.», marks both fields, clears the password and focuses the summary", async () => {
    const alert = await failWith({ ok: false, error: "invalid_credentials", status: 401, url: null });
    expect(alert).toHaveTextContent("Correo o contraseña incorrectos.");
    expect(alert).toHaveAttribute("tabindex", "-1");
    await waitFor(() => expect(alert).toHaveFocus());
    const email = screen.getByLabelText("Correo corporativo");
    const password = screen.getByLabelText("Contraseña");
    for (const field of [email, password]) {
      expect(field).toHaveAttribute("aria-invalid", "true");
      expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
    }
    expect(password).toHaveValue("");
    expect(email).toHaveValue("laura@empresa.mx");
    expect(auth.assign).not.toHaveBeenCalled();
  });

  it("S6f: «Restablecer contraseña» keeps an invitation return path", async () => {
    const invitation = "/empresa/invitacion/q3Jv8tR0wXbN5eLk2sYp9uHf7aCd1gMz4iOq6TnVrWo";
    auth.signIn.mockResolvedValue({ ok: false, error: "too_many_attempts", status: 429, url: null });
    renderForm({ callbackUrl: invitation });
    fill();
    submit();
    expect(await screen.findByRole("link", { name: "Restablecer contraseña" })).toHaveAttribute("href", `/empresa/recuperar?callbackUrl=${encodeURIComponent(invitation)}`);
  });

  it("shows «Demasiados intentos.» with a way to reset the password, keeping the button active", async () => {
    const alert = await failWith({ ok: false, error: "too_many_attempts", status: 429, url: null });
    expect(alert).toHaveTextContent("Demasiados intentos.");
    expect(alert).toHaveTextContent("Espera unos minutos antes de volver a intentarlo o restablece tu contraseña.");
    expect(screen.getByRole("link", { name: "Restablecer contraseña" })).toHaveAttribute("href", "/empresa/recuperar");
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
    expect(screen.getByLabelText("Contraseña").getAttribute("aria-describedby")?.split(" ")).toContain(alert.id);
    expect(screen.getByRole("button", { name: "Ingresar" })).not.toHaveAttribute("aria-disabled");
  });

  it.each([
    ["unavailable", { ok: false, error: "unavailable", status: 401, url: null }],
    ["an unknown code", { ok: false, error: "CredentialsSignin", status: 401, url: null }],
    ["no result", undefined],
  ])("shows «No pudimos conectarnos.» on %s and keeps what was typed", async (_label, result) => {
    const alert = await failWith(result);
    expect(alert).toHaveTextContent("No pudimos conectarnos.");
    expect(alert).toHaveTextContent("Revisa tu conexión e inténtalo de nuevo. Lo que escribiste sigue aquí.");
    expect(screen.getByLabelText("Contraseña")).toHaveValue(PASSWORD);
    expect(screen.getByLabelText("Correo corporativo")).not.toHaveAttribute("aria-invalid");
  });

  it("shows «No pudimos conectarnos.» when the request throws, without leaking its detail", async () => {
    auth.signIn.mockRejectedValue(new Error("secret-network-detail"));
    renderForm();
    fill();
    submit();
    const alert = await waitFor(() => screen.getByRole("alert"));
    expect(alert).toHaveTextContent("No pudimos conectarnos.");
    expect(screen.queryByText(/secret-network-detail/)).not.toBeInTheDocument();
  });

  it("shows «No pudimos conectarnos.» after 10 s and ignores a late answer", async () => {
    vi.useFakeTimers();
    let resolve!: (value: unknown) => void;
    auth.signIn.mockReturnValue(new Promise((done) => { resolve = done; }));
    renderForm();
    fill();
    submit();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
    expect(screen.getByRole("button", { name: "Ingresar" })).not.toHaveAttribute("aria-disabled");
    await act(async () => resolve({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/dashboard" }));
    expect(auth.assign).not.toHaveBeenCalled();
  });

  describe("a sign-in that completes after the 10 s timeout", () => {
    async function timeOutThenSettle(settle: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => void) {
      vi.useFakeTimers();
      let resolve!: (value: unknown) => void;
      let reject!: (reason: unknown) => void;
      auth.signIn.mockReturnValue(new Promise((done, fail) => { resolve = done; reject = fail; }));
      renderForm({ callbackUrl: "/empresa/equipo" });
      fill();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
      expect(auth.getSession).not.toHaveBeenCalled();
      await act(async () => { settle(resolve, reject); await vi.advanceTimersByTimeAsync(0); });
    }

    it("re-checks the session once the request settles and continues to the destination if it is live", async () => {
      auth.getSession.mockResolvedValue({ user: { name: "Laura" }, expires: "2099-01-01T00:00:00.000Z" });
      await timeOutThenSettle((resolve) => resolve({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/equipo" }));
      expect(auth.getSession).toHaveBeenCalledTimes(1);
      expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/equipo");
    });

    it("re-checks even when the late request failed (the cookie decides, not the answer)", async () => {
      auth.getSession.mockResolvedValue({ user: {}, expires: "2099-01-01T00:00:00.000Z" });
      await timeOutThenSettle((_resolve, reject) => reject(new Error("socket hang up")));
      expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/equipo");
    });

    it.each([
      ["no session", null],
      ["an expired session", { error: "RefreshAccessTokenError", expires: "2099-01-01T00:00:00.000Z" }],
    ])("stays on «No pudimos conectarnos.» with %s", async (_label, session) => {
      auth.getSession.mockResolvedValue(session);
      await timeOutThenSettle((resolve) => resolve({ ok: false, error: "invalid_credentials", status: 401, url: null }));
      expect(auth.getSession).toHaveBeenCalledTimes(1);
      expect(auth.assign).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
    });

    it("stays put when the session check itself fails", async () => {
      auth.getSession.mockRejectedValue(new Error("offline"));
      await timeOutThenSettle((resolve) => resolve(undefined));
      expect(auth.assign).not.toHaveBeenCalled();
    });

    it("lets only the latest attempt navigate: a timed-out attempt that settles after a retry stays silent", async () => {
      vi.useFakeTimers();
      let settleFirst!: (value: unknown) => void;
      auth.signIn.mockReturnValueOnce(new Promise((done) => { settleFirst = done; }));
      auth.getSession.mockResolvedValue({ user: { name: "Laura" }, expires: "2099-01-01T00:00:00.000Z" });
      renderForm({ callbackUrl: "/empresa/equipo" });
      fill();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
      // The person retries; the retry is rejected.
      auth.signIn.mockResolvedValueOnce({ ok: false, error: "invalid_credentials", status: 401, url: null });
      fill();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(screen.getByRole("alert")).toHaveTextContent("Correo o contraseña incorrectos.");
      // The first attempt settles late with a live session: it must not navigate.
      await act(async () => { settleFirst({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/equipo" }); await vi.advanceTimersByTimeAsync(0); });
      expect(auth.assign).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("Correo o contraseña incorrectos.");
    });

    it("does not let a late settle navigate while a newer attempt is still pending", async () => {
      vi.useFakeTimers();
      let settleFirst!: (value: unknown) => void;
      auth.signIn.mockReturnValueOnce(new Promise((done) => { settleFirst = done; }));
      auth.getSession.mockResolvedValue({ user: { name: "Laura" }, expires: "2099-01-01T00:00:00.000Z" });
      renderForm({ callbackUrl: "/empresa/equipo" });
      fill();
      submit();
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      auth.signIn.mockReturnValueOnce(new Promise(() => {}));
      fill();
      submit();
      await act(async () => { settleFirst({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/equipo" }); await vi.advanceTimersByTimeAsync(0); });
      expect(auth.assign).not.toHaveBeenCalled();
    });

    describe("when the live session swaps the form out before the late settle (login pages render «Sesión iniciada»)", () => {
      const LIVE = { user: { name: "Laura" }, expires: "2099-01-01T00:00:00.000Z" };
      const OK = (url: string) => ({ ok: true, error: null, status: 200, url: `http://localhost:3000${url}` });

      async function timeOut(props: Partial<SignInFormProps>) {
        vi.useFakeTimers();
        let resolve!: (value: unknown) => void;
        auth.signIn.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
        const view = renderForm(props);
        fill();
        submit();
        await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
        expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
        return { view, resolve };
      }

      it.each([
        ["employer", "/empresa/equipo"],
        ["candidate", "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular"],
      ] as const)("%s: still continues to the destination the form was given", async (audience, callbackUrl) => {
        auth.getSession.mockResolvedValue(LIVE);
        const { view, resolve } = await timeOut({ audience, callbackUrl });
        view.unmount();
        await act(async () => { resolve(OK(callbackUrl)); await vi.advanceTimersByTimeAsync(0); });
        expect(auth.getSession).toHaveBeenCalledTimes(1);
        expect(auth.assign).toHaveBeenCalledExactlyOnceWith(callbackUrl);
      });

      it("keeps the destination of the submitted attempt, never a value that arrives afterwards", async () => {
        auth.getSession.mockResolvedValue(LIVE);
        const { view, resolve } = await timeOut({ callbackUrl: "/empresa/equipo" });
        view.rerender(<SignInForm audience="employer" callbackUrl="https://evil.example/empresa" socialProviders={[]} />);
        view.unmount();
        await act(async () => { resolve(OK("/empresa/equipo")); await vi.advanceTimersByTimeAsync(0); });
        expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/equipo");
      });

      it("does not navigate without a live session", async () => {
        auth.getSession.mockResolvedValue(null);
        const { view, resolve } = await timeOut({ callbackUrl: "/empresa/equipo" });
        view.unmount();
        await act(async () => { resolve(OK("/empresa/equipo")); await vi.advanceTimersByTimeAsync(0); });
        expect(auth.assign).not.toHaveBeenCalled();
      });

      it("does not navigate for a superseded attempt", async () => {
        auth.getSession.mockResolvedValue(LIVE);
        const { view, resolve } = await timeOut({ callbackUrl: "/empresa/equipo" });
        auth.signIn.mockReturnValueOnce(new Promise(() => {}));
        fill();
        submit();
        view.unmount();
        await act(async () => { resolve(OK("/empresa/equipo")); await vi.advanceTimersByTimeAsync(0); });
        expect(auth.assign).not.toHaveBeenCalled();
      });

      it("does not pull the person back after they left the page", async () => {
        auth.getSession.mockResolvedValue(LIVE);
        const start = window.location.pathname;
        const { view, resolve } = await timeOut({ callbackUrl: "/empresa/equipo" });
        window.history.pushState(null, "", "/empresa/registro");
        try {
          view.unmount();
          await act(async () => { resolve(OK("/empresa/equipo")); await vi.advanceTimersByTimeAsync(0); });
          expect(auth.assign).not.toHaveBeenCalled();
        } finally {
          window.history.pushState(null, "", start);
        }
      });
    });

    it("does not re-check for a request that answered in time", async () => {
      auth.signIn.mockResolvedValue({ ok: false, error: "unavailable", status: 401, url: null });
      renderForm();
      fill();
      submit();
      await waitFor(() => screen.getByRole("alert"));
      expect(auth.getSession).not.toHaveBeenCalled();
    });
  });

  it("sends an unconfirmed account to the verify-code screen, carrying the email in session storage, never in the URL", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "not_confirmed", status: 401, url: null });
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    fill(" Ximena@Correo.com ");
    submit();
    await waitFor(() => expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/candidato/verificar"));
    expect(window.sessionStorage.getItem(PENDING_EMAIL_KEY)).toBe("Ximena@Correo.com");
    // The verify screen resends a code on arrival only for this handoff.
    expect(window.sessionStorage.getItem(PENDING_ORIGIN_KEY)).toBe("sign-in");
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(PASSWORD);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears the password before leaving for the verify-code screen", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "not_confirmed", status: 401, url: null });
    let valueAtNavigation: string | undefined;
    auth.assign.mockImplementation(() => {
      valueAtNavigation = (screen.getByLabelText("Contraseña") as HTMLInputElement).value;
    });
    renderForm();
    fill();
    submit();
    await waitFor(() => expect(auth.assign).toHaveBeenCalledWith("/empresa/verificar"));
    // At navigation time the password is no longer held in the form.
    expect(valueAtNavigation).toBe("");
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  });

  it("drops a stale pending email when a new attempt starts", async () => {
    window.sessionStorage.setItem(PENDING_EMAIL_KEY, "old@correo.com");
    auth.signIn.mockResolvedValue({ ok: false, error: "invalid_credentials", status: 401, url: null });
    renderForm();
    fill();
    submit();
    expect(window.sessionStorage.getItem(PENDING_EMAIL_KEY)).toBeNull();
    await waitFor(() => screen.getByRole("alert"));
    expect(window.sessionStorage.getItem(PENDING_EMAIL_KEY)).toBeNull();
  });

  it("clears the previous error when the next attempt starts", async () => {
    auth.signIn.mockResolvedValueOnce({ ok: false, error: "invalid_credentials", status: 401, url: null });
    renderForm();
    fill();
    submit();
    await waitFor(() => screen.getByRole("alert"));
    let resolve!: (value: unknown) => void;
    auth.signIn.mockReturnValue(new Promise((done) => { resolve = done; }));
    fill();
    submit();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => resolve({ ok: true, error: null, status: 200, url: "http://localhost:3000/empresa/dashboard" }));
  });
});

describe("notice after «Verifica tu correo»", () => {
  it("opens with «Tu correo quedó verificado. Ingresa para continuar.», the email filled in and the focus on the password", async () => {
    window.sessionStorage.setItem(VERIFIED_EMAIL_KEY, "ximena@correo.com");
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Tu correo quedó verificado. Ingresa para continuar.");
    expect(screen.getByLabelText("Correo")).toHaveValue("ximena@correo.com");
    await waitFor(() => expect(screen.getByLabelText("Contraseña")).toHaveFocus());
    // Shown once: the carried email is consumed.
    expect(window.sessionStorage.getItem(VERIFIED_EMAIL_KEY)).toBeNull();
  });

  it("shows nothing without a verified handoff, and the notice gives way to the next attempt", async () => {
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    cleanup();
    window.sessionStorage.setItem(VERIFIED_EMAIL_KEY, "ximena@correo.com");
    auth.signIn.mockResolvedValue({ ok: false, error: "invalid_credentials", status: 401, url: null });
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar" });
    await screen.findByRole("status");
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: PASSWORD } });
    submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Correo o contraseña incorrectos."));
    expect(screen.queryByText(/quedó verificado/)).not.toBeInTheDocument();
  });

  it("lets a page notice (expired session) win over the verified notice", async () => {
    window.sessionStorage.setItem(VERIFIED_EMAIL_KEY, "ximena@correo.com");
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar", notice: "expired" });
    await waitFor(() => expect(screen.getByLabelText("Correo")).toHaveValue("ximena@correo.com"));
    expect(screen.getByRole("status")).toHaveTextContent("Tu sesión venció. Vuelve a ingresar.");
  });
});

describe("notice after «Recupera tu acceso»", () => {
  it("opens with «Tu contraseña se actualizó. Ingresa con tu nueva contraseña.», the email filled in and the focus on the password", async () => {
    window.sessionStorage.setItem(PASSWORD_RESET_EMAIL_KEY, "laura@empresa.mx");
    renderForm();
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Tu contraseña se actualizó. Ingresa con tu nueva contraseña.");
    expect(status).not.toHaveTextContent(/verificado/);
    expect(screen.getByLabelText("Correo corporativo")).toHaveValue("laura@empresa.mx");
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
    await waitFor(() => expect(screen.getByLabelText("Contraseña")).toHaveFocus());
    expect(window.sessionStorage.getItem(PASSWORD_RESET_EMAIL_KEY)).toBeNull();
  });

  it("gives way to the next attempt's result", async () => {
    window.sessionStorage.setItem(PASSWORD_RESET_EMAIL_KEY, "laura@empresa.mx");
    auth.signIn.mockResolvedValue({ ok: false, error: "invalid_credentials", status: 401, url: null });
    renderForm();
    await screen.findByRole("status");
    fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: PASSWORD } });
    submit();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Correo o contraseña incorrectos."));
    expect(screen.queryByText(/se actualizó/)).not.toBeInTheDocument();
  });
});

describe("notices from the page", () => {
  it("shows the session-expired banner as a status message", () => {
    renderForm({ notice: "expired" });
    expect(screen.getByRole("status")).toHaveTextContent("Tu sesión venció. Vuelve a ingresar.");
  });

  it("shows the generic callback failure as an alert", () => {
    renderForm({ notice: "callback" });
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos completar el acceso. Inténtalo de nuevo.");
  });

  it("shows the already-registered social notice and focuses the password", async () => {
    renderForm({ notice: "email_in_use" });
    expect(screen.getByRole("status")).toHaveTextContent("Ese correo ya tiene cuenta. Entra con tu contraseña.");
    await waitFor(() => expect(screen.getByLabelText("Contraseña")).toHaveFocus());
  });

  it("replaces the page notice with the result of a new attempt", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "invalid_credentials", status: 401, url: null });
    renderForm({ notice: "expired" });
    fill();
    submit();
    await waitFor(() => screen.getByRole("alert"));
    expect(screen.queryByText("Tu sesión venció. Vuelve a ingresar.")).not.toBeInTheDocument();
  });
});

describe("social buttons", () => {
  it("renders nothing social, not even the divider, when every flag is off", () => {
    renderForm();
    expect(screen.queryByText("o continúa con")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Continuar con/ })).not.toBeInTheDocument();
  });

  it("renders only the enabled providers for the employer, in order", () => {
    renderForm({ socialProviders: [GOOGLE, MICROSOFT, LINKEDIN] });
    expect(screen.getByText("o continúa con")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Continuar con/ }).map((b) => b.textContent)).toEqual([
      "Continuar con Google", "Continuar con Microsoft", "Continuar con LinkedIn",
    ]);
    cleanup();
    renderForm({ socialProviders: [MICROSOFT] });
    expect(screen.getAllByRole("button", { name: /Continuar con/ })).toHaveLength(1);
  });

  it("never offers Microsoft to candidates (artboard: Google and LinkedIn)", () => {
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar", socialProviders: [GOOGLE, MICROSOFT, LINKEDIN] });
    expect(screen.getAllByRole("button", { name: /Continuar con/ }).map((b) => b.textContent)).toEqual([
      "Continuar con Google", "Continuar con LinkedIn",
    ]);
    cleanup();
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar", socialProviders: [MICROSOFT] });
    expect(screen.queryByText("o continúa con")).not.toBeInTheDocument();
  });

  it("starts the Cognito OAuth sign-in straight at the provider with its identity_provider", async () => {
    auth.signIn.mockReturnValue(new Promise(() => {}));
    renderForm({ callbackUrl: "/empresa/equipo", socialProviders: [GOOGLE, { id: "microsoft", identityProvider: "AzureAD-PeopleFlow" }] });
    fireEvent.click(screen.getByRole("button", { name: "Continuar con Microsoft" }));
    expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("cognito", { callbackUrl: "/empresa/equipo" }, { identity_provider: "AzureAD-PeopleFlow" });
    // Locked while the browser leaves: no second provider and no password submit.
    fireEvent.click(screen.getByRole("button", { name: "Continuar con Google" }));
    submit();
    expect(auth.signIn).toHaveBeenCalledTimes(1);
  });

  it("reports a social start failure generically and unlocks", async () => {
    auth.signIn.mockRejectedValue(new Error("secret-provider"));
    renderForm({ socialProviders: [GOOGLE] });
    fireEvent.click(screen.getByRole("button", { name: "Continuar con Google" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No pudimos iniciar el acceso. Inténtalo de nuevo."));
    expect(screen.queryByText(/secret-provider/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeEnabled();
  });
});

describe("submitting while the session is loading", () => {
  const form = (disabled: boolean) => <SignInForm audience="employer" callbackUrl="/empresa/dashboard" socialProviders={[GOOGLE]} disabled={disabled} />;

  it("waits without sending, then sends once when the check ends", async () => {
    const { rerender } = render(form(true));
    fill();
    submit();
    const busy = screen.getByRole("button", { name: "Ingresando…" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByLabelText("Contraseña")).toHaveAttribute("readonly");
    fireEvent.click(busy);
    expect(auth.signIn).not.toHaveBeenCalled();

    rerender(form(false));
    await waitFor(() => expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/dashboard"));
    expect(auth.signIn).toHaveBeenCalledExactlyOnceWith("password", { redirect: false, email: "laura@empresa.mx", password: PASSWORD, callbackUrl: "/empresa/dashboard" });
  });

  it("marks empty fields at once and sends nothing when the check ends", () => {
    const { rerender } = render(form(true));
    submit();
    expect(screen.getByText("Escribe tu correo.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Correo/)).toHaveFocus();
    rerender(form(false));
    expect(screen.getByRole("button", { name: "Ingresar" })).toBeInTheDocument();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("sends nothing when the check finds a session and the page removes the form", () => {
    const { unmount } = render(form(true));
    fill();
    submit();
    unmount();
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it("stops waiting after 10 s, keeps the data and does not send later", () => {
    vi.useFakeTimers();
    const { rerender } = render(form(true));
    fill();
    submit();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos conectarnos.");
    expect(screen.getByLabelText("Contraseña")).toHaveValue(PASSWORD);
    rerender(form(false));
    expect(auth.signIn).not.toHaveBeenCalled();
  });
});

describe("S5: from «Postularme» (candidate returnTo)", () => {
  const APPLY = "/vacantes/0198f5a2-7c1b-7ddd-9c2e-3f4a5b6c7d8e/postular";
  const NEXT = (path: string) => `${path}?next=${encodeURIComponent(APPLY)}`;
  const CALLBACK = NEXT("/candidato/ingresar");

  it("«¿Olvidaste tu contraseña?» keeps the vacancy", () => {
    renderForm({ audience: "candidate", callbackUrl: CALLBACK, returnTo: APPLY });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", NEXT("/candidato/recuperar"));
  });

  it("an unconfirmed account goes to verify with the vacancy kept", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "not_confirmed", status: 401, url: null });
    renderForm({ audience: "candidate", callbackUrl: CALLBACK, returnTo: APPLY });
    fill("ximena@correo.com");
    submit();
    await waitFor(() => expect(auth.assign).toHaveBeenCalledExactlyOnceWith(NEXT("/candidato/verificar")));
  });

  it.each(["https://evil.example", "//evil.example", "/api/auth/signout", "/candidato/login"])("never carries the unsafe returnTo %j", value => {
    renderForm({ audience: "candidate", callbackUrl: "/candidato/ingresar", returnTo: value });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/candidato/recuperar");
  });

  it("employer links ignore a candidate returnTo (employer behavior unchanged)", async () => {
    auth.signIn.mockResolvedValue({ ok: false, error: "not_confirmed", status: 401, url: null });
    renderForm({ audience: "employer", callbackUrl: "/empresa/dashboard", returnTo: APPLY });
    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute("href", "/empresa/recuperar");
    fill();
    submit();
    await waitFor(() => expect(auth.assign).toHaveBeenCalledExactlyOnceWith("/empresa/verificar"));
  });
});
