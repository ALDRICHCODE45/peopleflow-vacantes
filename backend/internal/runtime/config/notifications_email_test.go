package config

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log/slog"
	"reflect"
	"strings"
	"testing"
)

// unsubscribeKeyA / B are 32- and 48-byte keys in standard base64.
var (
	unsubscribeKeyA = bytes.Repeat([]byte{0xA1}, 32)
	unsubscribeKeyB = bytes.Repeat([]byte{0xB2}, 48)
	unsubscribeEnvA = base64.StdEncoding.EncodeToString(unsubscribeKeyA)
	unsubscribeEnvB = base64.StdEncoding.EncodeToString(unsubscribeKeyB)
)

// validEmailEnv is the smallest valid non-off environment for a mailer (E5
// keys of §Config keys); smtp adds its host and port.
func validEmailEnv(mailer string) map[string]string {
	env := map[string]string{
		"NOTIFICATIONS_MAILER":          mailer,
		"NOTIFICATIONS_EMAIL_FROM":      "PeopleFlow <no-reply@peopleflow.test>",
		"APP_BASE_URL":                  "http://localhost:3000",
		"NOTIFICATIONS_UNSUBSCRIBE_URL": "http://localhost:3000/api/notificaciones/baja",
		// E7: kid:base64key list, first signs, all verify.
		"NOTIFICATIONS_UNSUBSCRIBE_KEYS": "k1:" + unsubscribeEnvA,
	}
	if mailer == "smtp" {
		env["NOTIFICATIONS_SMTP_HOST"] = "localhost"
		env["NOTIFICATIONS_SMTP_PORT"] = "1025"
	}
	if mailer == "ses" {
		env["NOTIFICATIONS_SES_REGION"] = "us-east-1"
	}
	return env
}

func loadEmail(env map[string]string) (NotificationsEmailConfig, error) {
	return LoadNotificationsEmailConfig(func(key string) string { return env[key] })
}

// notifications-v2 §Config keys, D13: NOTIFICATIONS_MAILER is off | log |
// smtp | ses (default off; ses since AWS T8).
// Errors are static: no environment value is ever echoed.
func TestLoadNotificationsEmailConfig(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		want    NotificationsMailer
		enabled bool
		invalid bool
	}{
		{name: "default off", value: "", want: MailerOff},
		{name: "off", value: "off", want: MailerOff},
		{name: "log", value: "log", want: MailerLog, enabled: true},
		{name: "smtp", value: "smtp", want: MailerSMTP, enabled: true},
		{name: "ses", value: "ses", want: MailerSES, enabled: true},
		{name: "ses upper case", value: "SES", invalid: true},
		{name: "upper case", value: "LOG", invalid: true},
		{name: "padded", value: " smtp ", invalid: true},
		{name: "unknown secret", value: "secret-provider", invalid: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			env := validEmailEnv(tc.value)
			got, err := loadEmail(env)
			if (err != nil) != tc.invalid {
				t.Fatalf("config=%+v err=%v", got, err)
			}
			if err != nil {
				if strings.Contains(err.Error(), "secret") || (tc.value != "" && strings.Contains(err.Error(), "\""+tc.value+"\"")) {
					t.Fatalf("environment value leaked: %v", err)
				}
				if !strings.Contains(err.Error(), "NOTIFICATIONS_MAILER") {
					t.Fatalf("error does not name the key: %v", err)
				}
				return
			}
			if got.Mailer != tc.want || got.Enabled() != tc.enabled {
				t.Fatalf("got %+v enabled=%v, want %s enabled=%v", got, got.Enabled(), tc.want, tc.enabled)
			}
		})
	}
}

func TestLoadNotificationsEmailConfigRequiresALookup(t *testing.T) {
	if _, err := LoadNotificationsEmailConfig(nil); err == nil {
		t.Fatal("nil lookup accepted")
	}
}

