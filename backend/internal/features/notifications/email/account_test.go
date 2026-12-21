package email

import (
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Cognito account emails (odd/tasks/cognito-custom-message.md, S1–S5, S8):
// the 03 · Centrada layout without button, preferences or unsubscribe link,
// with the one-time code placeholder that Cognito replaces.

// A separate flag, so regenerating the account goldens can never rewrite the
// notification goldens (S5).
var updateAccountGolden = flag.Bool("update-account", false, "rewrite the testdata account goldens")

const (
	accountTestBase   = "https://app.peopleflow.mx"
	accountTestLegal  = "PeopleFlow · [Dirección postal de PeopleFlow]"
	accountTestFooter = "Recibes este correo porque alguien usó esta dirección en PeopleFlow."
	// cognitoHTMLLimit is the emailMessage limit of the Custom Message trigger.
	cognitoHTMLLimit = 20000
)

// s8Copy is the S8 copy, written independently of the code table.
var s8Copy = map[AccountKind][4]string{
	AccountSignUp: {
		"Confirma tu cuenta de PeopleFlow", "Confirma tu correo",
		"Escribe este código en PeopleFlow para activar tu cuenta.",
		"El código vence en 24 horas. Si no creaste una cuenta, ignora este correo.",
	},
	AccountResendCode: {
		"Tu nuevo código de PeopleFlow", "Tu nuevo código",
		"Escribe este código en PeopleFlow para confirmar tu correo.",
		"El código vence en 24 horas. Los códigos anteriores ya no funcionan.",
	},
	AccountForgotPassword: {
		"Restablece tu contraseña de PeopleFlow", "Restablece tu contraseña",
		"Escribe este código en PeopleFlow para crear una contraseña nueva.",
		"El código vence en 1 hora. Si no lo pediste, ignora este correo: tu contraseña no cambia.",
	},
	AccountEmailChange: {
		"Confirma tu nuevo correo de PeopleFlow", "Confirma tu nuevo correo",
		"Escribe este código en PeopleFlow para confirmar el cambio de correo de tu cuenta.",
		"Si no pediste este cambio, ignora este correo y cambia tu contraseña.",
	},
	AccountInvitation: {
		"Te invitaron a PeopleFlow", "Tu cuenta está lista",
		"Tu usuario es {username}. Entra con esta contraseña temporal; te pediremos cambiarla.",
		"La contraseña temporal vence en 7 días.",
	},
}

func renderAccountKind(t *testing.T, k AccountKind) AccountMessage {
	t.Helper()
	v, ok := AccountEmails[k]
	if !ok {
		t.Fatalf("%s: no account email", k)
	}
	m, err := RenderAccount(AccountSettings{AppBaseURL: accountTestBase}, v)
	if err != nil {
		t.Fatalf("%s: %v", k, err)
	}
	return m
}

func TestAccountEmailsAreTheS8Copy(t *testing.T) {
	if len(AccountKinds) != 5 || len(AccountEmails) != 5 {
		t.Fatalf("%d kinds, %d emails, want 5", len(AccountKinds), len(AccountEmails))
	}
	for _, k := range AccountKinds {
		want, ok := s8Copy[k]
		if !ok {
			t.Fatalf("%s: not an S8 kind", k)
		}
		v := AccountEmails[k]
		if got := [4]string{v.Subject, v.Heading, v.Line, v.Note}; got != want {
			t.Errorf("%s: copy %q, want %q", k, got, want)
		}
		if v.Eyebrow != "Tu cuenta" || v.FooterLine != accountTestFooter || v.Code != "{####}" {
			t.Errorf("%s: eyebrow %q, footer %q, placeholder %q", k, v.Eyebrow, v.FooterLine, v.Code)
		}
	}
}

func TestRenderAccountGoldens(t *testing.T) {
	for _, k := range AccountKinds {
		m := renderAccountKind(t, k)
		if m.Subject != s8Copy[k][0] {
			t.Errorf("%s: subject %q", k, m.Subject)
		}
		for ext, got := range map[string]string{".html": m.HTML, ".txt": m.Text} {
			path := filepath.Join("testdata", "account_"+string(k)+ext)
			if *updateAccountGolden {
				if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
					t.Fatal(err)
				}
				continue
			}
			want, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if got != string(want) {
				t.Errorf("%s: output differs from %s (rerun with -update-account after review)", k, path)
			}
		}
	}
}

func TestRenderAccountText(t *testing.T) {
	for _, k := range AccountKinds {
		c := s8Copy[k]
		want := c[1] + "\n\n" + c[2] + "\n\n{####}\n\n" + c[3] + "\n\n--\n" + accountTestFooter + "\n"
		if got := renderAccountKind(t, k).Text; got != want {
			t.Errorf("%s: text\n%q\nwant\n%q", k, got, want)
		}
	}
}

