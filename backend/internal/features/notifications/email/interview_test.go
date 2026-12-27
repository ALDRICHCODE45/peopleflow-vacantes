package email

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

const interviewToken = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOP0"

func interviewView(kind InterviewKind, change func(*InterviewView)) InterviewView {
	v := InterviewView{DeliveryID: uuid.MustParse("01a00000-0000-7000-8000-0000000000d1"), InterviewID: uuid.MustParse("01a00000-0000-7000-8000-00000000000a"), Kind: kind,
		To: "ana@correo.example", Name: "Ana Sofía Ruiz", ForCandidate: true, Recruiter: "Daniela Ríos", RecruiterEmail: "daniela@altavista.example", Agency: "Altavista Talento",
		Vacancy: "Coordinador de Logística", Client: "Distribuidora Cerro Alto", Candidate: "Ana Sofía Ruiz", With: []string{"Laura Méndez"}, Sequence: 1, Minutes: 45,
		StartsAt: time.Date(2027, 1, 7, 16, 30, 0, 0, time.UTC), Mode: "video", Place: "https://meet.example/abc", Message: "Ten a la mano un ejemplo.\nTe esperamos.", LinkToken: interviewToken}
	if change != nil {
		change(&v)
	}
	return v
}

func forLaura(v *InterviewView) {
	v.To, v.Name, v.ForCandidate, v.With = "laura@cerroalto.example", "Laura Méndez", false, nil
}

var interviewNow = time.Date(2027, 1, 5, 18, 0, 0, 0, time.UTC)

