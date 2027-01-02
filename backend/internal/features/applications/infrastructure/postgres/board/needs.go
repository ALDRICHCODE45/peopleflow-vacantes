package board

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/processfield"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// asked is what the columns of a vacancy ask for: what PeopleFlow knows by itself, and the fields of the company.
type asked struct {
	needs  map[string][]string
	fields []processfield.Field
	asks   map[string]processfield.Asks
}

func (a asked) field(id string) processfield.Field {
	return a.fields[slices.IndexFunc(a.fields, func(f processfield.Field) bool { return f.ID == id })]
}

// known leaves out a field that the vacancy does not have any more: nobody could ever fill it (K8).
func (a asked) known(ids []string) []string {
	return slices.DeleteFunc(slices.Clone(ids), func(id string) bool {
		return !slices.ContainsFunc(a.fields, func(f processfield.Field) bool { return f.ID == id })
	})
}

// where says which columns ask for a field, always in the same order.
func (a asked) where(id string) []app.FieldAsk {
	out := []app.FieldAsk{}
	for _, stage := range slices.Sorted(maps.Keys(a.asks)) {
		if slices.Contains(a.asks[stage].Enter, id) {
			out = append(out, app.FieldAsk{StageID: stage, When: enter})
		}
		if slices.Contains(a.asks[stage].Leave, id) {
			out = append(out, app.FieldAsk{StageID: stage, When: leave})
		}
	}
	return out
}

const enter, leave = "enter", "leave"

// readAsked reads it. One whose column no longer has an interview or sends a test is not asked (K8): nobody could ever meet
// it. Whether a column still reviews the checklist is known when looking at the people.
func readAsked(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID) (asked, error) {
	var out asked
	var rawColumns, rawFields, rawTests []byte
	err := tx.QueryRow(ctx, `SELECT COALESCE(s.settings->'columns','{}'),COALESCE(s.settings->'fields','[]'),COALESCE(t.profile->'auto_send_stage_ids','[]')
 FROM job_draft_process_settings s LEFT JOIN job_draft_psychometric_profiles t ON t.draft_id=s.draft_id WHERE s.draft_id=$1`, vacancy).Scan(&rawColumns, &rawFields, &rawTests)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return out, fmt.Errorf("read column needs: %w", err)
	}
	var columns map[string]struct {
		Purpose   *string         `json:"purpose"`
		Interview json.RawMessage `json:"interview"`
		Needs     []string        `json:"needs"`
		Approval  *struct {
			Off bool `json:"off"`
		} `json:"approval"`
		Asks *processfield.Asks `json:"asks"`
	}
	var tests []string
	if err := errors.Join(json.Unmarshal(rawColumns, &columns), json.Unmarshal(rawFields, &out.fields), json.Unmarshal(rawTests, &tests)); err != nil {
		return out, fmt.Errorf("decode column needs: %w", err)
	}
	out.needs, out.asks = map[string][]string{}, map[string]processfield.Asks{}
	for stage, column := range columns {
		purpose := ""
		if column.Purpose != nil {
			purpose = *column.Purpose
		}
		interview := len(column.Interview) > 0 && string(column.Interview) != "null" || purpose == "client_interview"
		hasApproval := purpose == "internal_validation" && column.Approval != nil && !column.Approval.Off
		needs := slices.DeleteFunc(column.Needs, func(kind string) bool {
			switch kind {
			case stageneeds.InterviewDone:
				return !interview
			case stageneeds.TestFinished:
				return !slices.Contains(tests, stage)
			case stageneeds.TeamApproved:
				return !hasApproval
			case stageneeds.ClientApproved:
				return purpose != "client_approval"
			}
			return false
		})
		if len(needs) > 0 {
			out.needs[stage] = needs
		}
		if asks := column.Asks; !asks.Empty() {
			out.asks[stage] = processfield.Asks{Enter: out.known(asks.Enter), Leave: out.known(asks.Leave)}
		}
	}
	return out, nil
}

// setNeeds says what each of them has and lacks to go on (K7): one question for each kind, however many they are.
func (s *Store) setNeeds(ctx context.Context, tx pgx.Tx, p app.Pipeline, vacancy uuid.UUID, items ...*app.Item) error {
	asked, err := readAsked(ctx, tx, vacancy)
	if err != nil {
		return err
	}
	return s.lookAt(ctx, tx, asked, vacancy, func(stage string) string { return after(p.Stages, stage) }, items...)
}

// after is the next column: the only one that somebody may go forward to.
func after(stages []app.Stage, from string) string {
	if at := slices.IndexFunc(stages, func(stage app.Stage) bool { return stage.ID == from }); at >= 0 && at+1 < len(stages) {
		return stages[at+1].ID
	}
	return ""
}

