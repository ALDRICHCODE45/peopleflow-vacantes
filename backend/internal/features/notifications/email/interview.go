package email

import (
	"bytes"
	"errors"
	"fmt"
	htmlstd "html"
	htmltemplate "html/template"
	"net/mail"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Emails about an interview (interviews-v1 §4, design/interviews/06): the layout of the emails to a client, signed by the
// recruiter and their agency. Whoever is not the candidate reads only the candidate's first name (S3.1).

// InterviewKind names one email about an interview.
type InterviewKind string

const (
	InterviewInvitation InterviewKind = "invitation"
	InterviewChanged    InterviewKind = "changed"
	InterviewCancelled  InterviewKind = "cancelled"
	InterviewDayBefore  InterviewKind = "day_before"
	InterviewSoon       InterviewKind = "soon"
	InterviewNudge      InterviewKind = "nudge"
)

// InterviewView is everything one of these emails may show. LinkToken opens the page of the guest: a view must not be logged.
type InterviewView struct {
	DeliveryID, InterviewID   uuid.UUID
	Kind                      InterviewKind
	To, Name                  string
	ForCandidate              bool
	Recruiter, RecruiterEmail string
	Agency, Vacancy, Client   string
	Candidate                 string
	// With is who else comes, without the candidate.
	With []string
	// Sequence numbers the calendar file: only a greater one changes what the calendar has.
	Sequence, Minutes int
	StartsAt          time.Time
	// Before is the hour this guest knows, when it is another one.
	Before *time.Time
	// Mode is video, in_person or phone; Place its link, address or number.
	Mode, Place string
	// Message is what the recruiter wrote, or why it was cancelled.
	Message   string
	Answered  bool
	LinkToken string
}

// fact is one line of the box with when, how and with whom.
type fact struct {
	Text, Label, URL string
	Strong, Gone     bool
}

const (
	pathInterview       = "/entrevista/"
	interviewFooterLine = "Este enlace es solo para ti."
	labelConfirm        = "Confirmo"
	labelDecline        = "No puedo"
	labelDetails        = "Ver los detalles"
	// lateReminder is when «en media hora» stops being true, for an email that could not leave on time.
	lateReminder = 20 * time.Minute
)

// InterviewRenderer writes the emails about an interview and their calendar file.
type InterviewRenderer struct{ address, domain, base, legal string }

// NewInterviewRenderer uses the sender, the origin and the postal address of the settings.
func NewInterviewRenderer(s Settings) (*InterviewRenderer, error) {
	r, err := NewClientRenderer(s)
	if err != nil {
		return nil, err
	}
	return &InterviewRenderer{address: r.address, domain: r.domain, base: r.base, legal: r.legal}, nil
}

// interviewCopy is what changes from one kind to another; line uses the ** marks of the notification styles.
type interviewCopy struct {
	subject, preheader, heading, line string
	button, url                       string
	// ask shows the two answers; aside is the way to say that something changed.
	ask, aside bool
	after      []string
	facts      []fact
}

// Render builds the message of one email.
func (r *InterviewRenderer) Render(v InterviewView, now time.Time) (Message, error) {
	if v.DeliveryID == uuid.Nil || v.InterviewID == uuid.Nil || strings.TrimSpace(v.To) == "" || !portalTokenPattern.MatchString(v.LinkToken) || v.StartsAt.IsZero() || v.Minutes < 1 {
		return Message{}, errors.New("email: incomplete interview view")
	}
	v.Recruiter, v.Agency, v.Vacancy = orFallback(&v.Recruiter, fallbackRecruiter), orFallback(&v.Agency, fallbackCompanyName), orFallback(&v.Vacancy, fallbackJobTitle)
	v.Name, v.Client, v.Place, v.Message = clean(v.Name), clean(v.Client), clean(v.Place), paragraphs(v.Message)
	if v.Candidate = clean(v.Candidate); !v.ForCandidate {
		v.Candidate = givenName(v.Candidate)
	}
	text, err := interviewText(v, now)
	if err != nil {
		return Message{}, err
	}
	page := r.page(v)
	line := toSentinels(text.line)
	glyph := companyInitials(v.Agency)
	if glyph == "" {
		glyph = glyphNeutral
	}
	data := layoutData{
		Subject: text.subject, Preheader: text.preheader, Heading: text.heading, Line: stripSentinels.Replace(line), Body: richBody(line, tones[tonePrimary]), Facts: text.facts, After: text.after,
		HomeURL: r.base, Tone: tones[tonePrimary], Glyph: glyph, GlyphSize: glyphFontSize(glyph), Eyebrow: v.Agency, FooterLine: interviewFooterLine, Legal: v.Agency + ", con " + r.legal,
	}
	switch {
	case text.ask:
		data.Button, data.AppURL, data.SecondLabel, data.SecondURL = labelConfirm, page+"?respuesta=si", labelDecline, page+"?respuesta=no"
	case text.button != "":
		data.Button, data.AppURL = text.button, text.url
		if data.AppURL == "" {
			data.AppURL = page
		}
	}
	if data.Button != "" {
		data.VMLButton = vmlButton(data.AppURL, data.Button)
	}
	if text.aside {
		data.Aside, data.AsideLabel, data.AsideURL = "¿Se complicó algo?", "Avísale a "+givenName(v.Recruiter), page+"?respuesta=no"
		if v.Recruiter == fallbackRecruiter {
			data.AsideLabel = "Avisa aquí"
		}
	}
	if v.Message != "" && (v.Kind == InterviewInvitation || v.Kind == InterviewCancelled) {
		data.QuoteText, data.QuoteBy = v.Message, v.Recruiter
		data.Quote = htmltemplate.HTML(strings.ReplaceAll(htmlstd.EscapeString(v.Message), "\n", "<br>")) //nolint:gosec // escaped just here
	}
	headers := map[string]string{"Auto-Submitted": "auto-generated"}
	if reply, err := mail.ParseAddress(strings.TrimSpace(v.RecruiterEmail)); err == nil {
		headers["Reply-To"] = (&mail.Address{Name: displayName(v.Recruiter), Address: reply.Address}).String()
	}
	var file *Calendar
	if v.Kind == InterviewInvitation || v.Kind == InterviewChanged || v.Kind == InterviewCancelled {
		if file, err = r.Calendar(v, now); err != nil {
			return Message{}, err
		}
	}
	var plain, html bytes.Buffer
	if err := textLayout.Execute(&plain, data); err != nil {
		return Message{}, errors.New("email: text layout failed")
	}
	if err := htmlLayout.Execute(&html, data); err != nil {
		return Message{}, errors.New("email: html layout failed")
	}
	kind := "interview_" + string(v.Kind)
	return Message{To: strings.TrimSpace(v.To), From: (&mail.Address{Name: displayName(v.Recruiter + ", " + v.Agency), Address: r.address}).String(), Subject: data.Subject,
		Text: plain.String(), HTML: html.String(), MessageID: "<" + v.DeliveryID.String() + "@" + r.domain + ">", Headers: headers,
		DeliveryID: v.DeliveryID.String(), Type: kind, Template: kind, Calendar: file}, nil
}

// Calendar is the file of one guest, for an email or to download from their page.
func (r *InterviewRenderer) Calendar(v InterviewView, now time.Time) (*Calendar, error) {
	recruiter := mail.Address{Name: orFallback(&v.Recruiter, fallbackRecruiter), Address: r.address}
	if parsed, err := mail.ParseAddress(strings.TrimSpace(v.RecruiterEmail)); err == nil {
		recruiter.Address = parsed.Address
	}
	title := "Entrevista: "
	if first := givenName(clean(v.Candidate)); !v.ForCandidate && first != "" {
		title = "Entrevista con " + first + ": "
	}
	about := []string{}
	if len(v.With) > 0 {
		about = append(about, "Con "+list(v.With)+".")
	}
	if message := paragraphs(v.Message); message != "" {
		about = append(about, message)
	}
	if v.Kind != InterviewCancelled {
		about = append(about, "Si algo cambia, avisa aquí: "+r.page(v))
	}
	return NewCalendar(Event{ID: v.InterviewID, Sequence: v.Sequence, Cancelled: v.Kind == InterviewCancelled, StartsAt: v.StartsAt, Minutes: v.Minutes,
		Summary: title + orFallback(&v.Vacancy, fallbackJobTitle), Description: strings.Join(about, "\n\n"), Location: clean(v.Place), Organizer: recruiter, Attendee: mail.Address{Name: v.Name, Address: v.To}}, r.domain, now)
}

func (r *InterviewRenderer) page(v InterviewView) string { return r.base + pathInterview + v.LinkToken }

func interviewText(v InterviewView, now time.Time) (interviewCopy, error) {
	day, at := formatWeekday(v.StartsAt), clock(v.StartsAt)
	when := day + ", " + at
	// «tu entrevista» for the candidate, «la entrevista con Ana» for everybody else.
	mine, with := "tu entrevista", ""
	if !v.ForCandidate {
		mine = "la entrevista"
		if v.Candidate != "" {
			with = " con " + v.Candidate
		}
	}
	about := "Para **" + unmarked(v.Vacancy) + "**"
	if v.Client != "" {
		about += " en " + unmarked(v.Client)
	}
	about += "."
	out := interviewCopy{line: about, facts: interviewFacts(v)}
	switch v.Kind {
	case InterviewInvitation:
		out.subject, out.heading = "Tu entrevista: "+when, called(v.Name, "tienes una entrevista"+with)
		if !v.ForCandidate {
			out.subject = "Entrevista" + with + ": " + when
		}
		out.preheader, out.ask = v.Vacancy, true
	case InterviewChanged:
		out.subject, out.heading = "Cambió "+mine+with, "Cambió "+mine+with
		out.preheader = "Es el " + when
		if v.Before != nil && !v.Before.Equal(v.StartsAt) {
			out.subject, out.heading = "Cambió la hora de "+mine+with, upper(mine)+with+" cambió de hora"
			out.preheader = "Ahora es el " + when
		}
		out.ask = !v.Answered
		if v.Answered {
			out.button, out.after = labelDetails, []string{"Ya habías confirmado, no hace falta que respondas otra vez."}
		}
	case InterviewCancelled:
		out.subject, out.heading = "Se canceló "+mine+with, "Se canceló "+mine+with
		out.preheader = "Era el " + when
		out.facts = []fact{{Text: upper(when), Gone: true}}
	case InterviewDayBefore:
		out.subject, out.heading = "Mañana es "+mine+with+", "+at, "Mañana a las "+at+" es "+mine+with
		out.preheader = v.Vacancy
		if out.ask = !v.Answered; v.Answered {
			out.button, out.after, out.aside = labelDetails, []string{"Ya confirmaste."}, true
		}
	case InterviewSoon:
		in := "en media hora"
		if v.StartsAt.Sub(now) < lateReminder {
			in = "muy pronto"
		}
		out.subject, out.heading = "Empieza "+in+": "+mine+with, upper(mine)+with+" empieza "+in
		out.preheader, out.button, out.aside = at+", "+v.Vacancy, labelDetails, true
		switch {
		case v.Mode == "video" && webLink(v.Place):
			out.button, out.url = "Entrar a la videollamada", v.Place
		case v.Mode == "video" && v.Place == "":
			out.after = []string{"El enlace de la videollamada viene en camino."}
		case v.Mode == "in_person" && webLink(v.Place):
			out.button, out.url = "Cómo llegar", v.Place
		case v.Mode == "in_person" && v.Place != "":
			out.button, out.url = "Cómo llegar", "https://www.google.com/maps/search/?api=1&query="+url.QueryEscape(v.Place)
		}
	case InterviewNudge:
		out.subject, out.heading = "¿Puedes el "+when+"?", called(v.Name, "¿puedes el "+day+" a las "+at+"?")
		out.line = upper(strings.TrimPrefix(mine, "la ")) + with + " para **" + unmarked(v.Vacancy) + "**."
		if v.ForCandidate {
			out.line = "Es para tu entrevista de **" + unmarked(v.Vacancy) + "**."
		}
		out.preheader, out.ask = v.Vacancy, true
	default:
		return out, errors.New("email: unknown interview email")
	}
	return out, nil
}

// interviewFacts is when, how and with whom, in that order.
func interviewFacts(v InterviewView) []fact {
	var out []fact
	if v.Kind == InterviewChanged && v.Before != nil && !v.Before.Equal(v.StartsAt) {
		out = append(out, fact{Text: upper(formatWeekday(*v.Before)) + ", " + clock(*v.Before), Gone: true})
	}
	ends := v.StartsAt.Add(time.Duration(v.Minutes) * time.Minute)
	out = append(out, fact{Text: upper(formatWeekday(v.StartsAt)) + ", " + clock(v.StartsAt), Strong: true},
		fact{Text: duration(v.Minutes) + ", hasta las " + clock(ends)}, fact{Text: "Hora del centro de México"})
	how := fact{Text: map[string]string{"video": "Videollamada", "in_person": "En persona", "phone": "Por teléfono"}[v.Mode]}
	switch {
	case how.Text == "":
	case webLink(v.Place):
		how.Text, how.URL, how.Label = how.Text+": ", v.Place, strings.TrimPrefix(strings.TrimPrefix(v.Place, "https://"), "http://")
	case v.Place != "":
		how.Text += ": " + v.Place
	case v.Mode == "video":
		how.Text += ". El enlace te llega antes de empezar"
	}
	if how.Text != "" {
		out = append(out, how)
	}
	if len(v.With) > 0 {
		out = append(out, fact{Text: "Con " + list(v.With)})
	}
	return out
}

func called(name, rest string) string {
	if first := givenName(name); first != "" {
		return first + ", " + rest
	}
	if question, ok := strings.CutPrefix(rest, "¿"); ok {
		return "¿" + upper(question)
	}
	return upper(rest)
}

func clock(at time.Time) string { return strings.TrimPrefix(at.In(mexicoCity).Format("15:04"), "0") }

func duration(minutes int) string {
	hours, rest := minutes/60, minutes%60
	switch {
	case hours == 0:
		return fmt.Sprintf("%d minutos", rest)
	case rest == 0:
		return fmt.Sprintf("%d %s", hours, plural(hours, "hora", "horas"))
	}
	return fmt.Sprintf("%d h %d min", hours, rest)
}

func upper(text string) string {
	first, size := utf8.DecodeRuneInString(text)
	return string(unicode.ToUpper(first)) + text[size:]
}

// list joins names as a person says them: «Laura», «Laura y Roberto», «Laura, Roberto e Inés».
func list(names []string) string {
	clear := make([]string, 0, len(names))
	for _, name := range names {
		if name = clean(name); name != "" {
			clear = append(clear, name)
		}
	}
	if len(clear) < 2 {
		return strings.Join(clear, "")
	}
	last, and := clear[len(clear)-1], " y "
	if low := strings.ToLower(last); (strings.HasPrefix(low, "i") || strings.HasPrefix(low, "í") || strings.HasPrefix(low, "hi")) && !strings.HasPrefix(low, "hie") {
		and = " e "
	}
	return strings.Join(clear[:len(clear)-1], ", ") + and + last
}

func webLink(text string) bool {
	parsed, err := url.Parse(text)
	return err == nil && (parsed.Scheme == "https" || parsed.Scheme == "http") && parsed.Host != "" && !strings.ContainsAny(text, " ")
}
