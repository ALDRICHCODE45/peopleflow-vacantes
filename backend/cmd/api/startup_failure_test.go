package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"strings"
	"syscall"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestClassifyStartupFailure(t *testing.T) {
	const secret = "pf-s6-unit-secret-91b2"
	// The real pgx parse error for a DSN carrying the secret as its password.
	_, pgxErr := pgxpool.ParseConfig("postgres://unituser:" + secret + "@db.internal:5432/app%zz")
	if pgxErr == nil {
		t.Fatal("bait DSN must fail to parse")
	}
	listenErr := &net.OpError{Op: "listen", Net: "tcp", Err: &os.SyscallError{Syscall: "bind", Err: syscall.EADDRINUSE}}

	for _, tc := range []struct {
		name       string
		err        error
		wantClass  string
		wantReason string
	}{
		{"config loader message is kept", configFailure("identity verifier configuration", errors.New("IDENTITY_JWT_CACHE_TTL is required")),
			startupClassConfig, "identity verifier configuration: IDENTITY_JWT_CACHE_TTL is required"},
		{"pgx error text is dropped", staticFailure(startupClassDatabaseConfig, "DATABASE_URL could not be parsed", pgxErr),
			startupClassDatabaseConfig, "DATABASE_URL could not be parsed"},
		{"wrapped startup error still classifies", fmt.Errorf("outer: %w", staticFailure(startupClassDatabase, "database connection failed (ping)", errors.New("dial tcp db.internal: "+secret))),
			startupClassDatabase, "database connection failed (ping)"},
		{"listen address in use", serverRunFailure(listenErr), startupClassServer, "listen address already in use"},
		{"drain deadline", serverRunFailure(errors.Join(context.DeadlineExceeded, nil)), startupClassServer, "graceful shutdown drain deadline exceeded"},
		{"other server error", serverRunFailure(errors.New("serve " + secret)), startupClassServer, "http server stopped with an error"},
		{"unclassified raw error is dropped", errors.New("raw " + secret), startupClassUnclassified, "unclassified startup or runtime failure"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := classifyStartupFailure(tc.err)
			if got.class != tc.wantClass || got.reason != tc.wantReason {
				t.Errorf("classifyStartupFailure = %+v, want class %q reason %q", got, tc.wantClass, tc.wantReason)
			}
			if strings.Contains(got.reason, secret) || strings.Contains(got.reason, "unituser") || strings.Contains(got.reason, "db.internal") {
				t.Error("reason leaks the wrapped error's environment values")
			}
		})
	}

	// errors.Is/As still reach the cause for in-process callers.
	if !errors.Is(serverRunFailure(listenErr), syscall.EADDRINUSE) {
		t.Error("startupError must unwrap to its cause")
	}
}
