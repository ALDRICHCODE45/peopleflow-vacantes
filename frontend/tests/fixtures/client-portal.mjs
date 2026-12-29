// The API of the two pages that somebody opens from an email, without an account: the portal of a client
// (client-approval-v1 §6, client-portal-v1 §5, interviews-v1 §7) and an interview's invitation (interviews-v1 §3). In memory, invented people.
export const PORTAL_LINK = "portal-link-of-laura-for-the-tests-0000000A";
export const INTERVIEW_LINK = "interview-link-of-renata-for-the-tests-000A";
const SESSION = "portal-session-of-laura-for-the-tests-00000";
const BATCH = "22222222-2222-4222-8222-222222222222", MARIANA = "11111111-1111-4111-8111-111111111111", JORGE = "33333333-3333-4333-8333-333333333333", INTERVIEW = "55555555-5555-4555-8555-555555555555", VACANCY = "66666666-6666-4666-8666-666666666666";
const DAY = 86_400_000;

function fresh() {
  const now = Date.now(), at = new Date(now + 3 * DAY); at.setUTCHours(16, 30, 0, 0);
  const person = (id, candidate_name, role) => ({
    id, batch_id: BATCH, vacancy_title: "Coordinador de Logística", recruiter_name: "Daniela Ríos", status: "sent", candidate_name, candidate_role: role, candidate_current_employer: "Transportes del Bajío",
    candidate_city: "Apodaca, N.L.", candidate_experience_years: "8", candidate_can_start: null, candidate_salary: null, candidate_phone: null, candidate_email: null, recruiter_note: "Su equipo la sigue.",
    checklist: [{ label: "Manejo de un WMS", importance: "required", result: "met", note: null }], has_cv: false, cv_type: null, decided_by: null, decided_by_me: false, decided_at: null, effective_at: null, can_change: false, withdrawn_at: null, messages: [],
  });
  const interview = (guest, candidate, others) => ({
    state: "open", can_answer: true, guest, agency: "Altavista Talento", recruiter: "Daniela Ríos", vacancy: "Coordinador de Logística", client: "Distribuidora Cerro Alto", candidate, starts_at: at.toISOString(), duration_minutes: 45,
    mode: "video", place: "https://meet.example/mariana", message: null, cancel_message: null, sequence: 1, answer: { response: "pending", responded_at: null, days: [], part: null, note: null, leaves_process: false }, others,
  });
  return {
    used: false, people: [person(MARIANA, "Mariana Torres Vega", "Supervisora de Almacén"), person(JORGE, "Jorge Luis Castañeda Ruiz", "Jefe de Tráfico")],
    mine: interview({ kind: "contact", name: "Laura Méndez" }, "Mariana Torres Vega", [{ kind: "candidate", name: "Mariana Torres Vega" }]),
    invited: interview({ kind: "candidate", name: "Renata Solís Peña" }, "Renata Solís Peña", [{ kind: "contact", name: "Laura Méndez" }]),
  };
}

