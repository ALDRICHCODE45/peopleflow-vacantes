package board

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/db"
	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	poolapp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/pool"
	intake "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/v2"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/infrastructure/postgres/candidateview"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	auditport "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/repositories"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/businessdays"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/shared/history"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Storage interface {
	Open(context.Context, string) (io.ReadCloser, error)
}
type Store struct {
	pool       *pgxpool.Pool
	audit      auditport.AuditEventRepository
	vacancy    app.VacancyContext
	storage    Storage
	decode     app.JSONDecoder
	stageEntry intake.StageEntryHook
	calendar   businessdays.Calendar
}

func NewStore(pool *pgxpool.Pool, audit auditport.AuditEventRepository, vacancy app.VacancyContext, storage Storage, decode app.JSONDecoder) *Store {
	return &Store{pool: pool, audit: audit, vacancy: vacancy, storage: storage, decode: decode}
}

// WithCalendar makes the board say how long each candidate has been in their stage. Without it nobody is stalled.
func (s *Store) WithCalendar(c businessdays.Calendar) *Store { s.calendar = c; return s }

// WithStageEntryHook is optional; nil retains the original no-op behavior.
func (s *Store) WithStageEntryHook(h intake.StageEntryHook) *Store { s.stageEntry = h; return s }
func (s *Store) stageEntered(ctx context.Context, tx pgx.Tx, process, participation uuid.UUID, stage, kind string) error {
	if s.stageEntry == nil {
		return nil
	}
	return s.stageEntry.OnStageEntered(ctx, tx, process, participation, uuid.MustParse(stage), kind)
}

var _ app.Store = (*Store)(nil)

// system is the author of a write that no person makes (client-approval-v1 §4). It is only ever set by MutateAsSystem:
// a request without a user still goes through Load, which refuses it.
var system = uuid.Nil

type author struct {
	id    *uuid.UUID
	kind  string
	audit audit.ActorType
}

func authorOf(actor uuid.UUID) author {
	if actor == system {
		return author{kind: "system", audit: audit.ActorTypeSystem}
	}
	return author{id: &actor, kind: "recruiter", audit: audit.ActorTypeUser}
}

func (s *Store) begin(ctx context.Context, company, actor, id uuid.UUID) (pgx.Tx, app.Pipeline, error) {
	return s.beginTx(ctx, company, actor, id, pgx.TxOptions{})
}
func (s *Store) beginTx(ctx context.Context, company, actor, id uuid.UUID, options pgx.TxOptions) (pgx.Tx, app.Pipeline, error) {
	tx, err := s.pool.BeginTx(ctx, options)
	if err != nil {
		return nil, app.Pipeline{}, err
	}
	p, err := s.vacancy.Load(ctx, tx, company, actor, id)
	return lockProcess(ctx, tx, company, id, p, err)
}

// lockProcess takes the process lock after the vacancy's own, always in that order, and rolls back when either failed.
func lockProcess(ctx context.Context, tx pgx.Tx, company, id uuid.UUID, p app.Pipeline, err error) (pgx.Tx, app.Pipeline, error) {
	if err == nil {
		var process uuid.UUID
		err = tx.QueryRow(ctx, `SELECT id FROM vacancy_processes WHERE id=$1 AND company_id=$2 FOR UPDATE`, id, company).Scan(&process)
		if errors.Is(err, pgx.ErrNoRows) {
			err = app.ErrNotPublished
		}
	}
	if err != nil {
		_ = tx.Rollback(ctx)
		return nil, app.Pipeline{}, err
	}
	return tx, p, nil
}

// beginMutation reads process state only after Load acquired the draft lock
// and begin acquired the process lock. L1 finish/reopen cannot race this read.
func (s *Store) beginMutation(ctx context.Context, company, actor, id uuid.UUID) (pgx.Tx, app.Pipeline, error) {
	tx, p, finished, err := s.beginMutationState(ctx, company, actor, id)
	if err == nil && finished != nil {
		_ = tx.Rollback(ctx)
		return nil, app.Pipeline{}, finished
	}
	return tx, p, err
}

// beginMutationState is beginMutation for the one write a finished process still
// accepts (a Placement departure, S7): it returns the open transaction together
// with the ProcessFinished error the caller must raise, unless that exact
// exception applies. Every other failure rolls back and is returned as usual.
func (s *Store) beginMutationState(ctx context.Context, company, actor, id uuid.UUID) (pgx.Tx, app.Pipeline, *app.ProcessFinished, error) {
	tx, p, err := s.begin(ctx, company, actor, id)
	return s.processState(ctx, tx, id, p, err)
}

func (s *Store) processState(ctx context.Context, tx pgx.Tx, id uuid.UUID, p app.Pipeline, err error) (pgx.Tx, app.Pipeline, *app.ProcessFinished, error) {
	if err != nil {
		return nil, p, nil, err
	}
	var state string
	var finished *app.ProcessFinished
	err = tx.QueryRow(ctx, `SELECT process_status FROM vacancy_processes WHERE id=$1`, id).Scan(&state)
	if err == nil && state == "finished" {
		var view json.RawMessage
		view, err = s.vacancy.Lifecycle(ctx, tx, id)
		if err == nil {
			finished = &app.ProcessFinished{Lifecycle: view}
		}
	}
	if err != nil {
		_ = tx.Rollback(ctx)
		return nil, app.Pipeline{}, nil, err
	}
	return tx, p, finished, nil
}