// The zero value is the safe default: no deliveries are created.
func TestNotificationsEmailConfigZeroValueIsDisabled(t *testing.T) {
	if (NotificationsEmailConfig{}).Enabled() {
		t.Fatal("zero config enabled")
	}
}

// E5 keys are parsed into the typed config: the sender in header form, the
// frontend origin without a trailing slash, the one-click URL, SMTP host/port.
func TestLoadNotificationsEmailConfigParsesTheE5Keys(t *testing.T) {
	env := validEmailEnv("smtp")
	env["APP_BASE_URL"] = "https://app.peopleflow.test/"
	env["NOTIFICATIONS_UNSUBSCRIBE_URL"] = "https://app.peopleflow.test/api/notificaciones/baja"
	got, err := loadEmail(env)
	if err != nil {
		t.Fatal(err)
	}
	want := NotificationsEmailConfig{
		Mailer:          MailerSMTP,
		From:            `"PeopleFlow" <no-reply@peopleflow.test>`,
		AppBaseURL:      "https://app.peopleflow.test",
		UnsubscribeURL:  "https://app.peopleflow.test/api/notificaciones/baja",
		SMTPHost:        "localhost",
		SMTPPort:        1025,
		UnsubscribeKeys: []UnsubscribeKey{{ID: "k1", Secret: unsubscribeKeyA}},
		MaxPerSecond:    DefaultNotificationsEmailMaxPerSecond,
		PostalAddress:   DefaultNotificationsEmailPostalAddress,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}

	logEnv := validEmailEnv("log")
	logEnv["NOTIFICATIONS_SMTP_HOST"] = "ignored.example"
	logEnv["NOTIFICATIONS_SMTP_PORT"] = "not-a-port"
	gotLog, err := loadEmail(logEnv)
	if err != nil {
		t.Fatalf("log mailer must ignore the SMTP keys: %v", err)
	}
	if gotLog.SMTPHost != "" || gotLog.SMTPPort != 0 || gotLog.From == "" {
		t.Fatalf("log config %+v", gotLog)
	}
}

// Mailer off ignores every other sending key, even invalid ones: nothing is
// sent. (The unsubscribe keys are the exception, see below.)
func TestLoadNotificationsEmailConfigOffIgnoresTheOtherKeys(t *testing.T) {
	got, err := loadEmail(map[string]string{
		"NOTIFICATIONS_MAILER":          "off",
		"NOTIFICATIONS_EMAIL_FROM":      "not an address",
		"APP_BASE_URL":                  "ftp://secret",
		"NOTIFICATIONS_UNSUBSCRIBE_URL": "nope",
		"APP_ENV":                       "production",
	})
	if err != nil || !reflect.DeepEqual(got, NotificationsEmailConfig{Mailer: MailerOff}) {
		t.Fatalf("got %+v err=%v", got, err)
	}
}