export function createClientPortalFixture() {
  let state = fresh();
  const batch = () => ({
    id: BATCH, vacancy_id: VACANCY, vacancy_title: "Coordinador de Logística", recruiter_name: "Daniela Ríos", message: "Laura, ya hablé con ellos.", sent_at: new Date(Date.now() - DAY).toISOString(), due_at: null, total: state.people.length,
    answered: state.people.filter(one => one.status !== "sent").length, candidate_names: state.people.map(one => one.candidate_name), availability_days: [], client_note: null,
  });
  /** The numbers follow what was answered, as the API does. */
  const vacancy = () => {
    const by = status => state.people.filter(one => one.status === status), shown = one => ({ submission_id: one.id, batch_id: BATCH, name: one.candidate_name, title: one.candidate_role, interview_at: one.id === MARIANA ? state.mine.starts_at : null });
    const path = { searching: 24, reviewing: 2, with_you: by("sent").length, advancing: by("approved").length, hired: 0 };
    return { id: VACANCY, title: "Coordinador de Logística", openings: 1, hired: 0, since: "2026-12-08", target_date: null, contact: { name: "Daniela Ríos", email: "daniela@altavista.example" }, path,
      stops: { searching: ["8-10", "3-5", "10+"].map(years => ({ title: "Jefe de turno", years, skills: ["WMS", "Excel"] })), reviewing: null, with_you: by("sent").map(shown), advancing: by("approved").map(shown), hired: [] }, agreements: null, documents: null, times: { ours: 11, yours: 7 } };
  };
  const read = async request => { let text = ""; for await (const chunk of request) text += chunk; try { return JSON.parse(text || "{}"); } catch { return null; } };
  /** The same rules for both pages: nobody answers for an hour that moved. */
  function answer(interview, what, body) {
    if (!interview.can_answer) return [409, { code: "interview_closed" }];
    if (body?.sequence !== interview.sequence) return [409, { code: "interview_changed" }];
    interview.answer = { response: what === "confirm" ? "confirmed" : "declined", responded_at: new Date().toISOString(), days: body.days ?? [], part: body.part ?? null, note: body.note ?? null, leaves_process: body.leaves_process ?? false };
    return [200, null];
  }
  const now = value => ({ ...value, now: new Date().toISOString() });
  const mine = () => now({ id: INTERVIEW, submission_id: MARIANA, batch_id: BATCH, ...state.mine });

  async function reply(request, url) {
    const { method, headers } = request, path = url.pathname;
    if (path === "/__client-portal/move") { const at = new Date(Date.parse(state.mine.starts_at) + DAY).toISOString(); for (const one of [state.mine, state.invited]) { one.starts_at = at; one.sequence++; } return [200, { ok: true }]; }
    if (path.startsWith("/v2/interview")) {
      if (headers["x-pf-interview-link"] !== INTERVIEW_LINK) return [404, { code: "not_found" }];
      const what = path.split("/")[3];
      if (method === "POST" && (what === "confirm" || what === "decline")) { const [status, error] = answer(state.invited, what, await read(request)); if (error) return [status, error]; }
      return [200, now(state.invited)];
    }
    const inside = headers["x-pf-portal-session"] === SESSION, link = headers["x-pf-portal-link"] === PORTAL_LINK, rest = path.slice("/v2/portal".length);
    if (rest === "/entry") {
      if (!link) return [404, { code: "not_found" }];
      if (method === "GET") return [200, { state: state.used ? "consumed" : "valid", batch_id: BATCH, contact_first_name: "Laura", recruiter_name: "Daniela Ríos", agency_name: "Altavista Talento", vacancy_title: "Coordinador de Logística", count: 2, masked_email: "l•••@cerroalto.mx" }];
      if (state.used) return [409, { code: "link_unavailable" }];
      state.used = true;
      return [201, { session_token: SESSION, expires_at: new Date(Date.now() + 30 * DAY).toISOString(), batch_id: BATCH }];
    }
    if (!inside) return [401, { code: "unauthenticated" }];
    if (rest === "/me") return [200, { contact_name: "Laura Méndez", agency_name: "Altavista Talento", can_decide: true }];
    if (rest === "/home") {
      const { id, title, openings, hired, since, target_date, contact, path } = vacancy(), listed = { id, title, openings, hired, since, target_date, contact, path }, people = path.with_you;
      return [200, { waiting: { people, batches: people ? [{ id: BATCH, vacancy_title: listed.title, people, due_at: null }] : [], agreements: 0 }, vacancies: [listed], covered: [{ id: "77777777-7777-4777-8777-777777777777", title: "Jefe de Compras", days: 26 }] }];
    }
    if (rest === `/vacancies/${VACANCY}`) return [200, vacancy()];
    if (rest === "/batches") return [200, { items: [batch()] }];
    if (rest === `/batches/${BATCH}/submissions`) return [200, { batch: batch(), items: state.people }];
    if (rest === "/interviews") return [200, { items: [mine()] }];
    const asked = rest.match(/^\/interviews\/([^/]+)\/(confirm|decline)$/);
    if (asked && method === "POST") {
      if (asked[1] !== INTERVIEW) return [404, { code: "not_found" }];
      const [status, error] = answer(state.mine, asked[2], await read(request));
      return [status, error ?? mine()];
    }
    const [, id, what] = rest.match(/^\/submissions\/([^/]+)(?:\/(answer))?$/) ?? [], person = state.people.find(one => one.id === id);
    if (!person) return [404, { code: "not_found" }];
    if (what && method === "PUT") {
      const body = await read(request);
      Object.assign(person, { status: body.decision, decided_by: "Laura Méndez", decided_by_me: true, decided_at: new Date().toISOString(), effective_at: new Date(Date.now() + 600_000).toISOString(), can_change: true });
    }
    return [200, person];
  }

  return {
    reset() { state = fresh(); },
    handle(request, response, url) {
      if (!/^\/(v2\/(portal|interview)(\/|$)|__client-portal\/)/.test(url.pathname)) return false;
      void reply(request, url).then(([status, body]) => { response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); response.end(JSON.stringify(body)); });
      return true;
    },
  };
}
