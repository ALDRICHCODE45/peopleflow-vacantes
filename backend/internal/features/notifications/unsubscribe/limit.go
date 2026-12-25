package unsubscribe

import (
	"net/http"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/domain"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/ratelimit"
)

// Limits configures the two fixed-window budgets and the per-table key cap.
type Limits struct {
	// PerIP bounds invalid-token requests per client IP (the probing vector).
	PerIP int
	// PerToken bounds valid-token requests per preference key (idempotent).
	PerToken int
	Window   time.Duration
	MaxKeys  int
}

// DefaultLimits is §Unsubscribe: 60 invalid requests / 10 min per IP and
// 10 valid requests / 10 min per token, per instance.
func DefaultLimits() Limits {
	return Limits{PerIP: 60, PerToken: 10, Window: 10 * time.Minute, MaxKeys: 100000}
}

// Limiter is the in-process, per-instance limit of the public unsubscribe
// routes, applied by the handler once the token is checked:
//   - an invalid token counts against its client IP — the address requestmeta
//     resolved before every route (L6): the BFF-attested X-PF-Client-IP when
//     the proxy secret matches, else the TCP peer or, only behind
//     TRUSTED_PROXY_CIDRS, the forwarded client; IPv6 shares its /64;
//   - a valid token counts against its preference key only, so one IP
//     relaying many people's one-clicks (a mail provider, the BFF) never loses
//     a legitimate unsubscribe.
//
// Rejections consume nothing. A full table never refuses a new key (see
// ratelimit.Windows).
type Limiter struct {
	invalid, valid *ratelimit.Windows
}

func NewLimiter(l Limits, now func() time.Time) *Limiter {
	if now == nil {
		now = time.Now
	}
	return &Limiter{
		invalid: ratelimit.NewWindows(l.PerIP, l.Window, l.MaxKeys, now),
		valid:   ratelimit.NewWindows(l.PerToken, l.Window, l.MaxKeys, now),
	}
}

// AdmitInvalid counts an invalid-token request against its client IP; a
// positive wait means 429.
func (l *Limiter) AdmitInvalid(r *http.Request) time.Duration {
	return l.invalid.Admit(ratelimit.ClientKey(r))
}

// AdmitValid counts a valid-token request against its preference key.
func (l *Limiter) AdmitValid(k domain.PreferenceKey) time.Duration {
	return l.valid.Admit(k.User.String() + "/" + k.Company.String() + "/" + string(k.Type))
}
