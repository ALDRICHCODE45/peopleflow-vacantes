package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email/logmail"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email/sesmail"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/email/smtpmail"
	runtimeconfig "github.com/aldrichcode45/peopleflow-vacantes/internal/runtime/config"
)

// isolateSESEnv keeps the AWS SDK off the developer's shared config,
// credentials and instance metadata while a test composes the ses mailer.
func isolateSESEnv(t *testing.T) {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("AWS_CONFIG_FILE", filepath.Join(dir, "config"))
	t.Setenv("AWS_SHARED_CREDENTIALS_FILE", filepath.Join(dir, "credentials"))
	t.Setenv("AWS_EC2_METADATA_DISABLED", "true")
	t.Setenv("AWS_ACCESS_KEY_ID", "AKIDTEST")
	t.Setenv("AWS_SECRET_ACCESS_KEY", "test-secret")
	for _, key := range []string{"AWS_PROFILE", "AWS_SESSION_TOKEN", "AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_SESV2", "AWS_IGNORE_CONFIGURED_ENDPOINT_URLS", "APP_ENV"} {
		t.Setenv(key, "")
		if err := os.Unsetenv(key); err != nil {
			t.Fatal(err)
		}
	}
}

// notifications-v2 D13 + AWS T8: off → no mailer; log → value-free log
// adapter; smtp → plain SMTP to the configured host/port (Mailpit in dev);
// ses → Amazon SES v2 in the configured region. A ses mailer that cannot be
// built (no region, endpoint override in production) is a startup error.
func TestNewNotificationMailer(t *testing.T) {
	isolateSESEnv(t)
	ctx := context.Background()
	build := func(cfg runtimeconfig.NotificationsEmailConfig) email.Mailer {
		t.Helper()
		m, err := newNotificationMailer(ctx, cfg, slog.Default())
		if err != nil {
			t.Fatalf("%s: %v", cfg.Mailer, err)
		}
		return m
	}
	if m := build(runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerOff}); m != nil {
		t.Fatalf("off built %T", m)
	}
	if m := build(runtimeconfig.NotificationsEmailConfig{}); m != nil {
		t.Fatalf("zero config built %T", m)
	}
	if _, ok := build(runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerLog}).(*logmail.Mailer); !ok {
		t.Fatal("log mailer not built")
	}
	m, ok := build(runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerSMTP, SMTPHost: "localhost", SMTPPort: 1025}).(*smtpmail.Mailer)
	if !ok || m.Addr() != "localhost:1025" {
		t.Fatalf("smtp mailer %v", m)
	}
	if _, ok := build(runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerSES, SESRegion: "us-east-1", SESConfigurationSet: "peopleflow-staging"}).(*sesmail.Mailer); !ok {
		t.Fatal("ses mailer not built")
	}
	if m, err := newNotificationMailer(ctx, runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerSES}, slog.Default()); err == nil || m != nil {
		t.Fatalf("ses without a region: %v %v", m, err)
	}
	t.Setenv("APP_ENV", "production")
	t.Setenv("AWS_ENDPOINT_URL", "http://secret.invalid")
	m2, err := newNotificationMailer(ctx, runtimeconfig.NotificationsEmailConfig{Mailer: runtimeconfig.MailerSES, SESRegion: "us-east-1"}, slog.Default())
	if err == nil || m2 != nil || strings.Contains(err.Error(), "secret") {
		t.Fatalf("ses with a production endpoint override: %v %v", m2, err)
	}
}

// e6Env is a complete environment for a non-off mailer (§Config keys).
func e6Env(mailer string) map[string]string {
	env := map[string]string{
		"NOTIFICATIONS_MAILER":           mailer,
		"NOTIFICATIONS_EMAIL_FROM":       "PeopleFlow <no-reply@peopleflow.test>",
		"APP_BASE_URL":                   "http://localhost:3000",
		"NOTIFICATIONS_UNSUBSCRIBE_URL":  "http://localhost:3000/api/notificaciones/baja",
		"NOTIFICATIONS_UNSUBSCRIBE_KEYS": "k1:" + base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{9}, 32)),
	}
	if mailer == "smtp" {
		env["NOTIFICATIONS_SMTP_HOST"], env["NOTIFICATIONS_SMTP_PORT"] = "localhost", "1025"
	}
	if mailer == "ses" {
		env["NOTIFICATIONS_SES_REGION"] = "us-east-1"
	}
	return env
}

// composeSender runs the startup chain of main.go for the notifications
// email: config loader → unsubscribe signer → sender composition.
func composeSender(env map[string]string) (senderRunner, error) {
	cfg, err := runtimeconfig.LoadNotificationsEmailConfig(func(k string) string { return env[k] })
	if err != nil {
		return nil, err
	}
	signer, err := newNotificationUnsubscribeSigner(cfg, nil)
	if err != nil {
		return nil, err
	}
	return newNotificationSender(context.Background(), nil, cfg, signer, nil, slog.Default())
}