func renderInterview(t *testing.T, v InterviewView) Message {
	t.Helper()
	r, err := NewInterviewRenderer(Settings{From: "PeopleFlow <no-reply@peopleflow.example>", AppBaseURL: "https://app.peopleflow.example", PostalAddress: "Av. Reforma 1, CDMX"})
	if err != nil {
		t.Fatal(err)
	}
	out, err := r.Render(v, interviewNow)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// Each email, as text: the words of design/interviews/06.
func TestInterviewEmails_Words(t *testing.T) {
	page := "https://app.peopleflow.example/entrevista/" + interviewToken
	answers := "\nConfirmo: " + page + "?respuesta=si\n\nNo puedo: " + page + "?respuesta=no\n"
	aside := "\n¿Se complicó algo? Avísale a Daniela: " + page + "?respuesta=no\n"
	box := "Jueves 7 de enero, 10:30\n45 minutos, hasta las 11:15\nHora del centro de México\nVideollamada: https://meet.example/abc\n"
	about := "\nPara Coordinador de Logística en Distribuidora Cerro Alto.\n\n"
	friday := time.Date(2027, 1, 8, 15, 0, 0, 0, time.UTC)
	for name, tc := range map[string]struct {
		view          InterviewView
		subject, text string
	}{
		"invitation": {interviewView(InterviewInvitation, nil), "Tu entrevista: jueves 7 de enero, 10:30",
			"Ana, tienes una entrevista\n" + about + box + "Con Laura Méndez\n\nTen a la mano un ejemplo.\nTe esperamos.\nDaniela Ríos\n" + answers},
		"invitation to the client": {interviewView(InterviewInvitation, forLaura), "Entrevista con Ana: jueves 7 de enero, 10:30",
			"Laura, tienes una entrevista con Ana\n" + about + box + "\nTen a la mano un ejemplo.\nTe esperamos.\nDaniela Ríos\n" + answers},
		"changed": {interviewView(InterviewChanged, func(v *InterviewView) { before := v.StartsAt; v.Before, v.StartsAt = &before, friday }), "Cambió la hora de tu entrevista",
			"Tu entrevista cambió de hora\n" + about + "Antes: Jueves 7 de enero, 10:30\nViernes 8 de enero, 9:00\n45 minutos, hasta las 9:45\nHora del centro de México\nVideollamada: https://meet.example/abc\nCon Laura Méndez\n" + answers},
		// Only the link was added: they had said yes, and nobody asks again.
		"changed, not the hour": {interviewView(InterviewChanged, func(v *InterviewView) { before := v.StartsAt; v.Before, v.Answered = &before, true }), "Cambió tu entrevista",
			"Cambió tu entrevista\n" + about + box + "Con Laura Méndez\n\nVer los detalles: " + page + "\n\nYa habías confirmado, no hace falta que respondas otra vez.\n"},
		"cancelled": {interviewView(InterviewCancelled, func(v *InterviewView) { forLaura(v); v.Message = "Se cubrió la vacante." }), "Se canceló la entrevista con Ana",
			"Se canceló la entrevista con Ana\n" + about + "Antes: Jueves 7 de enero, 10:30\n\nSe cubrió la vacante.\nDaniela Ríos\n"},
		"the day before": {interviewView(InterviewDayBefore, nil), "Mañana es tu entrevista, 10:30", "Mañana a las 10:30 es tu entrevista\n" + about + box + "Con Laura Méndez\n" + answers},
		"the day before, confirmed": {interviewView(InterviewDayBefore, func(v *InterviewView) { v.Answered = true }), "Mañana es tu entrevista, 10:30",
			"Mañana a las 10:30 es tu entrevista\n" + about + box + "Con Laura Méndez\n\nVer los detalles: " + page + "\n" + aside + "\nYa confirmaste.\n"},
		"soon": {interviewView(InterviewSoon, nil), "Empieza en media hora: tu entrevista",
			"Tu entrevista empieza en media hora\n" + about + box + "Con Laura Méndez\n\nEntrar a la videollamada: https://meet.example/abc\n" + aside},
		"nudge": {interviewView(InterviewNudge, nil), "¿Puedes el jueves 7 de enero, 10:30?",
			"Ana, ¿puedes el jueves 7 de enero a las 10:30?\n\nEs para tu entrevista de Coordinador de Logística.\n\n" + box + "Con Laura Méndez\n" + answers},
	} {
		got := renderInterview(t, tc.view)
		body, _, _ := strings.Cut(got.Text, "\n--\n")
		if got.Subject != tc.subject || !strings.HasSuffix(strings.TrimRight(body, "\n"), strings.TrimRight(tc.text, "\n")) {
			t.Errorf("%s: %s\n%s\n--- want\n%s\n%s", name, got.Subject, body, tc.subject, tc.text)
		}
		if dir := os.Getenv("INTERVIEW_EMAILS_DIR"); dir != "" {
			if err := os.WriteFile(filepath.Join(dir, strings.NewReplacer(" ", "-", ",", "").Replace(name)+".html"), []byte(got.HTML), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
}

// S3.1: nothing that leaves for somebody else holds more than the first name.
func TestInterviewEmails_OnlyTheFirstName(t *testing.T) {
	for _, kind := range []InterviewKind{InterviewInvitation, InterviewChanged, InterviewCancelled, InterviewDayBefore, InterviewSoon, InterviewNudge} {
		got := renderInterview(t, interviewView(kind, forLaura))
		everything := got.Subject + got.Text + got.HTML
		if got.Calendar != nil {
			everything += unfold(got.Calendar.Content)
		}
		if strings.Contains(everything, "Ruiz") || strings.Contains(everything, "Sofía") || !strings.Contains(everything, "Ana") {
			t.Errorf("%s: %s\n%s", kind, got.Subject, got.Text)
		}
	}
}

func TestInterviewEmails_CalendarFile(t *testing.T) {
	for kind, method := range map[InterviewKind]string{InterviewInvitation: "REQUEST", InterviewChanged: "REQUEST", InterviewCancelled: "CANCEL", InterviewDayBefore: "", InterviewSoon: "", InterviewNudge: ""} {
		got := renderInterview(t, interviewView(kind, nil)).Calendar
		if (got == nil) != (method == "") || got != nil && got.Method != method {
			t.Errorf("%s: %+v", kind, got)
		}
	}
	file := unfold(renderInterview(t, interviewView(InterviewInvitation, nil)).Calendar.Content)
	for _, line := range []string{"SUMMARY:Entrevista: Coordinador de Logística", "LOCATION:https://meet.example/abc", `ORGANIZER;CN="Daniela Ríos":mailto:daniela@altavista.example`, `CN="Ana Sofía Ruiz":mailto:ana@correo.example`,
		`DESCRIPTION:Con Laura Méndez.\n\nTen a la mano un ejemplo.\nTe esperamos.\n\nSi algo cambia\, avisa aquí: https://app.peopleflow.example/entrevista/` + interviewToken} {
		if !strings.Contains(file, line+"\r\n") {
			t.Errorf("without %q:\n%s", line, file)
		}
	}
	// Whoever scheduled left the agency: the calendar still has somebody to name.
	if file := unfold(renderInterview(t, interviewView(InterviewInvitation, func(v *InterviewView) { v.Recruiter, v.RecruiterEmail = "", "" })).Calendar.Content); !strings.Contains(file, `ORGANIZER;CN="Tu reclutador":mailto:no-reply@peopleflow.example`) {
		t.Error(file)
	}
}

// Half an hour before there is one button, and it takes them there.
func TestInterviewEmails_SoonTakesThemThere(t *testing.T) {
	page := "https://app.peopleflow.example/entrevista/" + interviewToken
	for name, tc := range map[string]struct{ mode, place, want string }{
		"in person":          {"in_person", "Av. Juárez 10, Centro", "Cómo llegar: https://www.google.com/maps/search/?api=1&query=Av.+Ju%C3%A1rez+10%2C+Centro"},
		"a pin of the map":   {"in_person", "https://maps.example/x", "Cómo llegar: https://maps.example/x"},
		"by phone":           {"phone", "55 1234 5678", "Por teléfono: 55 1234 5678"},
		"without a link yet": {"video", "", "El enlace de la videollamada viene en camino."},
		"not a link":         {"video", "javascript:alert(1)", "Ver los detalles: " + page},
	} {
		got := renderInterview(t, interviewView(InterviewSoon, func(v *InterviewView) { v.Mode, v.Place = tc.mode, tc.place }))
		if !strings.Contains(got.Text, tc.want) || strings.Contains(got.HTML, `href="javascript`) {
			t.Errorf("%s: %s", name, got.Text)
		}
	}
}

// An email that could not leave on time does not say «media hora» five minutes before.
func TestInterviewEmails_SoonButLate(t *testing.T) {
	r, err := NewInterviewRenderer(Settings{From: "no-reply@peopleflow.example", AppBaseURL: "https://app.peopleflow.example"})
	if err != nil {
		t.Fatal(err)
	}
	v := interviewView(InterviewSoon, nil)
	for before, want := range map[time.Duration]string{30 * time.Minute: "Empieza en media hora: tu entrevista", 5 * time.Minute: "Empieza muy pronto: tu entrevista"} {
		got, err := r.Render(v, v.StartsAt.Add(-before))
		if err != nil || got.Subject != want || before < lateReminder && strings.Contains(got.Text+got.HTML, "media hora") {
			t.Errorf("%s before: %q %v", before, got.Subject, err)
		}
	}
}

// What a person types is text: in HTML, in the marks of the style, and in the headers.
func TestInterviewEmails_WhatPeopleType(t *testing.T) {
	got := renderInterview(t, interviewView(InterviewInvitation, func(v *InterviewView) {
		v.Vacancy, v.Message, v.Place, v.With = "¡¡Urgente!! **Chef** <b>", "<script>\nadiós", `Piso 2 "B" <i>`, []string{"<u>Laura"}
		v.Name, v.Client, v.Mode = "", "A & B", "in_person"
	}))
	for _, bad := range []string{"<script>", "<b>", "<i>", "<u>"} {
		if strings.Contains(got.HTML, bad) {
			t.Errorf("%s reached the HTML", bad)
		}
	}
	if !strings.Contains(got.HTML, "&lt;script&gt;<br>adiós") || !strings.Contains(got.Text, "Tienes una entrevista\n") || !strings.Contains(got.HTML, "¡¡Urgente!") {
		t.Error(got.Text)
	}
	if got.Headers["Reply-To"] != `=?utf-8?q?Daniela_R=C3=ADos?= <daniela@altavista.example>` || got.Headers["Auto-Submitted"] != "auto-generated" || got.MessageID != "<01a00000-0000-7000-8000-0000000000d1@peopleflow.example>" || got.Type != "interview_invitation" {
		t.Errorf("%+v", got.Headers)
	}
	if got := renderInterview(t, interviewView(InterviewNudge, func(v *InterviewView) { v.RecruiterEmail = "no es un correo" })); got.Headers["Reply-To"] != "" {
		t.Error(got.Headers)
	}
}

func TestInterviewEmails_Incomplete(t *testing.T) {
	r, err := NewInterviewRenderer(Settings{From: "no-reply@peopleflow.example", AppBaseURL: "https://app.peopleflow.example"})
	if err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*InterviewView){
		"no address": func(v *InterviewView) { v.To = "" }, "no link": func(v *InterviewView) { v.LinkToken = "secret-value" }, "no hour": func(v *InterviewView) { v.StartsAt = time.Time{} },
		"no interview": func(v *InterviewView) { v.InterviewID = uuid.Nil }, "unknown": func(v *InterviewView) { v.Kind = "other" },
	} {
		if got, err := r.Render(interviewView(InterviewInvitation, change), interviewNow); err == nil || strings.Contains(err.Error(), "secret") {
			t.Errorf("%s: %v %v", name, got.Subject, err)
		}
	}
}

func TestDurationAndNames(t *testing.T) {
	for minutes, want := range map[int]string{5: "5 minutos", 60: "1 hora", 90: "1 h 30 min", 120: "2 horas"} {
		if got := duration(minutes); got != want {
			t.Errorf("%d: %s", minutes, got)
		}
	}
	for want, names := range map[string][]string{"": nil, "Laura": {"Laura", " "}, "Laura y Beto": {"Laura", "Beto"}, "Laura, Beto e Inés": {"Laura", "Beto", "Inés"}} {
		if got := list(names); got != want {
			t.Errorf("%q, want %q", got, want)
		}
	}
}
