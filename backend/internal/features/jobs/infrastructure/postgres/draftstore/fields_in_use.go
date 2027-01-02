package draftstore

import (
	"context"
	"fmt"
	"slices"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/vacancyprocess"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// usedFields is what somebody already has written in this vacancy, also in a field that it does not have any more: if it
// comes back, its values do too.
type usedFields struct {
	types   map[string][]string // field id → the types its values have
	options map[string][]string // field id → the options that were chosen
}

func readUsedFields(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID) (usedFields, error) {
	out := usedFields{types: map[string][]string{}, options: map[string][]string{}}
	rows, err := tx.Query(ctx, `SELECT DISTINCT v.field_id::text,v.type,CASE WHEN v.type='choice' THEN v.value#>>'{}' ELSE '' END
 FROM participation_field_values v JOIN process_participations p ON p.id=v.participation_id WHERE p.process_id=$1 ORDER BY 1,2,3`, vacancy)
	if err != nil {
		return out, fmt.Errorf("read used fields: %w", err)
	}
	var id, kind, option string
	if _, err := pgx.ForEachRow(rows, []any{&id, &kind, &option}, func() error {
		if !slices.Contains(out.types[id], kind) {
			out.types[id] = append(out.types[id], kind)
		}
		if option != "" {
			out.options[id] = append(out.options[id], option)
		}
		return nil
	}); err != nil {
		return out, fmt.Errorf("read used fields: %w", err)
	}
	return out, nil
}

// check refuses what would leave a value without sense (process-fields-v1 F7).
func (u usedFields) check(fields []processfield.Field) error {
	for _, field := range fields {
		if slices.ContainsFunc(u.types[field.ID], func(kind string) bool { return kind != field.Type }) ||
			slices.ContainsFunc(u.options[field.ID], func(option string) bool { return !field.HasOption(option) }) {
			return &vacancyprocess.FieldInUse{ID: field.ID, Name: field.Name}
		}
	}
	return nil
}

// of are those that the vacancy has now, for the page to say it before.
func (u usedFields) of(fields []processfield.Field) (ids, options []string) {
	ids, options = []string{}, []string{}
	for _, field := range fields {
		if len(u.types[field.ID]) > 0 {
			ids = append(ids, field.ID)
		}
		options = append(options, u.options[field.ID]...)
	}
	return ids, options
}