// With mailer ≠ off every E5 key is required and validated; each failure
// names its key and never quotes the value (values carry the word "secret").
func TestLoadNotificationsEmailConfigRejectsInvalidE5Keys(t *testing.T) {
	cases := []struct {
		name, mailer, key, value, appEnv string
	}{
		{"from missing log", "log", "NOTIFICATIONS_EMAIL_FROM", "", ""},
		{"from missing smtp", "smtp", "NOTIFICATIONS_EMAIL_FROM", "", ""},
		{"from not an address", "log", "NOTIFICATIONS_EMAIL_FROM", "secret", ""},
		{"from header injection", "log", "NOTIFICATIONS_EMAIL_FROM", "secret <a@b.test>\r\nBcc: x@y.test", ""},
		{"from list", "log", "NOTIFICATIONS_EMAIL_FROM", "a@secret.test, b@secret.test", ""},
		{"base missing", "log", "APP_BASE_URL", "", ""},
		{"base scheme", "log", "APP_BASE_URL", "ftp://secret.test", ""},
		{"base relative", "log", "APP_BASE_URL", "/secret", ""},
		{"base path", "log", "APP_BASE_URL", "https://secret.test/app", ""},
		{"base query", "log", "APP_BASE_URL", "https://secret.test?x=1", ""},
		{"base fragment", "log", "APP_BASE_URL", "https://secret.test#x", ""},
		{"base credentials", "log", "APP_BASE_URL", "https://secret:secret@app.test", ""},
		{"base http in production", "log", "APP_BASE_URL", "http://secret.test", "production"},
		{"unsubscribe missing", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "", ""},
		{"unsubscribe relative", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "/api/secret", ""},
		{"unsubscribe scheme", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "mailto:secret@x.test", ""},
		{"unsubscribe query", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "https://secret.test/api/notificaciones/baja?token=x", ""},
		{"unsubscribe fragment", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "https://secret.test/api/notificaciones/baja#x", ""},
		{"unsubscribe credentials", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "https://secret:secret@x.test/api", ""},
		{"unsubscribe http in production", "log", "NOTIFICATIONS_UNSUBSCRIBE_URL", "http://secret.test/api/notificaciones/baja", "production"},
		{"smtp host missing", "smtp", "NOTIFICATIONS_SMTP_HOST", "", ""},
		{"smtp host invalid", "smtp", "NOTIFICATIONS_SMTP_HOST", "secret host:25", ""},
		{"smtp port missing", "smtp", "NOTIFICATIONS_SMTP_PORT", "", ""},
		{"smtp port text", "smtp", "NOTIFICATIONS_SMTP_PORT", "secret", ""},
		{"smtp port zero", "smtp", "NOTIFICATIONS_SMTP_PORT", "0", ""},
		{"smtp port too large", "smtp", "NOTIFICATIONS_SMTP_PORT", "65536", ""},
		{"smtp in production", "smtp", "NOTIFICATIONS_SMTP_HOST", "localhost", "production"},
		{"from missing ses", "ses", "NOTIFICATIONS_EMAIL_FROM", "", ""},
		{"unsubscribe keys missing ses", "ses", "NOTIFICATIONS_UNSUBSCRIBE_KEYS", "", ""},
		{"ses region missing", "ses", "NOTIFICATIONS_SES_REGION", "", ""},
		{"ses region missing in production", "ses", "NOTIFICATIONS_SES_REGION", "", "production"},
		{"ses region text", "ses", "NOTIFICATIONS_SES_REGION", "secret", ""},
		{"ses region upper case", "ses", "NOTIFICATIONS_SES_REGION", "US-EAST-1", ""},
		{"ses region padded", "ses", "NOTIFICATIONS_SES_REGION", " us-east-1", ""},
		{"ses region line break", "ses", "NOTIFICATIONS_SES_REGION", "us-east-1\nsecret", ""},
		{"ses region url", "ses", "NOTIFICATIONS_SES_REGION", "https://secret.test", ""},
		{"ses configuration set spaces", "ses", "NOTIFICATIONS_SES_CONFIGURATION_SET", "secret set", ""},
		{"ses configuration set symbols", "ses", "NOTIFICATIONS_SES_CONFIGURATION_SET", "secret.set", ""},
		{"ses configuration set too long", "ses", "NOTIFICATIONS_SES_CONFIGURATION_SET", "secret" + strings.Repeat("x", 59), ""},
		{"ses configuration set line break", "ses", "NOTIFICATIONS_SES_CONFIGURATION_SET", "secret\nset", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			env := validEmailEnv(tc.mailer)
			env[tc.key] = tc.value
			if tc.appEnv != "" {
				env["APP_ENV"] = tc.appEnv
				// Production otherwise needs https URLs, so only the key under test fails.
				if tc.key != "APP_BASE_URL" {
					env["APP_BASE_URL"] = "https://app.peopleflow.test"
				}
				if tc.key != "NOTIFICATIONS_UNSUBSCRIBE_URL" {
					env["NOTIFICATIONS_UNSUBSCRIBE_URL"] = "https://app.peopleflow.test/api/notificaciones/baja"
				}
			}
			got, err := loadEmail(env)
			if err == nil {
				t.Fatalf("accepted: %+v", got)
			}
			if !strings.Contains(err.Error(), tc.key) {
				t.Fatalf("error does not name %s: %v", tc.key, err)
			}
			if strings.Contains(strings.ToLower(err.Error()), "secret") || (tc.value != "" && strings.Contains(err.Error(), tc.value)) {
				t.Fatalf("environment value leaked: %v", err)
			}
		})
	}
}

