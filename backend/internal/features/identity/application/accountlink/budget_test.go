package accountlink

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"
)

// blockingDirectory answers FindByEmail with users (or blocks) and blocks in
// the calls selected by blockFind/blockLink until their context is done,
// recording the deadline each call received.
type blockingDirectory struct {
	users     []NativeUser
	blockFind bool
	blockLink bool

	mu        sync.Mutex
	finds     int
	links     int
	deadlines []time.Time
}

func (b *blockingDirectory) record(ctx context.Context) {
	b.mu.Lock()
	defer b.mu.Unlock()
	d, _ := ctx.Deadline()
	b.deadlines = append(b.deadlines, d)
}

func (b *blockingDirectory) FindByEmail(ctx context.Context, _, _ string) ([]NativeUser, error) {
	b.mu.Lock()
	b.finds++
	b.mu.Unlock()
	b.record(ctx)
	if b.blockFind {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	return b.users, nil
}

func (b *blockingDirectory) Link(ctx context.Context, _, _, _, _ string) error {
	b.mu.Lock()
	b.links++
	b.mu.Unlock()
	b.record(ctx)
	if b.blockLink {
		<-ctx.Done()
		return ctx.Err()
	}
	return nil
}

// decideWithin runs Decide under a parent context whose deadline is budget
// away and fails the test if Decide is still running when that deadline
// passes (the platform would have timed the invocation out).
func decideWithin(t *testing.T, dir Directory, budget time.Duration) (Outcome, error, time.Time) {
	t.Helper()
	parentDeadline := time.Now().Add(budget)
	ctx, cancel := context.WithDeadline(context.Background(), parentDeadline)
	defer cancel()

	outcome, err := newLinker(t, dir).Decide(ctx, externalRequest())

	if returned := time.Now(); !returned.Before(parentDeadline) {
		t.Fatalf("Decide returned %v after the invocation deadline, want it back before", returned.Sub(parentDeadline))
	}
	if ctx.Err() != nil {
		t.Fatal("the invocation context expired before Decide returned")
	}
	return outcome, err, parentDeadline
}

func TestDecide_LookupThatOutlivesTheBudgetStopsBeforeTheDeadline(t *testing.T) {
	dir := &blockingDirectory{blockFind: true}

	got, err, parentDeadline := decideWithin(t, dir, SafetyMargin+300*time.Millisecond)

	if !errors.Is(err, ErrUnavailable) || got != OutcomeLookupFailed {
		t.Fatalf("outcome %q err %v, want %q ErrUnavailable", got, err, OutcomeLookupFailed)
	}
	if len(dir.deadlines) != 1 || !dir.deadlines[0].Equal(parentDeadline.Add(-SafetyMargin)) {
		t.Fatalf("lookup deadline = %v, want the invocation deadline minus %v (%v)", dir.deadlines, SafetyMargin, parentDeadline.Add(-SafetyMargin))
	}
	if dir.links != 0 {
		t.Fatal("link attempted after a failed lookup")
	}
}

func TestDecide_LinkThatOutlivesTheBudgetStopsBeforeTheDeadline(t *testing.T) {
	dir := &blockingDirectory{users: []NativeUser{confirmed("n")}, blockLink: true}

	got, err, parentDeadline := decideWithin(t, dir, SafetyMargin+300*time.Millisecond)

	if !errors.Is(err, ErrUnavailable) || got != OutcomeLinkFailed {
		t.Fatalf("outcome %q err %v, want %q ErrUnavailable", got, err, OutcomeLinkFailed)
	}
	want := parentDeadline.Add(-SafetyMargin)
	if len(dir.deadlines) != 2 || !dir.deadlines[0].Equal(want) || !dir.deadlines[1].Equal(want) {
		t.Fatalf("call deadlines = %v, want both at the invocation deadline minus %v (%v)", dir.deadlines, SafetyMargin, want)
	}
}

func TestDecide_NoBudgetLeftSkipsTheDirectory(t *testing.T) {
	// Less time than the safety margin: calling Cognito could only overrun.
	dir := &blockingDirectory{blockFind: true, blockLink: true}

	got, err, _ := decideWithin(t, dir, SafetyMargin/2)

	if !errors.Is(err, ErrUnavailable) || got != OutcomeLookupFailed {
		t.Fatalf("outcome %q err %v, want %q ErrUnavailable", got, err, OutcomeLookupFailed)
	}
	if dir.finds != 0 || dir.links != 0 {
		t.Fatalf("directory called (finds %d, links %d), want none", dir.finds, dir.links)
	}
}

func TestDecide_WithoutADeadlineCallsAreNotBounded(t *testing.T) {
	dir := &blockingDirectory{users: []NativeUser{confirmed("n")}}

	if _, err := newLinker(t, dir).Decide(context.Background(), externalRequest()); !errors.Is(err, ErrLinked) {
		t.Fatalf("err = %v, want ErrLinked", err)
	}
	for _, d := range dir.deadlines {
		if !d.IsZero() {
			t.Fatalf("call got deadline %v from a context without one", d)
		}
	}
}
