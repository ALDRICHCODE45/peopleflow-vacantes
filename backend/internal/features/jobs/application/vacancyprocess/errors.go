package vacancyprocess

import "errors"

var (
	// ErrInvalidMove rejects a move from a column that stays, to one that will not be there or is placement, two moves from
	// the same column, or a move to a key that does not exist after the change (contract §4).
	ErrInvalidMove = errors.New("vacancyprocess: invalid move")
	// ErrForbidden is whoever may see the process and not change it (P3).
	ErrForbidden = errors.New("vacancyprocess: only the owner and who is responsible change it")
	// ErrChanged is a request over something that somebody else saved meanwhile.
	ErrChanged = errors.New("vacancyprocess: changed since it was read")
)

// FieldInUse refuses another type for a field that somebody already filled, or going without an option that was chosen.
type FieldInUse struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func (e *FieldInUse) Error() string { return "field in use" }
