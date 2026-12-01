package sesmail

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
	"github.com/aws/aws-sdk-go-v2/service/sesv2/types"
	"github.com/aws/smithy-go"
)

func testMessage(unsubscribe bool) email.Message {
	m := email.Message{
		To:         "persona@example.test",
		From:       `"PeopleFlow" <no-reply@staging.peopleflow.test>`,
		Subject:    "Nueva postulación en Analista «Datos»",
		Text:       "Nueva postulación\n\nVer candidatos: https://app.peopleflow.test/empresa/vacantes/x/pipeline\n",
		HTML:       "<!DOCTYPE html>\n<html lang=\"es\"><body><h1>Nueva postulación</h1><p>línea con ñ y acentos — y una línea muy larga que supera los setenta y seis caracteres del quoted-printable sin problema</p></body></html>\n",
		MessageID:  "<11111111-1111-4111-8111-111111111111@staging.peopleflow.test>",
		Headers:    map[string]string{"Auto-Submitted": "auto-generated"},
		DeliveryID: "11111111-1111-4111-8111-111111111111",
		Type:       "application_received",
		Template:   "application_received.one",
	}
	if unsubscribe {
		m.Headers["List-Unsubscribe"] = "<https://app.peopleflow.test/api/notificaciones/baja?token=k1.p.m>"
		m.Headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
	}
	return m
}

// isolateAWS keeps the SDK off the developer's shared config, credentials
// and instance metadata: static fake credentials, no endpoint overrides.
func isolateAWS(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	for key, value := range map[string]string{
		"AWS_CONFIG_FILE":                     filepath.Join(dir, "config"),
		"AWS_SHARED_CREDENTIALS_FILE":         filepath.Join(dir, "credentials"),
		"AWS_EC2_METADATA_DISABLED":           "true",
		"AWS_ACCESS_KEY_ID":                   "AKIDTEST",
		"AWS_SECRET_ACCESS_KEY":               "test-secret",
		"AWS_SESSION_TOKEN":                   "",
		"AWS_PROFILE":                         "",
		"AWS_REGION":                          "",
		"AWS_DEFAULT_REGION":                  "",
		"AWS_ENDPOINT_URL":                    "",
		"AWS_ENDPOINT_URL_SESV2":              "",
		"AWS_IGNORE_CONFIGURED_ENDPOINT_URLS": "",
		"APP_ENV":                             "",
	} {
		t.Setenv(key, value)
	}
	// t.Setenv(key, "") still counts as set for LookupEnv; unset the
	// endpoint keys so only the cases that need them define them.
	for _, key := range []string{"AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_SESV2", "AWS_IGNORE_CONFIGURED_ENDPOINT_URLS", "AWS_SESSION_TOKEN", "AWS_PROFILE", "AWS_REGION", "AWS_DEFAULT_REGION"} {
		unsetenv(t, key)
	}
}

// sesServer is a fake SES v2 endpoint: it records every SendEmail request
// body and answers with the configured status, error type and message id.
type sesServer struct {
	*httptest.Server
	mu        sync.Mutex
	requests  []sendEmailRequest
	paths     []string
	calls     atomic.Int32
	status    int
	errorType string
}

type sendEmailRequest struct {
	FromEmailAddress     string
	ConfigurationSetName string
	Destination          struct{ ToAddresses, CcAddresses, BccAddresses []string }
	Content              struct {
		Raw    *struct{ Data []byte }
		Simple json.RawMessage
	}
}

func startSES(t *testing.T, status int, errorType string) *sesServer {
	t.Helper()
	s := &sesServer{status: status, errorType: errorType}
	s.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.calls.Add(1)
		body, _ := io.ReadAll(r.Body)
		var req sendEmailRequest
		if err := json.Unmarshal(body, &req); err != nil {
			t.Errorf("request body: %v", err)
		}
		s.mu.Lock()
		s.requests = append(s.requests, req)
		s.paths = append(s.paths, r.Method+" "+r.URL.Path)
		s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if s.status != http.StatusOK {
			if s.errorType != "" {
				w.Header().Set("X-Amzn-ErrorType", s.errorType)
			}
			w.WriteHeader(s.status)
			// The provider text may echo the address: it must never surface.
			_, _ = w.Write([]byte(`{"message":"Email address is not verified: persona@example.test reasons"}`))
			return
		}
		_, _ = w.Write([]byte(`{"MessageId":"0100018c-ses-provider-id-000000"}`))
	}))
	t.Cleanup(s.Close)
	return s
}

