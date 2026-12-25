package postgres

import (
	"context"
	"errors"
	"testing"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/submissions/application"
	"github.com/google/uuid"
)

type untouchedBoard struct{ t *testing.T }

func (b untouchedBoard) Mutate(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, func(context.Context, app.Vacancy) error) error {
	b.t.Fatal("a disabled switch must not open the vacancy")
	return nil
}

func TestSend_SwitchOffTouchesNothing(t *testing.T) {
	_, err := NewStore(untouchedBoard{t}, nil, false).Send(t.Context(), uuid.New(), uuid.New(), uuid.New(), app.Batch{})
	if !errors.Is(err, app.ErrDisabled) {
		t.Fatal(err)
	}
}
