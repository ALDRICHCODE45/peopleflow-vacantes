package email

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

const clientToken = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdE"

func clientRenderer(t *testing.T) *ClientRenderer {
	t.Helper()
	r, err := NewClientRenderer(Settings{From: testFrom, AppBaseURL: testBase})
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func clientView(kind ClientKind) ClientView {
	due := time.Date(2027, 1, 9, 5, 59, 0, 0, time.UTC) // Friday 8, 23:59 in Mexico City
	return ClientView{DeliveryID: uuid.MustParse("0199aaaa-0000-7000-8000-000000000001"), Kind: kind, To: "laura.mendez@cerroalto.example", Recruiter: "Daniela Ríos", RecruiterEmail: "daniela@altavista.example",
		Agency: "Altavista Talento", Vacancy: "Coordinador de Logística", Message: "Laura, ya hablé con los tres.\r\n\r\n\r\nPueden entrevistarse <esta semana>.", DueAt: &due, Total: 3, Remaining: 3, LinkToken: clientToken}
}

// The words of every email, as the person reads them without images or styles.
func TestClientEmails_Words(t *testing.T) {
	link := testBase + "/portal/" + clientToken
	footer := "\n--\nEste enlace es solo para ti. No lo reenvíes: abre datos personales.\n"
	stop := "Dejar de recibir recordatorios: " + link + "/recordatorios\n"
	for name, c := range map[string]struct {
		view          func(*ClientView)
		kind          ClientKind
		subject, text string
	}{
		"invitation": {nil, ClientInvitation, "3 candidatos para Coordinador de Logística",
			"3 candidatos para Coordinador de Logística\n\nLaura, ya hablé con los tres.\n\nPueden entrevistarse <esta semana>.\nDaniela Ríos\n\nVer a los candidatos: " + link +
				"\n\nTienes hasta el viernes 8 de enero para responder.\nNo necesitas contraseña.\n" + footer + stop},
		"invitation for one without a date": {func(v *ClientView) { v.Total, v.Remaining, v.DueAt, v.Message = 1, 1, nil, "Te va a gustar." }, ClientInvitation, "1 candidato para Coordinador de Logística",
			"1 candidato para Coordinador de Logística\n\nTe va a gustar.\nDaniela Ríos\n\nVer al candidato: " + link + "\n\nNo necesitas contraseña.\n" + footer + stop},
		"reminder before any answer": {nil, ClientReminder, "Te faltan 3 por responder",
			"Te faltan 3 candidatos por responder\n\nDaniela espera tu respuesta sobre Coordinador de Logística.\n\nVer a los candidatos: " + link + "\n\nTienes hasta el viernes 8 de enero para responder.\n" + footer + stop},
		"reminder halfway": {func(v *ClientView) { v.Remaining, v.DueAt = 1, nil }, ClientReminder, "Te falta 1 por responder",
			"Te falta 1 candidato por responder\n\nYa hay respuesta sobre 2 de los 3 que te mandó Daniela para Coordinador de Logística.\n\nSeguir donde me quedé: " + link + "\n" + footer + stop},
		"renewal": {nil, ClientRenewal, "Tu enlace nuevo para Altavista Talento",
			"Aquí está tu enlace nuevo\n\nAbre lo que te mandó Daniela para Coordinador de Logística.\n\nVer a los candidatos: " + link + "\n\nSirve una vez y dura 14 días.\nSi no lo pediste, ignora este correo.\n" + footer},
		"reply": {nil, ClientReply, "Daniela te respondió sobre Coordinador de Logística",
			"Daniela te respondió\n\nTienes un mensaje nuevo sobre un candidato para Coordinador de Logística. Por privacidad no lo incluimos aquí.\n\nLeer el mensaje: " + link + "\n" + footer},
	} {
		t.Run(name, func(t *testing.T) {
			v := clientView(c.kind)
			if c.view != nil {
				c.view(&v)
			}
			m, err := clientRenderer(t).Render(v)
			if err != nil {
				t.Fatal(err)
			}
			if m.Subject != c.subject {
				t.Errorf("subject %q", m.Subject)
			}
			if m.Text != c.text {
				t.Errorf("text:\n%s\nwant:\n%s", m.Text, c.text)
			}
			if m.To != "laura.mendez@cerroalto.example" || m.MessageID != "<0199aaaa-0000-7000-8000-000000000001@"+clientRenderer(t).domain+">" {
				t.Errorf("envelope %q %q", m.To, m.MessageID)
			}
			raw, err := BuildRaw(m, time.Now())
			if err != nil {
				t.Fatal(err)
			}
			if raw.From.Name != "Daniela Ríos, Altavista Talento" || raw.From.Address != clientRenderer(t).address {
				t.Errorf("from %v", raw.From)
			}
			if got := m.Headers["Reply-To"]; !strings.Contains(got, "<daniela@altavista.example>") {
				t.Errorf("reply-to %q", got)
			}
			if oneClick := m.Headers["List-Unsubscribe"] != ""; oneClick != (c.kind == ClientReminder) {
				t.Errorf("one-click unsubscribe %v", oneClick)
			}
			if strings.Contains(m.String(), clientToken) || strings.Contains(m.String(), "laura") {
				t.Error("the message prints its secrets")
			}
			if strings.Contains(m.HTML, "Mis preferencias") || strings.Contains(m.HTML, PathEmailLogo) {
				t.Error("a client has no preferences and gets the agency's email")
			}
		})
	}
}

func TestClientEmails_KeepTheRecruitersWordsHarmless(t *testing.T) {
	v := clientView(ClientInvitation)
	v.Message, v.Recruiter, v.Agency, v.Vacancy = "Hola **Laura** <img src=x onerror=alert(1)>", "Dani\r\nBcc: x@y.example", "A & B", "Jefe \x02x\x03"
	m, err := clientRenderer(t).Render(v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(m.HTML, "<img src=x") || !strings.Contains(m.HTML, "Hola **Laura** &lt;img src=x onerror=alert(1)&gt;") {
		t.Error("the message was not escaped as it was typed")
	}
	raw, err := BuildRaw(m, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw.Data), "\r\nBcc:") {
		t.Error("a name added a header")
	}
}

func TestClientEmails_RefuseWhatIsNotComplete(t *testing.T) {
	for name, breakIt := range map[string]func(*ClientView){
		"no address": func(v *ClientView) { v.To = " " }, "no link": func(v *ClientView) { v.LinkToken = "x" }, "nobody to show": func(v *ClientView) { v.Total, v.Remaining = 0, 0 },
		"nothing left": func(v *ClientView) { v.Kind, v.Remaining = ClientReminder, 0 }, "unknown kind": func(v *ClientView) { v.Kind = "other" },
	} {
		v := clientView(ClientInvitation)
		breakIt(&v)
		if _, err := clientRenderer(t).Render(v); err == nil {
			t.Errorf("%s: rendered", name)
		} else if strings.Contains(err.Error(), clientToken) {
			t.Errorf("%s: the error carries the link", name)
		}
	}
}

// Run with -update to rewrite; look at the file in a browser before committing it.
func TestClientEmails_Goldens(t *testing.T) {
	for _, kind := range []ClientKind{ClientInvitation, ClientReminder, ClientRenewal, ClientReply} {
		m, err := clientRenderer(t).Render(clientView(kind))
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join("testdata", "client_"+string(kind)+".html")
		if *updateGolden {
			if err := os.WriteFile(path, []byte(m.HTML), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		want, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		if string(want) != m.HTML {
			t.Errorf("%s differs from its golden file", kind)
		}
	}
}

// A vacancy may be called «¡Urgente!!»: those are not our marks, and the email must leave.
func TestClientEmails_TitleWithMarks(t *testing.T) {
	for _, kind := range []ClientKind{ClientReminder, ClientRenewal, ClientReply} {
		v := clientView(kind)
		v.Vacancy = "¡Urgente!! **Chef"
		m, err := clientRenderer(t).Render(v)
		if err != nil || !strings.Contains(m.Text, "¡Urgente! *Chef") {
			t.Errorf("%s: %v\n%s", kind, err, m.Text)
		}
	}
}
