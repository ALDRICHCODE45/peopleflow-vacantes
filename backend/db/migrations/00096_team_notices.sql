-- +goose Up
-- Team notices (column-questions-v1 §2.6): two new notification types (candidate_moved, team_answered) for the
-- recruiters of the vacancy. Both are member types (operational, normal urgency), candidate_moved grouped by
-- vacancy and day (like applications), team_answered one per item. Email exists and is off by default.

-- notifications.type: add the two new types.
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));

-- notification_email_deliveries.type: same two new types.
ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));

-- notification_preferences.type: add the two new overridable member types.
ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question',
    'candidate_moved','team_answered'));

-- +goose Down
-- Safe down: refuse to drop when rows use the new values.
-- +goose StatementBegin
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM notifications WHERE type IN ('candidate_moved','team_answered') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notifications rows use candidate_moved or team_answered';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_email_deliveries WHERE type IN ('candidate_moved','team_answered') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_email_deliveries rows use candidate_moved or team_answered';
    END IF;
    IF EXISTS (SELECT 1 FROM notification_preferences WHERE type IN ('candidate_moved','team_answered') LIMIT 1) THEN
        RAISE EXCEPTION 'Cannot migrate down: notification_preferences rows use candidate_moved or team_answered';
    END IF;
END $$;
-- +goose StatementEnd

ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (type IN (
    'application_received','delivery_due_soon','assignment_deadline_due_soon',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));

ALTER TABLE notification_email_deliveries DROP CONSTRAINT notification_email_deliveries_type_check;
ALTER TABLE notification_email_deliveries ADD CONSTRAINT notification_email_deliveries_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'application_received','delivery_due_soon','delivery_overdue',
    'assignment_deadline_due_soon','assignment_deadline_overdue',
    'vacancy_assigned','vacancy_reassigned','vacancy_unassigned','vacancy_team_added',
    'psychometric_completed','psychometric_pending',
    'candidate_status_changed','candidate_message_received','candidate_test_pending',
    'client_answered','client_question'));