func newLocal(t *testing.T, s *sesServer, configurationSet string) *Mailer {
	t.Helper()
	t.Setenv("AWS_ENDPOINT_URL", s.URL)
	m, err := New(context.Background(), Options{Region: "us-east-1", ConfigurationSet: configurationSet})
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func sendCtx(t *testing.T) context.Context {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	return ctx
}

type parsedMessage struct {
	header mail.Header
	parts  []string
	types  []string
}

func parse(t *testing.T, data []byte) parsedMessage {
	t.Helper()
	msg, err := mail.ReadMessage(bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	mediaType, params, err := mime.ParseMediaType(msg.Header.Get("Content-Type"))
	if err != nil || mediaType != "multipart/alternative" {
		t.Fatalf("content type %q err=%v", msg.Header.Get("Content-Type"), err)
	}
	r := multipart.NewReader(msg.Body, params["boundary"])
	var out parsedMessage
	out.header = msg.Header
	for {
		p, err := r.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(p)
		out.parts = append(out.parts, strings.ReplaceAll(string(body), "\r\n", "\n"))
		out.types = append(out.types, p.Header.Get("Content-Type"))
	}
	return out
}

// The raw bytes SES receives are the shared builder's (email.BuildRaw, the
// one smtp uses): identical headers — From, To, Subject, Date, Message-ID,
// MIME-Version, Auto-Submitted, List-Unsubscribe and List-Unsubscribe-Post
// (RFC 8058) — and the same two quoted-printable parts. The envelope pins the
// one recipient and the sender address; the configuration set travels only
// when configured; the provider id is SES's MessageId.
func TestSESMailerSendsTheSharedRawMessage(t *testing.T) {
	isolateAWS(t)
	for _, tc := range []struct {
		name             string
		unsubscribe      bool
		configurationSet string
	}{
		{"unsubscribe with configuration set", true, "peopleflow-staging"},
		{"mandatory without configuration set", false, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := startSES(t, http.StatusOK, "")
			m := newLocal(t, s, tc.configurationSet)
			fixed := time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)
			m.now = func() time.Time { return fixed }
			msg := testMessage(tc.unsubscribe)
			id, err := m.Send(sendCtx(t), msg)
			if err != nil {
				t.Fatal(err)
			}
			if id != "0100018c-ses-provider-id-000000" {
				t.Fatalf("provider id %q", id)
			}
			if len(s.requests) != 1 || s.paths[0] != "POST /v2/email/outbound-emails" {
				t.Fatalf("requests %v", s.paths)
			}
			req := s.requests[0]
			if req.Content.Raw == nil || len(req.Content.Simple) != 0 {
				t.Fatal("not a raw SendEmail")
			}
			if req.FromEmailAddress != "no-reply@staging.peopleflow.test" {
				t.Fatalf("from %q", req.FromEmailAddress)
			}
			if len(req.Destination.ToAddresses) != 1 || req.Destination.ToAddresses[0] != "persona@example.test" ||
				len(req.Destination.CcAddresses) != 0 || len(req.Destination.BccAddresses) != 0 {
				t.Fatalf("destination %+v", req.Destination)
			}
			if req.ConfigurationSetName != tc.configurationSet {
				t.Fatalf("configuration set %q", req.ConfigurationSetName)
			}

			want, err := email.BuildRaw(msg, fixed)
			if err != nil {
				t.Fatal(err)
			}
			got, exp := parse(t, req.Content.Raw.Data), parse(t, want.Data)
			for _, name := range []string{"From", "To", "Subject", "Date", "Message-Id", "Mime-Version", "Auto-Submitted", "List-Unsubscribe", "List-Unsubscribe-Post"} {
				if got.header.Get(name) != exp.header.Get(name) {
					t.Fatalf("%s: %q, shared builder %q", name, got.header.Get(name), exp.header.Get(name))
				}
			}
			if len(got.header) != len(exp.header) {
				t.Fatalf("header set differs: %d vs %d", len(got.header), len(exp.header))
			}
			if got.header.Get("Message-Id") != msg.MessageID || got.header.Get("From") != msg.From {
				t.Fatalf("headers %v", got.header)
			}
			if tc.unsubscribe {
				if got.header.Get("List-Unsubscribe-Post") != "List-Unsubscribe=One-Click" || got.header.Get("List-Unsubscribe") != msg.Headers["List-Unsubscribe"] {
					t.Fatalf("unsubscribe headers %v", got.header)
				}
			} else if got.header.Get("List-Unsubscribe") != "" || got.header.Get("List-Unsubscribe-Post") != "" {
				t.Fatalf("unsubscribe headers on a mandatory mail: %v", got.header)
			}
			if strings.Join(got.types, "|") != "text/plain; charset=utf-8|text/html; charset=utf-8" ||
				len(got.parts) != 2 || got.parts[0] != msg.Text || got.parts[1] != msg.HTML {
				t.Fatalf("parts %v", got.types)
			}
			subject, err := new(mime.WordDecoder).DecodeHeader(got.header.Get("Subject"))
			if err != nil || subject != msg.Subject {
				t.Fatalf("subject %q err=%v", subject, err)
			}
		})
	}
}