var itemSQL = itemProjectionSQL(true)
var originalItemSQL = itemProjectionSQL(false)

func itemProjectionSQL(effective bool) string {
	return `SELECT p.id,p.stage_id,p.version,COALESCE(cc.id,u.id),CASE WHEN o.corrections ? 'full_name' THEN o.corrections->>'full_name' ELSE COALESCE(cc.full_name,u.full_name) END,p.created_at,p.source,COALESCE(corrected.id,mc.id,l.id),COALESCE(corrected.file_name,mc.file_name,l.name),
 COALESCE((SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND ` + history.ByHand + `),p.created_at),
 p.previous_stage_id,p.reason_group,p.reason_code,p.discarded_at,p.substate_id,
 CASE WHEN snap.profile->'location' IS NULL OR snap.profile->'location' = 'null'::jsonb THEN snap.profile
 ELSE jsonb_set(snap.profile,'{location}',jsonb_build_object(
 'country',jsonb_build_object('id',snap.profile->'location'->>'country','name',gc.name_es),
 'state',CASE WHEN snap.profile->'location'->>'state' IS NULL THEN NULL ELSE jsonb_build_object('id',snap.profile->'location'->>'state','name',gs.name) END,
 'municipality',CASE WHEN snap.profile->'location'->>'municipality' IS NULL THEN NULL ELSE jsonb_build_object('id',snap.profile->'location'->>'municipality','name',gm.name) END,
 'postal_code',CASE WHEN o.corrections ? 'location' THEN o.corrections#>>'{location,postal_code}' ELSE cc.postal_code END,'label',CASE WHEN gm.code IS NOT NULL THEN gm.name || ', ' || gs.name WHEN gs.code IS NOT NULL THEN gs.name ELSE gc.name_es END)) END,
 p.questions_snapshot,p.answers_snapshot,
 CASE WHEN p.company_candidate_id IS NULL THEN 'organic' ELSE 'manual' END, ad.id,ad.full_name,
 COALESCE((SELECT jsonb_agg(key ORDER BY key) FROM jsonb_object_keys(COALESCE(o.corrections,'{}'::jsonb)) key),'[]'::jsonb),
 CASE WHEN corrected.id IS NULL THEN 'candidate' ELSE 'company' END,
 p.carried_from_participation_id,
 p.expected_salary_amount,p.expected_salary_currency,p.expected_salary_period,p.expected_salary_basis
 FROM process_participations p
 JOIN vacancy_processes vp ON vp.id=p.process_id
 LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN candidate_cv_library l ON l.version_id=p.cv_version_id
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=vp.company_id
 LEFT JOIN company_candidate_cvs mc ON mc.id=p.company_candidate_cv_id AND mc.company_id=vp.company_id
 LEFT JOIN company_candidate_cvs corrected ON corrected.id=p.corrected_company_cv_id AND corrected.company_id=vp.company_id
 LEFT JOIN company_candidate_corrections o ON p.company_candidate_id IS NULL AND o.user_id=p.candidate_id AND o.company_id=vp.company_id AND ` + strconv.FormatBool(effective) + `
 LEFT JOIN users ad ON ad.id=p.added_by AND p.source='manual'
 CROSS JOIN LATERAL (SELECT ` + candidateview.EffectiveProfileSQL(`CASE WHEN p.company_candidate_id IS NULL THEN COALESCE(p.profile_snapshot,`+candidateview.EmptyProfileSQL+`) ELSE `+manualProfileSQL+` END`) + ` AS profile) snap
 LEFT JOIN geo_countries gc ON gc.code=snap.profile->'location'->>'country'
 LEFT JOIN geo_states gs ON gs.country_code=gc.code AND gs.code=snap.profile->'location'->>'state'
 LEFT JOIN geo_municipalities gm ON gm.country_code=gc.code AND gm.state_code=gs.code AND gm.code=snap.profile->'location'->>'municipality' `
}