// Production accepts https URLs for the log and ses mailers (smtp is dev only).
func TestLoadNotificationsEmailConfigProductionLog(t *testing.T) {
	for _, mailer := range []string{"log", "ses"} {
		env := validEmailEnv(mailer)
		env["APP_ENV"] = "production"
		env["APP_BASE_URL"] = "https://app.peopleflow.test"
		env["NOTIFICATIONS_UNSUBSCRIBE_URL"] = "https://app.peopleflow.test/api/notificaciones/baja"
		if _, err := loadEmail(env); err != nil {
			t.Fatalf("%s: %v", mailer, err)
		}
	}
}

// AWS T8: NOTIFICATIONS_MAILER=ses requires NOTIFICATIONS_SES_REGION (a region
// identifier) and accepts an optional NOTIFICATIONS_SES_CONFIGURATION_SET
// (SES name rules: 1–64 letters, digits, '_' or '-'). The SES keys belong to
// ses only: log and smtp ignore them (invalid or not), and ses ignores the
// SMTP keys. Throttle and postal address apply to ses as to every mailer.
func TestLoadNotificationsEmailConfigSES(t *testing.T) {
	env := validEmailEnv("ses")
	env["APP_ENV"] = "production"
	env["APP_BASE_URL"] = "https://app.peopleflow.test/"
	env["NOTIFICATIONS_UNSUBSCRIBE_URL"] = "https://app.peopleflow.test/api/notificaciones/baja"
	env["NOTIFICATIONS_SES_CONFIGURATION_SET"] = "peopleflow-staging_1"
	env["NOTIFICATIONS_EMAIL_MAX_PER_SECOND"] = "14"
	env["NOTIFICATIONS_SMTP_HOST"] = "secret host"
	env["NOTIFICATIONS_SMTP_PORT"] = "secret"
	got, err := loadEmail(env)
	if err != nil {
		t.Fatal(err)
	}
	want := NotificationsEmailConfig{
		Mailer:              MailerSES,
		From:                `"PeopleFlow" <no-reply@peopleflow.test>`,
		AppBaseURL:          "https://app.peopleflow.test",
		UnsubscribeURL:      "https://app.peopleflow.test/api/notificaciones/baja",
		SESRegion:           "us-east-1",
		SESConfigurationSet: "peopleflow-staging_1",
		UnsubscribeKeys:     []UnsubscribeKey{{ID: "k1", Secret: unsubscribeKeyA}},
		MaxPerSecond:        14,
		PostalAddress:       DefaultNotificationsEmailPostalAddress,
	}
	if !reflect.DeepEqual(got, want) || !got.Enabled() {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}

	for _, region := range []string{"us-east-1", "eu-west-2", "ap-southeast-2", "us-gov-west-1", "il-central-1"} {
		env := validEmailEnv("ses")
		env["NOTIFICATIONS_SES_REGION"] = region
		got, err := loadEmail(env)
		if err != nil || got.SESRegion != region || got.SESConfigurationSet != "" {
			t.Fatalf("%s: %+v %v", region, got, err)
		}
	}
	setMax := strings.Repeat("a", 64)
	env = validEmailEnv("ses")
	env["NOTIFICATIONS_SES_CONFIGURATION_SET"] = setMax
	if got, err := loadEmail(env); err != nil || got.SESConfigurationSet != setMax {
		t.Fatalf("64-char configuration set: %+v %v", got, err)
	}

	for _, mailer := range []string{"log", "smtp"} {
		env := validEmailEnv(mailer)
		env["NOTIFICATIONS_SES_REGION"] = "secret region"
		env["NOTIFICATIONS_SES_CONFIGURATION_SET"] = "secret set"
		got, err := loadEmail(env)
		if err != nil || got.SESRegion != "" || got.SESConfigurationSet != "" {
			t.Fatalf("%s must ignore the SES keys: %+v %v", mailer, got, err)
		}
	}
	got, err = loadEmail(map[string]string{"NOTIFICATIONS_MAILER": "off", "NOTIFICATIONS_SES_REGION": "secret region"})
	if err != nil || !reflect.DeepEqual(got, NotificationsEmailConfig{Mailer: MailerOff}) {
		t.Fatalf("mailer off: %+v %v", got, err)
	}
}

