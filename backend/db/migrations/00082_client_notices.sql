-- +goose Up
-- Client notices to the recruiter (client-approval-v1 §8 «In-app notices», T7b): two new notification types
-- (client_answered, client_question), a new recipient relation (sender), and an index for the notice step (§2.1). The types are member types (operational, normal urgency,
-- GroupSingle, not scheduled), switchable in preferences like other operational types.

-- notifications.type: add the two new types.
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));

-- notifications.recipient_reason: add sender.
ALTER TABLE notifications DROP CONSTRAINT notifications_recipient_reason_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_reason_check CHECK (recipient_reason IN (
    'team','assignee','previous_assignee','candidate','sender'));

-- notification_email_deliveries.type: same two new types.
ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));

-- notification_preferences.type: add the two new types as overridable member types; the CHECK that ties company_id to the candidate
-- types stays as it is.
ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));
-- What the notice step looks for: answers already carried out that nobody has been told about.
CREATE INDEX client_submissions_untold ON client_submissions (batch_id) WHERE outcome IS NOT NULL AND notified_at IS NULL;

-- +goose Down
-- Safe down: refuse to drop when rows use the new values.
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM notifications WHERE type IN ('client_answered','client_question') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notifications rows use client_answered or client_question';
    END IF;
    IF EXISTS (SELECT 1 FROM notifications WHERE recipient_reason = 'sender' LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notifications rows use the sender recipient_reason';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_email_deliveries WHERE type IN ('client_answered','client_question') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_email_deliveries rows use client_answered or client_question';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_preferences WHERE type IN ('client_answered','client_question') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_preferences rows use client_answered or client_question';
    END IF;
END $$;
-- +goose StatementEnd

DROP INDEX client_submissions_untold;

ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending'));

ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending'));

ALTER TABLE notifications DROP CONSTRAINT notifications_recipient_reason_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_reason_check CHECK (recipient_reason IN (
    'team','assignee','previous_assignee','candidate'));

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending'));