func readItem(row pgx.Row) (app.Item, int64, error) {
	var i app.Item
	var version int64
	var previous, group, code *string
	var discardedAt *time.Time
	var profile, questions, answers, corrections []byte
	var addedID *uuid.UUID
	var addedName *string
	var salaryAmount *int
	var salaryCurrency, salaryPeriod, salaryBasis *string
	err := row.Scan(&i.ID, &i.StageID, &version, &i.Candidate.ID, &i.Candidate.FullName, &i.AppliedAt, &i.Source, &i.CV.ID, &i.CV.Name, &i.MovedAt, &previous, &group, &code, &discardedAt, &i.SubstateID, &profile, &questions, &answers, &i.Candidate.Kind, &addedID, &addedName, &corrections, &i.CV.Source, &i.CarriedFromParticipationID, &salaryAmount, &salaryCurrency, &salaryPeriod, &salaryBasis)
	if errors.Is(err, pgx.ErrNoRows) {
		return i, 0, app.ErrNotFound
	}
	if err != nil {
		return i, 0, err
	}
	i.CorrectedFields = []string{}
	if err := json.Unmarshal(corrections, &i.CorrectedFields); err != nil {
		return i, 0, err
	}
	i.Profile = app.ItemProfile{Profile: app.Profile{Skills: []string{}, Languages: []intake.SnapshotLanguage{}}}
	if profile != nil {
		if err := json.Unmarshal(profile, &i.Profile); err != nil {
			return i, 0, err
		}
	}
	// A missing catalog row must not silently erase a frozen subdivision or
	// return an empty display name. Match the shared geo expansion's fail-closed rule.
	if location := i.Profile.Location; location != nil {
		if location.Country.Name == "" || (location.State != nil && location.State.Name == "") || (location.Municipality != nil && location.Municipality.Name == "") {
			return i, 0, errors.New("profile location catalog reference not found")
		}
	}
	var qs []intake.Question
	var as []intake.Answer
	if err := json.Unmarshal(questions, &qs); err != nil {
		return i, 0, err
	}
	if err := json.Unmarshal(answers, &as); err != nil {
		return i, 0, err
	}
	i.ScreeningAnswers = app.ChoiceAnswers(qs, as)
	if salaryAmount != nil && salaryCurrency != nil && salaryPeriod != nil && salaryBasis != nil {
		i.ExpectedSalary = &app.ItemExpectedSalary{Amount: *salaryAmount, Currency: *salaryCurrency, Period: *salaryPeriod, Basis: *salaryBasis}
	}
	if i.Source == "manual" {
		if addedID == nil || addedName == nil {
			return i, 0, errors.New("manual participation missing actor")
		}
		i.AddedBy = &app.AddedBy{ID: *addedID, Name: *addedName}
	}
	if version < 1 || (i.Source != "organic" && i.Source != "manual") {
		return i, 0, errors.New("invalid stored participation")
	}
	if discardedAt != nil {
		if previous == nil || group == nil || code == nil || !app.ValidReason(app.Reason{Group: *group, Key: *code}) {
			return i, 0, errors.New("invalid stored discard")
		}
		i.Discard = &app.Discard{Reason: app.Reason{Group: *group, Key: *code}, PreviousStageID: *previous, DiscardedAt: discardedAt.UTC()}
		i.MovedAt = i.Discard.DiscardedAt
	}
	i.Version = strconv.FormatInt(version, 10)
	i.ETag = app.ETag(i.ID, version)
	i.AppliedAt = i.AppliedAt.UTC()
	i.MovedAt = i.MovedAt.UTC()
	return i, version, nil
}

// setStay says how long the active ones have been in their stage. That is not their MovedAt: a change of substate does not
// start the count again (the StageEntry of the metrics).
func (s *Store) setStay(ctx context.Context, tx pgx.Tx, p app.Pipeline, items ...*app.Item) error {
	if s.calendar == nil {
		return nil
	}
	active := map[uuid.UUID]*app.Item{}
	ids := []uuid.UUID{}
	for _, item := range items {
		if item.Discard == nil {
			active[item.ID] = item
			ids = append(ids, item.ID)
		}
	}
	rows, err := tx.Query(ctx, `SELECT p.id,COALESCE((SELECT max(h.created_at) FROM participation_stage_history h WHERE h.participation_id=p.id AND h.stage_id=p.stage_id AND h.event_kind IN ('intake','move','recovery')),p.created_at),
 (SELECT s.settings->'columns' FROM job_draft_process_settings s WHERE s.draft_id=p.process_id) FROM process_participations p WHERE p.id=ANY($1)`, ids)
	if err != nil {
		return err
	}
	var id uuid.UUID
	var entered time.Time
	var columns []byte
	now := time.Now()
	_, err = pgx.ForEachRow(rows, []any{&id, &entered, &columns}, func() error {
		limits, err := businessdays.ReadLimits(columns)
		if err != nil {
			return err
		}
		item, since := active[id], entered.UTC()
		item.StageSince = &since
		item.BusinessDaysInStage, item.Stalled = s.calendar.Stalled(entered, now, item.StageID == placement(p), limits.Of(item.StageID))
		return nil
	})
	return err
}