// E7 (§Config keys, §Unsubscribe): NOTIFICATIONS_UNSUBSCRIBE_KEYS is a comma
// list of kid:base64key, in order (the first signs, every key verifies);
// standard or URL-safe base64, padded or not; spaces around entries trimmed.
func TestLoadNotificationsEmailConfigParsesTheUnsubscribeKeys(t *testing.T) {
	for name, value := range map[string]string{
		"std padded":   "k2:" + unsubscribeEnvB + ",k1:" + unsubscribeEnvA,
		"spaces":       " k2:" + unsubscribeEnvB + " , k1:" + unsubscribeEnvA + " ",
		"url unpadded": "k2:" + base64.RawURLEncoding.EncodeToString(unsubscribeKeyB) + ",k1:" + base64.RawURLEncoding.EncodeToString(unsubscribeKeyA),
	} {
		env := validEmailEnv("log")
		env["NOTIFICATIONS_UNSUBSCRIBE_KEYS"] = value
		got, err := loadEmail(env)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		want := UnsubscribeKeys{{ID: "k2", Secret: unsubscribeKeyB}, {ID: "k1", Secret: unsubscribeKeyA}}
		if !reflect.DeepEqual(got.UnsubscribeKeys, want) {
			t.Fatalf("%s: keys %d", name, len(got.UnsubscribeKeys))
		}
	}
}

// With mailer ≠ off the keys are required and validated: kid [a-z0-9]{1,16},
// distinct, each key ≥ 32 bytes. Errors name the key, never a value.
func TestLoadNotificationsEmailConfigRejectsInvalidUnsubscribeKeys(t *testing.T) {
	short := base64.StdEncoding.EncodeToString(bytes.Repeat([]byte("s"), 31))
	for name, value := range map[string]string{
		"missing":        "",
		"blank":          "  ",
		"no kid":         unsubscribeEnvA,
		"empty kid":      ":" + unsubscribeEnvA,
		"upper kid":      "SECRET:" + unsubscribeEnvA,
		"long kid":       strings.Repeat("s", 17) + ":" + unsubscribeEnvA,
		"kid symbol":     "k-1:" + unsubscribeEnvA,
		"empty key":      "k1:",
		"not base64":     "k1:secret!!secret",
		"short key":      "k1:" + short,
		"duplicate kid":  "k1:" + unsubscribeEnvA + ",k1:" + unsubscribeEnvB,
		"empty entry":    "k1:" + unsubscribeEnvA + ",,k2:" + unsubscribeEnvB,
		"trailing comma": "k1:" + unsubscribeEnvA + ",",
		"two colons":     "k1:" + unsubscribeEnvA + ":x",
	} {
		for _, mailer := range []string{"log", "smtp"} {
			env := validEmailEnv(mailer)
			env["NOTIFICATIONS_UNSUBSCRIBE_KEYS"] = value
			got, err := loadEmail(env)
			if err == nil {
				t.Fatalf("%s %s: accepted %d keys", name, mailer, len(got.UnsubscribeKeys))
			}
			if !strings.Contains(err.Error(), "NOTIFICATIONS_UNSUBSCRIBE_KEYS") {
				t.Fatalf("%s: error does not name the key: %v", name, err)
			}
			if strings.Contains(strings.ToLower(err.Error()), "secret") || strings.Contains(err.Error(), unsubscribeEnvA) ||
				strings.Contains(err.Error(), unsubscribeEnvB) || strings.Contains(err.Error(), short) {
				t.Fatalf("%s: value leaked: %v", name, err)
			}
		}
	}
}