// Invalid addresses, Message-IDs and header injection are permanent and never
// reach SES.
func TestSESMailerRefusesUnsafeMessagesBeforeCallingSES(t *testing.T) {
	isolateAWS(t)
	bad := map[string]func(*email.Message){
		"to not an address": func(m *email.Message) { m.To = "nobody" },
		"to injection":      func(m *email.Message) { m.To = "a@b.test\r\nBcc: c@d.test" },
		"from invalid":      func(m *email.Message) { m.From = "nobody" },
		"header injection":  func(m *email.Message) { m.Headers["List-Unsubscribe"] = "<https://x.test>\r\nBcc: c@d.test" },
		"message id inject": func(m *email.Message) { m.MessageID = "<a@b>\nBcc: c@d.test" },
		"reserved header":   func(m *email.Message) { m.Headers["Bcc"] = "c@d.test" },
	}
	s := startSES(t, http.StatusOK, "")
	m := newLocal(t, s, "")
	for name, mutate := range bad {
		msg := testMessage(true)
		mutate(&msg)
		if _, err := m.Send(sendCtx(t), msg); !errors.Is(err, email.ErrPermanent) {
			t.Fatalf("%s: want permanent, got %v", name, err)
		}
	}
	if n := s.calls.Load(); n != 0 {
		t.Fatalf("%d requests reached SES", n)
	}
}

// Over HTTP: SES rejections that never succeed on retry (MessageRejected,
// BadRequestException — e.g. an invalid address) wrap email.ErrPermanent;
// throttling (TooManyRequestsException, 429), quota/pause states, an
// unverified MAIL FROM domain (operator-fixable) and 5xx are transient. No error carries the
// provider's text (it may echo the address).
func TestSESMailerClassifiesHTTPFailures(t *testing.T) {
	isolateAWS(t)
	cases := []struct {
		status    int
		errorType string
		permanent bool
	}{
		{http.StatusBadRequest, "MessageRejected", true},
		{http.StatusBadRequest, "MailFromDomainNotVerifiedException", false},
		{http.StatusBadRequest, "BadRequestException", true},
		{http.StatusTooManyRequests, "TooManyRequestsException", false},
		{http.StatusTooManyRequests, "", false},
		{http.StatusBadRequest, "LimitExceededException", false},
		{http.StatusBadRequest, "SendingPausedException", false},
		{http.StatusBadRequest, "AccountSuspendedException", false},
		{http.StatusNotFound, "NotFoundException", false},
		{http.StatusForbidden, "AccessDeniedException", false},
		{http.StatusInternalServerError, "InternalFailure", false},
		{http.StatusServiceUnavailable, "", false},
	}
	for _, tc := range cases {
		s := startSES(t, tc.status, tc.errorType)
		m := newLocal(t, s, "")
		_, err := m.Send(sendCtx(t), testMessage(true))
		if err == nil {
			t.Fatalf("%d %s accepted", tc.status, tc.errorType)
		}
		if errors.Is(err, email.ErrPermanent) != tc.permanent {
			t.Fatalf("%d %s: permanent=%v err=%v", tc.status, tc.errorType, errors.Is(err, email.ErrPermanent), err)
		}
		for _, leak := range []string{"persona", "reasons", "verified", s.URL, "127.0.0.1"} {
			if strings.Contains(err.Error(), leak) {
				t.Fatalf("%d %s: provider text leaked: %v", tc.status, tc.errorType, err)
			}
		}
		if tc.permanent && s.calls.Load() != 1 {
			t.Fatalf("%s retried %d times", tc.errorType, s.calls.Load())
		}
	}
}

