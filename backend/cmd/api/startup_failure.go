package main

import (
	"context"
	"errors"
	"syscall"
)

// Terminal failure classes reported by main's single "server failed" record
// (AWS phase S6 observability). They are stable, low-cardinality values that
// an operator can alert or filter on in CloudWatch.
const (
	startupClassConfig         = "config_invalid"
	startupClassDatabaseConfig = "database_config_invalid"
	startupClassDatabase       = "database_unavailable"
	startupClassStorage        = "storage_unavailable"
	startupClassServer         = "server_failed"
	startupClassUnclassified   = "unclassified"
)

// startupError carries an operator-safe cause for a terminal failure of run().
// reason is the only text main logs: it is either a static literal or a
// configuration-loader message, and those loaders return fixed messages that
// name a variable but never echo its value. The wrapped error is kept for
// errors.Is/As only and is never logged, because driver and SDK errors (pgx,
// AWS, net) can embed DSN users, hosts, paths or other environment values.
type startupError struct {
	class  string
	reason string
	err    error
}

func (e *startupError) Error() string { return e.reason }
func (e *startupError) Unwrap() error { return e.err }

// configFailure wraps an error returned by a configuration loader whose
// messages are static (they name the variable, never its value): the gate
// label and that message become the operator-facing reason.
func configFailure(gate string, err error) error {
	return &startupError{class: startupClassConfig, reason: gate + ": " + err.Error(), err: err}
}

// staticFailure wraps an error whose text must not be logged (driver, SDK or
// network errors) behind a fixed class and reason.
func staticFailure(class, reason string, err error) error {
	return &startupError{class: class, reason: reason, err: err}
}

// startupFailure is the bounded view of a terminal error that main logs.
type startupFailure struct {
	class  string
	reason string
}

// classifyStartupFailure maps the error returned by run() to its static class
// and reason. Only startupError reasons and the literals below can reach the
// log; any other error text is dropped.
func classifyStartupFailure(err error) startupFailure {
	var se *startupError
	if errors.As(err, &se) {
		return startupFailure{class: se.class, reason: se.reason}
	}
	return startupFailure{class: startupClassUnclassified, reason: "unclassified startup or runtime failure"}
}

// serverRunFailure classifies an error from server.Run (listen, serve or
// graceful drain) into a static reason.
func serverRunFailure(err error) error {
	switch {
	case errors.Is(err, syscall.EADDRINUSE):
		return staticFailure(startupClassServer, "listen address already in use", err)
	case errors.Is(err, syscall.EACCES):
		return staticFailure(startupClassServer, "listen address not permitted", err)
	case errors.Is(err, context.DeadlineExceeded):
		return staticFailure(startupClassServer, "graceful shutdown drain deadline exceeded", err)
	default:
		return staticFailure(startupClassServer, "http server stopped with an error", err)
	}
}