// The keys are never printed or logged: fmt verbs and slog render the kid only.
func TestUnsubscribeKeysAreNeverPrinted(t *testing.T) {
	env := validEmailEnv("log")
	env["NOTIFICATIONS_UNSUBSCRIBE_KEYS"] = "k2:" + unsubscribeEnvB + ",k1:" + unsubscribeEnvA
	cfg, err := loadEmail(env)
	if err != nil {
		t.Fatal(err)
	}
	var logged bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&logged, nil))
	logger.Info("cfg", "config", cfg, "keys", cfg.UnsubscribeKeys, "key", cfg.UnsubscribeKeys[0], "ptr", &cfg)
	slog.New(slog.NewTextHandler(&logged, nil)).Info("cfg", "config", cfg, "key", cfg.UnsubscribeKeys[0])
	asJSON, err := json.Marshal(map[string]any{"config": cfg, "keys": cfg.UnsubscribeKeys, "key": cfg.UnsubscribeKeys[0]})
	if err != nil {
		t.Fatal(err)
	}
	logged.Write(asJSON)
	out := fmt.Sprintf("%v|%+v|%#v|%s|%v|%+v|%#v|%x", cfg, cfg, cfg, cfg.UnsubscribeKeys, cfg.UnsubscribeKeys[0],
		cfg.UnsubscribeKeys, cfg.UnsubscribeKeys, cfg.UnsubscribeKeys[0]) + logged.String()
	// Every rendering of the key bytes: base64 (std and URL, any slice of it),
	// raw, hex, decimal.
	leaks := []string{unsubscribeEnvA[:12], unsubscribeEnvB[:12], base64.RawURLEncoding.EncodeToString(unsubscribeKeyA)[:12],
		string(unsubscribeKeyA[:4]), "a1a1a1a1", "161 161 161", "0xa1", "b2b2b2b2", "178 178 178", "0xb2"}
	for _, leak := range leaks {
		if strings.Contains(out, leak) || strings.Contains(strings.ToLower(out), strings.ToLower(leak)) {
			t.Fatalf("key material %q printed:\n%s", leak, out)
		}
	}
	if !strings.Contains(out, "k1") || !strings.Contains(out, "k2") {
		t.Fatalf("kids should stay visible for support:\n%s", out)
	}
}