// fakeAPI is the sesv2 client seam: one canned answer per call.
type fakeAPI struct {
	out   *sesv2.SendEmailOutput
	err   error
	input *sesv2.SendEmailInput
}

func (f *fakeAPI) SendEmail(ctx context.Context, in *sesv2.SendEmailInput, _ ...func(*sesv2.Options)) (*sesv2.SendEmailOutput, error) {
	f.input = in
	return f.out, f.err
}

// Typed SDK errors, generic API errors, context ends and transport failures
// map to the sender's two classes.
func TestSESMailerClassifiesSDKErrors(t *testing.T) {
	cases := []struct {
		name      string
		err       error
		permanent bool
	}{
		{"typed message rejected", &types.MessageRejected{Message: aws.String("persona@example.test")}, true},
		{"typed mail from not verified", &types.MailFromDomainNotVerifiedException{}, false},
		{"typed bad request", &types.BadRequestException{Message: aws.String("Illegal address persona@example.test")}, true},
		{"typed throttled", &types.TooManyRequestsException{}, false},
		{"typed quota", &types.LimitExceededException{}, false},
		{"typed paused", &types.SendingPausedException{}, false},
		{"typed suspended", &types.AccountSuspendedException{}, false},
		{"typed not found", &types.NotFoundException{}, false},
		{"generic throttling", &smithy.GenericAPIError{Code: "ThrottlingException", Message: "persona@example.test"}, false},
		{"generic unknown", &smithy.GenericAPIError{Code: "Weird Code persona@example.test"}, false},
		{"deadline", context.DeadlineExceeded, false},
		{"canceled", context.Canceled, false},
		{"transport", errors.New("dial tcp: persona@example.test"), false},
	}
	for _, tc := range cases {
		api := &fakeAPI{err: tc.err}
		_, err := NewWithAPI(api, "").Send(context.Background(), testMessage(false))
		if err == nil || errors.Is(err, email.ErrPermanent) != tc.permanent {
			t.Fatalf("%s: permanent=%v err=%v", tc.name, errors.Is(err, email.ErrPermanent), err)
		}
		if strings.Contains(err.Error(), "persona") || strings.Contains(err.Error(), "Weird Code") {
			t.Fatalf("%s: provider text leaked: %v", tc.name, err)
		}
	}
}

// Without a MessageId in the answer (never expected from SES) the provider id
// falls back to the stable Message-ID; a canceled context sends nothing.
func TestSESMailerProviderIDAndContext(t *testing.T) {
	api := &fakeAPI{out: &sesv2.SendEmailOutput{}}
	m := NewWithAPI(api, "set-1")
	msg := testMessage(true)
	id, err := m.Send(context.Background(), msg)
	if err != nil || id != msg.MessageID {
		t.Fatalf("id %q err %v", id, err)
	}
	if api.input == nil || aws.ToString(api.input.ConfigurationSetName) != "set-1" {
		t.Fatalf("input %+v", api.input)
	}
	raw := api.input.Content.Raw.Data
	if !bytes.Contains(raw, []byte("List-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n")) {
		t.Fatal("raw message lost the one-click header")
	}

	api = &fakeAPI{out: &sesv2.SendEmailOutput{MessageId: aws.String("x")}}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := NewWithAPI(api, "").Send(ctx, msg); err == nil || errors.Is(err, email.ErrPermanent) || api.input != nil {
		t.Fatalf("canceled: err %v input %v", err, api.input != nil)
	}
}

// Throttling: the adapter never paces by itself (the sender's per-instance
// NOTIFICATIONS_EMAIL_MAX_PER_SECOND bucket does) and never hides SES
// throttling behind long SDK retries: a 429 is retried at most once inside
// one Send, then surfaces as a transient failure for the sender's backoff.
func TestSESMailerBoundsSDKRetriesOnThrottling(t *testing.T) {
	isolateAWS(t)
	s := startSES(t, http.StatusTooManyRequests, "TooManyRequestsException")
	m := newLocal(t, s, "")
	start := time.Now()
	_, err := m.Send(sendCtx(t), testMessage(false))
	if err == nil || errors.Is(err, email.ErrPermanent) {
		t.Fatalf("err %v", err)
	}
	if n := s.calls.Load(); n < 1 || n > maxAttempts {
		t.Fatalf("%d attempts, want 1..%d", n, maxAttempts)
	}
	if time.Since(start) > 5*time.Second {
		t.Fatalf("throttled send took %v", time.Since(start))
	}
}

