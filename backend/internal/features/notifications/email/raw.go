package email

import (
	"bytes"
	"errors"
	"fmt"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net/mail"
	"net/textproto"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Raw is one Message rendered as an RFC 5322 multipart/alternative message
// (text + HTML and, for an interview, its calendar file; quoted-printable, CRLF line ends) together with its parsed
// envelope addresses. Every transport adapter (smtp, ses) sends these exact
// bytes, so From, To, Subject, Date, Message-ID, Auto-Submitted and the RFC
// 8058 List-Unsubscribe / List-Unsubscribe-Post headers are identical across
// providers. Data carries the address, subject and bodies: never log it.
type Raw struct {
	From, To *mail.Address
	Data     []byte
}

// BuildRaw validates and renders msg at now. Every failure wraps
// ErrPermanent (an invalid address, Message-ID or header never becomes
// valid on retry) and its text never quotes any part of the message.
func BuildRaw(msg Message, now time.Time) (Raw, error) {
	to, err := parseAddress(msg.To)
	if err != nil {
		return Raw{}, fmt.Errorf("%w: invalid recipient address", ErrPermanent)
	}
	from, err := parseAddress(msg.From)
	if err != nil {
		return Raw{}, fmt.Errorf("%w: invalid sender address", ErrPermanent)
	}
	data, err := build(msg, from, to, now)
	if err != nil {
		return Raw{}, fmt.Errorf("%w: %s", ErrPermanent, err.Error())
	}
	return Raw{From: from, To: to, Data: data}, nil
}

func parseAddress(v string) (*mail.Address, error) {
	if strings.ContainsAny(v, "\r\n") {
		return nil, errors.New("line break")
	}
	return mail.ParseAddress(v)
}

var headerName = regexp.MustCompile(`^[A-Za-z0-9-]{1,64}$`)

// reserved headers are written by build itself.
var reserved = map[string]bool{
	"From": true, "To": true, "Subject": true, "Date": true, "Message-Id": true,
	"Mime-Version": true, "Content-Type": true, "Content-Transfer-Encoding": true, "Bcc": true, "Cc": true,
}

// build writes the RFC 5322 message with CRLF line ends.
func build(msg Message, from, to *mail.Address, now time.Time) ([]byte, error) {
	if strings.ContainsAny(msg.MessageID, "\r\n") || !strings.HasPrefix(msg.MessageID, "<") || !strings.HasSuffix(msg.MessageID, ">") {
		return nil, errors.New("invalid Message-ID")
	}
	extra := make([]string, 0, len(msg.Headers))
	for name, value := range msg.Headers {
		canonical := textproto.CanonicalMIMEHeaderKey(name)
		if !headerName.MatchString(name) || reserved[canonical] {
			return nil, errors.New("invalid header name")
		}
		if strings.ContainsAny(value, "\r\n") {
			return nil, errors.New("invalid header value")
		}
		extra = append(extra, name)
	}
	sort.Strings(extra)

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	type alternative struct{ contentType, content string }
	alternatives := []alternative{{"text/plain; charset=utf-8", msg.Text}, {"text/html; charset=utf-8", msg.HTML}}
	if msg.Calendar != nil {
		if msg.Calendar.Method != CalendarRequest && msg.Calendar.Method != CalendarCancel {
			return nil, errors.New("invalid calendar method")
		}
		alternatives = append(alternatives, alternative{"text/calendar; charset=utf-8; method=" + msg.Calendar.Method, msg.Calendar.Content})
	}
	for _, part := range alternatives {
		pw, err := mw.CreatePart(textproto.MIMEHeader{
			"Content-Type":              {part.contentType},
			"Content-Transfer-Encoding": {"quoted-printable"},
		})
		if err != nil {
			return nil, err
		}
		qp := quotedprintable.NewWriter(pw)
		if _, err := qp.Write([]byte(part.content)); err != nil {
			return nil, err
		}
		if err := qp.Close(); err != nil {
			return nil, err
		}
	}
	if err := mw.Close(); err != nil {
		return nil, err
	}

	var b bytes.Buffer
	header := func(name, value string) { b.WriteString(name + ": " + value + "\r\n") }
	header("From", from.String())
	header("To", to.String())
	header("Subject", encodeSubject(msg.Subject))
	header("Date", now.Format(time.RFC1123Z))
	header("Message-ID", msg.MessageID)
	header("MIME-Version", "1.0")
	for _, name := range extra {
		header(name, msg.Headers[name])
	}
	header("Content-Type", `multipart/alternative; boundary="`+mw.Boundary()+`"`)
	b.WriteString("\r\n")
	b.Write(body.Bytes())
	return b.Bytes(), nil
}

// encodeSubject RFC 2047-encodes a non-ASCII or control-bearing subject and
// folds between encoded words to keep lines short.
func encodeSubject(s string) string {
	return strings.ReplaceAll(mime.QEncoding.Encode("utf-8", s), "?= =?", "?=\r\n =?")
}