// The kill switch (mailer off) must not break links already sent: the
// unsubscribe keys are loaded and validated whenever present, whatever the
// mailer; absent with the mailer off they are simply none.
func TestLoadNotificationsEmailConfigLoadsUnsubscribeKeysWithTheMailerOff(t *testing.T) {
	for _, mailer := range []string{"", "off"} {
		got, err := loadEmail(map[string]string{
			"NOTIFICATIONS_MAILER":           mailer,
			"NOTIFICATIONS_EMAIL_FROM":       "not an address",
			"NOTIFICATIONS_UNSUBSCRIBE_KEYS": "k2:" + unsubscribeEnvB + ",k1:" + unsubscribeEnvA,
		})
		want := NotificationsEmailConfig{Mailer: MailerOff, UnsubscribeKeys: UnsubscribeKeys{{ID: "k2", Secret: unsubscribeKeyB}, {ID: "k1", Secret: unsubscribeKeyA}}}
		if err != nil || !reflect.DeepEqual(got, want) || got.Enabled() {
			t.Fatalf("mailer %q: keys=%d enabled=%t err=%v", mailer, len(got.UnsubscribeKeys), got.Enabled(), err)
		}
		got, err = loadEmail(map[string]string{"NOTIFICATIONS_MAILER": mailer})
		if err != nil || got.UnsubscribeKeys != nil {
			t.Fatalf("mailer %q without keys: %d %v", mailer, len(got.UnsubscribeKeys), err)
		}
		for _, bad := range []string{"secret", "k1:" + base64.StdEncoding.EncodeToString([]byte("secret-too-short")), "  "} {
			_, err = loadEmail(map[string]string{"NOTIFICATIONS_MAILER": mailer, "NOTIFICATIONS_UNSUBSCRIBE_KEYS": bad})
			if err == nil || !strings.Contains(err.Error(), "NOTIFICATIONS_UNSUBSCRIBE_KEYS") || strings.Contains(strings.ToLower(err.Error()), "secret") {
				t.Fatalf("mailer %q, invalid keys %q: %v", mailer, bad, err)
			}
		}
	}
}

// E6 §Config keys: NOTIFICATIONS_EMAIL_MAX_PER_SECOND is the per-instance
// sender throttle, default 1 when unset, an integer 1–1000 otherwise; with the
// mailer off it is ignored like every other sending key. Errors name the key
// and never quote the value.
func TestLoadNotificationsEmailConfigMaxPerSecond(t *testing.T) {
	if DefaultNotificationsEmailMaxPerSecond != 1 {
		t.Fatalf("default %d", DefaultNotificationsEmailMaxPerSecond)
	}
	for value, want := range map[string]int{"": 1, "1": 1, "14": 14, "1000": 1000} {
		env := validEmailEnv("log")
		env["NOTIFICATIONS_EMAIL_MAX_PER_SECOND"] = value
		got, err := loadEmail(env)
		if err != nil || got.MaxPerSecond != want {
			t.Fatalf("%q: %d %v", value, got.MaxPerSecond, err)
		}
	}
	for _, value := range []string{"0", "-1", "1001", "1.5", " 2", "secret", "2/s"} {
		env := validEmailEnv("smtp")
		env["NOTIFICATIONS_EMAIL_MAX_PER_SECOND"] = value
		_, err := loadEmail(env)
		if err == nil || !strings.Contains(err.Error(), "NOTIFICATIONS_EMAIL_MAX_PER_SECOND") || strings.Contains(err.Error(), "secret") ||
			(value != "" && strings.Contains(err.Error(), "\""+value+"\"")) {
			t.Fatalf("%q: %v", value, err)
		}
	}
	got, err := loadEmail(map[string]string{"NOTIFICATIONS_MAILER": "off", "NOTIFICATIONS_EMAIL_MAX_PER_SECOND": "nope"})
	if err != nil || got.MaxPerSecond != 0 {
		t.Fatalf("mailer off: %+v %v", got, err)
	}
}

