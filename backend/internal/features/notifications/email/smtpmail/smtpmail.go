// Package smtpmail is the NOTIFICATIONS_MAILER=smtp adapter (notifications-v2
// D13): plain SMTP without auth or TLS to NOTIFICATIONS_SMTP_HOST:PORT —
// Mailpit in the dev compose. It sends the shared multipart/alternative message
// of email.BuildRaw (text + HTML, quoted-printable; the bytes sesmail sends)
// and classifies failures: SMTP 5xx and invalid messages wrap
// email.ErrPermanent, everything else is transient.
// Errors never carry the server text or any address.
package smtpmail

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/smtp"
	"net/textproto"
	"strconv"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
)

// Mailer sends through one SMTP server.
type Mailer struct {
	host string
	addr string
	now  func() time.Time
}

var _ email.Mailer = (*Mailer)(nil)

// New returns an SMTP mailer for host:port.
func New(host string, port int) *Mailer {
	return &Mailer{host: host, addr: net.JoinHostPort(host, strconv.Itoa(port)), now: time.Now}
}

// Addr is the host:port the mailer dials.
func (m *Mailer) Addr() string { return m.addr }

// Send delivers msg; ctx bounds the whole exchange (dial included). The
// provider id is the Message-ID (plain SMTP returns no stable id).
func (m *Mailer) Send(ctx context.Context, msg email.Message) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	// The shared builder (email.BuildRaw) renders the same bytes for every
	// transport; its failures already wrap email.ErrPermanent.
	raw, err := email.BuildRaw(msg, m.now())
	if err != nil {
		return "", err
	}
	from, to, data := raw.From, raw.To, raw.Data

	var d net.Dialer
	conn, err := d.DialContext(ctx, "tcp", m.addr)
	if err != nil {
		return "", errors.New("smtp connect: transient failure")
	}
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}
	c, err := smtp.NewClient(conn, m.host)
	if err != nil {
		_ = conn.Close()
		return "", classify("greeting", err)
	}
	defer c.Close()
	if err := c.Mail(from.Address); err != nil {
		return "", classify("mail", err)
	}
	if err := c.Rcpt(to.Address); err != nil {
		return "", classify("rcpt", err)
	}
	w, err := c.Data()
	if err != nil {
		return "", classify("data", err)
	}
	if _, err := w.Write(data); err != nil {
		return "", classify("data", err)
	}
	if err := w.Close(); err != nil {
		return "", classify("data", err)
	}
	_ = c.Quit() // the message is accepted; a failed QUIT changes nothing
	return msg.MessageID, nil
}

// classify maps an SMTP exchange error to the sender's classes without the
// server's text (it may echo the address).
func classify(step string, err error) error {
	var tp *textproto.Error
	if errors.As(err, &tp) {
		if tp.Code >= 500 && tp.Code < 600 {
			return fmt.Errorf("%w: smtp %s rejected (%d)", email.ErrPermanent, step, tp.Code)
		}
		return fmt.Errorf("smtp %s deferred (%d)", step, tp.Code)
	}
	return fmt.Errorf("smtp %s: transient failure", step)
}