func (s *Store) lookAt(ctx context.Context, tx pgx.Tx, asked asked, vacancy uuid.UUID, to func(stage string) string, items ...*app.Item) (err error) {
	people, ids := map[string][]*app.Item{}, map[string][]uuid.UUID{}
	var fillers []uuid.UUID
	for _, item := range items {
		item.Needs = nil
		if item.Discard != nil {
			continue
		}
		for _, kind := range asked.needs[item.StageID] {
			people[kind], ids[kind] = append(people[kind], item), append(ids[kind], item.ID)
		}
		if len(asked.asks[item.StageID].Leave)+len(asked.asks[to(item.StageID)].Enter) > 0 {
			fillers = append(fillers, item.ID)
		}
	}
	met := map[string]map[uuid.UUID]bool{}
	for kind := range people {
		switch kind {
		case stageneeds.ChecklistDone:
			met[kind], err = s.vacancy.ChecklistsDone(ctx, tx, vacancy, people[kind])
		case stageneeds.ChecklistAnswered:
			met[kind], err = s.vacancy.ChecklistsAnswered(ctx, tx, vacancy, people[kind])
		default:
			met[kind], err = stageneeds.Met(ctx, tx, kind, ids[kind]...)
		}
		if err != nil {
			return err
		}
	}
	has, err := whatIsFilled(ctx, tx, fillers)
	if err != nil {
		return err
	}
	for _, item := range items {
		if item.Discard != nil {
			continue
		}
		for _, kind := range asked.needs[item.StageID] {
			done, asks := met[kind][item.ID]
			// Who is not in that answer has no checklist to finish or to answer in this column.
			if (kind == stageneeds.ChecklistDone || kind == stageneeds.ChecklistAnswered) && !asks {
				continue
			}
			item.Needs = append(item.Needs, stageneeds.Need{Kind: kind, Met: done})
		}
		field := func(ids []string, stage, when string) {
			for _, id := range ids {
				// The same one may be asked to leave here and to enter there: it is said once.
				if !slices.ContainsFunc(item.Needs, func(n stageneeds.Need) bool { return n.FieldID == id }) {
					item.Needs = append(item.Needs, stageneeds.Need{Kind: stageneeds.Field, Met: has[filledBy{item.ID, id}], FieldID: id, StageID: stage, When: when})
				}
			}
		}
		next := to(item.StageID)
		field(asked.asks[item.StageID].Leave, item.StageID, leave)
		field(asked.asks[next].Enter, next, enter)
	}
	return nil
}

type filledBy struct {
	person uuid.UUID
	field  string
}

// whatIsFilled reads it for everybody at once. A row is a value: what was emptied has none.
func whatIsFilled(ctx context.Context, tx pgx.Tx, people []uuid.UUID) (map[filledBy]bool, error) {
	if len(people) == 0 {
		return nil, nil
	}
	rows, err := tx.Query(ctx, `SELECT participation_id,field_id::text FROM participation_field_values WHERE participation_id=ANY($1)`, people)
	if err != nil {
		return nil, fmt.Errorf("read what is filled: %w", err)
	}
	out := map[filledBy]bool{}
	var one filledBy
	if _, err := pgx.ForEachRow(rows, []any{&one.person, &one.field}, func() error { out[one] = true; return nil }); err != nil {
		return nil, fmt.Errorf("read what is filled: %w", err)
	}
	return out, nil
}

func goesForward(stages []app.Stage, from string, request app.Move) bool {
	at := func(id string) int {
		return slices.IndexFunc(stages, func(stage app.Stage) bool { return stage.ID == id })
	}
	return !request.PutsBack && !request.Configured && at(request.ToStageID) > at(from)
}

// passNeeds stops whoever lacks something to go on, unless somebody who may says why not (K2-K5). It answers what was
// skipped: nothing, when there was nothing to skip.
func (s *Store) passNeeds(ctx context.Context, tx pgx.Tx, p app.Pipeline, company, actor, vacancy uuid.UUID, item *app.Item, request app.Move) ([]string, error) {
	if !goesForward(p.Stages, item.StageID, request) {
		return nil, nil
	}
	asked, err := readAsked(ctx, tx, vacancy)
	if err != nil {
		return nil, err
	}
	if err := s.lookAt(ctx, tx, asked, vacancy, func(string) string { return request.ToStageID }, item); err != nil {
		return nil, err
	}
	var lacks []string
	var fields []processfield.Field
	for _, need := range item.Needs {
		said := need.Kind
		if need.Kind == stageneeds.Field {
			field := asked.field(need.FieldID)
			fields, said = append(fields, field), stageneeds.Field+":"+field.Name
		}
		if !need.Met {
			lacks = append(lacks, said)
		}
	}
	if len(lacks) == 0 {
		return nil, nil
	}
	may := false
	if actor != system {
		if may, err = s.vacancy.MayEditProcess(ctx, tx, company, actor, vacancy); err != nil {
			return nil, err
		}
	}
	if request.SkipReason == "" {
		at := slices.IndexFunc(p.Stages, func(stage app.Stage) bool { return stage.ID == item.StageID })
		return nil, &stageneeds.Pending{StageID: item.StageID, StageName: p.Stages[at].Name, Needs: item.Needs, CanSkip: may, Fields: fields}
	}
	if !may {
		return nil, app.ErrStageNeedsForbidden
	}
	return lacks, nil
}
