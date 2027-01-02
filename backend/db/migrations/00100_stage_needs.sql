-- +goose Up
-- process-locks-v1 §3: who moved somebody that lacked something, says why. It stays in the history of the person.
ALTER TABLE participation_stage_history
 ADD COLUMN skipped_needs text[] NULL,
 ADD COLUMN skip_reason text NULL,
 ADD CONSTRAINT participation_history_skip_shape CHECK (
  (skipped_needs IS NULL AND skip_reason IS NULL)
  OR (skipped_needs IS NOT NULL AND skip_reason IS NOT NULL AND cardinality(skipped_needs)>0 AND char_length(skip_reason) BETWEEN 1 AND 300
   AND event_kind='move' AND actor_kind='recruiter' AND from_stage_id IS NOT NULL)
 );

-- +goose Down
-- +goose StatementBegin
LOCK TABLE participation_stage_history IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM participation_stage_history WHERE skip_reason IS NOT NULL) THEN
  RAISE EXCEPTION 'skipped needs exist; rollback requires an explicit retention decision';
 END IF;
END $$;
ALTER TABLE participation_stage_history
 DROP CONSTRAINT participation_history_skip_shape,
 DROP COLUMN skip_reason,
 DROP COLUMN skipped_needs;
-- +goose StatementEnd
