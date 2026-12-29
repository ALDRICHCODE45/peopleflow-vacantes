-- +goose Up
-- Approval notices (column-questions-v1 §2.5): three new notification types (approval_asked, approval_question,
-- approval_late) for whoever answers and the team. All are member types (operational, normal urgency). Email on by
-- default. Recipient reason `approver` added.

-- notifications.type: add the three new types.
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered',
    'approval_asked','approval_question','approval_late'));

-- notifications.recipient_reason: add `approver`.
ALTER TABLE notifications DROP CONSTRAINT notifications_recipient_reason_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_reason_check CHECK (recipient_reason IN (
    'team','assignee','previous_assignee','candidate','sender','approver'));

-- notification_email_deliveries.type: same three new types.
ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered',
    'approval_asked','approval_question','approval_late'));

-- notification_preferences.type: add the three new overridable member types.
ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered',
    'approval_asked','approval_question','approval_late'));

-- approval_late is written by the scheduler, with its date and without an event.
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1 CHECK ((source_event_id IS NULL) = (type IN ('delivery_due_soon','delivery_overdue','assignment_deadline_due_soon','assignment_deadline_overdue','approval_late')));
ALTER TABLE notifications DROP CONSTRAINT notifications_check2;
ALTER TABLE notifications ADD CONSTRAINT notifications_check2 CHECK ((commitment_date IS NULL) <> (type IN ('delivery_due_soon','delivery_overdue','assignment_deadline_due_soon','assignment_deadline_overdue','approval_late')));

-- Two candidates of a vacancy may be late the same day: each approval is told on its own.
DROP INDEX notifications_dedupe_scheduled;
CREATE UNIQUE INDEX notifications_dedupe_scheduled ON notifications (recipient_user_id, type, job_id, commitment_date, (COALESCE(payload->>'approval_id','')))
    WHERE commitment_date IS NOT NULL;
-- What is still to be done is looked at every few seconds.
CREATE INDEX notifications_open_approvals ON notifications (created_at) WHERE resolved_at IS NULL AND type IN ('approval_asked','approval_question','approval_late');

-- +goose Down
-- Safe down: refuse to drop when rows use the new values.
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM notifications WHERE type IN ('approval_asked','approval_question','approval_late') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notifications rows use approval_asked, approval_question or approval_late';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_email_deliveries WHERE type IN ('approval_asked','approval_question','approval_late') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_email_deliveries rows use approval_asked, approval_question or approval_late';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_preferences WHERE type IN ('approval_asked','approval_question','approval_late') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_preferences rows use approval_asked, approval_question or approval_late';
    END IF;
END $$;
-- +goose StatementEnd

DROP INDEX notifications_open_approvals;
ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1 CHECK ((source_event_id IS NULL) = (type IN ('delivery_due_soon','delivery_overdue','assignment_deadline_due_soon','assignment_deadline_overdue')));
ALTER TABLE notifications DROP CONSTRAINT notifications_check2;
ALTER TABLE notifications ADD CONSTRAINT notifications_check2 CHECK ((commitment_date IS NULL) <> (type IN ('delivery_due_soon','delivery_overdue','assignment_deadline_due_soon','assignment_deadline_overdue')));
DROP INDEX notifications_dedupe_scheduled;
CREATE UNIQUE INDEX notifications_dedupe_scheduled ON notifications (recipient_user_id, type, job_id, commitment_date) WHERE commitment_date IS NOT NULL;

ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));

ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));

ALTER TABLE notifications DROP CONSTRAINT notifications_recipient_reason_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_reason_check CHECK (recipient_reason IN (
    'team','assignee','previous_assignee','candidate','sender'));

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));