// APP_ENV=production refuses every configured endpoint (AWS_ENDPOINT_URL,
// AWS_ENDPOINT_URL_SESV2, a shared-config endpoint_url) with a static error
// that never echoes it; outside production the global/service endpoint env
// is honoured (local tests against a fake SES).
func TestSESMailerProductionRejectsCustomEndpoints(t *testing.T) {
	cases := []struct {
		name, appEnv, envKey, profile string
		invalid                       bool
	}{
		{name: "production global env", appEnv: "production", envKey: "AWS_ENDPOINT_URL", invalid: true},
		{name: "production service env", appEnv: "production", envKey: "AWS_ENDPOINT_URL_SESV2", invalid: true},
		{name: "production upper case", appEnv: "PRODUCTION", envKey: "AWS_ENDPOINT_URL", invalid: true},
		{name: "production ignore flag does not bypass", appEnv: "production", envKey: "AWS_ENDPOINT_URL", invalid: true, profile: "ignore"},
		{name: "production shared config", appEnv: "production", profile: "endpoint", invalid: true},
		{name: "production shared service config", appEnv: "production", profile: "service", invalid: true},
		{name: "production default"},
		{name: "local global env", appEnv: "local", envKey: "AWS_ENDPOINT_URL"},
		{name: "local service env", appEnv: "local", envKey: "AWS_ENDPOINT_URL_SESV2"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			isolateAWS(t)
			if tc.name == "production default" {
				tc.appEnv = "production"
			}
			t.Setenv("APP_ENV", tc.appEnv)
			if tc.envKey != "" {
				t.Setenv(tc.envKey, "http://secret.invalid")
			}
			switch tc.profile {
			case "ignore":
				t.Setenv("AWS_IGNORE_CONFIGURED_ENDPOINT_URLS", "true")
			case "endpoint", "service":
				path := filepath.Join(t.TempDir(), "config")
				content := "[default]\nendpoint_url = http://secret.invalid\n"
				if tc.profile == "service" {
					content = "[default]\nservices = local\n[services local]\nsesv2 =\n  endpoint_url = http://secret.invalid\n"
				}
				if err := writeFile(path, content); err != nil {
					t.Fatal(err)
				}
				t.Setenv("AWS_CONFIG_FILE", path)
			}
			m, err := New(context.Background(), Options{Region: "us-east-1"})
			if tc.invalid {
				if err == nil || m != nil {
					t.Fatalf("accepted: %v", m)
				}
				if strings.Contains(err.Error(), "secret") {
					t.Fatalf("endpoint leaked: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if tc.envKey == "" && m.client.Options().BaseEndpoint != nil {
				t.Fatal("production default kept a base endpoint")
			}
		})
	}
}

// The region is required: New never falls back to the ambient AWS_REGION.
func TestSESMailerRequiresARegion(t *testing.T) {
	isolateAWS(t)
	t.Setenv("AWS_REGION", "eu-west-1")
	if m, err := New(context.Background(), Options{}); err == nil || m != nil {
		t.Fatalf("no region accepted: %v %v", m, err)
	}
	m, err := New(context.Background(), Options{Region: "us-east-1"})
	if err != nil || m.client.Options().Region != "us-east-1" {
		t.Fatalf("region: %v %v", m, err)
	}
}

func TestSESMailerErrorsNeverQuoteBase64Payloads(t *testing.T) {
	// Guard against an error path that would wrap the request input.
	api := &fakeAPI{err: errors.New("boom " + base64.StdEncoding.EncodeToString([]byte("persona@example.test")))}
	_, err := NewWithAPI(api, "").Send(context.Background(), testMessage(false))
	if err == nil || strings.Contains(err.Error(), "boom") {
		t.Fatalf("err %v", err)
	}
}

// unsetenv removes key for this test; t.Setenv first registers the restore.
func unsetenv(t *testing.T, key string) {
	t.Helper()
	t.Setenv(key, "")
	if err := os.Unsetenv(key); err != nil {
		t.Fatal(err)
	}
}

func writeFile(path, content string) error { return os.WriteFile(path, []byte(content), 0o600) }