// L13 (2) / E6: startup refuses a non-off mailer without any of its required
// keys (sender, origin, one-click URL, unsubscribe keys; SMTP host/port for
// smtp, the SES region for ses; an invalid throttle), builds a sender for
// log, smtp and ses with every key, and builds none with the mailer off —
// keys present or not.
func TestNotificationSenderStartupComposition(t *testing.T) {
	isolateSESEnv(t)
	for _, mailer := range []string{"log", "smtp", "ses"} {
		if s, err := composeSender(e6Env(mailer)); err != nil || s == nil {
			t.Fatalf("%s: sender %v err %v", mailer, s, err)
		}
		required := []string{"NOTIFICATIONS_EMAIL_FROM", "APP_BASE_URL", "NOTIFICATIONS_UNSUBSCRIBE_URL", "NOTIFICATIONS_UNSUBSCRIBE_KEYS"}
		if mailer == "smtp" {
			required = append(required, "NOTIFICATIONS_SMTP_HOST", "NOTIFICATIONS_SMTP_PORT")
		}
		if mailer == "ses" {
			required = append(required, "NOTIFICATIONS_SES_REGION")
		}
		for _, key := range required {
			env := e6Env(mailer)
			delete(env, key)
			if s, err := composeSender(env); err == nil || s != nil || !strings.Contains(err.Error(), key) {
				t.Fatalf("%s without %s: sender %v err %v", mailer, key, s, err)
			}
		}
		env := e6Env(mailer)
		env["NOTIFICATIONS_EMAIL_MAX_PER_SECOND"] = "0"
		if s, err := composeSender(env); err == nil || s != nil {
			t.Fatalf("%s with an invalid throttle: %v %v", mailer, s, err)
		}
	}
	for _, env := range []map[string]string{{}, {"NOTIFICATIONS_MAILER": "off"}, func() map[string]string { e := e6Env("off"); return e }()} {
		if s, err := composeSender(env); err != nil || s != nil {
			t.Fatalf("mailer off %v: sender %v err %v", env["NOTIFICATIONS_MAILER"], s, err)
		}
	}
}

// A config that bypassed the loader still fails closed: no signer, or
// settings the renderer refuses, is a startup error, never a silent sender.
func TestNewNotificationSenderFailsClosed(t *testing.T) {
	full, err := runtimeconfig.LoadNotificationsEmailConfig(func(k string) string { return e6Env("log")[k] })
	if err != nil {
		t.Fatal(err)
	}
	if s, err := newNotificationSender(context.Background(), nil, full, nil, nil, slog.Default()); err == nil || s != nil {
		t.Fatalf("nil signer: %v %v", s, err)
	}
	signer, err := newNotificationUnsubscribeSigner(full, nil)
	if err != nil {
		t.Fatal(err)
	}
	broken := full
	broken.AppBaseURL = ""
	if s, err := newNotificationSender(context.Background(), nil, broken, signer, nil, slog.Default()); err == nil || s != nil {
		t.Fatalf("invalid settings: %v %v", s, err)
	}
	if s, err := newNotificationSender(context.Background(), nil, runtimeconfig.NotificationsEmailConfig{Mailer: "secret-provider"}, signer, nil, slog.Default()); err == nil || s != nil {
		t.Fatalf("unknown mailer: %v %v", s, err)
	}
	isolateSESEnv(t)
	noRegion := full
	noRegion.Mailer = runtimeconfig.MailerSES
	if s, err := newNotificationSender(context.Background(), nil, noRegion, signer, nil, slog.Default()); err == nil || s != nil {
		t.Fatalf("ses without a region: %v %v", s, err)
	}
}

// The sender runs in the background with the API process; shutdown stops it
// and stop waits for it, before the pool closes.
func TestStartNotificationSender_RunsInTheBackgroundAndStopWaitsForIt(t *testing.T) {
	runner := &recordingRunner{started: make(chan struct{}), stopped: make(chan struct{})}
	stop := startNotificationSender(context.Background(), runner)
	select {
	case <-runner.started:
	case <-time.After(5 * time.Second):
		t.Fatal("the sender never started")
	}
	stop()
	select {
	case <-runner.stopped:
	default:
		t.Fatal("stop returned before the sender did")
	}
	stop() // idempotent
}

// S11: the renderer gets the configured postal address
// (NOTIFICATIONS_EMAIL_POSTAL_ADDRESS); the config default is the email
// package's placeholder, so an unset key renders the design's text.
func TestNotificationRendererSettingsCarryThePostalAddress(t *testing.T) {
	if runtimeconfig.DefaultNotificationsEmailPostalAddress != email.DefaultPostalAddress {
		t.Fatalf("config default %q != email default %q", runtimeconfig.DefaultNotificationsEmailPostalAddress, email.DefaultPostalAddress)
	}
	env := e6Env("log")
	env["NOTIFICATIONS_EMAIL_POSTAL_ADDRESS"] = "Av. Paseo de la Reforma 222, CDMX"
	cfg, err := runtimeconfig.LoadNotificationsEmailConfig(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	s := notificationRendererSettings(cfg)
	if s.PostalAddress != "Av. Paseo de la Reforma 222, CDMX" || s.From != cfg.From || s.AppBaseURL != cfg.AppBaseURL || s.UnsubscribeURL != cfg.UnsubscribeURL {
		t.Fatalf("settings %+v", s)
	}
	if sender, err := composeSender(env); err != nil || sender == nil {
		t.Fatalf("sender with a postal address: %v %v", sender, err)
	}
}