func TestRenderAccountHTML(t *testing.T) {
	for _, k := range AccountKinds {
		m := renderAccountKind(t, k)
		h := m.HTML
		t.Logf("%s: HTML %d bytes, %d characters", k, len(h), len([]rune(h)))
		if n := len([]rune(h)); n >= cognitoHTMLLimit {
			t.Errorf("%s: HTML has %d characters, Cognito allows %d", k, n, cognitoHTMLLimit)
		}
		for _, want := range []string{`<html lang="es-MX"`, "{####}", "Tu cuenta", accountTestLegal, accountTestFooter, `href="` + accountTestBase + `"`,
			// S10: logo images from the configured base URL, sized, with alt text
			`<img class="pf-logo-l" src="` + accountTestBase + `/brand/peopleflow-email.png" width="168" height="42" alt="peopleflow"`,
			`<img class="pf-logo-d" src="` + accountTestBase + `/brand/peopleflow-email-dark.png" width="168" height="42" alt="peopleflow"`} {
			if !strings.Contains(h, want) {
				t.Errorf("%s: HTML lacks %q", k, want)
			}
		}
		if k == AccountInvitation && (!strings.Contains(h, "{username}") || !strings.Contains(m.Text, "{username}")) {
			t.Errorf("%s: {username} placeholder missing", k)
		}
		for _, bad := range []string{"Mis preferencias", "Dejar de recibir", "baja", "Obligatorio", "v:roundrect", `class="pf-btn`, "Vence pronto", "Vencida"} {
			if strings.Contains(h, bad) || strings.Contains(m.Text, bad) {
				t.Errorf("%s: contains %q", k, bad)
			}
		}
		// The only link is the logo to the app home.
		if n := strings.Count(h, "<a "); n != 1 {
			t.Errorf("%s: %d links, want 1 (logo)", k, n)
		}
		visible := visibleText(h)
		for _, want := range []string{s8Copy[k][1], s8Copy[k][2], s8Copy[k][3], "{####}"} {
			if !strings.Contains(visible, want) {
				t.Errorf("%s: visible text lacks %q", k, want)
			}
		}
	}
}

func TestRenderAccountPostalAddress(t *testing.T) {
	m, err := RenderAccount(AccountSettings{AppBaseURL: accountTestBase, PostalAddress: " Av. Reforma 1, CDMX "}, AccountEmails[AccountSignUp])
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(m.HTML, "PeopleFlow · Av. Reforma 1, CDMX") {
		t.Error("legal line lacks the postal address")
	}
}

func TestRenderAccountRejectsInvalidInput(t *testing.T) {
	ok := AccountEmails[AccountSignUp]
	for name, tc := range map[string]struct {
		s AccountSettings
		v func(AccountView) AccountView
	}{
		"bad base":       {AccountSettings{AppBaseURL: "ftp://x"}, func(v AccountView) AccountView { return v }},
		"no base":        {AccountSettings{}, func(v AccountView) AccountView { return v }},
		"bad postal":     {AccountSettings{AppBaseURL: accountTestBase, PostalAddress: "a\x00b"}, func(v AccountView) AccountView { return v }},
		"no subject":     {AccountSettings{AppBaseURL: accountTestBase}, func(v AccountView) AccountView { v.Subject = " "; return v }},
		"no heading":     {AccountSettings{AppBaseURL: accountTestBase}, func(v AccountView) AccountView { v.Heading = ""; return v }},
		"no line":        {AccountSettings{AppBaseURL: accountTestBase}, func(v AccountView) AccountView { v.Line = ""; return v }},
		"no footer line": {AccountSettings{AppBaseURL: accountTestBase}, func(v AccountView) AccountView { v.FooterLine = ""; return v }},
	} {
		if _, err := RenderAccount(tc.s, tc.v(ok)); err == nil {
			t.Errorf("%s: want error", name)
		}
	}
}

// Data values are escaped and cleaned like notification variables; the
// placeholder braces and hashes pass html/template unchanged.
func TestRenderAccountEscapesAndCleans(t *testing.T) {
	v := AccountEmails[AccountSignUp]
	v.Heading = "<b>Hola</b>"
	v.Note = "uno\r\ndos"
	v.Code = "{####}"
	m, err := RenderAccount(AccountSettings{AppBaseURL: accountTestBase}, v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(m.HTML, "<b>Hola</b>") || !strings.Contains(m.HTML, "&lt;b&gt;Hola&lt;/b&gt;") {
		t.Error("heading not escaped")
	}
	if !strings.Contains(m.Text, "uno dos") || strings.Contains(m.HTML, "uno\r\ndos") {
		t.Error("note not cleaned")
	}
}

// Without a code or note the optional blocks disappear entirely.
func TestRenderAccountOptionalBlocks(t *testing.T) {
	v := AccountEmails[AccountSignUp]
	v.Code, v.Note = "", ""
	m, err := RenderAccount(AccountSettings{AppBaseURL: accountTestBase}, v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(m.HTML, "pf-otp") || strings.Contains(m.HTML, "pf-note") {
		t.Error("empty code or note still renders its block")
	}
	if want := s8Copy[AccountSignUp][1] + "\n\n" + s8Copy[AccountSignUp][2] + "\n\n--\n" + accountTestFooter + "\n"; m.Text != want {
		t.Errorf("text %q", m.Text)
	}
}
