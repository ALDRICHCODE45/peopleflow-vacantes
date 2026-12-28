package main

import (
	inbox "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/application"
	inboxhttp "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/infrastructure/http"
	inboxstore "github.com/aldrichcode45/peopleflow-vacantes/internal/features/inbox/infrastructure/postgres"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/businesscalendar"
	"github.com/aldrichcode45/peopleflow-vacantes/internal/features/jobs/application/draftjson"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func newInboxHandler(pool *pgxpool.Pool) *inboxhttp.Handler {
	return inboxhttp.NewHandler(inboxstore.NewStore(pool, businesscalendar.IsBusinessDay, inboxStages), draftjson.Decode)
}

// inboxStages gives the inbox the stages of a vacancy without it importing the jobs.
func inboxStages(vacancy uuid.UUID, raw []byte) (map[string]inbox.Stage, error) {
	config, err := metricsPipeline(vacancy, raw)
	if err != nil {
		return nil, err
	}
	out := map[string]inbox.Stage{config.Exit.ID: {Name: config.Exit.Name}}
	for i, stage := range config.Stages {
		one := inbox.Stage{Name: stage.Name, Placement: stage.Kind == "placement"}
		if i+1 < len(config.Stages) && config.Stages[i+1].Kind != "placement" {
			one.Next = config.Stages[i+1].ID
		}
		out[stage.ID] = one
	}
	for _, stage := range config.Retired {
		out[stage.ID] = inbox.Stage{Name: stage.Name}
	}
	return out, nil
}
