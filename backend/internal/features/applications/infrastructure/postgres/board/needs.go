package board

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/stageneeds"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// readNeeds are the needs of each column that has some. One whose column no longer has an interview or sends a test is not
// asked (K8): nobody could ever meet it. Whether a column still reviews the checklist is known when looking at the people.
func readNeeds(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID) (map[string][]string, error) {
	var rawColumns, rawTests []byte
	err := tx.QueryRow(ctx, `SELECT COALESCE(s.settings->'columns','{}'),COALESCE(t.profile->'auto_send_stage_ids','[]')
 FROM job_draft_process_settings s LEFT JOIN job_draft_psychometric_profiles t ON t.draft_id=s.draft_id WHERE s.draft_id=$1`, vacancy).Scan(&rawColumns, &rawTests)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read column needs: %w", err)
	}
	var columns map[string]struct {
		Purpose   *string         `json:"purpose"`
		Interview json.RawMessage `json:"interview"`
		Needs     []string        `json:"needs"`
		Approval  *struct {
			Off bool `json:"off"`
		} `json:"approval"`
	}
	var tests []string
	if err := errors.Join(json.Unmarshal(rawColumns, &columns), json.Unmarshal(rawTests, &tests)); err != nil {
		return nil, fmt.Errorf("decode column needs: %w", err)
	}
	out := map[string][]string{}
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
			out[stage] = needs
		}
	}
	return out, nil
}

// setNeeds says what each of them has and lacks to leave their column (K7): one question for each kind, however many they are.
func (s *Store) setNeeds(ctx context.Context, tx pgx.Tx, vacancy uuid.UUID, items ...*app.Item) error {
	needs, err := readNeeds(ctx, tx, vacancy)
	if err != nil {
		return err
	}
	people, ids := map[string][]*app.Item{}, map[string][]uuid.UUID{}
	for _, item := range items {
		item.Needs = nil
		if item.Discard != nil {
			continue
		}
		for _, kind := range needs[item.StageID] {
			people[kind], ids[kind] = append(people[kind], item), append(ids[kind], item.ID)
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
	for _, item := range items {
		if item.Discard != nil {
			continue
		}
		for _, kind := range needs[item.StageID] {
			done, asks := met[kind][item.ID]
			// Who is not in that answer has no checklist to finish or to answer in this column.
			if (kind == stageneeds.ChecklistDone || kind == stageneeds.ChecklistAnswered) && !asks {
				continue
			}
			item.Needs = append(item.Needs, stageneeds.Need{Kind: kind, Met: done})
		}
	}
	return nil
}

func goesForward(stages []app.Stage, from string, request app.Move) bool {
	at := func(id string) int {
		return slices.IndexFunc(stages, func(stage app.Stage) bool { return stage.ID == id })
	}
	return !request.PutsBack && !request.Configured && at(request.ToStageID) > at(from)
}

// passNeeds stops whoever lacks something to leave their column, unless somebody who may says why not (K2-K5). It answers what
// was skipped: nothing, when there was nothing to skip.
func (s *Store) passNeeds(ctx context.Context, tx pgx.Tx, p app.Pipeline, company, actor, vacancy uuid.UUID, item *app.Item, request app.Move) ([]string, error) {
	if !goesForward(p.Stages, item.StageID, request) {
		return nil, nil
	}
	if err := s.setNeeds(ctx, tx, vacancy, item); err != nil {
		return nil, err
	}
	var lacks []string
	for _, need := range item.Needs {
		if !need.Met {
			lacks = append(lacks, need.Kind)
		}
	}
	if len(lacks) == 0 {
		return nil, nil
	}
	may := false
	if actor != system {
		var err error
		if may, err = s.vacancy.MayEditProcess(ctx, tx, company, actor, vacancy); err != nil {
			return nil, err
		}
	}
	if request.SkipReason == "" {
		at := slices.IndexFunc(p.Stages, func(stage app.Stage) bool { return stage.ID == item.StageID })
		return nil, &stageneeds.Pending{StageID: item.StageID, StageName: p.Stages[at].Name, Needs: item.Needs, CanSkip: may}
	}
	if !may {
		return nil, app.ErrStageNeedsForbidden
	}
	return lacks, nil
}
