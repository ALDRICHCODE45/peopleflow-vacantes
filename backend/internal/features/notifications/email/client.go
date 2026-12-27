package email

import (
	"bytes"
	"errors"
	htmlstd "html"
	htmltemplate "html/template"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Emails to the people of a client (client-approval-v1 §8, design/client-approval/06): the «03 · Centrada» layout, signed
// by the recruiter and their agency. The people who get them have no account, so there are no preferences: only a link
// to stop the reminders. They never name a candidate.

// ClientKind names one email to a client.
type ClientKind string

const (
	ClientInvitation ClientKind = "invitation"
	ClientReminder   ClientKind = "reminder"
	ClientRenewal    ClientKind = "renewal"
	ClientReply      ClientKind = "reply"
)

// ClientView is everything one of these emails may show. LinkToken opens the portal: a view must not be logged.
type ClientView struct {
	DeliveryID                uuid.UUID
	Kind                      ClientKind
	To                        string
	Recruiter, RecruiterEmail string
	Agency, Vacancy           string
	Message                   string
	DueAt                     *time.Time
	Total, Remaining          int
	LinkToken                 string
}

const (
	pathPortal          = "/portal/"
	pathPortalReminders = "/recordatorios"

	clientFooterLine    = "Este enlace es solo para ti. No lo reenvíes: abre datos personales."
	labelStopReminders  = "Dejar de recibir recordatorios"
	fallbackRecruiter   = "Tu reclutador"
	preheaderRunes      = 120
	maxDisplayNameRunes = 100
)

var portalTokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// ClientRenderer writes the emails to a client.
type ClientRenderer struct{ address, domain, base, legal string }

// NewClientRenderer uses the sender, the origin and the postal address of the settings.
func NewClientRenderer(s Settings) (*ClientRenderer, error) {
	from, err := mail.ParseAddress(s.From)
	if err != nil {
		return nil, errors.New("email: invalid sender")
	}
	base, err := absoluteHTTP(s.AppBaseURL)
	if err != nil {
		return nil, errors.New("email: invalid app base URL")
	}
	legal, err := legalLine(s.PostalAddress)
	if err != nil {
		return nil, err
	}
	return &ClientRenderer{address: from.Address, domain: from.Address[strings.LastIndexByte(from.Address, '@')+1:], base: base, legal: legal}, nil
}

// clientCopy is what changes from one kind to another; line uses the ** marks of the notification styles.
type clientCopy struct {
	subject, preheader, heading, line, button string
	after                                     []string
}

// Render builds the message of one email.
func (r *ClientRenderer) Render(v ClientView) (Message, error) {
	if v.DeliveryID == uuid.Nil || strings.TrimSpace(v.To) == "" || !portalTokenPattern.MatchString(v.LinkToken) || v.Total < 1 || v.Remaining < 0 || v.Remaining > v.Total {
		return Message{}, errors.New("email: incomplete client view")
	}
	recruiter := orFallback(&v.Recruiter, fallbackRecruiter)
	agency := orFallback(&v.Agency, fallbackCompanyName)
	message := paragraphs(v.Message)
	text, err := clientText(v, givenName(recruiter), agency, orFallback(&v.Vacancy, fallbackJobTitle), message)
	if err != nil {
		return Message{}, err
	}
	link := r.base + pathPortal + v.LinkToken
	line := toSentinels(text.line)
	glyph := companyInitials(agency)
	if glyph == "" {
		glyph = glyphNeutral
	}
	data := layoutData{
		Subject: text.subject, Preheader: text.preheader, Heading: text.heading, Line: stripSentinels.Replace(line), Body: richBody(line, tones[tonePrimary]),
		Button: text.button, AppURL: link, VMLButton: vmlButton(link, text.button), After: text.after,
		HomeURL: r.base, Tone: tones[tonePrimary], Glyph: glyph, GlyphSize: glyphFontSize(glyph), Eyebrow: agency,
		FooterLine: clientFooterLine, Legal: agency + ", con " + r.legal,
	}
	if v.Kind == ClientInvitation {
		data.QuoteText, data.QuoteBy = message, recruiter
		data.Quote = htmltemplate.HTML(strings.ReplaceAll(htmlstd.EscapeString(message), "\n", "<br>")) //nolint:gosec // escaped just above
	}
	headers := map[string]string{"Auto-Submitted": "auto-generated"}
	// Writing back to the person who signs must reach them, not the machine that sends.
	if reply, err := mail.ParseAddress(strings.TrimSpace(v.RecruiterEmail)); err == nil {
		headers["Reply-To"] = (&mail.Address{Name: displayName(recruiter), Address: reply.Address}).String()
	}
	if v.Kind == ClientInvitation || v.Kind == ClientReminder {
		data.UnsubscribeLabel, data.UnsubscribeURL = labelStopReminders, link+pathPortalReminders
	}
	if v.Kind == ClientReminder {
		headers["List-Unsubscribe"] = "<" + data.UnsubscribeURL + ">"
		headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
	}
	var plain, html bytes.Buffer
	if err := textLayout.Execute(&plain, data); err != nil {
		return Message{}, errors.New("email: text layout failed")
	}
	if err := htmlLayout.Execute(&html, data); err != nil {
		return Message{}, errors.New("email: html layout failed")
	}
	kind := "client_" + string(v.Kind)
	return Message{To: strings.TrimSpace(v.To), From: (&mail.Address{Name: displayName(recruiter + ", " + agency), Address: r.address}).String(), Subject: data.Subject,
		Text: plain.String(), HTML: html.String(), MessageID: "<" + v.DeliveryID.String() + "@" + r.domain + ">", Headers: headers,
		DeliveryID: v.DeliveryID.String(), Type: kind, Template: kind}, nil
}

func clientText(v ClientView, recruiter, agency, vacancy, message string) (clientCopy, error) {
	see := plural(v.Total, "Ver al candidato", "Ver a los candidatos")
	until := ""
	if v.DueAt != nil {
		until = "Tienes hasta el " + formatWeekday(*v.DueAt) + " para responder."
	}
	var out clientCopy
	switch v.Kind {
	case ClientInvitation:
		title := strconv.Itoa(v.Total) + plural(v.Total, " candidato", " candidatos") + " para " + vacancy
		out = clientCopy{subject: title, preheader: firstWords(message), heading: title, button: see, after: []string{"No necesitas contraseña."}}
		if until != "" {
			out.after = []string{until, "No necesitas contraseña."}
		}
	case ClientReminder:
		if v.Remaining < 1 {
			return out, errors.New("email: nothing left to remind")
		}
		missing := plural(v.Remaining, "Te falta ", "Te faltan ") + strconv.Itoa(v.Remaining)
		out = clientCopy{subject: missing + " por responder", heading: missing + plural(v.Remaining, " candidato", " candidatos") + " por responder", button: see}
		if answered := v.Total - v.Remaining; answered == 0 {
			out.line = recruiter + " espera tu respuesta sobre **" + unmarked(vacancy) + "**."
		} else {
			out.line = "Ya hay respuesta sobre " + strconv.Itoa(answered) + " de los " + strconv.Itoa(v.Total) + " que te mandó " + recruiter + " para **" + unmarked(vacancy) + "**."
			out.button = "Seguir donde me quedé"
		}
		if until != "" {
			out.after = []string{until}
		}
	case ClientRenewal:
		out = clientCopy{subject: "Tu enlace nuevo para " + agency, heading: "Aquí está tu enlace nuevo",
			line:   "Abre lo que te mandó " + recruiter + " para **" + unmarked(vacancy) + "**.",
			button: see, after: []string{"Sirve una vez y dura 14 días.", "Si no lo pediste, ignora este correo."}}
	case ClientReply:
		out = clientCopy{subject: recruiter + " te respondió sobre " + vacancy, heading: recruiter + " te respondió",
			line:   "Tienes un mensaje nuevo sobre un candidato para **" + unmarked(vacancy) + "**. Por privacidad no lo incluimos aquí.",
			button: "Leer el mensaje"}
	default:
		return out, errors.New("email: unknown client email")
	}
	return out, nil
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

func givenName(name string) string {
	if name == fallbackRecruiter {
		return name
	}
	first, _, _ := strings.Cut(name, " ")
	return first
}

// paragraphs keeps the line breaks the recruiter typed, at most one empty line between two paragraphs.
func paragraphs(text string) string {
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		line = clean(line)
		if line == "" && (len(out) == 0 || out[len(out)-1] == "") {
			continue
		}
		out = append(out, line)
	}
	return strings.TrimRight(strings.Join(out, "\n"), "\n")
}

// firstWords is the line an inbox shows after the subject.
func firstWords(text string) string {
	runes := []rune(clean(text))
	if len(runes) <= preheaderRunes {
		return string(runes)
	}
	cut := string(runes[:preheaderRunes])
	if i := strings.LastIndexByte(cut, ' '); i > 0 {
		cut = cut[:i]
	}
	return cut + "…"
}

func displayName(name string) string {
	runes := []rune(clean(name))
	return string(runes[:min(len(runes), maxDisplayNameRunes)])
}
