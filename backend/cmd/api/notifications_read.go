package main

import (
	"encoding/json"

	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/pipelineconfig"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/inbox"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/notifications/preferences"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// notificationStageNames are the columns of a vacancy by id, also those that were taken away.
func notificationStageNames(job uuid.UUID, saved []byte) map[string]string {
	config := pipelineconfig.Defaults(job)
	var stored pipelineconfig.Configuration
	if saved != nil && json.Unmarshal(saved, &stored) == nil && len(stored.Stages) > 0 {
		config = stored
	}
	out := map[string]string{config.Exit.ID: config.Exit.Name}
	for _, stage := range config.Stages {
		out[stage.ID] = stage.Name
	}
	for _, stage := range config.Retired {
		out[stage.ID] = stage.Name
	}
	return out
}

// newNotificationsHandler composes the member API of notifications-v1 over the
// pool (N4: GET /v2/me/company/notifications and …/unread-count; N5: POST …/read,
// …/unread, …/read-all and GET …/facets).
func newNotificationsHandler(pool *pgxpool.Pool) *inbox.Handler {
	return inbox.NewHandler(inbox.NewStore(pool).WithStageNames(notificationStageNames))
}

// newCandidateNotificationsHandler composes the candidate API of notifications-v1
// over the pool (N6: the same six routes under /v2/me/notifications, candidate scope).
func newCandidateNotificationsHandler(pool *pgxpool.Pool) *inbox.Handler {
	return inbox.NewCandidateHandler(inbox.NewStore(pool))
}

// newNotificationPreferencesHandler composes the member preferences API of
// notifications-v2 (§Preferences: GET / PUT /v2/me/company/notifications/preferences).
func newNotificationPreferencesHandler(pool *pgxpool.Pool) *preferences.Handler {
	return preferences.NewHandler(preferences.NewStore(pool))
}

// newCandidateNotificationPreferencesHandler composes the candidate preferences
// API of notifications-v2 (GET / PUT /v2/me/notifications/preferences, company NULL).
func newCandidateNotificationPreferencesHandler(pool *pgxpool.Pool) *preferences.Handler {
	return preferences.NewCandidateHandler(preferences.NewStore(pool))
}