// setSeenByClient marks who is before the column where they waited for the client, once the client answered (column-questions-v1,
// N7). What counts is the last send that was not withdrawn: somebody who waits for another answer is not marked.
func setSeenByClient(ctx context.Context, tx pgx.Tx, p app.Pipeline, items ...*app.Item) error {
	position := make(map[string]int, len(p.Stages))
	for i, stage := range p.Stages {
		position[stage.ID] = i
	}
	byID, ids := map[uuid.UUID]*app.Item{}, []uuid.UUID{}
	for _, item := range items {
		if _, listed := position[item.StageID]; listed && item.Discard == nil {
			byID[item.ID], ids = item, append(ids, item.ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := tx.Query(ctx, `SELECT DISTINCT ON (participation_id) participation_id,awaiting_stage_id::text,status IN ('approved','rejected')
 FROM client_submissions WHERE participation_id=ANY($1) AND status<>'withdrawn' ORDER BY participation_id,created_at DESC,id DESC`, ids)
	if err != nil {
		return fmt.Errorf("read who the client saw: %w", err)
	}
	var participation uuid.UUID
	var awaiting string
	var answered bool
	_, err = pgx.ForEachRow(rows, []any{&participation, &awaiting, &answered}, func() error {
		item := byID[participation]
		waited, listed := position[awaiting]
		item.SeenByClient = answered && listed && position[item.StageID] < waited
		return nil
	})
	if err != nil {
		return fmt.Errorf("read who the client saw: %w", err)
	}
	return nil
}

func placement(p app.Pipeline) string {
	for _, stage := range p.Stages {
		if stage.Kind == "placement" {
			return stage.ID
		}
	}
	return ""
}
func coverage(ctx context.Context, tx pgx.Tx, id uuid.UUID, p app.Pipeline) (app.Coverage, error) {
	c := app.Coverage{Required: p.Required}
	var err error
	c.Covered, c.FullCoverageReachedAt, err = db.ReadPlacementCoverage(ctx, tx, id, placement(p))
	return c, err
}
func (s *Store) Board(ctx context.Context, company, actor, id uuid.UUID) (app.Board, error) {
	tx, p, err := s.begin(ctx, company, actor, id)
	if err != nil {
		return app.Board{}, err
	}
	defer tx.Rollback(ctx)
	out := app.Board{RetiredStages: append([]app.RetiredStage{}, p.Retired...), Stages: p.Stages, Exit: p.Exit, Participations: []app.Item{}}
	out.Lifecycle, err = s.vacancy.Lifecycle(ctx, tx, id)
	if err != nil {
		return out, err
	}
	var fields []byte
	if err = tx.QueryRow(ctx, `SELECT fields FROM job_drafts WHERE id=$1`, id).Scan(&fields); err != nil {
		return out, err
	}
	form, err := s.vacancy.Screening(fields)
	if err != nil {
		return out, err
	}
	out.ScreeningFilters = app.ChoiceFilters(form)
	out.Substates, err = readSubstates(ctx, tx, id, p)
	if err != nil {
		return out, err
	}
	rows, err := tx.Query(ctx, itemSQL+`WHERE p.process_id=$1 ORDER BY p.id LIMIT 1001`, id)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		item, _, err := readItem(rows)
		if err != nil {
			return out, err
		}
		if err := setRecoveryStage(&item, p); err != nil {
			return out, err
		}
		out.Participations = append(out.Participations, item)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	rows.Close()
	if len(out.Participations) > 1000 {
		return app.Board{}, app.ErrTooLarge
	}
	items := make([]*app.Item, len(out.Participations))
	for i := range out.Participations {
		items[i] = &out.Participations[i]
	}
	if err := s.setStay(ctx, tx, p, items...); err != nil {
		return out, err
	}
	if err := setSeenByClient(ctx, tx, p, items...); err != nil {
		return out, err
	}
	if err := setApproval(ctx, tx, items...); err != nil {
		return out, err
	}
	if out.ApprovalStageIDs, out.ClientStageIDs, err = askingStages(ctx, tx, id, p); err != nil {
		return out, err
	}
	if err := setInterviewDue(ctx, tx, items...); err != nil {
		return out, err
	}
	asked, err := readAsked(ctx, tx, id)
	if err != nil {
		return out, err
	}
	if err := s.lookAt(ctx, tx, asked, id, func(stage string) string { return after(p.Stages, stage) }, items...); err != nil {
		return out, err
	}
	out.Fields = asked.fields
	if slices.ContainsFunc(items, func(item *app.Item) bool { return len(item.Needs) > 0 }) {
		if out.CanSkipNeeds, err = s.vacancy.MayEditProcess(ctx, tx, company, actor, id); err != nil {
			return out, err
		}
	}
	order := map[string]int{}
	for i, stage := range out.Stages {
		order[stage.ID] = i
	}
	order[out.Exit.ID] = len(out.Stages)
	for _, item := range out.Participations {
		index, ok := order[item.StageID]
		if !ok {
			return out, errors.New("unknown stored participation stage")
		}
		if index == len(out.Stages) {
			out.Exit.Count++
		} else {
			out.Stages[index].Count++
		}
	}
	sort.Slice(out.Participations, func(i, j int) bool {
		a, b := out.Participations[i], out.Participations[j]
		if order[a.StageID] != order[b.StageID] {
			return order[a.StageID] < order[b.StageID]
		}
		if at, other := a.Since(), b.Since(); !at.Equal(other) {
			return at.After(other)
		}
		return a.ID.String() < b.ID.String()
	})
	out.Coverage, err = coverage(ctx, tx, id, p)
	if err != nil {
		return out, err
	}
	out.Delivery, err = s.delivery(ctx, tx, id)
	return out, err
}
func (s *Store) Move(ctx context.Context, company, actor, id, pid uuid.UUID, tag string, present bool, body []byte) (app.Moved, error) {
	tx, p, err := s.beginMutation(ctx, company, actor, id)
	if err != nil {
		return app.Moved{}, err
	}
	defer tx.Rollback(ctx)
	// Process then participation: fixed lock order also serializes different hires.
	item, version, err := readItem(tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2 FOR UPDATE OF p`, id, pid))
	if err != nil {
		return app.Moved{}, err
	}
	if err = app.CheckIfMatch(item.ETag, tag, present); err != nil {
		return app.Moved{}, err
	}
	request, err := app.DecodeMove(body, s.decode)
	if err != nil {
		return app.Moved{}, err
	}
	next, err := s.move(ctx, tx, p, company, actor, id, &item, version, request)
	if err != nil {
		return app.Moved{}, err
	}
	delivery, err := s.delivery(ctx, tx, id)
	if err != nil {
		return app.Moved{}, err
	}
	if err = setSeenByClient(ctx, tx, p, &item); err != nil {
		return app.Moved{}, err
	}
	if err = s.setNeeds(ctx, tx, p, id, &item); err != nil {
		return app.Moved{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return app.Moved{}, err
	}
	return app.Moved{Item: item, Coverage: next, Delivery: delivery}, nil
}

// move is the one way a participation changes progression stage. The caller holds the process and participation locks
// (Move, Mutation.Move) and commits; item is updated to its new state.
func (s *Store) move(ctx context.Context, tx pgx.Tx, p app.Pipeline, company, actor, id uuid.UUID, item *app.Item, version int64, request app.Move) (app.Coverage, error) {
	pid, by := item.ID, authorOf(actor)
	// The exit is not a progression stage; only discard/recovery may cross it.
	if item.StageID == p.Exit.ID || request.ToStageID == p.Exit.ID {
		return app.Coverage{}, app.ErrValidation
	}
	hire, departure, err := app.ValidateMove(p.Stages, item.StageID, request)
	if err != nil {
		return app.Coverage{}, err
	}
	// Hiring and letting go are always somebody's decision.
	if actor == system && (hire || departure) {
		return app.Coverage{}, app.ErrValidation
	}
	skipped, err := s.passNeeds(ctx, tx, p, company, actor, id, item, request)
	if err != nil {
		return app.Coverage{}, err
	}
	if version == math.MaxInt64 {
		return app.Coverage{}, app.ErrVersionOverflow
	}
	previous, err := coverage(ctx, tx, id, p)
	if err != nil {
		return app.Coverage{}, err
	}
	at := nextEventAt(item.MovedAt)
	if err = s.clearSubstate(ctx, tx, company, actor, id, item, at, version+1); err != nil {
		return app.Coverage{}, err
	}
	if _, err = tx.Exec(ctx, `UPDATE process_participations SET stage_id=$3,substate_id=NULL,version=version+1 WHERE process_id=$1 AND id=$2`, id, pid, request.ToStageID); err != nil {
		return app.Coverage{}, err
	}
	historyID := uuid.New()
	if _, err = tx.Exec(ctx, `INSERT INTO participation_stage_history(id,participation_id,stage_id,actor_id,created_at,from_stage_id,hire,departure,actor_kind,event_kind,skipped_needs,skip_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'move',$10,CASE WHEN $10::text[] IS NOT NULL THEN $11::text END)`, historyID, pid, request.ToStageID, by.id, at, item.StageID, hire, departure, by.kind, skipped, request.SkipReason); err != nil {
		return app.Coverage{}, err
	}
	if err = s.recordPlacementCredit(ctx, tx, company, actor, id, pid, historyID, at, hire, departure, request.PlacementExitReason); err != nil {
		return app.Coverage{}, err
	}
	// What the column asks of the team happens as with any other. The candidate is sent nothing: they did not move forward.
	kind := "move"
	if request.Configured {
		kind = "configured"
	}
	if err = s.stageEntered(ctx, tx, id, pid, request.ToStageID, kind); err != nil {
		return app.Coverage{}, err
	}
	next, err := coverage(ctx, tx, id, p)
	if err != nil {
		return app.Coverage{}, err
	}
	// DEL-9: every below-to-full crossing is kept; first reach remains the view.
	if app.RecordCoverageMilestone(hire, previous.Covered, next.Covered, p.Required, previous.FullCoverageReachedAt != nil) {
		if _, err = tx.Exec(ctx, `INSERT INTO process_coverage_milestones(id,process_id,reached_at,covered,required) VALUES($1,$2,$3,$4,$5)`, uuid.New(), id, at, next.Covered, *p.Required); err != nil {
			return app.Coverage{}, err
		}
		if next.FullCoverageReachedAt == nil {
			next.FullCoverageReachedAt = &at
		}
	}
	event := audit.AuditEvent{ID: uuid.New(), ActorType: by.audit, ActorID: by.id, EventType: audit.EventParticipationMoved, EntityType: "process_participation", EntityID: pid, CompanyID: &company, VacancyID: &id, Metadata: map[string]string{"vacancy_id": id.String(), "from_stage_id": item.StageID, "to_stage_id": request.ToStageID, "version": strconv.FormatInt(version+1, 10), "hire": strconv.FormatBool(hire), "departure": strconv.FormatBool(departure)}}
	// Only what: the why is about a person and stays in their history.
	if len(skipped) > 0 {
		// The name of a field is of the company, and stays in the history of the person.
		var kinds []string
		for _, need := range skipped {
			if kind, _, _ := strings.Cut(need, ":"); !slices.Contains(kinds, kind) {
				kinds = append(kinds, kind)
			}
		}
		event.Metadata["skipped_needs"] = strings.Join(kinds, ",")
	}
	if err = s.audit.Append(ctx, tx, event); err != nil {
		return app.Coverage{}, err
	}
	item.StageID = request.ToStageID
	item.Version = strconv.FormatInt(version+1, 10)
	item.ETag = app.ETag(pid, version+1)
	item.MovedAt = at
	if err = s.vacancy.RecordDelivery(ctx, tx, id, actor, uuid.MustParse(item.StageID), at); err != nil {
		return app.Coverage{}, err
	}
	return next, nil
}
func (s *Store) History(ctx context.Context, company, actor, id, pid uuid.UUID) (app.History, error) {
	tx, _, err := s.begin(ctx, company, actor, id)
	if err != nil {
		return app.History{}, err
	}
	defer tx.Rollback(ctx)
	if _, _, err = readItem(tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2`, id, pid)); err != nil {
		return app.History{}, err
	}
	rows, err := tx.Query(ctx, `SELECT h.from_stage_id,h.stage_id,h.hire,h.departure,h.actor_kind,h.actor_id,CASE WHEN h.actor_kind='system' THEN 'Sistema' ELSE COALESCE(u.full_name,'Usuario eliminado') END,h.created_at,h.event_kind,h.reason_group,h.reason_code,h.comment,h.candidate_message,h.from_substate_id,h.from_substate_name,h.to_substate_id,h.to_substate_name,a.id,a.trigger,a.answered IS NULL,cs.status,ta.status,tau.full_name,ta.reason_code,ta.comment,h.skipped_needs,h.skip_reason FROM participation_stage_history h LEFT JOIN users u ON u.id=h.actor_id LEFT JOIN automation_runs a ON a.history_id=h.id AND a.outcome='moved' LEFT JOIN client_submissions cs ON cs.participation_id=h.participation_id AND (cs.outcome->>'history_id')::uuid=h.id LEFT JOIN team_approvals ta ON ta.participation_id=h.participation_id AND ta.history_id=h.id AND ta.stage_id=h.from_stage_id AND h.actor_kind='system' LEFT JOIN users tau ON tau.id=ta.answered_by WHERE h.participation_id=$1 ORDER BY h.created_at,h.id`, pid)
	if err != nil {
		return app.History{}, err
	}
	defer rows.Close()
	out := app.History{Items: []app.Entry{}}
	for rows.Next() {
		var e app.Entry
		var group, code, run, trigger, clientAnswer, teamAnswer, answeredBy, teamReason, teamComment, skipReason *string
		var skipped []string
		var unanswered *bool
		if err = rows.Scan(&e.FromStageID, &e.ToStageID, &e.Hire, &e.Departure, &e.Actor.Kind, &e.Actor.ID, &e.Actor.FullName, &e.At, &e.Kind, &group, &code, &e.Comment, &e.CandidateMessage, &e.FromSubstateID, &e.FromSubstateName, &e.ToSubstateID, &e.ToSubstateName, &run, &trigger, &unanswered, &clientAnswer, &teamAnswer, &answeredBy, &teamReason, &teamComment, &skipped, &skipReason); err != nil {
			return out, err
		}
		// It was the last thing that happened, until this.
		if n := len(out.Items); n > 0 && out.Items[n-1].Automation != nil {
			out.Items[n-1].Automation.CanUndo = false
		}
		if run != nil {
			e.Automation = &app.Automation{RunID: *run, Trigger: *trigger, CanUndo: *unanswered}
		}
		if group != nil && code != nil {
			e.Reason = &app.Reason{Group: *group, Key: *code}
		}
		e.ClientAnswer = clientAnswer
		if skipReason != nil {
			e.Skipped = &app.Skipped{Needs: skipped, Reason: *skipReason}
		}
		if teamAnswer != nil && answeredBy != nil {
			e.TeamAnswer = &app.TeamAnswer{Decision: *teamAnswer, By: *answeredBy, Reason: teamReason, Comment: teamComment}
		}
		e.At = e.At.UTC()
		out.Items = append(out.Items, e)
	}
	return out, rows.Err()
}
func (s *Store) Detail(ctx context.Context, company, actor, id, pid uuid.UUID) (app.Detail, error) {
	// All effective/original/contact/CV reads share one snapshot while pool edits
	// run independently. Mutation transactions retain their existing lock rules.
	tx, p, err := s.beginTx(ctx, company, actor, id, pgx.TxOptions{IsoLevel: pgx.RepeatableRead})
	if err != nil {
		return app.Detail{}, err
	}
	defer tx.Rollback(ctx)
	item, _, err := readItem(tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2`, id, pid))
	if err != nil {
		return app.Detail{}, err
	}
	if err := s.setStay(ctx, tx, p, &item); err != nil {
		return app.Detail{}, err
	}
	if err := setSeenByClient(ctx, tx, p, &item); err != nil {
		return app.Detail{}, err
	}
	if err := setApproval(ctx, tx, &item); err != nil {
		return app.Detail{}, err
	}
	asked, err := readAsked(ctx, tx, id)
	if err != nil {
		return app.Detail{}, err
	}
	if err := s.lookAt(ctx, tx, asked, id, func(stage string) string { return after(p.Stages, stage) }, &item); err != nil {
		return app.Detail{}, err
	}
	if err := setInterviewDue(ctx, tx, &item); err != nil {
		return app.Detail{}, err
	}
	if item.Approval != nil {
		if err := setApprovalMessages(ctx, tx, item.Approval); err != nil {
			return app.Detail{}, err
		}
	}
	if err := setRecoveryStage(&item, p); err != nil {
		return app.Detail{}, err
	}
	var questions, answers, corrections, originalCV, record []byte
	var comment, candidateMessage *string
	var contact app.Contact
	// Company records are read only through this process's company.
	if err = tx.QueryRow(ctx, `SELECT p.questions_snapshot,p.answers_snapshot,p.comment,p.candidate_message,
 CASE WHEN p.company_candidate_id IS NOT NULL THEN cc.email ELSE u.email END,
 CASE WHEN p.company_candidate_id IS NOT NULL THEN cc.phone ELSE NULLIF(btrim(cp.phone),'') END,
 COALESCE(o.corrections,'{}'::jsonb),`+candidateview.OriginalCVSQL+`,
 CASE WHEN cc.id IS NOT NULL THEN jsonb_build_object('current_company',cc.current_company,'summary',cc.summary,'linkedin_url',cc.linkedin_url,'portfolio_url',cc.portfolio_url,'education',`+candidateview.StudiesSQL+`) ELSE 'null'::jsonb END
 FROM process_participations p
 JOIN vacancy_processes vp ON vp.id=p.process_id
 LEFT JOIN company_candidates cc ON cc.id=p.company_candidate_id AND cc.company_id=vp.company_id
 LEFT JOIN users u ON u.id=p.candidate_id
 LEFT JOIN candidate_profiles cp ON cp.user_id=p.candidate_id
 LEFT JOIN company_candidate_corrections o ON p.company_candidate_id IS NULL AND o.user_id=p.candidate_id AND o.company_id=vp.company_id
 LEFT JOIN company_candidate_cvs corrected ON corrected.id=p.corrected_company_cv_id AND corrected.company_id=vp.company_id
 LEFT JOIN company_candidate_cvs mc ON mc.id=p.company_candidate_cv_id AND mc.company_id=vp.company_id
 LEFT JOIN candidate_cv_versions v ON v.id=p.cv_version_id
 LEFT JOIN candidate_cv_library l ON l.version_id=v.id
 WHERE p.process_id=$1 AND p.id=$2`, id, pid).Scan(&questions, &answers, &comment, &candidateMessage, &contact.Email, &contact.Phone, &corrections, &originalCV, &record); err != nil {
		return app.Detail{}, err
	}
	var qs []intake.Question
	var as []intake.Answer
	if err = json.Unmarshal(questions, &qs); err != nil {
		return app.Detail{}, err
	}
	if err = json.Unmarshal(answers, &as); err != nil {
		return app.Detail{}, err
	}
	out := app.Detail{Item: item, Screening: []app.Screening{}, Contact: contact, Record: record}
	out.PlacementCredit, out.Can, err = creditDetail(ctx, tx, company, actor, id, pid)
	if err != nil {
		return out, err
	}
	if originalCV != nil {
		if err = json.Unmarshal(originalCV, &out.OriginalCV); err != nil {
			return out, err
		}
		if out.OriginalCV != nil {
			out.OriginalCV.UploadedAt = out.OriginalCV.UploadedAt.UTC()
		}
	}
	if item.Candidate.Kind == "organic" && len(item.CorrectedFields) > 0 {
		// Use THIS participation's frozen profile, not the pool's latest snapshot.
		// Disable only the correction join; shared hydration and normalization stay identical.
		original, _, readErr := readItem(tx.QueryRow(ctx, originalItemSQL+`WHERE p.process_id=$1 AND p.id=$2`, id, pid))
		if readErr != nil {
			return out, readErr
		}
		out.Original, err = json.Marshal(poolapp.Original{FullName: original.Candidate.FullName, ProfessionalTitle: original.Profile.ProfessionalTitle, Profile: original.Profile.Profile, Contact: contact})
		if err != nil {
			return out, err
		}
	}
	var correctionMap map[string]json.RawMessage
	if err = json.Unmarshal(corrections, &correctionMap); err != nil {
		return out, err
	}
	out.Contact, err = poolapp.CorrectedContact(contact, correctionMap)
	if err != nil {
		return out, err
	}
	if item.Discard != nil {
		out.Comment, out.CandidateMessage = comment, candidateMessage
	}
	if out.Screening, err = screeningOf(qs, as); err != nil {
		return out, err
	}
	if out.Fields, err = filled(ctx, tx, asked, pid); err != nil {
		return out, err
	}
	// The read records itself in its own transaction (audit-log-v1 §2): a failed
	// audit insert fails the read and nothing is served.
	if err = s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventParticipationViewed, EntityType: "process_participation", EntityID: pid, CompanyID: &company, VacancyID: &id, Metadata: map[string]string{}}); err != nil {
		return app.Detail{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return app.Detail{}, err
	}
	return out, nil
}

// screeningOf joins what a person was asked with what they answered.
func screeningOf(qs []intake.Question, as []intake.Answer) ([]app.Screening, error) {
	out := []app.Screening{}
	byID := map[string]intake.Answer{}
	for _, a := range as {
		byID[a.QuestionID] = a
	}
	for _, q := range qs {
		a, ok := byID[q.ID]
		if !ok {
			return nil, errors.New("missing stored screening answer")
		}
		view := app.Screening{QuestionID: q.ID, Prompt: q.Prompt, Type: q.Type}
		switch q.Type {
		case "open":
			text := a.Text
			view.Answer.Text = &text
		case "single_choice":
			found := false
			for _, o := range q.Options {
				if o.ID == a.OptionID {
					view.Answer.OptionID = o.ID
					view.Answer.Label = o.Label
					found = true
					break
				}
			}
			if !found {
				return nil, errors.New("missing stored screening option")
			}
		default:
			return nil, errors.New("unknown stored question type")
		}
		out = append(out, view)
	}
	return out, nil
}

func (s *Store) File(ctx context.Context, company, actor, id, pid uuid.UUID) (app.File, error) {
	return s.file(ctx, company, actor, id, pid, false)
}
func (s *Store) OriginalFile(ctx context.Context, company, actor, id, pid uuid.UUID) (app.File, error) {
	return s.file(ctx, company, actor, id, pid, true)
}

// file records the download (audit-log-v1 §2) and commits BEFORE it returns the
// stream, so the row exists before the first byte leaves and a download
// interrupted mid-stream stays recorded. Nothing is recorded when the CV is not
// found or storage is unavailable; a failed audit closes the stream and serves nothing.
func (s *Store) file(ctx context.Context, company, actor, id, pid uuid.UUID, original bool) (app.File, error) {
	tx, _, err := s.begin(ctx, company, actor, id)
	if err != nil {
		return app.File{}, err
	}
	defer tx.Rollback(ctx)
	file, err := s.openFile(ctx, tx, company, actor, id, pid, original)
	if err != nil {
		return app.File{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		_ = file.Reader.Close()
		return app.File{}, err
	}
	return file, nil
}

// openFile opens the CV and records it. The stream is only served once its transaction is committed.
func (s *Store) openFile(ctx context.Context, tx pgx.Tx, company, actor, id, pid uuid.UUID, original bool) (app.File, error) {
	var file app.File
	var key, name, contentType *string
	var size *int64
	err := tx.QueryRow(ctx, `SELECT `+candidateview.CVFileSQL+` FROM process_participations p JOIN vacancy_processes vp ON vp.id=p.process_id LEFT JOIN candidate_cv_versions v ON v.id=p.cv_version_id LEFT JOIN candidate_cv_library l ON l.version_id=v.id LEFT JOIN company_candidate_cvs mc ON mc.id=p.company_candidate_cv_id AND mc.company_id=vp.company_id LEFT JOIN company_candidate_cvs corrected ON corrected.id=p.corrected_company_cv_id AND corrected.company_id=vp.company_id AND NOT $3::boolean WHERE p.process_id=$1 AND p.id=$2`, id, pid, original).Scan(&name, &contentType, &size, &key, &file.CompanyCorrected)
	if errors.Is(err, pgx.ErrNoRows) {
		return file, app.ErrNotFound
	}
	if err != nil {
		return file, err
	}
	if key == nil || name == nil || contentType == nil || size == nil {
		return file, app.ErrNotFound
	}
	if s.storage == nil {
		return file, app.ErrStorageUnavailable
	}
	file.Name, file.ContentType, file.Size = *name, *contentType, *size
	reader, err := s.storage.Open(ctx, *key)
	if err != nil {
		return app.File{}, err
	}
	variant := "current"
	if original {
		variant = "original"
	}
	if err = s.audit.Append(ctx, tx, audit.AuditEvent{ID: uuid.Must(uuid.NewV7()), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: audit.EventParticipationCVDownloaded, EntityType: "process_participation", EntityID: pid, CompanyID: &company, VacancyID: &id, Metadata: map[string]string{"variant": variant}}); err != nil {
		_ = reader.Close()
		return app.File{}, err
	}
	file.Reader = reader
	return file, nil
}
