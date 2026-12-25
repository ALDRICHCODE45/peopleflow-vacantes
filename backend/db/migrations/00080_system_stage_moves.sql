-- +goose Up
-- +goose StatementBegin
-- Client approval v1 (§4): when a client approves, the system moves the candidate. The history says so instead of
-- inventing a person: actor_kind is 'system' and there is no actor_id.
ALTER TABLE participation_stage_history
 ALTER COLUMN actor_id DROP NOT NULL,
 DROP CONSTRAINT participation_stage_history_actor_kind_check,
 DROP CONSTRAINT participation_history_movement_shape,
 DROP CONSTRAINT participation_history_event_shape,
 ADD CONSTRAINT participation_stage_history_actor_kind_check CHECK (actor_kind IN ('candidate','recruiter','system')),
 ADD CONSTRAINT participation_history_actor CHECK ((actor_kind='system') = (actor_id IS NULL)),
 ADD CONSTRAINT participation_history_movement_shape CHECK (
  (from_stage_id IS NULL AND actor_kind='candidate' AND NOT hire AND NOT departure)
  OR (from_stage_id IS NOT NULL AND actor_kind='recruiter' AND from_stage_id<>stage_id AND NOT (hire AND departure))
  OR (event_kind='substate' AND from_stage_id IS NULL AND actor_kind IN ('recruiter','system') AND NOT hire AND NOT departure)
  OR (event_kind='not_applicable' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure)
  OR (event_kind='intake' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure)
  -- The system only moves people along the pipeline: it never hires, lets go, discards or recovers.
  OR (event_kind='move' AND from_stage_id IS NOT NULL AND actor_kind='system' AND from_stage_id<>stage_id AND NOT hire AND NOT departure)
 ),
 ADD CONSTRAINT participation_history_event_shape CHECK (
  (event_kind='intake' AND from_stage_id IS NULL AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
  OR (event_kind IN ('move','recovery') AND from_stage_id IS NOT NULL AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL AND (event_kind<>'recovery' OR NOT departure))
  OR (event_kind='discard' AND from_stage_id IS NOT NULL AND NOT hire AND reason_group IS NOT NULL AND reason_code IS NOT NULL AND (reason_code<>'other' OR comment IS NOT NULL))
  OR (event_kind='substate' AND from_stage_id IS NULL AND actor_kind IN ('recruiter','system') AND NOT hire AND NOT departure AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
  OR (event_kind='not_applicable' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
 );

-- What the background step looks for: answers whose ten minutes are over and that nobody has carried out yet.
CREATE INDEX client_submissions_effective ON client_submissions (effective_at, id)
 WHERE outcome IS NULL AND status IN ('approved','rejected');
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
LOCK TABLE participation_stage_history IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM participation_stage_history WHERE actor_kind='system') THEN
  RAISE EXCEPTION 'system stage moves exist; rollback requires an explicit retention decision';
 END IF;
END $$;
DROP INDEX client_submissions_effective;
ALTER TABLE participation_stage_history
 DROP CONSTRAINT participation_history_actor,
 DROP CONSTRAINT participation_stage_history_actor_kind_check,
 DROP CONSTRAINT participation_history_movement_shape,
 DROP CONSTRAINT participation_history_event_shape,
 ALTER COLUMN actor_id SET NOT NULL,
 ADD CONSTRAINT participation_stage_history_actor_kind_check CHECK (actor_kind IN ('candidate','recruiter')),
 ADD CONSTRAINT participation_history_movement_shape CHECK (
  (from_stage_id IS NULL AND actor_kind='candidate' AND NOT hire AND NOT departure)
  OR (from_stage_id IS NOT NULL AND actor_kind='recruiter' AND from_stage_id<>stage_id AND NOT (hire AND departure))
  OR (event_kind='substate' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure)
  OR (event_kind='not_applicable' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure)
  OR (event_kind='intake' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure)
 ),
 ADD CONSTRAINT participation_history_event_shape CHECK (
  (event_kind='intake' AND from_stage_id IS NULL AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
  OR (event_kind IN ('move','recovery') AND from_stage_id IS NOT NULL AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL AND (event_kind<>'recovery' OR NOT departure))
  OR (event_kind='discard' AND from_stage_id IS NOT NULL AND NOT hire AND reason_group IS NOT NULL AND reason_code IS NOT NULL AND (reason_code<>'other' OR comment IS NOT NULL))
  OR (event_kind='substate' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
  OR (event_kind='not_applicable' AND from_stage_id IS NULL AND actor_kind='recruiter' AND NOT hire AND NOT departure AND reason_group IS NULL AND reason_code IS NULL AND comment IS NULL AND candidate_message IS NULL)
 );
-- +goose StatementEnd
