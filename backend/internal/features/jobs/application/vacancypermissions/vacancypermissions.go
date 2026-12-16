// Package vacancypermissions holds the transport-independent rules of
// GET /v2/me/company/vacancy-permissions (docs/contracts/vacancy-permissions-v1.md):
// the strict `ids` query grammar and the store port. It performs no IO.
package vacancypermissions

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"github.com/google/uuid"
)

// MaxIDs bounds the distinct ids of one request (the draft list's page size).
const MaxIDs = 50

// ErrInvalidRequest marks a query that does not follow the grammar: a missing,
// repeated or empty `ids`, an unknown key, an empty element or a non-canonical UUID.
var ErrInvalidRequest = errors.New("vacancypermissions: invalid request")

// ErrTooMany marks a well-formed `ids` with more than MaxIDs distinct ids.
var ErrTooMany = errors.New("vacancypermissions: too many ids")

// Item is one vacancy the caller may manage and the lifecycle actions it has
// now: exactly GET V/lifecycle's allowed_actions for that vacancy.
type Item struct {
	ID             uuid.UUID
	AllowedActions []string
}

// Reader answers, for the given distinct ids, the schema-2 drafts of the
// session company the actor may manage (owner, or an active tramo on the
// vacancy's team: draftstore authorized()). Every other id is omitted. Items
// come in the order of ids. Gate failures return the shared drafts sentinels.
type Reader interface {
	VacancyPermissions(ctx context.Context, companyID, actorID uuid.UUID, ids []uuid.UUID) ([]Item, error)
}

// ParseIDs parses the raw query string. The only key is `ids`, given exactly
// once, whose value is a non-empty comma-separated list of canonical lowercase
// UUIDs (8-4-4-4-12, the spelling the API itself emits). Any other shape is
// ErrInvalidRequest: every element is validated before the cap is counted.
// Duplicates collapse to their first occurrence, so the result keeps input
// order; more than MaxIDs distinct ids is ErrTooMany.
func ParseIDs(rawQuery string) ([]uuid.UUID, error) {
	// url.ParseQuery, unlike r.URL.Query, reports malformed escapes and
	// semicolons instead of silently dropping the pair.
	values, err := url.ParseQuery(rawQuery)
	if err != nil || len(values) != 1 || len(values["ids"]) != 1 || values["ids"][0] == "" {
		return nil, ErrInvalidRequest
	}
	elements := strings.Split(values["ids"][0], ",")
	ids := make([]uuid.UUID, 0, min(len(elements), MaxIDs+1))
	seen := make(map[uuid.UUID]bool, len(ids))
	for _, element := range elements {
		id, err := uuid.Parse(element)
		if err != nil || id.String() != element {
			return nil, ErrInvalidRequest
		}
		if !seen[id] {
			seen[id] = true
			ids = append(ids, id)
		}
	}
	if len(ids) > MaxIDs {
		return nil, ErrTooMany
	}
	return ids, nil
}