// Verifier finding (E7): every fmt verb on a key or the key list renders the
// redacted form — %d, %x, %o, %b on a Stringer without Format would print the
// raw bytes —, and so do slog (text and JSON) and encoding/json.
func TestUnsubscribeKeyRedactedUnderEveryVerb(t *testing.T) {
	key := UnsubscribeKey{ID: "k1", Secret: unsubscribeKeyA}
	keys := UnsubscribeKeys{key}
	cfg := NotificationsEmailConfig{Mailer: MailerLog, UnsubscribeKeys: keys}
	var out strings.Builder
	for _, verb := range []string{"%v", "%+v", "%#v", "%s", "%q", "%d", "%x", "%X", "%o", "%b", "%10.3v", "%-8s", "%08x"} {
		for _, v := range []any{key, &key, keys, cfg, &cfg, []UnsubscribeKey{key}, map[string]UnsubscribeKey{"k": key}} {
			fmt.Fprintf(&out, verb+"\n", v)
		}
	}
	var logged bytes.Buffer
	// Without the record time: its digits can contain "161" by chance.
	noTime := &slog.HandlerOptions{ReplaceAttr: func(groups []string, a slog.Attr) slog.Attr {
		if len(groups) == 0 && a.Key == slog.TimeKey {
			return slog.Attr{}
		}
		return a
	}}
	slog.New(slog.NewJSONHandler(&logged, noTime)).Info("k", "key", key, "ptr", &key, "keys", keys, "cfg", cfg)
	slog.New(slog.NewTextHandler(&logged, noTime)).Info("k", "key", key, "ptr", &key, "keys", keys, "cfg", cfg)
	asJSON, err := json.Marshal(map[string]any{"key": key, "keys": keys, "cfg": cfg})
	if err != nil {
		t.Fatal(err)
	}
	all := out.String() + logged.String() + string(asJSON)
	// 0xA1 = 161 = 0241 = 10100001: decimal, hex, octal and binary renderings.
	for _, leak := range []string{"161", "a1a1", "A1A1", "241 241", "10100001", unsubscribeEnvA[:12], string(unsubscribeKeyA[:4])} {
		if strings.Contains(all, leak) {
			t.Fatalf("key material %q printed:\n%s", leak, all)
		}
	}
	if !strings.Contains(all, "k1:[redacted]") {
		t.Fatalf("redacted form missing:\n%s", all)
	}
}

// S11 (design 03 · Centrada): NOTIFICATIONS_EMAIL_POSTAL_ADDRESS is the
// legal line's address. Optional (never required): unset or blank → the
// design's placeholder; trimmed; one line (no control characters), at most
// 200 characters; errors name the key and never quote the value; ignored
// with the mailer off.
func TestLoadNotificationsEmailConfigPostalAddress(t *testing.T) {
	if DefaultNotificationsEmailPostalAddress != "[Dirección postal de PeopleFlow]" {
		t.Fatalf("default %q", DefaultNotificationsEmailPostalAddress)
	}
	for value, want := range map[string]string{
		"":    DefaultNotificationsEmailPostalAddress,
		"   ": DefaultNotificationsEmailPostalAddress,
		"  Av. Paseo de la Reforma 222, Juárez, 06600 Ciudad de México  ": "Av. Paseo de la Reforma 222, Juárez, 06600 Ciudad de México",
		strings.Repeat("é", 200): strings.Repeat("é", 200),
	} {
		env := validEmailEnv("smtp")
		env["NOTIFICATIONS_EMAIL_POSTAL_ADDRESS"] = value
		got, err := loadEmail(env)
		if err != nil || got.PostalAddress != want {
			t.Fatalf("%q: %q %v", value, got.PostalAddress, err)
		}
	}
	for _, value := range []string{"secret\r\nBcc: x@y.test", "secret\tstreet", "secret\x00", strings.Repeat("s", 201)} {
		env := validEmailEnv("log")
		env["NOTIFICATIONS_EMAIL_POSTAL_ADDRESS"] = value
		_, err := loadEmail(env)
		if err == nil || !strings.Contains(err.Error(), "NOTIFICATIONS_EMAIL_POSTAL_ADDRESS") || strings.Contains(err.Error(), "secret") {
			t.Fatalf("%q: %v", value, err)
		}
	}
	got, err := loadEmail(map[string]string{"NOTIFICATIONS_MAILER": "off", "NOTIFICATIONS_EMAIL_POSTAL_ADDRESS": "secret\r\n"})
	if err != nil || got.PostalAddress != "" {
		t.Fatalf("mailer off: %+v %v", got, err)
	}
}
