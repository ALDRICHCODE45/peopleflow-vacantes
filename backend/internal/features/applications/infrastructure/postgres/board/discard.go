package board

import (
	"context"
	"errors"
	"math"
	"strconv"

	app "github.com/aldrichcode45/peopleflow-vacantes/internal/features/applications/application/board"
	audit "github.com/aldrichcode45/peopleflow-vacantes/internal/features/audit_events/domain/entities"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func setRecoveryStage(item *app.Item, p app.Pipeline) error {
	if item.Discard == nil {
		return nil
	}
	stage, err := app.RecoveryDefault(p, item.Discard.PreviousStageID)
	if err == nil {
		item.Discard.RecoveryStageID = stage
	}
	return err
}

func (s *Store) Discard(ctx context.Context, company, actor, id, pid uuid.UUID, tag string, present bool, body []byte) (app.Moved, error) {
	return s.discardOrRecover(ctx, company, actor, id, pid, tag, present, body, false)
}
func (s *Store) Recover(ctx context.Context, company, actor, id, pid uuid.UUID, tag string, present bool, body []byte) (app.Moved, error) {
	return s.discardOrRecover(ctx, company, actor, id, pid, tag, present, body, true)
}

func (s *Store) discardOrRecover(ctx context.Context, company, actor, id, pid uuid.UUID, tag string, present bool, body []byte, recovering bool) (app.Moved, error) {
	// Same live authorization and fixed draft -> process -> participation lock order
	// as moves. Preconditions are checked against the locked item, before state guards.
	// A finished process (S7) accepts one write only: the departure of a hire still in
	// Placement. Recovery keeps the strict guard, so it answers before any participation read.
	var tx pgx.Tx
	var p app.Pipeline
	var finished *app.ProcessFinished
	var err error
	if recovering {
		tx, p, err = s.beginMutation(ctx, company, actor, id)
	} else {
		tx, p, finished, err = s.beginMutationState(ctx, company, actor, id)
	}
	if err != nil {
		return app.Moved{}, err
	}
	defer tx.Rollback(ctx)
	item, version, err := readItem(tx.QueryRow(ctx, itemSQL+`WHERE p.process_id=$1 AND p.id=$2 FOR UPDATE OF p`, id, pid))
	if err != nil {
		return app.Moved{}, err
	}
	// Before the precondition, as the strict guard always was: a stale tag on a finished board still reads 409.
	if finished != nil && !(item.Discard == nil && p.StageKind(item.StageID) == "placement") {
		return app.Moved{}, finished
	}
	if err = app.CheckIfMatch(item.ETag, tag, present); err != nil {
		return app.Moved{}, err
	}
	var req app.DiscardRequest
	var reentry, override bool
	kind, eventType, target := "discard", audit.EventParticipationDiscarded, p.Exit.ID
	if recovering {
		request, err := app.DecodeRecover(body, s.decode)
		if err != nil {
			return app.Moved{}, err
		}
		if item.StageID != p.Exit.ID {
			return app.Moved{}, app.ErrNotDiscarded
		}
		if item.Discard == nil {
			return app.Moved{}, errors.New("missing stored discard")
		}
		reentry = request.ConfirmPlacementReentry
		kind, eventType = "recovery", audit.EventParticipationRecovered
		target, override, err = app.RecoveryTarget(p, item.Discard.PreviousStageID, request)
		if err != nil {
			return app.Moved{}, err
		}
	} else {
		req, err = app.DecodeDiscard(body, s.decode)
		if err != nil {
			return app.Moved{}, err
		}
		if item.StageID == p.Exit.ID {
			return app.Moved{}, app.ErrAlreadyDiscarded
		}
	}
	progression := item.StageID
	if recovering {
		progression = target
	}
	stageKind := ""
	for _, stage := range p.Stages {
		if stage.ID == progression {
			stageKind = stage.Kind
			break
		}
	}
	// Recovery overrides have already been restricted to current progression.
	if stageKind == "" {
		return app.Moved{}, errors.New("unknown stored progression stage")
	}
	if !recovering {
		if err := app.ValidatePlacementExit(stageKind == "placement", req.PlacementExitReason); err != nil {
			return app.Moved{}, err
		}
	}
	hire, departure := false, false
	if stageKind == "placement" {
		if recovering {
			if !reentry {
				return app.Moved{}, app.ErrPlacementReentry
			}
			hire = true
		} else {
			departure = true
		}
	}
	if version == math.MaxInt64 {
		return app.Moved{}, app.ErrVersionOverflow
	}
	previous, err := coverage(ctx, tx, id, p)
	if err != nil {
		return app.Moved{}, err
	}
	at := nextEventAt(item.MovedAt)
	if err = s.clearSubstate(ctx, tx, company, actor, id, &item, at, version+1); err != nil {
		return app.Moved{}, err
	}
	var group, code *string
	if recovering {
		_, err = tx.Exec(ctx, `UPDATE process_participations SET stage_id=$3,substate_id=NULL,version=version+1,previous_stage_id=NULL,reason_group=NULL,reason_code=NULL,comment=NULL,candidate_message=NULL,candidate_message_read_at=NULL,discarded_at=NULL WHERE process_id=$1 AND id=$2`, id, pid, target)
	} else {
		group, code = &req.Reason.Group, &req.Reason.Key
		_, err = tx.Exec(ctx, `UPDATE process_participations SET stage_id=$3,substate_id=NULL,version=version+1,previous_stage_id=$4,reason_group=$5,reason_code=$6,comment=$7,candidate_message=$8,candidate_message_read_at=NULL,discarded_at=$9 WHERE process_id=$1 AND id=$2`, id, pid, target, item.StageID, group, code, req.Comment, req.CandidateMessage, at)
	}
	if err != nil {
		return app.Moved{}, err
	}
	historyID := uuid.New()
	if _, err = tx.Exec(ctx, `INSERT INTO participation_stage_history(id,participation_id,stage_id,actor_id,created_at,from_stage_id,hire,departure,actor_kind,event_kind,reason_group,reason_code,comment,candidate_message) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'recruiter',$9,$10,$11,$12,$13)`, historyID, pid, target, actor, at, item.StageID, hire, departure, kind, group, code, req.Comment, req.CandidateMessage); err != nil {
		return app.Moved{}, err
	}
	if err = s.recordPlacementCredit(ctx, tx, company, actor, id, pid, historyID, at, hire, departure, req.PlacementExitReason); err != nil {
		return app.Moved{}, err
	}
	if recovering {
		if err = s.stageEntered(ctx, tx, id, pid, target, "recovery"); err != nil {
			return app.Moved{}, err
		}
	}
	next, err := coverage(ctx, tx, id, p)
	if err != nil {
		return app.Moved{}, err
	}
	if app.RecordCoverageMilestone(hire, previous.Covered, next.Covered, p.Required, previous.FullCoverageReachedAt != nil) {
		if _, err = tx.Exec(ctx, `INSERT INTO process_coverage_milestones(id,process_id,reached_at,covered,required) VALUES($1,$2,$3,$4,$5)`, uuid.New(), id, at, next.Covered, *p.Required); err != nil {
			return app.Moved{}, err
		}
		if next.FullCoverageReachedAt == nil {
			next.FullCoverageReachedAt = &at
		}
	}
	// Private free text stays in the participation/history, never audit metadata.
	event := audit.AuditEvent{ID: uuid.New(), ActorType: audit.ActorTypeUser, ActorID: &actor, EventType: eventType, EntityType: "process_participation", EntityID: pid, CompanyID: &company, VacancyID: &id, Metadata: map[string]string{"vacancy_id": id.String(), "from_stage_id": item.StageID, "to_stage_id": target, "version": strconv.FormatInt(version+1, 10), "hire": strconv.FormatBool(hire), "departure": strconv.FormatBool(departure)}}
	if recovering {
		event.Metadata["recovery_override"] = strconv.FormatBool(override)
		event.Metadata["previous_stage_id"] = item.Discard.PreviousStageID
	}
	if err = s.audit.Append(ctx, tx, event); err != nil {
		return app.Moved{}, err
	}
	if recovering {
		item.Discard = nil
	} else {
		item.Discard = &app.Discard{Reason: req.Reason, PreviousStageID: item.StageID, DiscardedAt: at}
	}
	if err = setRecoveryStage(&item, p); err != nil {
		return app.Moved{}, err
	}
	item.StageID, item.Version, item.ETag, item.MovedAt = target, strconv.FormatInt(version+1, 10), app.ETag(pid, version+1), at
	if recovering {
		if err = s.vacancy.RecordDelivery(ctx, tx, id, actor, uuid.MustParse(target), at); err != nil {
			return app.Moved{}, err
		}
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
	moved := app.Moved{Item: item, Coverage: next, Delivery: delivery}
	if departure {
		// Read after the credit change, in the same transaction, so "Iniciar reemplazo" needs no second request.
		if moved.Lifecycle, err = s.vacancy.Lifecycle(ctx, tx, id); err != nil {
			return app.Moved{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return app.Moved{}, err
	}
	return moved, nil
}
